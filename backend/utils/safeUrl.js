// utils/safeUrl.js
//
// Protection contre le SSRF (le serveur qu'on pousse à ouvrir une adresse
// interne) pour l'aperçu de liens. On n'ouvre que du http/https sur des
// adresses publiques, avec un nombre limité de redirections (chacune est
// revérifiée), un délai court et une taille maximale.
//
// Limite connue : entre la vérification DNS et la requête, un attaquant qui
// contrôle son propre DNS pourrait répondre autre chose (DNS rebinding). Pour
// le fermer complètement, il faut un agent HTTP qui fixe l'adresse résolue.

const dns = require("dns").promises;
const net = require("net");

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8000;
const MAX_BYTES = 1024 * 1024; // 1 Mo de HTML suffit pour lire les balises OpenGraph

const isPrivateIPv4 = (ip) => {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // partage d'adresses des opérateurs
    (a === 169 && b === 254) || // adresses locales + métadonnées cloud
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast et réservées
  );
};

const isPrivateIPv6 = (ip) => {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // fc00::/7
  if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true; // fe80::/10
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4 encapsulée
  if (mapped) return isPrivateIPv4(mapped[1]);
  return false;
};

const isPrivateAddress = (ip) => {
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateIPv6(ip);
  return true; // inconnu : on refuse par prudence
};

// Vérifie qu'une URL est http(s), sans identifiants, sur un port web usuel, et
// que son nom de domaine ne pointe que vers des adresses publiques.
async function assertPublicHttpUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("URL invalide");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Protocole refusé");
  if (url.username || url.password) throw new Error("Identifiants dans l'URL refusés");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("Port refusé");

  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("Adresse privée refusée");
  } else {
    const addresses = await dns.lookup(host, { all: true });
    if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
      throw new Error("Adresse privée refusée");
    }
  }
  return url;
}

// Télécharge une page HTML en suivant les redirections à la main, pour
// revérifier chaque étape. Renvoie { html, finalUrl }.
async function fetchHtmlSafely(rawUrl) {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicHttpUrl(current);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response;
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: { "user-agent": "PladiChatLinkPreview/1.0", accept: "text/html" },
      });

      if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
        current = new URL(response.headers.get("location"), url).toString();
        continue;
      }

      const type = response.headers.get("content-type") || "";
      if (!response.ok || !type.toLowerCase().includes("text/html")) {
        throw new Error("Contenu non pris en charge");
      }

      // Lecture limitée en taille
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      while (total < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        total += value.length;
      }
      reader.cancel().catch(() => {});
      return { html: Buffer.concat(chunks).toString("utf8"), finalUrl: url.toString() };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Trop de redirections");
}

module.exports = { assertPublicHttpUrl, fetchHtmlSafely, isPrivateAddress };
