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

Les pages légales publiques sont `https://pladichat-frontend.vercel.app/politique-confidentialite` et `https://pladichat-frontend.vercel.app/conditions-utilisation`. Les builds EAS reçoivent ces adresses depuis `eas.json`; pour le développement local, renseigne aussi les mêmes valeurs dans `.env`.

## Tester les notifications push natives

Les notifications push à distance ne fonctionnent pas dans Expo Go. Pour Android, télécharge depuis Firebase le fichier `google-services.json` de l’application Android `com.pladichat.mobile` et place-le dans `mobile/google-services.json`. `app.config.js` le configure automatiquement; un build EAS est refusé avec un message explicite s'il manque. Configure aussi la clé privée du compte de service Firebase dans les identifiants FCM v1 du projet EAS, puis crée et installe un nouveau build. Le fichier `google-services.json` contient des identifiants publics du projet; la clé privée du compte de service, elle, ne doit jamais être commitée.

1. Déployer aussi le dossier `backend` modifié : l'application enregistre son jeton via les routes `/api/users/push-subscribe-native` et `/api/users/push-unsubscribe-native`.
2. Se connecter à Expo et configurer les identifiants Android FCM v1 dans les identifiants EAS du projet.
3. Créer le build de développement Android :

   ```powershell
   npx eas-cli@latest login
   npx eas-cli@latest build --platform android --profile development
   ```

4. Installer le build téléchargé sur le téléphone. Depuis `mobile`, démarrer Metro pour le client de développement :

   ```powershell
   npx expo start --dev-client --clear --lan --port 8081
   ```

5. Dans PladiChat, ouvrir **Paramètres > Activer les notifications** et accepter la permission Android. Les notifications affichent « Nouveau message » sans révéler le texte.

Pour iOS, les identifiants APNs et un compte Apple Developer sont également requis. Pour tester seulement l'application et la messagerie sans push distant, Expo Go reste utilisable.

## Portée actuelle

- Connexion, inscription, liste des conversations, demandes de contact, groupes, messages texte, images et vocaux (durée maximale de 2 minutes), états de lecture, indicateurs de frappe, réponses, réactions, recherche, modification et suppression des messages.
- Changement de photo de profil depuis l'onglet Profil; blocage et signalement d'un contact privé depuis une conversation; mot de passe, suppression et export JSON.
- Thème système, clair ou sombre, enregistré sur l'appareil.
- Notifications push natives Expo avec aperçu générique; un build de développement et les identifiants FCM/APNs sont nécessaires.
- Les signalements sont enregistrés en attente dans la base de données du backend; aucun écran de modération administrateur n'est encore fourni.
- Les appels audio/vidéo du site utilisent des API navigateur WebRTC et ne sont pas inclus dans ce client Expo.
- Le backend stocke encore les messages en clair : le chiffrement de bout en bout n'est pas implémenté et ne doit pas être promis. Le modèle de récupération choisi est une phrase privée, à mettre en œuvre après validation d'une bibliothèque/protocole compatible et maintenu.


## Phase 6.2 — appels audio/vidéo natifs

Les appels privés utilisent WebRTC et le signalement Socket.IO déjà présent côté serveur. Les boutons audio/vidéo sont dans l'en-tête des conversations privées. L'écran d'appel fournit mute, caméra et raccrochage ; les appels entrants sont présentés lorsque l'application est au premier plan.

**Important :** `react-native-webrtc` embarque du code natif. Cette version ne fonctionne pas dans Expo Go ; il faut installer les dépendances, générer les projets natifs et lancer une Development Build EAS sur un vrai téléphone. Les appels en arrière-plan avec affichage système (CallKit/Android Telecom), les notifications push d'appel et les appels de groupe ne sont pas inclus dans cette phase. Le backend de signalisation existant est conservé.

Commandes après récupération du projet :

```bash
npm install
npx expo prebuild
npx expo start --dev-client --lan --port 8081
```

Pour générer une Development Build :

```bash
npx eas build --profile development --platform android
# ou
npx eas build --profile development --platform ios
```

La combinaison Expo SDK 58 / react-native-webrtc 155 / config plugin 15 doit être vérifiée par une compilation native réelle avant publication : la matrice publique du plugin n'annonce pas encore explicitement SDK 58.


## Phase 6.3 intégrée sur la base Phase 6.2 (WebRTC préservé)

Cette archive combine les fichiers de la Phase 6.3 Partie 1 avec la base Phase 6.2 qui contient les appels audio/vidéo natifs WebRTC. Les routes d’appel, la logique de signalisation Socket.IO, les dépendances WebRTC, la configuration Expo et les branchements d’appel dans la conversation sont conservés.

**Expo Go :** peut servir à vérifier les écrans et fonctions compatibles, mais les appels audio/vidéo WebRTC natifs nécessitent une Development Build. Expo Go ne contient pas le module natif WebRTC.

Après remplacement : `npm install`, puis `npx expo start --clear --tunnel`. Pour un client natif : `npx expo prebuild --clean` puis build local/EAS lorsque disponible. Ne supprimez pas `react-native-webrtc`, `expo-dev-client` ou le plugin WebRTC.
