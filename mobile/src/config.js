// Adresses publiques exigées par le Play Store : politique de confidentialité et
// conditions d'utilisation. À renseigner dans .env (et dans eas.json pour les builds).
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL?.trim() || '';
export const TERMS_URL = process.env.EXPO_PUBLIC_TERMS_URL?.trim() || '';
