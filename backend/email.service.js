// Service d'envoi d'emails transactionnels via l'API Brevo.
// Utilisé pour la vérification d'adresse email et la réinitialisation du mot de passe.

const logger = require("./logger");

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const CLIENT_URL = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

const getBrevoConfig = () => {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_FROM_EMAIL;

  if (!apiKey) {
    throw new Error("BREVO_API_KEY n'est pas configurée.");
  }
  if (!senderEmail) {
    throw new Error("BREVO_FROM_EMAIL n'est pas configurée.");
  }

  return {
    apiKey,
    sender: {
      name: process.env.BREVO_FROM_NAME || "PladiChat",
      email: senderEmail,
    },
  };
};

async function sendTransactionalEmail({ to, subject, htmlContent }) {
  const { apiKey, sender } = getBrevoConfig();

  let response;
  try {
    response = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "accept": "application/json",
        "api-key": apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender,
        to: [{ email: to }],
        subject,
        htmlContent,
      }),
    });
  } catch (error) {
    logger.error({ err: error }, "Impossible de joindre l'API Brevo");
    throw new Error("Impossible de contacter le service d'envoi d'emails Brevo.");
  }

  if (!response.ok) {
    let details = "";
    try {
      const body = await response.json();
      details = body.message || body.code || "";
    } catch (_) {
      // La réponse Brevo n'est pas nécessairement un JSON exploitable.
    }
    const error = new Error(`Brevo a refusé l'envoi (${response.status})${details ? ` : ${details}` : "."}`);
    error.status = response.status;
    logger.error({ err: error, status: response.status }, "Erreur lors de l'envoi via Brevo");
    throw error;
  }

  return response.json();
}

async function sendVerificationEmail(user, token) {
  const verifyUrl = `${CLIENT_URL}/verify-email/${encodeURIComponent(token)}`;

  try {
    return await sendTransactionalEmail({
      to: user.email,
      subject: "Confirme ton adresse email sur PladiChat",
      htmlContent: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
          <h2>Bienvenue sur PladiChat, ${user.username} !</h2>
          <p>Confirme ton adresse email pour activer ton compte :</p>
          <p>
            <a href="${verifyUrl}" style="background:#4f46e5;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;display:inline-block;">
              Confirmer mon email
            </a>
          </p>
          <p style="color:#71717a;font-size:13px;">
            Ce lien expire dans 24 heures. Si tu n'es pas à l'origine de cette
            inscription, ignore simplement cet email.
          </p>
        </div>
      `,
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'envoi de l'email de vérification");
    throw error;
  }
}

async function sendPasswordResetEmail(user, token) {
  const resetUrl = `${CLIENT_URL}/reset-password/${encodeURIComponent(token)}`;

  try {
    return await sendTransactionalEmail({
      to: user.email,
      subject: "Réinitialisation de ton mot de passe PladiChat",
      htmlContent: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
          <h2>Réinitialisation du mot de passe</h2>
          <p>Une demande de réinitialisation a été faite pour ce compte. Clique ci-dessous pour choisir un nouveau mot de passe :</p>
          <p>
            <a href="${resetUrl}" style="background:#4f46e5;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;display:inline-block;">
              Réinitialiser mon mot de passe
            </a>
          </p>
          <p style="color:#71717a;font-size:13px;">
            Ce lien expire dans 1 heure. Si tu n'es pas à l'origine de cette
            demande, ignore simplement cet email — ton mot de passe actuel
            reste inchangé.
          </p>
        </div>
      `,
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'envoi de l'email de réinitialisation");
    throw error;
  }
}

module.exports = { sendVerificationEmail, sendPasswordResetEmail };
