import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { io } from 'socket.io-client';
import { api, getErrorMessage, setAccessToken, setUnauthorizedHandler, SOCKET_URL } from '../api/client';

const TOKEN_KEY = 'pladichat.access-token';
const PUSH_TOKEN_KEY = 'pladichat.expo-push-token';
let socket = null;

function connectSocket(user, token) {
  socket?.disconnect();
  const newSocket = io(SOCKET_URL, {
    auth: { token },
    query: { userId: user._id },
    reconnection: true,
    reconnectionDelayMax: 5000,
  });
  socket = newSocket;

  // Socket.IO ne retente pas tout seul après un refus d'authentification. On vérifie
  // la session : si elle est révoquée, la réponse 401 déconnecte l'utilisateur
  // (voir setUnauthorizedHandler) ; sinon on retente la connexion après 5 secondes.
  newSocket.on('connect_error', (error) => {
    if (error?.message !== 'AUTH_INVALID' && error?.message !== 'AUTH_REQUIRED') return;
    api.get('/auth/me')
      .then(() => {
        setTimeout(() => {
          if (socket === newSocket && !newSocket.connected) newSocket.connect();
        }, 5000);
      })
      .catch(() => {});
  });

  useAuthStore.setState({ socket: newSocket });
}

function clearSession() {
  socket?.disconnect();
  socket = null;
  setAccessToken(null);
  useAuthStore.setState({ user: null, socket: null });
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}

// Session refusée par le serveur pendant l'utilisation : retour à l'écran de connexion
setUnauthorizedHandler(() => {
  if (useAuthStore.getState().user) clearSession();
});

export const useAuthStore = create((set, get) => ({
  user: null,
  socket: null,
  ready: false,
  bootstrapError: null,

  bootstrap: async () => {
    try {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (!token) {
        set({ user: null, ready: true, bootstrapError: null });
        return;
      }

      setAccessToken(token);
      const response = await api.get('/auth/me');
      set({ user: response.data, ready: true, bootstrapError: null });
      connectSocket(response.data, token);
    } catch (error) {
      if (error?.response?.status === 401) {
        await clearSession();
        set({ ready: true, bootstrapError: null });
        return;
      }
      set({ ready: true, bootstrapError: getErrorMessage(error) });
    }
  },

  signIn: async (email, password) => {
    try {
      const response = await api.post('/auth/login', { email, password });
      await get().saveSession(response.data);
      return { success: true };
    } catch (error) {
      return { success: false, message: getErrorMessage(error) };
    }
  },

  signUp: async ({ username, email, password }) => {
    try {
      const response = await api.post('/auth/signup', { username, email, password });
      await get().saveSession(response.data);
      return { success: true };
    } catch (error) {
      return { success: false, message: getErrorMessage(error) };
    }
  },

  saveSession: async (data) => {
    const { accessToken: token, ...user } = data;
    if (!token) {
      throw new Error('Le backend doit être mis à jour pour accepter la connexion mobile.');
    }
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    setAccessToken(token);
    let bootstrapError = null;
    let pushToken;
    try {
      pushToken = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
    } catch (error) {
      bootstrapError = getErrorMessage(error);
    }
    if (pushToken) {
      try {
        await api.post('/users/push-subscribe-native', { token: pushToken });
      } catch (error) {
        bootstrapError = bootstrapError || getErrorMessage(error);
      }
    }
    set({ user, ready: true, bootstrapError });
    connectSocket(user, token);
  },

  signOut: async () => {
    let failure;
    try {
      const pushToken = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
      if (pushToken) {
        await api.post('/users/push-unsubscribe-native', { token: pushToken });
        await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
      }
    } catch (error) {
      failure = getErrorMessage(error);
    }
    try {
      await api.post('/auth/logout');
    } catch (error) {
      failure = failure || getErrorMessage(error);
    } finally {
      await clearSession();
    }
    return failure ? { success: false, message: failure } : { success: true };
  },

  // Le serveur renvoie un nouveau jeton après un changement de mot de passe (l'ancien
  // est révoqué) : on le range à la place et on reconnecte le temps réel
  updateToken: async (token) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    setAccessToken(token);
    const { user } = get();
    if (user) connectSocket(user, token);
  },

  setUser: (user) => set({ user }),
}));
