# PladiChat Mobile

Client Android/iOS Expo qui utilise l'API PladiChat. Le jeton d'accès natif est conservé dans `expo-secure-store`; les identifiants de connexion ne sont pas enregistrés.

## Démarrer avec Expo Go

1. Installer Node.js LTS et Expo Go sur le téléphone. Le PC et le téléphone doivent être sur le même Wi-Fi.
2. Depuis PowerShell, ouvrir ce dossier et installer les dépendances :

   ```powershell
   cd C:\Users\hmass\Desktop\pratique\chat-app\mobile
   npm install
   ```

3. Vérifier l'URL de l'API. Par défaut, le client utilise `https://pladichat-backend.onrender.com/api`. Pour un backend local, copier `.env.example` vers `.env` et remplacer l'adresse par `http://ADRESSE-LAN-DU-PC:5001/api` (ou par le port configuré dans le backend). Ne pas utiliser `localhost` sur le téléphone.
4. Lancer Metro :

   ```powershell
   npx expo start --clear --lan --port 8081
   ```

5. Scanner le QR code avec Expo Go. Si la connexion LAN échoue, vérifier le Wi-Fi et le pare-feu Windows pour Node.js/port 8081. Le tunnel ngrok est optionnel et dépend de l'accès réseau à ngrok.

## Backend requis

Le backend doit être déployé depuis le dossier `backend` livré avec ce projet : la connexion mobile utilise un jeton Bearer fourni par cette version de l'API. Les identifiants MongoDB et `JWT_SECRET` doivent être configurés côté serveur. Les images requièrent aussi les clés Cloudinary; elles ne doivent jamais être copiées dans l'application mobile. Pour les emails de réinitialisation du mot de passe, configure `RESEND_API_KEY` et `CLIENT_URL` côté backend. Les clés VAPID servent aux notifications Web et ne sont pas nécessaires pour tester ce client mobile.

## Créer un APK Android installable

Expo Go sert au développement. Pour produire une APK autonome, installer/ouvrir un compte Expo puis lancer :

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

Le profil `preview` est configuré pour produire une APK. L'URL d'API utilisée au build est `EXPO_PUBLIC_API_URL` si elle est définie, sinon l'URL de démonstration indiquée dans `src/api/client.js`.

## Portée actuelle

- Connexion, inscription, liste des conversations, demandes de contact, groupes, messages texte et images, états de lecture et indicateurs de frappe.
- Paramètres du profil, changement de mot de passe, suppression et export JSON; mode « ne pas déranger » contrôlé par le backend.
- L'interface applique le thème clair/sombre du téléphone.
- Le backend fourni n'expose que les notifications push Web VAPID : les notifications natives en arrière-plan ne sont donc pas activées.
- Les appels audio/vidéo du site utilisent des API navigateur WebRTC et ne sont pas inclus dans ce client Expo.
- Le backend ne fournit pas de chiffrement de bout en bout; ne présente pas les messages PladiChat comme privés de bout en bout.
