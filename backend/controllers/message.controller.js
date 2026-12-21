// message.controller.js

// Importation des bibliothèques nécessaires
const cloudinary = require("cloudinary").v2;
const ogs = require("open-graph-scraper");
const path = require("path");

// Importation des modèles
const Message = require("../models/message.model");
const User = require("../models/user.model");
const Group = require("../models/group.model");
const ScheduledMessage = require("../models/scheduledMessage.model");
const { isUserInDoNotDisturb } = require("../doNotDisturb.util");
const logger = require("../logger");

// Récupère l'historique des messages entre l'utilisateur connecté et un autre utilisateur
const { getReceiverSocketId, io } = require("../socket");
const { fetchHtmlSafely } = require("../utils/safeUrl");
const { cleanMimeType, VIDEO_TYPES } = require("../middlewares/multer.middleware");
const { sendPushToUser, sendExpoPushToUser } = require("../push.service");

// Nombre de messages chargés par page (premier chargement, puis à chaque remontée dans l'historique)
const MESSAGES_PER_PAGE = 30;

// Nombre maximal de résultats renvoyés par une recherche dans l'historique
const SEARCH_RESULTS_LIMIT = 200;

// Échappe les caractères spéciaux d'une chaîne pour l'utiliser sans risque
// dans une expression régulière (évite qu'un utilisateur casse la recherche
// ou fasse une injection avec des caractères comme . * + ? etc.)
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const emitToMessageParticipants = async (message, event, payload) => {
  let participantIds;
  if (message.group) {
    const group = await Group.findById(message.group).select("members");
    participantIds = group?.members || [];
  } else {
    participantIds = [message.sender, message.receiver].filter(Boolean);
  }

  for (const participantId of new Set(participantIds.map((id) => id.toString()))) {
    const socketId = getReceiverSocketId(participantId);
    if (socketId) io.to(socketId).emit(event, payload);
  }
};

// Construit le filtre de base d'une conversation (groupe ou privée), en tenant
// compte des règles de visibilité des messages en attente d'approbation.
// Factorisé pour être réutilisé à la fois par getMessages et searchMessages.
const buildBaseFilter = async (id, isGroup, myId) => {
  if (isGroup === "true") {
    const group = await Group.findById(id).select("members");
    const isMember = group?.members.some(
      (m) => m.toString() === myId.toString(),
    );

    if (isMember) {
      return { group: id, pendingApproval: { $ne: true } };
    }
    return { group: id, sender: myId, pendingApproval: true };
  }

  return {
    $or: [
      { sender: myId, receiver: id },
      { sender: id, receiver: myId },
    ],
  };
};

// Récupère les messages d'une conversation, avec pagination :
// - sans le paramètre "before" : renvoie les MESSAGES_PER_PAGE derniers messages (les plus récents)
// - avec "before" (date ISO) : renvoie les MESSAGES_PER_PAGE messages juste avant cette date
// Dans les deux cas, la réponse est triée du plus ancien au plus récent, et indique
// si d'autres messages plus anciens existent encore ("hasMore").
//
// Cas particulier des groupes découvrables : si l'utilisateur n'est pas encore membre
// du groupe, il ne voit QUE ses propres messages en attente d'approbation (son message
// de "candidature"), jamais les vrais messages échangés entre les membres. À l'inverse,
// les membres ne voient jamais les messages encore en attente d'approbation des autres.
exports.getMessages = async (req, res) => {
  try {
    const { id } = req.params;
    const { isGroup, before } = req.query;
    const myId = req.user._id;

    if (before && Number.isNaN(new Date(before).getTime())) {
      return res.status(400).json({ message: "Date invalide." });
    }

    const baseFilter = await buildBaseFilter(id, isGroup, myId);

    // Si "before" est fourni, on ne prend que les messages plus anciens que cette date
    const filter = before
      ? { ...baseFilter, createdAt: { $lt: new Date(before) } }
      : baseFilter;

    // On récupère les messages les plus récents correspondant au filtre, triés du
    // plus récent au plus ancien, limités à une page, puis on les remet dans l'ordre
    // chronologique normal (du plus ancien au plus récent) pour l'affichage
    const messagesDesc = await Message.find(filter)
      .sort({ createdAt: -1 })
      .limit(MESSAGES_PER_PAGE)
      .populate("replyTo", "text image audio attachment linkPreview");

    const messages = messagesDesc.reverse();

    // S'il y a exactement autant de messages que la taille d'une page, il en reste
    // probablement encore d'autres plus anciens à charger
    const hasMore = messagesDesc.length === MESSAGES_PER_PAGE;

    res.status(200).json({ messages, hasMore });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la récupération des messages");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Permet de "sauter" directement à une date précise dans l'historique,
// sans avoir à faire défiler des centaines de messages : renvoie une
// fenêtre de messages centrée sur cette date (une moitié juste avant,
// une moitié juste après), avec de quoi savoir s'il reste encore des
// messages plus anciens ou plus récents autour de cette fenêtre
exports.getMessagesAroundDate = async (req, res) => {
  try {
    const { id } = req.params;
    const { isGroup, date } = req.query;
    const myId = req.user._id;

    if (!date) {
      return res.status(400).json({ message: "Date manquante." });
    }

    const targetDate = new Date(date);
    if (Number.isNaN(targetDate.getTime())) {
      return res.status(400).json({ message: "Date invalide." });
    }

    const baseFilter = await buildBaseFilter(id, isGroup, myId);
    const half = Math.floor(MESSAGES_PER_PAGE / 2);

    const [beforeDesc, afterAsc] = await Promise.all([
      Message.find({ ...baseFilter, createdAt: { $lt: targetDate } })
        .sort({ createdAt: -1 })
        .limit(half)
        .populate("replyTo", "text image audio attachment linkPreview"),
      Message.find({ ...baseFilter, createdAt: { $gte: targetDate } })
        .sort({ createdAt: 1 })
        .limit(half)
        .populate("replyTo", "text image audio attachment linkPreview"),
    ]);

    const messages = [...beforeDesc.reverse(), ...afterAsc];

    res.status(200).json({
      messages,
      hasMoreBefore: beforeDesc.length === half,
      hasMoreAfter: afterAsc.length === half,
      // Index, dans le tableau "messages", du premier message à partir de
      // la date demandée — c'est celui-là qu'il faut mettre en évidence
      // côté frontend, pas le tout premier message de la fenêtre (qui est
      // le plus ancien de la moitié "avant", donc potentiellement la veille
      // ou plus tôt encore)
      targetIndex: beforeDesc.length,
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du saut à une date précise");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Recherche un mot ou une expression dans tout l'historique d'une conversation
// (pas seulement les messages déjà chargés côté client). Respecte les mêmes
// règles de visibilité que getMessages (groupe/privé, messages en attente).
// Renvoie les messages correspondants triés du plus ancien au plus récent,
// pour permettre une navigation "résultat précédent / suivant" côté frontend.
exports.searchMessages = async (req, res) => {
  try {
    const { id } = req.params;
    const { isGroup, q } = req.query;
    const myId = req.user._id;

    if (!q || !q.trim()) {
      return res.status(200).json({ results: [] });
    }

    const baseFilter = await buildBaseFilter(id, isGroup, myId);

    const filter = {
      ...baseFilter,
      text: { $regex: escapeRegex(q.trim()), $options: "i" },
    };

    const results = await Message.find(filter)
      .sort({ createdAt: 1 })
      .limit(SEARCH_RESULTS_LIMIT)
      .select("_id text sender createdAt");

    res.status(200).json({ results });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la recherche dans les messages");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Recherche un mot dans TOUTES les conversations de l'utilisateur connecté
// d'un coup (contacts privés et groupes dont il est membre), contrairement
// à searchMessages ci-dessus qui se limite à une seule conversation
exports.searchAllConversations = async (req, res) => {
  try {
    const { q, type } = req.query;
    const myId = req.user._id;

    // Sans mot-clé, on n'accepte de continuer que si un filtre par type de
    // contenu est demandé (ex: "toutes mes photos"), sinon rien à chercher
    const hasQuery = q && q.trim();
    if (!hasQuery && !type) {
      return res.status(200).json({ results: [] });
    }

    const myGroups = await Group.find({ members: myId }).select("_id");
    const groupIds = myGroups.map((g) => g._id);

    const filter = {
      $or: [
        { sender: myId, receiver: { $ne: null } },
        { receiver: myId },
        { group: { $in: groupIds }, pendingApproval: { $ne: true } },
      ],
    };

    if (hasQuery) {
      filter.text = { $regex: escapeRegex(q.trim()), $options: "i" };
    }

    // Filtre par type de contenu : ne garde que les messages ayant le
    // champ correspondant renseigné (image, audio, ou un lien détecté)
    if (type === "images") {
      // $exists en plus de $ne : d'anciens messages créés avant l'ajout de
      // ce champ ne l'ont pas du tout en base, et Mongo considère "champ
      // absent" comme différent de "", donc ils passeraient sinon le filtre
      // par erreur
      filter.image = { $exists: true, $nin: ["", null] };
    } else if (type === "audios") {
      filter.audio = { $exists: true, $nin: ["", null] };
    } else if (type === "links") {
      filter.linkPreview = { $exists: true, $ne: null };
    }

    const results = await Message.find(filter)
      .sort({ createdAt: -1 })
      .limit(SEARCH_RESULTS_LIMIT)
      .select("_id text image audio linkPreview sender receiver group createdAt")
      .populate("sender", "username avatar")
      .populate("receiver", "username avatar")
      .populate("group", "name");

    res.status(200).json({ results });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la recherche globale dans les messages");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Fonction pour uploader une image sur Cloudinary avec des tentatives de retry
const uploadWithRetry = async (base64Image, retries = 2) => {
  for (let i = 0; i <= retries; i++) {
    try {
      return await cloudinary.uploader.upload(base64Image, {
        folder: "chat-app",
        timeout: 60000,
      });
    } catch (error) {
      if (i === retries) throw error;
      logger.warn({ attempt: i + 1, err: error }, "Échec d'upload Cloudinary, nouvelle tentative");
    }
  }
};

// Cherche la première URL présente dans un texte, ou null s'il n'y en a pas
const extractFirstUrl = (text) => {
  if (!text) return null;
  const match = text.match(/(https?:\/\/[^\s]+)/i);
  return match ? match[0] : null;
};

// Récupère l'aperçu (titre, description, image) d'une URL, puis met à jour le message
// correspondant en base et diffuse la mise à jour en temps réel. Cette fonction est
// volontairement asynchrone et non bloquante : le message est déjà envoyé et affiché
// avant que l'aperçu ne soit disponible, pour ne pas ralentir l'envoi.
// open-graph-scraper renvoie parfois "ogImage" (et "twitterImage") comme un
// tableau d'images, parfois comme un objet unique selon les pages/versions —
// cette fonction gère les deux cas plutôt que de supposer un tableau
const extractImageUrl = (ogImageField) => {
  if (!ogImageField) return "";
  if (Array.isArray(ogImageField)) return ogImageField[0]?.url || "";
  return ogImageField.url || "";
};

// Fait la requête réelle vers l'URL et en extrait titre/description/image,
// sans toucher à aucun message — réutilisée à la fois pour l'aperçu envoyé
// automatiquement après l'envoi d'un message (fetchAndAttachLinkPreview
// ci-dessous), et pour l'aperçu affiché en direct pendant la frappe, avant
// même d'envoyer (voir exports.getLinkPreview plus bas)
const scrapeLinkPreview = async (url) => {
  // La page est téléchargée par utils/safeUrl.js, qui refuse les adresses
  // internes (SSRF), limite les redirections, le délai et la taille ; on ne
  // donne ensuite à open-graph-scraper que le HTML déjà récupéré
  const { html } = await fetchHtmlSafely(url);
  const { result } = await ogs({ html });

  const linkPreview = {
    url,
    title: result.ogTitle || result.twitterTitle || "",
    description: result.ogDescription || result.twitterDescription || "",
    image: extractImageUrl(result.ogImage) || extractImageUrl(result.twitterImage),
  };

  if (!linkPreview.title && !linkPreview.description && !linkPreview.image) {
    return null;
  }
  return linkPreview;
};

const fetchAndAttachLinkPreview = async (message, url) => {
  try {
    const linkPreview = await scrapeLinkPreview(url);
    if (!linkPreview) return;

    message.linkPreview = linkPreview;
    await message.save();

    // On réutilise l'événement "messageEdited" existant côté frontend, qui
    // remplace déjà un message par son _id dans la liste affichée
    await emitToMessageParticipants(message, "messageEdited", message);
  } catch (error) {
    // Un lien qui échoue (page indisponible, timeout...) n'est pas grave :
    // le message reste affiché normalement, juste sans aperçu
    logger.info({ url }, "Aperçu de lien indisponible");
  }
};

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;
const isObjectId = (value) => typeof value === "string" && OBJECT_ID_RE.test(value);

const MAX_TEXT_LENGTH = 5000;

// Vrai si le message cité appartient bien à la conversation en cours (sinon on
// pourrait citer, et donc lire, un message d'une conversation privée d'autrui)
const isReplyInSameConversation = async (replyToId, { groupId, senderId, receiverId }) => {
  const quoted = await Message.findById(replyToId).select("sender receiver group");
  if (!quoted) return false;
  if (groupId) return quoted.group?.toString() === groupId.toString();
  const a = senderId.toString();
  const b = receiverId.toString();
  const s = quoted.sender.toString();
  const r = quoted.receiver?.toString();
  return !quoted.group && ((s === a && r === b) || (s === b && r === a));
};

// Autorise le transfert à partir du message source lui-même, jamais à partir
// d'une URL fournie librement par le client. Cela évite les faux refus liés
// à une recherche d'URL exacte et empêche de faire passer une URL arbitraire.
const findAuthorizedForward = async (sourceMessageId, field, userId) => {
  if (!isObjectId(String(sourceMessageId || ""))) return null;

  const source = await Message.findById(sourceMessageId).select(
    "sender receiver group pendingApproval image audio attachment expiresAt",
  );
  if (!source || source.pendingApproval || source.expiresAt && source.expiresAt <= new Date()) {
    return null;
  }

  const mediaValue = field === "attachment" ? source.attachment : source[field];
  const mediaUrl = field === "attachment" ? mediaValue?.url : mediaValue;
  if (typeof mediaUrl !== "string" || !mediaUrl.trim()) return null;

  if (source.group) {
    const group = await Group.findById(source.group).select("members blockedMembers");
    const isMember = group?.members.some((id) => id.toString() === userId.toString());
    const isBlocked = group?.blockedMembers?.some((id) => id.toString() === userId.toString());
    if (!isMember || isBlocked) return null;
  } else {
    const isParticipant = [source.sender, source.receiver].some(
      (id) => id && id.toString() === userId.toString(),
    );
    if (!isParticipant) return null;

    // Si l'utilisateur est le destinataire d'un message privé, l'expéditeur
    // original ne doit pas l'avoir bloqué depuis l'envoi du message.
    const originalSender = await User.findById(source.sender).select("blockedUsers");
    if (originalSender?.blockedUsers?.some((id) => id.toString() === userId.toString())) {
      return null;
    }
  }

  return field === "attachment" ? {
    url: mediaValue.url,
    name: mediaValue.name,
    mimeType: mediaValue.mimeType,
    size: mediaValue.size,
    kind: mediaValue.kind,
    resourceType: mediaValue.resourceType,
  } : mediaUrl;
};

// Envoie un nouveau message
exports.sendMessage = async (req, res) => {
  let uploadedMedia = null;
  const uploadedMediaList = [];
  try {
    const { text, replyTo, groupId, forwardedImageMessageId, forwardedAudioMessageId, forwardedAttachmentMessageId } = req.body;
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    if (text !== undefined && (typeof text !== "string" || text.length > MAX_TEXT_LENGTH)) {
      return res.status(400).json({ message: `Message trop long (${MAX_TEXT_LENGTH} caractères maximum).` });
    }
    if (groupId !== undefined && groupId !== null && !isObjectId(String(groupId))) {
      return res.status(400).json({ message: "Groupe invalide." });
    }
    if (replyTo && !isObjectId(String(replyTo))) {
      return res.status(400).json({ message: "Message cité invalide." });
    }

    // Pour une conversation privée (pas un groupe), on vérifie qu'aucune des deux
    // personnes n'a bloqué l'autre avant d'autoriser l'envoi. On récupère aussi
    // ses préférences de notification (mutedConversations), réutilisées plus
    // bas au moment d'envoyer (ou non) la notification push.
    let receiverMutedConversations = [];
    let receiverDoc = null;
    if (!groupId) {
      const [sender, receiver] = await Promise.all([
        User.findById(senderId).select("blockedUsers"),
        User.findById(receiverId).select("blockedUsers mutedConversations doNotDisturb"),
      ]);
      if (!receiver) {
        return res.status(404).json({ message: "Utilisateur introuvable." });
      }
      receiverMutedConversations = receiver.mutedConversations || [];
      receiverDoc = receiver;

      const senderBlockedReceiver = sender?.blockedUsers.some(
        (u) => u.toString() === receiverId,
      );
      const receiverBlockedSender = receiver?.blockedUsers.some(
        (u) => u.toString() === senderId.toString(),
      );

      if (senderBlockedReceiver || receiverBlockedSender) {
        return res.status(403).json({
          message: "Impossible d'envoyer ce message : utilisateur bloqué.",
        });
      }
    }

    // Détermine si l'expéditeur est déjà membre du groupe visé (le cas échéant),
    // et si son message doit être mis en attente d'approbation
    let isPendingApproval = false;
    let group = null;

    if (groupId) {
      group = await Group.findById(groupId);
      if (!group) {
        return res.status(404).json({ message: "Groupe introuvable." });
      }

      const isMember = group.members.some(
        (m) => m.toString() === senderId.toString(),
      );

      if (group.blockedMembers?.some((u) => u.toString() === senderId.toString())) {
        return res.status(403).json({ message: "Tu as été bloqué dans ce groupe et ne peux pas y écrire." });
      }

      if (!isMember) {
        // Seuls les groupes découvrables acceptent un message de "candidature"
        // de la part d'un non-membre
        if (!group.isDiscoverable) {
          return res.status(403).json({
            message: "Tu dois être membre de ce groupe pour y écrire.",
          });
        }
        isPendingApproval = true;
      } else {
        // Un membre déjà bloqué dans le groupe ne peut pas écrire
        const isBlockedInGroup = group.blockedMembers?.some(
          (u) => u.toString() === senderId.toString(),
        );
        if (isBlockedInGroup) {
          return res.status(403).json({
            message: "Tu as été bloqué dans ce groupe et ne peux pas y écrire.",
          });
        }
      }
    }

    // Le message cité doit appartenir à la même conversation
    if (replyTo) {
      const sameConversation = await isReplyInSameConversation(replyTo, {
        groupId,
        senderId,
        receiverId,
      });
      if (!sameConversation) {
        return res.status(400).json({ message: "Message cité invalide." });
      }
    }

    let imageUrl = "";
    let audioUrl = "";
    let attachmentData = null;
    const uploadedFile = req.documentFile || null;

    if (req.file) {
      const fileType = cleanMimeType(req.file.mimetype);
      const base64File = `data:${fileType};base64,${req.file.buffer.toString("base64")}`;

      if (fileType.startsWith("audio/")) {
        const uploadResponse = await cloudinary.uploader.upload(base64File, {
          folder: "chat-app",
          resource_type: "video",
          timeout: 60000,
        });
        uploadedMedia = { publicId: uploadResponse.public_id, resourceType: "video" };
        uploadedMediaList.push(uploadedMedia);
        audioUrl = uploadResponse.secure_url;
      } else {
        const uploadResponse = await uploadWithRetry(base64File);
        uploadedMedia = { publicId: uploadResponse.public_id, resourceType: "image" };
        uploadedMediaList.push(uploadedMedia);
        imageUrl = uploadResponse.secure_url;
      }
    }

    if (uploadedFile) {
      const mimeType = cleanMimeType(uploadedFile.mimetype);
      const isVideo = VIDEO_TYPES.has(mimeType);
      const resourceType = isVideo ? "video" : "raw";
      const safeName = path.basename(String(uploadedFile.originalname || "piece-jointe"))
        .replace(/[\r\n\u0000-\u001f\u007f]/g, "_").slice(0, 180) || "piece-jointe";
      const base64File = `data:${mimeType};base64,${uploadedFile.buffer.toString("base64")}`;
      const uploadResponse = await cloudinary.uploader.upload(base64File, {
        folder: "chat-app/attachments",
        resource_type: resourceType,
        use_filename: true,
        unique_filename: true,
        filename_override: safeName,
        timeout: 120000,
      });
      uploadedMedia = { publicId: uploadResponse.public_id, resourceType };
      uploadedMediaList.push(uploadedMedia);
      attachmentData = {
        url: uploadResponse.secure_url,
        name: safeName,
        mimeType,
        size: uploadedFile.size,
        kind: isVideo ? "video" : "document",
        resourceType,
      };
    }

    if (!req.file) {
      // Transfert d'un message existant : l'image/l'audio est déjà hébergé
      // sur Cloudinary, pas besoin de re-télécharger le fichier, on réutilise
      // directement son URL (limité aux URLs de notre propre compte
      // Cloudinary, pour ne pas transformer ce champ en lien arbitraire)
      if (forwardedImageMessageId) {
        imageUrl = await findAuthorizedForward(forwardedImageMessageId, "image", senderId);
        if (!imageUrl) return res.status(403).json({ message: "Tu n'es pas autorisé à transférer cette image." });
      }
      if (forwardedAudioMessageId) {
        audioUrl = await findAuthorizedForward(forwardedAudioMessageId, "audio", senderId);
        if (!audioUrl) return res.status(403).json({ message: "Tu n'es pas autorisé à transférer cet audio." });
      }
      if (forwardedAttachmentMessageId) {
        attachmentData = await findAuthorizedForward(forwardedAttachmentMessageId, "attachment", senderId);
        if (!attachmentData) return res.status(403).json({ message: "Tu n'es pas autorisé à transférer cette pièce jointe." });
      }
    }

    if (!text?.trim() && !imageUrl && !audioUrl && !attachmentData) {
      return res.status(400).json({ message: "Un message doit contenir du texte ou une pièce jointe valide." });
    }

    // Messages éphémères : si l'expéditeur a activé un minuteur pour cette
    // conversation précise (contact ou groupe), calcule la date
    // d'expiration à appliquer à CE message
    const conversationKeyForTimer = groupId || receiverId;
    const timerSeconds = req.user.disappearingTimers?.get(conversationKeyForTimer);
    const expiresAt = timerSeconds > 0 ? new Date(Date.now() + timerSeconds * 1000) : null;

    const newMessage = await Message.create({
      sender: senderId,
      receiver: groupId ? null : receiverId,
      group: groupId || null,
      text,
      image: imageUrl,
      audio: audioUrl,
      attachment: attachmentData,
      replyTo: replyTo || null,
      pendingApproval: isPendingApproval,
      expiresAt,
    });

    await newMessage.populate("replyTo", "text image audio attachment linkPreview");

    if (groupId) {
      if (isPendingApproval) {
        // Le message est masqué aux membres tant qu'il n'est pas approuvé :
        // on ne le diffuse à personne d'autre qu'à l'expéditeur lui-même.
        // On enregistre aussi automatiquement une demande d'adhésion si ce
        // n'est pas déjà fait, pour que le créateur voie qu'il doit statuer.
        const alreadyRequested = group.joinRequests.some(
          (u) => u.toString() === senderId.toString(),
        );
        if (!alreadyRequested) {
          group.joinRequests.push(senderId);
          await group.save();
        }

        const creatorSocketId = getReceiverSocketId(group.createdBy.toString());
        if (creatorSocketId) {
          io.to(creatorSocketId).emit("joinRequestReceived", {
            groupId: group._id,
            groupName: group.name,
          });
        }
      } else {
        // Préférences de notification de tous les membres, récupérées en une
        // seule requête, pour savoir qui a coupé les notifications de ce groupe
        // (ou qui est actuellement en mode "ne pas déranger")
        const memberDocs = await User.find({
          _id: { $in: group.members },
        }).select("mutedConversations doNotDisturb");
        const mutedByMemberId = new Map(
          memberDocs.map((u) => [u._id.toString(), u.mutedConversations || []]),
        );
        const memberDocById = new Map(
          memberDocs.map((u) => [u._id.toString(), u]),
        );

        group.members.forEach((memberId) => {
          if (memberId.toString() === senderId.toString()) return;
          const memberIdStr = memberId.toString();
          const memberSocketId = getReceiverSocketId(memberIdStr);
          if (memberSocketId) {
            io.to(memberSocketId).emit("newMessage", newMessage);
          }

          // Notification push, en plus du socket : arrive même si l'app
          // n'est pas ouverte (onglet fermé, application en arrière-plan).
          // Sautée si ce membre a coupé les notifications de ce groupe, ou
          // s'il est actuellement en mode "ne pas déranger"
          const isMutedByMember = (mutedByMemberId.get(memberIdStr) || []).includes(
            group._id.toString(),
          );
          const isInDoNotDisturb = isUserInDoNotDisturb(memberDocById.get(memberIdStr));
          if (!isMutedByMember && !isInDoNotDisturb) {
            sendPushToUser(memberId, {
              title: group.name,
              body: `${req.user.username} : ${text?.trim() || "📎 Pièce jointe"}`,
              icon: "/icon-192.png",
            });
            sendExpoPushToUser(memberId, {
              title: "PladiChat",
              body: "Nouveau message.",
              data: {
                conversationId: group._id.toString(),
                isGroup: true,
                conversationTitle: group.name,
              },
            });
          }
        });
      }
    } else {
      const receiverSocketId = getReceiverSocketId(receiverId);
      if (receiverSocketId) {
        io.to(receiverSocketId).emit("newMessage", newMessage);
      }

      // Notification push pour le destinataire, en plus du socket — sautée
      // s'il a coupé les notifications de cette conversation, ou s'il est
      // actuellement en mode "ne pas déranger"
      const isMutedByReceiver = receiverMutedConversations.includes(senderId.toString());
      if (!isMutedByReceiver && !isUserInDoNotDisturb(receiverDoc)) {
        sendPushToUser(receiverId, {
          title: req.user.username,
          body: text?.trim() || "📎 Pièce jointe",
          icon: "/icon-192.png",
        });
        sendExpoPushToUser(receiverId, {
          title: "PladiChat",
          body: "Nouveau message.",
          data: {
            conversationId: senderId.toString(),
            isGroup: false,
            conversationTitle: req.user.username,
          },
        });
      }
    }

    // Synchronise aussi les autres appareils de l'expéditeur. L'appareil qui
    // vient d'envoyer le message reçoit déjà la réponse HTTP ; son contrôle
    // anti-doublon empêchera donc de l'ajouter une deuxième fois.
    const senderSocketRoom = getReceiverSocketId(senderId.toString());
    if (senderSocketRoom) {
      io.to(senderSocketRoom).emit("newMessage", newMessage);
    }

    uploadedMedia = null; // Le média est maintenant référencé par un message enregistré.
    uploadedMediaList.length = 0;
    res.status(201).json(newMessage);

    // Si le texte contient un lien, on récupère son aperçu en arrière-plan,
    // sans faire attendre la réponse déjà envoyée ci-dessus
    const detectedUrl = extractFirstUrl(text);
    if (detectedUrl) {
      fetchAndAttachLinkPreview(newMessage, detectedUrl);
    }
  } catch (error) {
    for (const media of uploadedMediaList) {
      if (!media?.publicId) continue;
      try {
        await cloudinary.uploader.destroy(media.publicId, { resource_type: media.resourceType });
      } catch (cleanupError) {
        logger.warn({ err: cleanupError }, "Nettoyage du média non enregistré impossible");
      }
    }
    logger.error({ err: error }, "Erreur lors de l'envoi d'un message");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Téléchargement protégé d'une pièce jointe avec conservation du nom et de l'extension d'origine.
exports.downloadAttachment = async (req, res) => {
  try {
    const message = await Message.findById(req.params.id).select("sender receiver group attachment pendingApproval");
    if (!message?.attachment?.url) return res.status(404).json({ message: "Pièce jointe introuvable." });
    const userId = req.user._id.toString();
    let authorized = message.sender.toString() === userId || (message.receiver && message.receiver.toString() === userId);
    if (message.group) {
      const group = await Group.findById(message.group).select("members");
      authorized = authorized || Boolean(group?.members.some((member) => member.toString() === userId));
      if (message.pendingApproval && message.sender.toString() !== userId) authorized = false;
    }
    if (!authorized) return res.status(403).json({ message: "Tu n'es pas autorisé à télécharger cette pièce jointe." });

    const upstream = await fetch(message.attachment.url);
    if (!upstream.ok) throw new Error(`Cloudinary download failed (${upstream.status})`);
    const bytes = Buffer.from(await upstream.arrayBuffer());
    const filename = String(message.attachment.name || "piece-jointe")
      .replace(/[\r\n\u0000-\u001f\u007f]/g, "_").replace(/[\\/]/g, "_").slice(0, 180);
    const encoded = encodeURIComponent(filename).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    const fallbackName = filename.replace(/[^\x20-\x7E]|["\\;]/g, "_");
    res.setHeader("Content-Type", message.attachment.mimeType || "application/octet-stream");
    res.setHeader("Content-Length", bytes.length);
    res.setHeader("Content-Disposition", `attachment; filename="${fallbackName}"; filename*=UTF-8''${encoded}`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).send(bytes);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du téléchargement d'une pièce jointe");
    return res.status(502).json({ message: "Impossible de télécharger ce fichier pour le moment." });
  }
};

// Téléchargement protégé d'une photo envoyée dans le champ historique msg.image.
exports.downloadMessageImage = async (req, res) => {
  try {
    const message = await Message.findById(req.params.id).select("sender receiver group image pendingApproval");
    if (!message?.image) return res.status(404).json({ message: "Photo introuvable." });

    const userId = req.user._id.toString();
    let authorized = message.sender.toString() === userId || (message.receiver && message.receiver.toString() === userId);
    if (message.group) {
      const group = await Group.findById(message.group).select("members");
      authorized = authorized || Boolean(group?.members.some((member) => member.toString() === userId));
      if (message.pendingApproval && message.sender.toString() !== userId) authorized = false;
    }
    if (!authorized) return res.status(403).json({ message: "Tu n'es pas autorisé à télécharger cette photo." });

    const upstream = await fetch(message.image);
    if (!upstream.ok) throw new Error(`Cloudinary image download failed (${upstream.status})`);
    const bytes = Buffer.from(await upstream.arrayBuffer());
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    const extension = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : contentType.includes("gif") ? "gif" : "jpg";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", bytes.length);
    res.setHeader("Content-Disposition", `attachment; filename="pladichat-photo-${message._id}.${extension}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    return res.status(200).send(bytes);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du téléchargement d'une photo de message");
    return res.status(502).json({ message: "Impossible de télécharger cette photo pour le moment." });
  }
};

// Marque les messages comme lus
exports.markMessagesAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const { isGroup } = req.query;
    const myId = req.user._id;

    if (isGroup === "true") {
      // Seul un membre du groupe peut marquer ses messages comme lus
      const groupToRead = await Group.findById(id).select("members");
      if (!groupToRead || !groupToRead.members.some((m) => m.toString() === myId.toString())) {
        return res.status(403).json({ message: "Action non autorisée." });
      }

      await Message.updateMany(
        {
          group: id,
          sender: { $ne: myId },
          readBy: { $ne: myId },
          pendingApproval: { $ne: true },
        },
        { $addToSet: { readBy: myId }, status: "read", readAt: new Date() },
      );

      const group = await Group.findById(id);
      group.members.forEach((memberId) => {
        if (memberId.toString() === myId.toString()) return;
        const memberSocketId = getReceiverSocketId(memberId.toString());
        if (memberSocketId) {
          io.to(memberSocketId).emit("messagesRead", {
            readBy: myId,
            groupId: id,
          });
        }
      });
    } else {
      await Message.updateMany(
        { sender: id, receiver: myId, status: { $ne: "read" } },
        { status: "read", readAt: new Date() },
      );

      const senderSocketId = getReceiverSocketId(id);
      if (senderSocketId) {
        io.to(senderSocketId).emit("messagesRead", { readBy: myId });
      }
    }

    res.status(200).json({ message: "Messages marqués comme lus." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du marquage des messages comme lus");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Supprime un message
exports.deleteMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const message = await Message.findById(id);

    if (!message) {
      return res.status(404).json({ message: "Message introuvable." });
    }
    if (message.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Action non autorisée." });
    }
    if (message.group) {
      const group = await Group.findById(message.group).select("members");
      if (!group || !group.members.some((m) => m.toString() === req.user._id.toString())) {
        return res.status(403).json({ message: "Tu n'es plus membre de ce groupe." });
      }
    }

    await message.deleteOne();

    await emitToMessageParticipants(message, "messageDeleted", { messageId: id });

    res.status(200).json({ message: "Message supprimé." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la suppression d'un message");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Vide entièrement une conversation (tous les messages, de tous les
// participants, pas seulement les siens) : contrairement à deleteMessage
// ci-dessus, réservé à ses propres messages. L'autorisation repose sur
// buildBaseFilter, qui ne renvoie que les messages où l'utilisateur est
// lui-même participant (conversation privée) ou membre (groupe) — personne
// ne peut donc vider une conversation à laquelle il n'appartient pas.
exports.deleteConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const { isGroup } = req.query;
    const myId = req.user._id;

    // Vider un groupe efface l'historique de TOUS ses membres : réservé au
    // créateur et aux administrateurs (n'importe quel membre pouvait le faire)
    if (isGroup === "true") {
      const groupToClear = await Group.findById(id).select("createdBy admins members");
      const isMember = groupToClear?.members?.some((m) => m.toString() === myId.toString());
      const isOwner = groupToClear?.createdBy?.toString() === myId.toString();
      const isAdmin = groupToClear?.admins?.some((a) => a.toString() === myId.toString());
      if (!groupToClear || !isMember || (!isOwner && !isAdmin)) {
        return res.status(403).json({ message: "Seul un administrateur peut vider ce groupe." });
      }
    }

    const baseFilter = await buildBaseFilter(id, isGroup, myId);
    const result = await Message.deleteMany(baseFilter);

    // Prévient l'autre côté (ou tous les membres du groupe) que la
    // conversation vient d'être vidée, pour qu'ils rafraîchissent leur écran
    if (isGroup === "true") {
      const group = await Group.findById(id).select("members");
      group?.members.forEach((memberId) => {
        const socketId = getReceiverSocketId(memberId.toString());
        if (socketId) {
          io.to(socketId).emit("conversationCleared", { groupId: id });
        }
      });
    } else {
      const socketId = getReceiverSocketId(id);
      if (socketId) {
        io.to(socketId).emit("conversationCleared", { senderId: myId.toString() });
      }
      // Synchronise également les autres appareils de la personne qui vide
      // la conversation (le payload identifie le contact ouvert côté client).
      const mySocketRoom = getReceiverSocketId(myId.toString());
      if (mySocketRoom) {
        io.to(mySocketRoom).emit("conversationCleared", { senderId: id });
      }
    }

    res.status(200).json({
      message: "Conversation vidée.",
      deletedCount: result.deletedCount,
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la suppression d'une conversation");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Modifie un message
exports.editMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { text } = req.body;

    if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({ message: "Texte invalide." });
    }

    const message = await Message.findById(id);

    if (!message) {
      return res.status(404).json({ message: "Message introuvable." });
    }
    if (message.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Action non autorisée." });
    }
    if (message.group) {
      const group = await Group.findById(message.group).select("members");
      if (!group || !group.members.some((m) => m.toString() === req.user._id.toString())) {
        return res.status(403).json({ message: "Tu n'es plus membre de ce groupe." });
      }
    }

    // Conserve l'ancienne version dans l'historique avant de l'écraser
    message.editHistory.push({ text: message.text, editedAt: new Date() });
    message.text = text;
    message.edited = true;
    await message.save();

    await emitToMessageParticipants(message, "messageEdited", message);

    res.status(200).json(message);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la modification d'un message");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Ajoute ou retire une réaction (emoji) sur un message
exports.reactToMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const { emoji } = req.body;
    const myId = req.user._id;

    if (typeof emoji !== "string" || !emoji || emoji.length > 16) {
      return res.status(400).json({ message: "Emoji invalide." });
    }

    const message = await Message.findById(id);
    if (!message) {
      return res.status(404).json({ message: "Message introuvable." });
    }
    if (message.group) {
      const group = await Group.findById(message.group).select("members");
      const isMember = group?.members.some(
        (memberId) => memberId.toString() === myId.toString(),
      );
      if (!isMember) {
        return res.status(403).json({ message: "Action non autorisée." });
      }
    } else if (
      message.sender.toString() !== myId.toString() &&
      message.receiver?.toString() !== myId.toString()
    ) {
      return res.status(403).json({ message: "Action non autorisée." });
    }

    const existingIndex = message.reactions.findIndex(
      (r) => r.user.toString() === myId.toString() && r.emoji === emoji,
    );

    if (existingIndex !== -1) {
      // Déjà réagi avec cet emoji : on retire la réaction
      message.reactions.splice(existingIndex, 1);
    } else {
      // Retire une éventuelle autre réaction de cet utilisateur, puis ajoute la nouvelle
      message.reactions = message.reactions.filter(
        (r) => r.user.toString() !== myId.toString(),
      );
      message.reactions.push({ emoji, user: myId });
    }

    await message.save();
    await message.populate("reactions.user", "username");

    const payload = {
      messageId: message._id,
      reactions: message.reactions,
      groupId: message.group || null,
    };

    await emitToMessageParticipants(message, "messageReaction", payload);

    res.status(200).json(message);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'ajout d'une réaction");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

exports.togglePinMessage = async (req, res) => {
  try {
    const message = await Message.findById(req.params.id);
    if (!message) {
      return res.status(404).json({ message: "Message introuvable." });
    }

    const myId = req.user._id;
    if (message.group) {
      const group = await Group.findById(message.group).select("members");
      const isMember = group?.members.some(
        (memberId) => memberId.toString() === myId.toString(),
      );
      if (!isMember) {
        return res.status(403).json({ message: "Action non autorisée." });
      }
    } else if (
      message.sender.toString() !== myId.toString() &&
      message.receiver?.toString() !== myId.toString()
    ) {
      return res.status(403).json({ message: "Action non autorisée." });
    }

    if (message.pinnedAt) {
      message.pinnedAt = null;
      message.pinnedBy = null;
    } else {
      message.pinnedAt = new Date();
      message.pinnedBy = myId;
    }

    await message.save();
    await message.populate("pinnedBy", "username");
    await emitToMessageParticipants(message, "messagePinned", message);

    res.status(200).json(message);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'épinglage d'un message");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Programme un message texte pour un envoi différé, à une date/heure future.
// Le message reste invisible (pas dans "Message", donc pas dans l'historique
// de la conversation) tant que le service de diffusion ne l'a pas converti
// en vrai message au moment voulu (voir scheduledMessages.service.js)
exports.scheduleMessage = async (req, res) => {
  try {
    const { text, groupId, scheduledFor } = req.body;
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ message: "Le message ne peut pas être vide." });
    }
    if (text.length > MAX_TEXT_LENGTH) {
      return res.status(400).json({ message: `Message trop long (${MAX_TEXT_LENGTH} caractères maximum).` });
    }
    if (groupId ? !isObjectId(String(groupId)) : !isObjectId(String(receiverId))) {
      return res.status(400).json({ message: "Destinataire invalide." });
    }
    if (!scheduledFor) {
      return res.status(400).json({ message: "Date d'envoi manquante." });
    }
    const scheduledDate = new Date(scheduledFor);
    if (Number.isNaN(scheduledDate.getTime()) || scheduledDate <= new Date()) {
      return res.status(400).json({ message: "La date doit être dans le futur." });
    }

    // Un an maximum à l'avance, et 50 messages programmés en attente au plus par
    // utilisateur (sinon la base se remplit sans limite)
    if (scheduledDate.getTime() - Date.now() > 365 * 24 * 60 * 60 * 1000) {
      return res.status(400).json({ message: "La date est trop lointaine (un an maximum)." });
    }
    if (groupId) {
      const group = await Group.findById(groupId).select("members blockedMembers");
      if (!group) return res.status(404).json({ message: "Groupe introuvable." });
      const isMember = group.members.some((m) => m.toString() === senderId.toString());
      const isBlocked = group.blockedMembers?.some((m) => m.toString() === senderId.toString());
      if (!isMember || isBlocked) {
        return res.status(403).json({ message: "Tu ne peux pas programmer un message dans ce groupe." });
      }
    } else {
      const [sender, receiver] = await Promise.all([
        User.findById(senderId).select("blockedUsers"),
        User.findById(receiverId).select("blockedUsers"),
      ]);
      if (!receiver) return res.status(404).json({ message: "Utilisateur introuvable." });
      const blocked = sender?.blockedUsers?.some((u) => u.toString() === receiverId) ||
        receiver.blockedUsers?.some((u) => u.toString() === senderId.toString());
      if (blocked) return res.status(403).json({ message: "Impossible de programmer ce message : utilisateur bloqué." });
    }

    const pendingCount = await ScheduledMessage.countDocuments({ sender: senderId });
    if (pendingCount >= 50) {
      return res.status(400).json({ message: "Trop de messages programmés en attente (50 maximum)." });
    }

    const scheduled = await ScheduledMessage.create({
      sender: senderId,
      receiver: groupId ? null : receiverId,
      group: groupId || null,
      text: text.trim(),
      scheduledFor: scheduledDate,
    });

    res.status(201).json(scheduled);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la programmation d'un message");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Liste tous les messages programmés en attente de l'utilisateur connecté,
// toutes conversations confondues, triés par date d'envoi la plus proche
exports.getScheduledMessages = async (req, res) => {
  try {
    const scheduled = await ScheduledMessage.find({ sender: req.user._id })
      .sort({ scheduledFor: 1 })
      .populate("receiver", "username avatar")
      .populate("group", "name");

    res.status(200).json({ scheduled });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la récupération des messages programmés");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Annule un message programmé avant son envoi (réservé à son propre expéditeur)
exports.cancelScheduledMessage = async (req, res) => {
  try {
    const { id } = req.params;
    const scheduled = await ScheduledMessage.findById(id);

    if (!scheduled) {
      return res.status(404).json({ message: "Message programmé introuvable." });
    }
    if (scheduled.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Action non autorisée." });
    }

    await scheduled.deleteOne();

    res.status(200).json({ message: "Message programmé annulé." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'annulation d'un message programmé");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Récupère l'aperçu (titre, description, image) d'une URL à la volée, sans
// l'attacher à aucun message — utilisé pour afficher l'aperçu en direct
// pendant que l'utilisateur tape, avant même d'avoir envoyé le message
exports.getLinkPreview = async (req, res) => {
  try {
    const { url } = req.query;
    if (!url) {
      return res.status(400).json({ message: "URL manquante." });
    }

    const linkPreview = await scrapeLinkPreview(url);
    res.status(200).json({ linkPreview });
  } catch (error) {
    // Un lien invalide ou indisponible n'est pas une vraie erreur serveur :
    // on répond simplement qu'il n'y a pas d'aperçu, sans bruit dans les logs
    res.status(200).json({ linkPreview: null });
  }
};
