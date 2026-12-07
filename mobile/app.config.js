const fs = require('node:fs');
const path = require('node:path');
const config = require('./app.json');

const googleServicesFile = './google-services.json';
const firebaseConfigPath = path.join(__dirname, googleServicesFile);

if (fs.existsSync(firebaseConfigPath)) {
  config.expo.android.googleServicesFile = googleServicesFile;
} else if (process.env.EAS_BUILD_PROFILE) {
  throw new Error(
    'Build Android annulé : mobile/google-services.json est requis. Télécharge ce fichier depuis Firebase pour com.pladichat.mobile et place-le dans le dossier mobile.',
  );
}

module.exports = config;
