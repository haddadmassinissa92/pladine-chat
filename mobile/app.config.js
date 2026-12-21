const fs = require('node:fs');
const path = require('node:path');

// Expo fournit ici la configuration normalisée provenant de app.json.
module.exports = ({ config }) => {
  const plugins = [
    'expo-router',
    'expo-status-bar',
    'expo-secure-store',
    [
      'expo-image-picker',
      {
        photosPermission: 'PladiChat accède à tes photos pour les envoyer dans une conversation.',
      },
    ],
    "expo-video",
    [
      'expo-audio',
      {
        microphonePermission: 'PladiChat utilise le microphone pour enregistrer des messages vocaux.',
        enableBackgroundPlayback: false,
        enableBackgroundRecording: false,
      },
    ],
    [
      'expo-notifications',
      {
        color: '#4f46e5',
      },
    ],
    'expo-dev-client',
    [
      'expo-file-system',
      {
        supportsOpeningDocumentsInPlace: true,
        enableFileSharing: true,
      },
    ],
    'expo-document-picker',
    'expo-sharing',
  ];

  const googleServicesFile = './google-services.json';
  const firebaseConfigPath = path.join(__dirname, googleServicesFile);
  const hasFirebaseConfig = fs.existsSync(firebaseConfigPath);

  if (!hasFirebaseConfig && process.env.EAS_BUILD_PROFILE) {
    throw new Error(
      'Build Android annulé : mobile/google-services.json est requis. Télécharge ce fichier depuis Firebase pour com.pladichat.mobile et place-le dans le dossier mobile.',
    );
  }

  return {
    ...config,
    plugins,
    android: {
      ...config.android,
      ...(hasFirebaseConfig ? { googleServicesFile } : {}),
    },
  };
};
