import axios from 'axios';

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') ||
  'https://pladichat-backend.onrender.com/api';
export const SOCKET_URL = API_URL.replace(/\/api$/, '');

let accessToken = null;

export function setAccessToken(token) {
  accessToken = token;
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

export function getErrorMessage(error) {
  return (
    error?.response?.data?.message ||
    (error?.code === 'ECONNABORTED'
      ? 'Le serveur met trop de temps à répondre. Réessaie.'
      : error?.message || 'Une erreur est survenue.')
  );
}
