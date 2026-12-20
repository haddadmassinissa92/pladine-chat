const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  config.plugins = [
    ...(config.plugins || []),
    "expo-video",
    "expo-status-bar",
    "expo-document-picker",
    "expo-image-picker",
    "expo-notifications",
    "expo-media-library",
    "expo-font",
    "expo-asset",
  ];

  const googleServicesFile = './google-services.json';
  const firebaseConfigPath = path.join(__dirname, googleServicesFile);

  if (fs.existsSync(firebaseConfigPath)) {
    config.android = config.android || {};
    config.android.googleServicesFile = googleServicesFile;
  } else if (process.env.EAS_BUILD_PROFILE) {
    throw new Error(
      'Build Android annulé : mobile/google-services.json est requis. Télécharge ce fichier depuis Firebase pour com.pladichat.mobile et place-le dans le dossier mobile.'
    );
  }

  return config;
};