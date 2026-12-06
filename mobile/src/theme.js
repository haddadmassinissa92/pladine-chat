import { useColorScheme } from 'react-native';
import { usePreferencesStore } from './store/preferences';

// Couleurs sémantiques communes aux écrans, déclinées pour les thèmes clair et sombre.
const palettes = {
  light: {
    bg: '#ffffff',
    surface: '#FFFFFF',
    text: '#171717',
    muted: '#71717a',
    border: '#e4e4e7',
    primary: '#4f46e5',
    onPrimary: '#FFFFFF',
    brand: '#db2777',
    group: '#059669',
    onGroup: '#FFFFFF',
    accent: '#eef2ff',
    danger: '#C83B52',
    success: '#19856B',
  },
  dark: {
    bg: '#0a0a0a',
    surface: '#171717',
    text: '#ededed',
    muted: '#a1a1aa',
    border: '#27272a',
    primary: '#4f46e5',
    onPrimary: '#FFFFFF',
    brand: '#db2777',
    group: '#059669',
    onGroup: '#FFFFFF',
    accent: '#1e1b4b',
    danger: '#FF7A8D',
    success: '#6AD1B5',
  },
};

export function useTheme() {
  // Le thème système suit le téléphone; les autres choix restent fixes.
  const scheme = useColorScheme();
  const themeMode = usePreferencesStore((state) => state.themeMode);
  const activeScheme = themeMode === 'system' ? scheme : themeMode;
  return palettes[activeScheme === 'dark' ? 'dark' : 'light'];
}
