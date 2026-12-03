import { useColorScheme } from 'react-native';

const palettes = {
  light: {
    bg: '#F6F7FB',
    surface: '#FFFFFF',
    text: '#171A2B',
    muted: '#72788D',
    border: '#E7E9F1',
    primary: '#5146E5',
    onPrimary: '#FFFFFF',
    accent: '#EDEBFF',
    danger: '#C83B52',
    success: '#19856B',
  },
  dark: {
    bg: '#10111A',
    surface: '#191B27',
    text: '#F5F5FA',
    muted: '#A0A3B4',
    border: '#2A2D3C',
    primary: '#9A91FF',
    onPrimary: '#141326',
    accent: '#292643',
    danger: '#FF7A8D',
    success: '#6AD1B5',
  },
};

export function useTheme() {
  const scheme = useColorScheme();
  return palettes[scheme === 'dark' ? 'dark' : 'light'];
}
