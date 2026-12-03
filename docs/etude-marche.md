# Étude rapide du marché des messageries

**État consulté : 3 décembre 2026.** Synthèse des pages publiques officielles de Google Play, de l'App Store et de la documentation produit. Les descriptions de fonctionnalités sont celles déclarées par les éditeurs; les avis publiés sont des témoignages individuels, pas une mesure représentative.

## Paysage concurrentiel

| Produit | Positionnement et attentes démontrées par sa fiche officielle |
|---|---|
| WhatsApp | Messagerie grand public, appels, groupes, partage de fichiers, messages éphémères et chiffrement de bout en bout. Sa fiche iOS met aussi en avant sondages/événements de groupe, rôles d'administrateurs, appels de groupe et usage sur réseau lent. [Google Play](https://play.google.com/store/apps/details?id=com.whatsapp) · [App Store](https://apps.apple.com/us/app/whatsapp/id310633997) |
| Telegram | Synchronisation multi-appareils et communautés/groupes très larges, bots et partage de médias. Sa FAQ distingue les « Secret Chats » chiffrés de bout en bout des conversations ordinaires synchronisées dans le cloud. [Google Play](https://play.google.com/store/apps/details?id=org.telegram.messenger) · [App Store](https://apps.apple.com/us/app/telegram-messenger/id686449807) · [FAQ Telegram](https://telegram.org/faq) |
| Signal | Positionnement explicite sur la confidentialité et le chiffrement de bout en bout, avec médias, groupes et appels. [Google Play](https://play.google.com/store/apps/details?id=org.thoughtcrime.securesms) · [App Store](https://apps.apple.com/us/app/signal-private-messenger/id874139669) |
| Discord | Communautés organisées, salons textuels et vocaux, appels/vidéo et activités de groupe. [Google Play](https://play.google.com/store/apps/details?id=com.discord) · [App Store](https://apps.apple.com/us/app/discord-talk-play-hang-out/id985746746) |

Ce marché est extrêmement mûr : appels, groupes, pièces jointes, réactions, messages éphémères, thèmes, synchronisation ou communautés existent déjà chez au moins un concurrent. Reproduire une liste de fonctions ne constitue donc pas une différenciation suffisante.

## Signaux de friction observés

- Des avis récents de la fiche Google Play WhatsApp décrivent des notifications incohérentes et des messages qui n'apparaissent qu'après plusieurs ouvertures de l'application. C'est un signal qualitatif concernant la fiabilité perçue, pas une preuve de fréquence à l'échelle de la base d'utilisateurs. [Avis Google Play WhatsApp](https://play.google.com/store/apps/details?id=com.whatsapp)
- Des avis de la fiche Google Play Discord rapportent des difficultés de connexion liées à la 2FA et la perte d'un geste de réponse après une mise à jour. Ils illustrent deux irritants récurrents dans les logiciels mobiles : récupération d'accès et régression de gestes familiers; ils restent anecdotiques. [Avis Google Play Discord](https://play.google.com/store/apps/details?id=com.discord)
- Les fiches des stores publient elles-mêmes des informations différentes sur collecte, partage et sécurité. Google décrit le fonctionnement de sa rubrique « Data safety » et précise qu'elle repose sur les déclarations des développeurs. La transparence et des explications compréhensibles sont des attentes produit, mais les déclarations ne remplacent pas un audit indépendant. [Google Play Data safety](https://support.google.com/googleplay/answer/11416267?hl=en)

## Opportunités réalistes pour PladiChat

1. **Boîte d'envoi fiable sur réseau instable.** Afficher clairement « en attente / envoyé / lu », conserver les brouillons hors ligne, reprendre l'envoi quand le réseau revient et éviter les doublons avec un identifiant client idempotent. Les grands acteurs parlent déjà de rapidité et de réseaux lents : ce n'est pas une fonction qu'on peut honnêtement qualifier d'inédite partout. L'angle distinctif serait une reprise explicite et compréhensible, adaptée aux connexions intermittentes.
2. **Contrôle anti-inconnu avec contexte avant d'accepter.** Transformer la demande de contact existante en écran de décision qui explique ce que l'application sait réellement (profil, groupes communs si le backend les expose), masque les détails non nécessaires, et permet ignorer/bloquer facilement. WhatsApp propose déjà du contexte pour certains expéditeurs inconnus; la piste est donc d'approfondir le contrôle, pas de prétendre inventer les demandes.
3. **Messages programmés respectueux du destinataire.** Le backend possède déjà programmation et « ne pas déranger ». Une expérience mobile peut montrer l'heure locale du destinataire quand elle est connue, avertir si l'envoi tombe dans sa plage calme et laisser le choix d'envoyer quand même. Cela répond aux fuseaux horaires et aux groupes, sous réserve d'ajouter la donnée de fuseau avec consentement.
4. **Accessibilité et sobriété réseau comme réglages de premier rang.** Réduire les aperçus et téléchargements automatiques, proposer une densité d'affichage lisible et un contrôle de mouvement/contraste. Chaque sous-fonction existe ailleurs; la valeur serait de les regrouper dans un mode simple « réseau faible / lecture facile ».

### Priorité recommandée

Commencer par l'**envoi fiable hors ligne**, avec tests sur réseau coupé/rétabli et garanties contre les doubles messages. Ensuite valider les parcours « contact inconnu » par des tests utilisateurs. Mesurer : taux d'envoi réussi après reprise, doublons, temps avant premier message et abandons des demandes de contact.

**Important :** l'application mobile livrée est un premier client Expo fonctionnel, pas une copie complète de toutes les fonctions web. Elle ne prétend pas faire du chiffrement de bout en bout; les appels WebRTC navigateur et les notifications push VAPID du site ne sont pas encore des fonctions natives.
