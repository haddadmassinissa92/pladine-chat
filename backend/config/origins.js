// config/origins.js
//
// Liste des adresses (origines) autorisées à parler à l'API depuis un
// navigateur : celle du frontend. CLIENT_URL peut contenir plusieurs
// adresses séparées par des virgules (ex : site de production + un site de
// test). Les "/" de fin sont ignorés, car un navigateur n'en envoie jamais.

const normalize = (origin) => String(origin).trim().replace(/\/+$/, "");

const getAllowedOrigins = () =>
  (process.env.CLIENT_URL || "http://localhost:3000")
    .split(",")
    .map(normalize)
    .filter(Boolean);

module.exports = { getAllowedOrigins, normalize };
