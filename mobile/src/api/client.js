import axios from 'axios';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') ||
  'https://pladichat-backend.onrender.com/api';
export const SOCKET_URL = API_URL.replace(/\/api$/, '');

let accessToken = null;
let unauthorizedHandler = null;

export function setAccessToken(token) {
  accessToken = token;
}

// Le store d'authentification s'enregistre ici (un import direct créerait une
// dépendance circulaire) pour être prévenu quand le serveur refuse la session
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export const api = axios.create({
  baseURL: API_URL,
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  config.headers.set('X-Client-Platform', 'mobile');
  if (accessToken) config.headers.set('Authorization', `Bearer ${accessToken}`);
  return config;
});

// Un 401 alors qu'on est connecté veut dire que la session a expirée ou a été
// révoquée (mot de passe changé, déconnexion de tous les appareils) : on
// déconnecte proprement l'utilisateur au lieu de laisser l'écran « connecté »
// avec des appels qui échouent. Les erreurs de connexion elles-mêmes sont exclues.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error?.config?.url || '';
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/signup');
    if (error?.response?.status === 401 && accessToken && !isAuthAttempt) {
      unauthorizedHandler?.();
    }
    return Promise.reject(error);
  },
);

export function getErrorMessage(error) {
  return (
    error?.response?.data?.message ||
    (error?.code === 'ECONNABORTED'
      ? 'Le serveur met trop de temps à répondre. Réessaie.'
      : error?.message || 'Une erreur est survenue.')
  );
}
