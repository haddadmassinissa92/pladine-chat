import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import { io } from 'socket.io-client';
import { api, getErrorMessage, setAccessToken, SOCKET_URL } from '../api/client';

const TOKEN_KEY = 'pladichat.access-token';
let socket = null;

function connectSocket(user, token) {
  socket?.disconnect();
  socket = io(SOCKET_URL, {
    auth: { token },
    query: { userId: user._id },
    reconnection: true,
    reconnectionDelayMax: 5000,
  });
  useAuthStore.setState({ socket });
}

function clearSession() {
  socket?.disconnect();
  socket = null;
  setAccessToken(null);
  useAuthStore.setState({ user: null, socket: null });
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}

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
    set({ user, ready: true, bootstrapError: null });
    connectSocket(user, token);
  },

  signOut: async () => {
    let failure;
    try {
      await api.post('/auth/logout');
    } catch (error) {
      failure = getErrorMessage(error);
    } finally {
      await clearSession();
    }
    return failure ? { success: false, message: failure } : { success: true };
  },

  setUser: (user) => set({ user }),
}));
