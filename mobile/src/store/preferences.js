import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';

const THEME_KEY = 'pladichat.theme-mode';
const THEME_MODES = ['system', 'light', 'dark'];

// Stocke les préférences d'apparence indépendamment de la session utilisateur.
export const usePreferencesStore = create((set) => ({
  themeMode: 'system',
  themeError: '',

  // Restaure le choix de thème local au lancement de l'application.
  hydrateTheme: async () => {
    try {
      const savedMode = await SecureStore.getItemAsync(THEME_KEY);
      if (THEME_MODES.includes(savedMode)) set({ themeMode: savedMode, themeError: '' });
    } catch (error) {
      set({ themeError: error.message || 'Impossible de charger le thème enregistré.' });
    }
  },

  // Valide le mode choisi avant de le persister dans le stockage sécurisé.
  setThemeMode: async (themeMode) => {
    if (!THEME_MODES.includes(themeMode)) {
      throw new Error('Choix de thème invalide.');
    }
    try {
      await SecureStore.setItemAsync(THEME_KEY, themeMode);
      set({ themeMode, themeError: '' });
    } catch (error) {
      set({ themeError: error.message || 'Impossible d’enregistrer le thème.' });
      throw error;
    }
  },
}));
