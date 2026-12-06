// utils/session.js
//
// Tout ce qui touche au jeton de session, au même endroit : création, cookie,
// jeton temporaire pour le socket, et hachage des jetons envoyés par email.

const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const isProduction = () => process.env.NODE_ENV === "production";

const cookieOptions = () => ({
  httpOnly: true,
  secure: isProduction(),
  sameSite: isProduction() ? "none" : "lax",
});

// Crée le jeton de session (7 jours), le pose dans un cookie httpOnly et le
// renvoie : l'appli mobile, qui n'a pas de cookies, le réclame dans le corps
// de la réponse (voir withMobileToken).
const generateTokenAndSetCookie = (userId, tokenVersion, res) => {
  const token = jwt.sign({ userId, tokenVersion }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });
  res.cookie("token", token, { ...cookieOptions(), maxAge: 7 * 24 * 60 * 60 * 1000 });
  return token;
};

const clearSessionCookie = (res) => res.clearCookie("token", cookieOptions());

// Le jeton n'est ajouté au corps de la réponse QUE pour l'appli mobile (en-tête
// X-Client-Platform: mobile), sous le nom "accessToken" attendu par l'appli. Le
// site web ne le reçoit jamais : il reste dans le cookie httpOnly, que le
// JavaScript de la page ne peut pas lire.
const withMobileToken = (req, token, body) =>
  req.get("x-client-platform") === "mobile" ? { ...body, accessToken: token } : body;

// Jeton très court (2 minutes) servant uniquement à ouvrir la connexion
// temps réel. Il ne donne pas accès à l'API (voir auth.middleware.js).
const signSocketToken = (user) =>
  jwt.sign(
    { userId: user._id.toString(), tokenVersion: user.tokenVersion, purpose: "socket" },
    process.env.JWT_SECRET,
    { expiresIn: "2m" },
  );

// Les jetons de vérification d'email et de réinitialisation sont stockés
// hachés : une fuite de la base ne permet plus de s'en servir.
const hashToken = (rawToken) =>
  crypto.createHash("sha256").update(String(rawToken)).digest("hex");

module.exports = {
  cookieOptions,
  generateTokenAndSetCookie,
  clearSessionCookie,
  withMobileToken,
  signSocketToken,
  hashToken,
};
