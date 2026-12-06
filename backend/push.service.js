// push.service.js

const webpush = require('web-push');
const PushSubscription = require('./models/pushSubscription.model');
const MobilePushToken = require('./models/mobilePushToken.model');
const logger = require('./logger');

const hasVapidKeys =
  Boolean(process.env.VAPID_PUBLIC_KEY) && Boolean(process.env.VAPID_PRIVATE_KEY);

if (hasVapidKeys) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:contact@example.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
} else {
  logger.warn('Notifications push Web désactivées : clés VAPID manquantes.');
}

// Envoie une notification push à tous les appareils enregistrés d'un
// utilisateur. Si un appareil a désinstallé l'app ou révoqué la permission,
// le service worker renvoie une erreur 404/410 : on supprime alors
// automatiquement cette souscription devenue inutile.
async function sendPushToUser(userId, payload) {
  if (!hasVapidKeys) return;

  try {
    const subscriptions = await PushSubscription.find({ user: userId });

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: sub.keys },
            JSON.stringify(payload),
          );
        } catch (error) {
          if (error.statusCode === 404 || error.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: sub._id });
          } else {
            logger.error({ err: error }, "Erreur lors de l'envoi d'une notification push");
          }
        }
      }),
    );
  } catch (error) {
    logger.error({ err: error }, 'Erreur lors de la récupération des souscriptions push');
  }
}

async function sendExpoPushToUser(userId, payload) {
  try {
    const subscriptions = await MobilePushToken.find({ user: userId }).select('token');
    if (subscriptions.length === 0) return;

    const messages = subscriptions
      .filter((subscription) => /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(subscription.token))
      .map((subscription) => ({
        to: subscription.token,
        title: payload.title,
        body: payload.body,
        sound: 'default',
        data: payload.data || {},
        channelId: 'messages',
      }));

    for (let offset = 0; offset < messages.length; offset += 100) {
      const chunk = messages.slice(offset, offset + 100);
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(chunk),
        });
        if (!response.ok) {
          throw new Error(`Expo Push Service returned HTTP ${response.status}.`);
        }
        const result = await response.json();
        const tickets = result.data;
        if (!Array.isArray(tickets)) {
          throw new Error('Expo Push Service returned an invalid ticket response.');
        }
        await Promise.all(tickets.map(async (ticket, index) => {
          if (ticket.status !== 'error') return;
          const token = chunk[index]?.to;
          if (ticket.details?.error === 'DeviceNotRegistered' && token) {
            await MobilePushToken.deleteOne({ token });
            return;
          }
          logger.error({ ticket }, 'Erreur lors de l’envoi d’une notification mobile');
        }));
      } catch (error) {
        logger.error({ err: error }, 'Erreur lors de l’envoi des notifications mobiles');
      }
    }
  } catch (error) {
    logger.error({ err: error }, 'Erreur lors de la récupération des jetons mobiles');
  }
}

module.exports = { sendPushToUser, sendExpoPushToUser };
