// socket.js
//
// Couche temps réel (Socket.IO). Règles de sécurité appliquées ici :
//   1. Toute connexion doit présenter un jeton valide (voir getSocketToken dans
//      auth.controller.js pour le web, jeton de session pour le mobile).
//   2. L'identité de l'utilisateur vient UNIQUEMENT du jeton (socket.data), jamais
//      d'un champ envoyé par le client (from, senderId, userId...).
//   3. Chaque événement est validé (types, identifiants, taille) et limité en débit.
//   4. Les appels et les actions de groupe ne sont relayés qu'entre personnes qui
//      ont bien un lien (appel en cours, membre du groupe, même salle d'appel).
//   5. Une erreur dans un événement n'arrête jamais le serveur.

const { Server } = require("socket.io");
const http = require("http");
const express = require("express");
const jwt = require("jsonwebtoken");
const logger = require("./logger");
const User = require("./models/user.model");
const Group = require("./models/group.model");
const { getAllowedOrigins } = require("./config/origins");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: getAllowedOrigins(),
    credentials: true,
  },
  // Les messages de signalisation (offres WebRTC...) sont petits : on plafonne
  maxHttpBufferSize: 1e5,
});

// ---------------------------------------------------------------------------
// Utilitaires de validation
// ---------------------------------------------------------------------------

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;
const isId = (value) => typeof value === "string" && OBJECT_ID_RE.test(value);

const MAX_SIGNAL_CHARS = 60000;
const isSignalPayload = (value) => {
  if (!value || typeof value !== "object") return false;
  try {
    return JSON.stringify(value).length <= MAX_SIGNAL_CHARS;
  } catch {
    return false;
  }
};

const userRoom = (userId) => `user:${userId}`;

// Petit compteur de débit : renvoie false quand la limite est dépassée
const makeLimiter = (max, windowMs) => {
  let count = 0;
  let windowStart = Date.now();
  return () => {
    const now = Date.now();
    if (now - windowStart > windowMs) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    return count <= max;
  };
};

// ---------------------------------------------------------------------------
// Présence en ligne
// ---------------------------------------------------------------------------

// userId -> ensemble des sockets ouverts (un utilisateur peut avoir plusieurs
// appareils ou onglets en même temps)
const userSockets = new Map();

// Renvoie la "salle" de l'utilisateur si au moins un de ses appareils est
// connecté (io.to(salle) atteint alors tous ses appareils), sinon undefined.
// Les contrôleurs s'en servent comme avant : io.to(getReceiverSocketId(id)).
function getReceiverSocketId(userId) {
  return userSockets.has(String(userId)) ? userRoom(userId) : undefined;
}

function getOnlineUserIds() {
  return [...userSockets.keys()];
}

// Personnes en ligne que `viewerId` a le droit de voir (celles qui se sont
// masquées à son égard sont retirées). Sert aussi à la route GET /users/online.
async function getVisibleOnlineUserIds(viewerId) {
  const viewer = String(viewerId);
  const onlineIds = getOnlineUserIds();
  if (onlineIds.length === 0) return [];

  const users = await User.find({ _id: { $in: onlineIds } }).select("hiddenFromOnlineStatus");
  const hiddenFrom = new Map(
    users.map((u) => [u._id.toString(), new Set(u.hiddenFromOnlineStatus.map(String))]),
  );

  return onlineIds.filter((otherId) => otherId === viewer || !hiddenFrom.get(otherId)?.has(viewer));
}

// Envoie à chaque utilisateur la liste des personnes en ligne visibles pour lui.
// Les appels rapprochés sont regroupés (un seul calcul toutes les 200 ms) pour
// ne pas surcharger la base.
let broadcastTimer = null;

async function computeAndBroadcastOnlineUsers() {
  const onlineIds = getOnlineUserIds();
  if (onlineIds.length === 0) return;

  const users = await User.find({ _id: { $in: onlineIds } }).select("hiddenFromOnlineStatus");
  const hiddenFrom = new Map(
    users.map((u) => [u._id.toString(), new Set(u.hiddenFromOnlineStatus.map(String))]),
  );

  onlineIds.forEach((viewerId) => {
    const visible = onlineIds.filter(
      (otherId) => otherId === viewerId || !hiddenFrom.get(otherId)?.has(viewerId),
    );
    io.to(userRoom(viewerId)).emit("getOnlineUsers", visible);
  });
}

function broadcastOnlineUsers() {
  if (!broadcastTimer) {
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      computeAndBroadcastOnlineUsers().catch((err) =>
        logger.error({ err }, "Erreur lors de la diffusion des utilisateurs en ligne"),
      );
    }, 200);
  }
  return Promise.resolve();
}

// ---------------------------------------------------------------------------
// Aides : blocage, appartenance aux groupes
// ---------------------------------------------------------------------------

// true si l'un des deux a bloqué l'autre ; null si l'un des utilisateurs n'existe pas
async function isBlockedBetween(userA, userB) {
  const [a, b] = await Promise.all([
    User.findById(userA).select("blockedUsers"),
    User.findById(userB).select("blockedUsers"),
  ]);
  if (!a || !b) return null;
  return (
    a.blockedUsers.some((id) => id.toString() === userB) ||
    b.blockedUsers.some((id) => id.toString() === userA)
  );
}

// Membres d'un groupe, avec un cache de 15 secondes : les indicateurs de frappe
// sont très fréquents et ne doivent pas interroger la base à chaque fois
const groupCache = new Map();
const GROUP_CACHE_MS = 15000;

function invalidateGroupCache(groupId) {
  groupCache.delete(String(groupId));
}

async function getFreshGroupMemberIds(groupId) {
  const group = await Group.findById(groupId).select("members");
  const members = group ? group.members.map(String) : [];
  groupCache.set(String(groupId), { members, expires: Date.now() + GROUP_CACHE_MS });
  return members;
}

async function getGroupMemberIds(groupId) {
  const cached = groupCache.get(groupId);
  if (cached && cached.expires > Date.now()) return cached.members;

  const group = await Group.findById(groupId).select("members");
  const members = group ? group.members.map(String) : [];
  groupCache.set(groupId, { members, expires: Date.now() + GROUP_CACHE_MS });

  if (groupCache.size > 500) {
    const now = Date.now();
    for (const [key, value] of groupCache) {
      if (value.expires < now) groupCache.delete(key);
    }
  }
  return members;
}

// ---------------------------------------------------------------------------
// Appels : qui est en communication avec qui
// ---------------------------------------------------------------------------

const CALL_LINK_MS = 2 * 60 * 60 * 1000;
const callPeers = new Map(); // userId -> Map(peerId -> date d'expiration)

function linkCallPeers(a, b) {
  [
    [a, b],
    [b, a],
  ].forEach(([from, to]) => {
    if (!callPeers.has(from)) callPeers.set(from, new Map());
    callPeers.get(from).set(to, Date.now() + CALL_LINK_MS);
  });
}

function unlinkCallPeers(a, b) {
  callPeers.get(a)?.delete(b);
  callPeers.get(b)?.delete(a);
}

function areCallPeers(a, b) {
  const expires = callPeers.get(a)?.get(b);
  return Boolean(expires && expires > Date.now());
}

// groupId -> { userId -> { socketId, userId, username, avatar } }
const groupCallRooms = {};

function removeUserFromGroupCalls(groupId, userId) {
  const room = groupCallRooms[String(groupId)];
  if (!room || !room[String(userId)]) return;
  delete room[String(userId)];
  Object.values(room).forEach((participant) => {
    io.to(participant.socketId).emit("userLeftGroupCall", {
      groupId: String(groupId),
      userId: String(userId),
    });
  });
  if (Object.keys(room).length === 0) delete groupCallRooms[String(groupId)];
}

function findSharedCallRoom(userA, userB) {
  return Object.keys(groupCallRooms).find(
    (groupId) => groupCallRooms[groupId][userA] && groupCallRooms[groupId][userB],
  );
}

// ---------------------------------------------------------------------------
// Authentification de chaque connexion
// ---------------------------------------------------------------------------

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== "string") return next(new Error("AUTH_REQUIRED"));

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    // Le jeton web temporaire doit être explicitement destiné au socket.
    // Les jetons de session Bearer natifs restent acceptés pour l'application mobile.
    if (decoded.purpose && decoded.purpose !== "socket") {
      return next(new Error("AUTH_INVALID"));
    }
    const user = await User.findById(decoded.userId).select("username avatar tokenVersion isVerified");

    // Compte supprimé, non vérifié ou session révoquée : connexion refusée.
    // isVerified === false évite de bloquer les anciens comptes historiques
    // dont le champ n'existait pas encore.
    if (!user || user.isVerified === false || decoded.tokenVersion !== user.tokenVersion) {
      return next(new Error("AUTH_INVALID"));
    }

    socket.data.userId = user._id.toString();
    socket.data.username = user.username;
    socket.data.avatar = user.avatar || "";
    return next();
  } catch {
    return next(new Error("AUTH_INVALID"));
  }
});

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------

io.on("connection", (socket) => {
  const me = socket.data.userId;

  socket.join(userRoom(me));
  if (!userSockets.has(me)) userSockets.set(me, new Set());
  userSockets.get(me).add(socket.id);
  broadcastOnlineUsers();

  // Limites de débit par connexion : au-delà de la première, on ignore ;
  // au-delà de la seconde (abus manifeste), on déconnecte
  const softLimit = makeLimiter(120, 10000);
  const hardLimit = makeLimiter(600, 10000);

  // Enveloppe commune : limite de débit, charge utile valide, et aucune
  // exception ne remonte jusqu'au serveur
  const on = (event, handler) => {
    socket.on(event, async (payload) => {
      try {
        const withinSoft = softLimit();
        if (!hardLimit()) {
          socket.disconnect(true);
          return;
        }
        if (!withinSoft) return;
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
        await handler(payload);
      } catch (err) {
        logger.warn({ err, event }, "Erreur dans un événement socket");
      }
    });
  };

  // --- Indicateurs de frappe ---

  on("typing", ({ receiverId }) => {
    if (!isId(receiverId)) return;
    io.to(userRoom(receiverId)).emit("userTyping", { senderId: me });
  });

  on("stopTyping", ({ receiverId }) => {
    if (!isId(receiverId)) return;
    io.to(userRoom(receiverId)).emit("userStopTyping", { senderId: me });
  });

  const relayGroupTyping = async (groupId, event) => {
    if (!isId(groupId)) return;
    const members = await getFreshGroupMemberIds(groupId);
    if (!members.includes(me)) return;
    members
      .filter((memberId) => memberId !== me)
      .forEach((memberId) => {
        io.to(userRoom(memberId)).emit(event, {
          groupId,
          senderId: me,
          senderName: socket.data.username,
        });
      });
  };

  on("groupTyping", ({ groupId }) => relayGroupTyping(groupId, "groupUserTyping"));
  on("groupStopTyping", ({ groupId }) => relayGroupTyping(groupId, "groupUserStopTyping"));

  // --- Appels privés (WebRTC) ---

  on("callUser", async ({ to, offer, callType }) => {
    if (!isId(to) || to === me || !isSignalPayload(offer)) return;
    if (!["audio", "video"].includes(callType)) return;

    const blocked = await isBlockedBetween(me, to);
    if (blocked === null || blocked || !getReceiverSocketId(to)) {
      // Même réponse qu'il soit bloqué, hors ligne ou inexistant
      socket.emit("callUnavailable", { to });
      return;
    }

    linkCallPeers(me, to);
    io.to(userRoom(to)).emit("incomingCall", {
      from: me,
      offer,
      callType,
      callerName: socket.data.username,
      callerAvatar: socket.data.avatar,
    });
  });

  on("answerCall", ({ to, answer }) => {
    if (!isId(to) || !areCallPeers(me, to) || !isSignalPayload(answer)) return;
    io.to(userRoom(to)).emit("callAccepted", { answer });
  });

  on("iceCandidate", ({ to, candidate }) => {
    if (!isId(to) || !areCallPeers(me, to) || !isSignalPayload(candidate)) return;
    io.to(userRoom(to)).emit("iceCandidate", { candidate });
  });

  on("rejectCall", ({ to }) => {
    if (!isId(to) || !areCallPeers(me, to)) return;
    io.to(userRoom(to)).emit("callRejected");
    unlinkCallPeers(me, to);
  });

  on("cameraToggled", ({ to, isCameraOff }) => {
    if (!isId(to) || !areCallPeers(me, to)) return;
    io.to(userRoom(to)).emit("cameraToggled", { isCameraOff: Boolean(isCameraOff) });
  });

  on("endCall", ({ to }) => {
    if (!isId(to) || !areCallPeers(me, to)) return;
    io.to(userRoom(to)).emit("callEnded");
    unlinkCallPeers(me, to);
  });

  on("callUpgradedToGroup", async ({ to, groupId, groupName }) => {
    if (!isId(to) || !isId(groupId) || !areCallPeers(me, to)) return;
    const members = await getGroupMemberIds(groupId);
    if (!members.includes(me) || !members.includes(to)) return;
    io.to(userRoom(to)).emit("callUpgradedToGroup", {
      groupId,
      groupName: typeof groupName === "string" ? groupName.slice(0, 100) : "",
    });
  });

  // --- Appels de groupe ---

  on("startGroupCall", async ({ groupId, targetUserIds, callType }) => {
    if (!isId(groupId) || !["audio", "video"].includes(callType)) return;
    const members = await getFreshGroupMemberIds(groupId);
    if (!members.includes(me)) return;

    // On ne sonne que chez les vrais membres du groupe, jamais chez n'importe qui
    const requested = Array.isArray(targetUserIds) ? targetUserIds.filter(isId) : members;
    const targets = [...new Set(requested)]
      .filter((id) => id !== me && members.includes(id))
      .slice(0, 50);

    targets.forEach((id) => {
      io.to(userRoom(id)).emit("incomingGroupCall", {
        groupId,
        callType,
        callerName: socket.data.username,
        callerAvatar: socket.data.avatar,
        callerId: me,
      });
    });
  });

  on("joinGroupCall", async ({ groupId }) => {
    if (!isId(groupId)) return;
    const members = await getFreshGroupMemberIds(groupId);
    if (!members.includes(me)) return;

    if (!groupCallRooms[groupId]) groupCallRooms[groupId] = {};
    const room = groupCallRooms[groupId];

    const existing = Object.values(room).filter((p) => p.userId !== me);
    socket.emit("groupCallParticipants", {
      groupId,
      participants: existing.map(({ userId, username, avatar }) => ({ userId, username, avatar })),
    });

    room[me] = {
      socketId: socket.id,
      userId: me,
      username: socket.data.username,
      avatar: socket.data.avatar,
    };

    existing.forEach((p) => {
      io.to(p.socketId).emit("userJoinedGroupCall", {
        groupId,
        userId: me,
        username: socket.data.username,
        avatar: socket.data.avatar,
      });
    });
  });

  on("groupCallOffer", async ({ to, offer, groupId }) => {
    if (!isId(to) || !isId(groupId) || !isSignalPayload(offer)) return;
    const members = await getFreshGroupMemberIds(groupId);
    if (!members.includes(me) || !members.includes(to)) {
      removeUserFromGroupCalls(groupId, me);
      return;
    }
    const room = groupCallRooms[groupId];
    if (!room || !room[me] || !room[to]) return;
    io.to(room[to].socketId).emit("incomingGroupCallOffer", {
      from: me,
      offer,
      groupId,
      fromUsername: socket.data.username,
      fromAvatar: socket.data.avatar,
    });
  });

  on("groupCallAnswer", ({ to, answer }) => {
    if (!isId(to) || !isSignalPayload(answer)) return;
    const groupId = findSharedCallRoom(me, to);
    if (!groupId) return;
    io.to(groupCallRooms[groupId][to].socketId).emit("groupCallAnswerReceived", { from: me, answer });
  });

  on("groupIceCandidate", ({ to, candidate }) => {
    if (!isId(to) || !isSignalPayload(candidate)) return;
    const groupId = findSharedCallRoom(me, to);
    if (!groupId) return;
    io.to(groupCallRooms[groupId][to].socketId).emit("groupIceCandidate", { from: me, candidate });
  });

  on("groupCameraToggled", ({ groupId, isCameraOff }) => {
    if (!isId(groupId)) return;
    const room = groupCallRooms[groupId];
    if (!room || !room[me]) return;
    Object.values(room)
      .filter((p) => p.userId !== me)
      .forEach((p) => {
        io.to(p.socketId).emit("groupCameraToggled", {
          groupId,
          userId: me,
          isCameraOff: Boolean(isCameraOff),
        });
      });
  });

  // Retire l'utilisateur de la salle d'appel et prévient les autres participants
  const leaveCallRoom = (groupId) => {
    const room = groupCallRooms[groupId];
    if (!room || !room[me] || room[me].socketId !== socket.id) return;
    delete room[me];
    Object.values(room).forEach((p) => {
      io.to(p.socketId).emit("userLeftGroupCall", { groupId, userId: me });
    });
    if (Object.keys(room).length === 0) delete groupCallRooms[groupId];
  };

  on("leaveGroupCall", ({ groupId }) => {
    if (!isId(groupId)) return;
    leaveCallRoom(groupId);
  });

  // --- Déconnexion ---

  socket.on("disconnect", () => {
    try {
      Object.keys(groupCallRooms).forEach(leaveCallRoom);

      const sockets = userSockets.get(me);
      if (sockets) {
        sockets.delete(socket.id);
        if (sockets.size === 0) {
          userSockets.delete(me);

          // Dernier appareil déconnecté : on termine ses appels privés en cours
          callPeers.get(me)?.forEach((expires, peerId) => {
            if (expires > Date.now()) io.to(userRoom(peerId)).emit("callEnded");
            callPeers.get(peerId)?.delete(me);
          });
          callPeers.delete(me);
        }
      }
      broadcastOnlineUsers();
    } catch (err) {
      logger.warn({ err }, "Erreur lors de la déconnexion d'un socket");
    }
  });
});

module.exports = {
  app,
  server,
  io,
  getReceiverSocketId,
  getOnlineUserIds,
  getVisibleOnlineUserIds,
  broadcastOnlineUsers,
  invalidateGroupCache,
  removeUserFromGroupCalls,
};
