// controllers/user.controller.js

// Importation des bibliothèques tierces (Cloudinary pour la gestion des
// images de profil, Bcryptjs pour le hachage sécurisé des mots de passe)
const cloudinary = require("cloudinary").v2;
const bcrypt = require("bcryptjs");

// Importation des modèles de données Mongoose requis pour
// la gestion des comptes et de l'historique des discussions
const User = require("../models/user.model");
const Message = require("../models/message.model");
const Group = require("../models/group.model");
const PushSubscription = require("../models/pushSubscription.model");
const MobilePushToken = require("../models/mobilePushToken.model");
const UserReport = require("../models/userReport.model");
const ScheduledMessage = require("../models/scheduledMessage.model");
const logger = require("../logger");
const { generateTokenAndSetCookie, clearSessionCookie, withMobileToken } = require("../utils/session");
const { cleanMimeType } = require("../middlewares/multer.middleware");
const { getReceiverSocketId, io, broadcastOnlineUsers } = require("../socket");
const { normalizeUsername, exactUsernamePattern } = require("../utils/username");

// Nombre de contacts chargés par page (premier chargement, puis à chaque
// défilement vers le bas de la liste)
const CONTACTS_PER_PAGE = 20;

// Extrait le public_id d'une URL Cloudinary, y compris lorsque l'URL contient
// des segments de transformation (c_limit, q_auto, f_auto, etc.).
const extractAvatarPublicId = (rawUrl) => {
  if (typeof rawUrl !== "string") return null;
  try {
    const pathname = new URL(rawUrl).pathname;
    const uploadIndex = pathname.indexOf("/upload/");
    if (uploadIndex < 0) return null;
    const segments = pathname.slice(uploadIndex + 8).split("/").filter(Boolean);
    const versionIndex = segments.findIndex((segment) => /^v\d+$/.test(segment));
    if (versionIndex < 0) return null;
    const publicIdSegments = segments.slice(versionIndex + 1);
    if (!publicIdSegments.length) return null;
    publicIdSegments[publicIdSegments.length - 1] = publicIdSegments.at(-1).replace(/\.[a-zA-Z0-9]+$/, "");
    const publicId = publicIdSegments.join("/");
    return publicId.startsWith("chat-app/avatars/") ? publicId : null;
  } catch {
    return null;
  }
};

// Échappe les caractères spéciaux d'une chaîne pour l'utiliser sans risque
// dans une expression régulière
const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Fonction d'extraction d'annuaire : récupère les profils des CONTACTS déjà
// ajoutés par l'utilisateur connecté (pas tout l'annuaire des inscrits), de
// façon paginée, avec une recherche optionnelle par nom d'utilisateur ou
// email portant sur ces contacts uniquement, effectue des requêtes croisées
// pour joindre le dernier message privé et calcule le compteur des éléments non lus
exports.getUsersForSidebar = async (req, res) => {
  try {
    const loggedInUserId = req.user._id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const skip = (page - 1) * CONTACTS_PER_PAGE;

    const currentUser = await User.findById(loggedInUserId).select("contacts").lean();
    const contactIds = currentUser?.contacts || [];

    if (contactIds.length === 0) {
      return res.status(200).json({ users: [], hasMore: false });
    }

    const filter = { _id: { $in: contactIds } };
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 100) : "";
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ username: regex }, { email: regex }];
    }

    const users = await User.find(filter)
      .select("username email avatar isOnline lastSeen blockedUsers")
      .sort({ username: 1, _id: 1 })
      .skip(skip)
      .limit(CONTACTS_PER_PAGE)
      .lean();

    if (users.length === 0) {
      return res.status(200).json({ users: [], hasMore: false });
    }

    // Avant : deux requêtes MongoDB par contact (dernier message + non lus).
    // Maintenant : deux agrégations pour toute la page, quel que soit le
    // nombre de contacts affichés.
    const visibleContactIds = users.map((user) => user._id);
    const [lastMessages, unreadCounts] = await Promise.all([
      Message.aggregate([
        {
          $match: {
            $or: [
              { sender: loggedInUserId, receiver: { $in: visibleContactIds } },
              { receiver: loggedInUserId, sender: { $in: visibleContactIds } },
            ],
          },
        },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $group: {
            _id: {
              $cond: [
                { $eq: ["$sender", loggedInUserId] },
                "$receiver",
                "$sender",
              ],
            },
            message: { $first: "$$ROOT" },
          },
        },
        {
          $project: {
            _id: 1,
            message: {
              _id: "$message._id",
              text: "$message.text",
              image: "$message.image",
              audio: "$message.audio",
              createdAt: "$message.createdAt",
              sender: "$message.sender",
            },
          },
        },
      ]),
      Message.aggregate([
        {
          $match: {
            sender: { $in: visibleContactIds },
            receiver: loggedInUserId,
            status: { $ne: "read" },
          },
        },
        { $group: { _id: "$sender", count: { $sum: 1 } } },
      ]),
    ]);

    const lastMessageByContact = new Map(lastMessages.map((item) => [item._id.toString(), item.message]));
    const unreadCountByContact = new Map(unreadCounts.map((item) => [item._id.toString(), item.count]));

    const usersWithLastMessage = users.map((user) => {
      const blockedUsers = (user.blockedUsers || []).filter(
        (blockedId) => blockedId.toString() === loggedInUserId.toString(),
      );
      return {
        ...user,
        blockedUsers,
        lastMessage: lastMessageByContact.get(user._id.toString()) || null,
        unreadCount: unreadCountByContact.get(user._id.toString()) || 0,
      };
    });

    res.status(200).json({
      users: usersWithLastMessage,
      hasMore: users.length === CONTACTS_PER_PAGE,
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la récupération des contacts");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Recherche dans l'annuaire COMPLET des inscrits (pas seulement les
// contacts déjà ajoutés), pour permettre à un utilisateur de trouver de
// nouvelles personnes à ajouter. Exige un terme de recherche non vide, pour
// éviter de reproduire le problème inverse (afficher tout le monde par
// défaut) — on ne peut trouver que ce qu'on cherche explicitement.
exports.discoverUsers = async (req, res) => {
  try {
    const loggedInUserId = req.user._id;
    const search = req.query.search?.trim();

    // Au moins 2 caractères : une recherche d'une lettre listerait la moitié de
    // l'annuaire
    if (!search || search.length < 2) {
      return res.status(200).json({ users: [] });
    }

    const currentUser = await User.findById(loggedInUserId).select("contacts");
    const alreadyAddedIds = currentUser?.contacts || [];

    // Personnes à qui on a déjà envoyé une demande, pas encore répondue
    // (la demande vit dans la liste d'attente DE LA CIBLE, pas la nôtre)
    const pendingTargets = await User.find({
      incomingContactRequests: loggedInUserId,
    }).select("_id");
    const pendingIds = pendingTargets.map((u) => u._id);

    const regex = new RegExp(escapeRegex(search), "i");
    const users = await User.find({
      _id: { $ne: loggedInUserId, $nin: [...alreadyAddedIds, ...pendingIds] },
      // Recherche par nom d'utilisateur uniquement : chercher aussi dans les emails
      // permettait de les récupérer en masse
      username: regex,
    })
      .select("username avatar")
      .limit(15);

    res.status(200).json({ users });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la recherche dans l'annuaire");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Ajoute un profil à ses propres contacts. Volontairement à sens unique
// (comme demandé) : chacun voit dans sa liste uniquement les contacts qu'il
// a lui-même ajoutés, indépendamment de si l'autre personne l'a ajouté en
// retour. Ça n'affecte que la visibilité dans la liste, pas la possibilité
// d'échanger des messages (déjà géré séparément par le blocage).
// Envoie une demande de contact : n'ajoute rien tout de suite, place la
// demande dans la liste d'attente de la personne visée, qui devra
// l'accepter pour que le contact devienne mutuel des deux côtés
// Liste détaillée (nom, avatar) des utilisateurs bloqués par le compte
// connecté, pour pouvoir les retrouver et les débloquer sans devoir rouvrir
// une conversation avec chacun d'eux
exports.getBlockedUsers = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select("blockedUsers")
      .populate("blockedUsers", "username avatar email");

    res.status(200).json({ blockedUsers: user?.blockedUsers || [] });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la récupération des utilisateurs bloqués");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Change le nom d'utilisateur du compte connecté, après vérification qu'il
// n'est pas déjà pris par quelqu'un d'autre
exports.updateUsername = async (req, res) => {
  try {
    const trimmed = normalizeUsername(req.body.username);

    if (!trimmed || trimmed.length < 3) {
      return res.status(400).json({
        message: "Le nom d'utilisateur doit contenir au moins 3 caractères.",
      });
    }

    const existing = await User.findOne({
      username: exactUsernamePattern(trimmed),
      _id: { $ne: req.user._id },
    });
    if (existing) {
      return res.status(400).json({ message: "Ce nom d'utilisateur est déjà pris." });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { username: trimmed },
      { new: true },
    ).select("-password");

    res.status(200).json(updatedUser);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du changement de nom d'utilisateur");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Change l'adresse email du compte connecté, après vérification du format
// et qu'elle n'est pas déjà utilisée par un autre compte
exports.updateEmail = async (req, res) => {
  try {
    const { email } = req.body;
    const trimmed = email?.trim().toLowerCase();

    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return res.status(400).json({ message: "Adresse email invalide." });
    }

    const existing = await User.findOne({
      email: trimmed,
      _id: { $ne: req.user._id },
    });
    if (existing) {
      return res.status(400).json({ message: "Cette adresse email est déjà utilisée." });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { email: trimmed },
      { new: true },
    ).select("-password");

    res.status(200).json(updatedUser);
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du changement d'adresse email");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Définit (ou désactive avec 0) la durée d'autodestruction des messages
// qu'on envoie soi-même dans une conversation précise
exports.setDisappearingTimer = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { seconds } = req.body;

    const value = Number(seconds) || 0;

    const user = await User.findById(req.user._id);
    if (value > 0) {
      user.disappearingTimers.set(conversationId, value);
    } else {
      user.disappearingTimers.delete(conversationId);
    }
    await user.save();

    res.status(200).json({
      message: value > 0 ? "Messages éphémères activés." : "Messages éphémères désactivés.",
      disappearingTimers: Object.fromEntries(user.disappearingTimers),
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du réglage des messages éphémères");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Recherche un profil par son nom d'utilisateur EXACT (pas une recherche
// floue comme discoverUsers) : utilisé par le lien de partage "ajoute-moi"
// (/add/[username]) pour retrouver la bonne personne à ajouter
exports.lookupUserByUsername = async (req, res) => {
  try {
    const { username } = req.params;
    const user = await User.findOne({ username }).select("username avatar");

    if (!user) {
      return res.status(404).json({ message: "Aucun compte avec ce nom d'utilisateur." });
    }

    res.status(200).json({ user });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la recherche par nom d'utilisateur");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

exports.addContact = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    if (id === myId.toString()) {
      return res.status(400).json({ message: "Impossible de s'ajouter soi-même." });
    }

    const target = await User.findById(id).select("contacts incomingContactRequests");
    if (!target) {
      return res.status(404).json({ message: "Utilisateur introuvable." });
    }

    // Déjà contact, ou demande déjà envoyée : rien à refaire
    const alreadyContact = target.contacts.some((c) => c.toString() === myId.toString());
    if (alreadyContact) {
      return res.status(400).json({ message: "Déjà dans tes contacts." });
    }

    await User.updateOne(
      { _id: id },
      { $addToSet: { incomingContactRequests: myId } },
    );

    // Prévient la personne en temps réel, si elle est connectée
    const targetSocketId = getReceiverSocketId(id);
    if (targetSocketId) {
      const me = await User.findById(myId).select("username avatar");
      io.to(targetSocketId).emit("contactRequestReceived", {
        _id: myId,
        username: me.username,
        avatar: me.avatar,
      });
    }

    res.status(200).json({ message: "Demande de contact envoyée." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'envoi d'une demande de contact");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Liste des demandes de contact reçues, en attente d'une réponse
exports.getContactRequests = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select("incomingContactRequests")
      // Pas d'email : quelqu'un qui t'envoie une demande ne doit pas te révéler son adresse
      .populate("incomingContactRequests", "username avatar");

    res.status(200).json({ requests: user?.incomingContactRequests || [] });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la récupération des demandes de contact");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Accepte une demande de contact reçue : le contact devient mutuel, ajouté
// dans la liste des deux personnes
exports.acceptContactRequest = async (req, res) => {
  try {
    const { id } = req.params; // id de la personne qui a envoyé la demande
    const myId = req.user._id;

    await Promise.all([
      User.updateOne(
        { _id: myId },
        { $pull: { incomingContactRequests: id }, $addToSet: { contacts: id } },
      ),
      User.updateOne({ _id: id }, { $addToSet: { contacts: myId } }),
    ]);

    // Prévient l'auteur de la demande en temps réel, pour que son propre
    // affichage se mette à jour tout de suite
    const requesterSocketId = getReceiverSocketId(id);
    if (requesterSocketId) {
      io.to(requesterSocketId).emit("contactRequestAccepted", { _id: myId });
    }

    res.status(200).json({ message: "Contact ajouté." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'acceptation d'une demande de contact");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Refuse une demande de contact reçue : la retire simplement de la liste
// d'attente, aucun contact n'est ajouté
exports.declineContactRequest = async (req, res) => {
  try {
    const { id } = req.params;
    await User.updateOne(
      { _id: req.user._id },
      { $pull: { incomingContactRequests: id } },
    );
    res.status(200).json({ message: "Demande refusée." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du refus d'une demande de contact");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Liste des demandes de contact ENVOYÉES par l'utilisateur connecté,
// encore en attente d'une réponse (permet de les annuler)
exports.getSentContactRequests = async (req, res) => {
  try {
    const targets = await User.find({
      incomingContactRequests: req.user._id,
    }).select("username avatar");

    res.status(200).json({ requests: targets });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la récupération des demandes envoyées");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Annule une demande de contact qu'on a soi-même envoyée, avant qu'elle
// ait été acceptée ou refusée
exports.cancelContactRequest = async (req, res) => {
  try {
    const { id } = req.params; // id de la personne visée par la demande
    await User.updateOne(
      { _id: id },
      { $pull: { incomingContactRequests: req.user._id } },
    );
    res.status(200).json({ message: "Demande annulée." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'annulation d'une demande de contact");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Retire un profil de ses propres contacts (n'affecte que sa propre liste)
exports.removeContact = async (req, res) => {
  try {
    const { id } = req.params;

    await User.updateOne(
      { _id: req.user._id },
      { $pull: { contacts: id } },
    );

    res.status(200).json({ message: "Contact retiré." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du retrait d'un contact");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Fonction de mise à jour d'avatar : valide le téléversement du fichier multimédia, l'envoie vers l'espace cloud dédié,
// puis applique le nouveau lien sécurisé directement sur la fiche de l'utilisateur connecté
exports.updateProfile = async (req, res) => {
  let uploadedPublicId = null;
  try {
    if (!req.file) {
      return res.status(400).json({ message: "Aucune image fournie." });
    }

    const fileType = cleanMimeType(req.file.mimetype);
    if (!fileType.startsWith("image/")) {
      return res.status(400).json({ message: "Le fichier doit être une image." });
    }

    const base64File = `data:${fileType};base64,${req.file.buffer.toString("base64")}`;
    const uploadResponse = await cloudinary.uploader.upload(base64File, {
      folder: "chat-app/avatars",
      resource_type: "image",
      transformation: [
        { width: 512, height: 512, crop: "limit" },
        { quality: "auto", fetch_format: "auto" },
      ],
      timeout: 60000,
    });
    uploadedPublicId = uploadResponse.public_id;

    const previousUser = await User.findById(req.user._id).select("avatar");
    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { avatar: uploadResponse.secure_url },
      { new: true, runValidators: true },
    ).select("-password");

    if (!updatedUser) {
      await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: "image" });
      uploadedPublicId = null;
      return res.status(404).json({ message: "Utilisateur introuvable." });
    }

    // L'ancien avatar n'est supprimé qu'après confirmation de la mise à jour MongoDB.
    const previousPublicId = extractAvatarPublicId(previousUser?.avatar);
    if (previousPublicId) {
      try {
        await cloudinary.uploader.destroy(previousPublicId, { resource_type: "image" });
      } catch (cleanupError) {
        logger.warn({ err: cleanupError }, "Ancien avatar non supprimé de Cloudinary");
      }
    }

    uploadedPublicId = null;
    return res.status(200).json(updatedUser);
  } catch (error) {
    if (uploadedPublicId) {
      try {
        await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: "image" });
      } catch (cleanupError) {
        logger.warn({ err: cleanupError }, "Nettoyage de l'avatar temporaire impossible");
      }
    }
    logger.error({ err: error }, "Erreur lors de la mise à jour du profil");
    return res.status(500).json({ message: "Erreur lors de la mise à jour du profil." });
  }
};

// Fonction de sécurité informatique : compare l'ancien mot de passe via hachage
// comparatif, puis applique et chiffre la nouvelle clé d'accès. La présence des
// champs et la longueur minimale du nouveau mot de passe sont déjà garanties
// par la validation appliquée au niveau de la route, avant d'arriver ici.
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    // Recherche documentaire complète du profil utilisateur pour récupérer l'empreinte de sécurité
    const user = await User.findById(req.user._id);

    // Comparaison cryptographique sécurisée du mot de passe soumis avec la valeur hachée stockée
    const isPasswordValid = await bcrypt.compare(
      currentPassword,
      user.password,
    );
    if (!isPasswordValid) {
      return res
        .status(401)
        .json({ message: "Mot de passe actuel incorrect." });
    }

    // Génération d'une nouvelle empreinte numérique sécurisée et sauvegarde en base de données
    user.password = await bcrypt.hash(newPassword, 10);
    // Les autres appareils (et un éventuel intrus) sont déconnectés ; cette session
    // reçoit un nouveau jeton et reste ouverte (l'appli mobile le lit dans "accessToken")
    user.tokenVersion += 1;
    await user.save();
    const token = generateTokenAndSetCookie(user._id, user.tokenVersion, res);

    // Renvoi de la notification de succès confirmant la mise à jour du système d'authentification
    res
      .status(200)
      .json(withMobileToken(req, token, { message: "Mot de passe modifié avec succès." }));
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du changement de mot de passe");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Supprime tout ce qui se rapporte à un utilisateur avant de supprimer son compte.
// Limites connues : les fichiers (photos, notes vocales) qu'il a envoyés restent sur
// Cloudinary (un fichier peut être partagé par un message transféré, on ne le
// supprime donc pas à l'aveugle) ; seul son avatar est effacé. Les signalements
// dont il est la cible sont conservés pour la modération.
const eraseUserData = async (user) => {
  const id = user._id;
  const idStr = id.toString();

  // Groupes qu'il a créés : la propriété passe à un administrateur (sinon au plus
  // ancien membre) ; s'il était seul, le groupe et ses messages disparaissent
  const ownedGroups = await Group.find({ createdBy: id }).select("members admins createdBy");
  for (const group of ownedGroups) {
    const remaining = group.members.filter((m) => m.toString() !== idStr);
    if (remaining.length === 0) {
      await Message.deleteMany({ group: group._id });
      await ScheduledMessage.deleteMany({ group: group._id });
      await Group.deleteOne({ _id: group._id });
    } else {
      const nextOwner = group.admins.find((a) => a.toString() !== idStr) || remaining[0];
      group.createdBy = nextOwner;
      if (!group.admins.some((a) => a.toString() === nextOwner.toString())) {
        group.admins.push(nextOwner);
      }
      await group.save();
    }
  }

  await Promise.all([
    // Messages envoyés ou reçus (conversations privées) et réactions laissées ailleurs
    Message.deleteMany({ $or: [{ sender: id }, { receiver: id }] }),
    Message.updateMany({ "reactions.user": id }, { $pull: { reactions: { user: id } } }),
    Message.updateMany({ readBy: id }, { $pull: { readBy: id } }),
    ScheduledMessage.deleteMany({ $or: [{ sender: id }, { receiver: id }] }),
    PushSubscription.deleteMany({ user: id }),
    MobilePushToken.deleteMany({ user: id }),
    UserReport.deleteMany({ reporter: id }),
    // Il quitte tous les groupes restants
    Group.updateMany(
      {},
      { $pull: { members: id, admins: id, blockedMembers: id, pendingInvites: id, joinRequests: id } },
    ),
    // Il disparaît des listes des autres utilisateurs
    User.updateMany(
      {},
      {
        $pull: {
          contacts: id,
          blockedUsers: id,
          incomingContactRequests: id,
          hiddenFromOnlineStatus: id,
        },
      },
    ),
    User.updateMany(
      { [`disappearingTimers.${idStr}`]: { $exists: true } },
      { $unset: { [`disappearingTimers.${idStr}`]: "" } },
    ),
  ]);

  // Avatar sur Cloudinary (au mieux : un échec ne doit pas bloquer la suppression)
  try {
    const avatarPublicId = extractAvatarPublicId(user.avatar);
    if (avatarPublicId) await cloudinary.uploader.destroy(avatarPublicId, { resource_type: "image" });
  } catch (error) {
    logger.warn({ err: error }, "Avatar non supprimé de Cloudinary");
  }

  await User.findByIdAndDelete(id);
};

// Fonction de résiliation de compte : exige une confirmation par mot de passe, supprime définitivement l'enregistrement utilisateur,
// puis procède au nettoyage complet des cookies d'authentification pour déconnecter immédiatement le navigateur.
// La présence du mot de passe est déjà garantie par la validation de la route.
exports.deleteAccount = async (req, res) => {
  try {
    // Extraction du mot de passe de validation transmis au sein du corps de la requête
    const { password } = req.body;

    // Récupération de la fiche d'identité numérique de l'appelant pour le contrôle de sécurité
    const user = await User.findById(req.user._id);

    // Vérification asynchrone de conformité pour valider la légitimité de la demande de suppression
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: "Mot de passe incorrect." });
    }

    // Suppression de toutes les données de l'utilisateur (messages, groupes,
    // abonnements push, messages programmés, traces chez les autres), puis du compte
    await eraseUserData(user);

    // Invalidation immédiate du jeton d'accès stocké côté client par effacement des cookies de session
    clearSessionCookie(res);

    // Envoi de la notification de clôture définitive du compte utilisateur
    res.status(200).json({ message: "Compte supprimé avec succès." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la suppression du compte");
    res.status(500).json({ message: "Erreur serveur." });
  }
};


// Fonction de modération relationnelle : alterne l'état d'un contact entre autorisé et bloqué en mettant à jour la liste noire
// de l'utilisateur connecté, ce qui lui permet d'interrompre mutuellement l'envoi de messages privés
exports.toggleBlockUser = async (req, res) => {
  try {
    // Extraction de l'identifiant du contact ciblé et récupération de la session active de l'appelant
    const { id } = req.params;
    const myId = req.user._id;

    // Bloc de sécurité : interdiction stricte de tenter une opération de blocage ou déblocage sur son propre profil
    if (id === myId.toString()) {
      return res
        .status(400)
        .json({ message: "Action impossible sur soi-même." });
    }

    // Extraction documentaire de la fiche de l'utilisateur connecté afin de lire son tableau de restrictions
    const me = await User.findById(myId);
    const isBlocked = me.blockedUsers.includes(id);

    // Retrait ou ajout de l'identifiant cible au sein de la liste noire selon son positionnement antérieur
    if (isBlocked) {
      me.blockedUsers = me.blockedUsers.filter((u) => u.toString() !== id);
    } else {
      me.blockedUsers.push(id);
    }

    // Persistance et écriture des modifications relationnelles directement dans la base MongoDB
    await me.save();

    // Transmission de la liste noire actualisée accompagnée du nouvel état de blocage pour synchroniser l'interface client
    res
      .status(200)
      .json({ blockedUsers: me.blockedUsers, blocked: !isBlocked });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du blocage/déblocage d'un utilisateur");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

exports.reportUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (id === req.user._id.toString()) {
      return res.status(400).json({ message: "Tu ne peux pas signaler ton propre compte." });
    }

    const reportedUser = await User.findById(id).select("_id");
    if (!reportedUser) {
      return res.status(404).json({ message: "Utilisateur introuvable." });
    }

    await UserReport.create({
      reporter: req.user._id,
      reportedUser: reportedUser._id,
      reason: req.body.reason,
      details: req.body.details?.trim() || "",
    });

    res.status(201).json({ message: "Signalement transmis." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la création d'un signalement");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Enregistre (ou met à jour) la souscription push de l'appareil/navigateur
// actuel pour l'utilisateur connecté, afin de pouvoir lui envoyer des
// notifications même quand l'application est fermée
exports.subscribeToPush = async (req, res) => {
  try {
    const { endpoint, keys } = req.body;

    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return res.status(400).json({ message: "Souscription push invalide." });
    }

    await PushSubscription.findOneAndUpdate(
      { endpoint },
      { user: req.user._id, endpoint, keys },
      { upsert: true, new: true },
    );

    res.status(200).json({ message: "Abonné aux notifications push." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'abonnement aux notifications push");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Supprime la souscription push de l'appareil/navigateur actuel (l'utilisateur
// a désactivé les notifications)
exports.getWebPushPublicKey = async (_req, res) => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  if (!publicKey || !privateKey) {
    return res.status(503).json({
      message: "Les notifications push Web ne sont pas configurées sur le serveur.",
    });
  }

  res.status(200).json({ publicKey });
};

exports.unsubscribeFromPush = async (req, res) => {
  try {
    const { endpoint } = req.body;
    await PushSubscription.deleteOne({ endpoint, user: req.user._id });
    res.status(200).json({ message: "Désabonné des notifications push." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du désabonnement des notifications push");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

exports.subscribeToMobilePush = async (req, res) => {
  try {
    const { token } = req.body;
    await MobilePushToken.findOneAndUpdate(
      { token },
      { user: req.user._id, token },
      { upsert: true },
    );
    res.status(200).json({ message: "Notifications mobiles activées." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'abonnement mobile aux notifications push");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

exports.unsubscribeFromMobilePush = async (req, res) => {
  try {
    await MobilePushToken.deleteOne({ token: req.body.token, user: req.user._id });
    res.status(200).json({ message: "Notifications mobiles désactivées." });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du désabonnement mobile aux notifications push");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Coupe ou réactive les notifications (push et temps réel) pour une
// conversation précise (l'id d'un contact ou d'un groupe). Stocké côté
// serveur (contrairement au fond d'écran, purement local) car c'est le
// serveur qui décide d'envoyer ou non une notification push.
exports.toggleMuteConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(req.user._id);

    const alreadyMuted = user.mutedConversations.includes(id);
    if (alreadyMuted) {
      user.mutedConversations = user.mutedConversations.filter((c) => c !== id);
    } else {
      user.mutedConversations.push(id);
    }
    await user.save();

    res.status(200).json({ muted: !alreadyMuted });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du changement de statut muet");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Cache (ou réaffiche) son propre statut "en ligne" à un contact précis :
// il continue de nous voir dans sa liste et peut toujours nous écrire, mais
// ne verra plus jamais notre pastille verte, quelle que soit notre présence
exports.toggleHideOnlineStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(req.user._id);

    const alreadyHidden = user.hiddenFromOnlineStatus.some(
      (contactId) => contactId.toString() === id,
    );
    if (alreadyHidden) {
      user.hiddenFromOnlineStatus = user.hiddenFromOnlineStatus.filter(
        (contactId) => contactId.toString() !== id,
      );
    } else {
      user.hiddenFromOnlineStatus.push(id);
    }
    await user.save();

    // Rediffuse immédiatement la liste des utilisateurs en ligne, pour que
    // ce changement s'applique sans attendre une reconnexion
    broadcastOnlineUsers();

    res.status(200).json({ hidden: !alreadyHidden });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du changement de confidentialité du statut en ligne");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Rassemble toutes les données du compte connecté (profil, contacts, groupes,
// tous les messages échangés) en un seul objet, pour un export/sauvegarde
// complète que l'utilisateur peut télécharger et garder de son côté
exports.exportUserData = async (req, res) => {
  try {
    const myId = req.user._id;

    const user = await User.findById(myId)
      .select("-password")
      .populate("contacts", "username email");
    if (!user) {
      return res.status(404).json({ message: "Utilisateur introuvable." });
    }

    const groups = await Group.find({ members: myId })
      .populate("members", "username")
      .select("name members createdAt");

    const groupIds = groups.map((g) => g._id);

    const messages = await Message.find({
      $or: [
        { sender: myId, receiver: { $ne: null } },
        { receiver: myId },
        { group: { $in: groupIds }, pendingApproval: { $ne: true } },
      ],
    })
      .sort({ createdAt: 1 })
      .populate("sender", "username")
      .populate("receiver", "username")
      .populate("group", "name")
      .select("text image audio sender receiver group createdAt");

    res.status(200).json({
      exportedAt: new Date().toISOString(),
      profile: {
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
      contacts: user.contacts.map((c) => ({
        username: c.username,
        email: c.email,
      })),
      groups: groups.map((g) => ({
        name: g.name,
        createdAt: g.createdAt,
        members: g.members.map((m) => m.username),
      })),
      messages: messages.map((m) => ({
        conversation: m.group
          ? `Groupe : ${m.group.name}`
          : m.sender?._id?.toString() === myId.toString()
            ? m.receiver?.username
            : m.sender?.username,
        sender: m.sender?.username || "",
        text: m.text || "",
        image: m.image || "",
        audio: m.audio || "",
        date: m.createdAt,
      })),
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de l'export des données du compte");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Active/désactive le mode "ne pas déranger" et met à jour sa plage horaire
// Active le mode "ne pas déranger" jusqu'à une date/heure précise (envoyer
// until: null pour le désactiver manuellement avant l'échéance)
exports.updateDoNotDisturb = async (req, res) => {
  try {
    const { until } = req.body;
    const user = await User.findById(req.user._id);

    user.doNotDisturb.until = until ? new Date(until) : null;
    await user.save();

    res.status(200).json({ doNotDisturb: user.doNotDisturb });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors de la mise à jour du mode ne pas déranger");
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Calcule quelques statistiques personnelles amusantes sur l'usage du
// compte : nombre total de messages envoyés, contact le plus actif, nombre
// de photos/audios envoyés, ancienneté du compte, et groupe le plus actif
exports.getMyStats = async (req, res) => {
  try {
    const myId = req.user._id;

    const [totalSent, imagesSent, audiosSent] = await Promise.all([
      Message.countDocuments({ sender: myId }),
      Message.countDocuments({ sender: myId, image: { $exists: true, $nin: ["", null] } }),
      Message.countDocuments({ sender: myId, audio: { $exists: true, $nin: ["", null] } }),
    ]);

    // Contact le plus actif : celui avec qui le plus de messages ont été
    // échangés au total (envoyés ou reçus), toutes conversations privées confondues
    const mostActiveContactAgg = await Message.aggregate([
      {
        $match: {
          receiver: { $ne: null },
          $or: [{ sender: myId }, { receiver: myId }],
        },
      },
      {
        $project: {
          otherUser: {
            $cond: [{ $eq: ["$sender", myId] }, "$receiver", "$sender"],
          },
        },
      },
      { $group: { _id: "$otherUser", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 1 },
    ]);

    let mostActiveContact = null;
    if (mostActiveContactAgg.length > 0) {
      const contactUser = await User.findById(mostActiveContactAgg[0]._id).select("username avatar");
      if (contactUser) {
        mostActiveContact = {
          username: contactUser.username,
          avatar: contactUser.avatar,
          messageCount: mostActiveContactAgg[0].count,
        };
      }
    }

    // Groupe le plus actif parmi ceux dont l'utilisateur est membre : celui
    // qui a reçu le plus de messages au total, tous membres confondus
    const myGroups = await Group.find({ members: myId }).select("_id name");
    const myGroupIds = myGroups.map((g) => g._id);

    let mostActiveGroup = null;
    if (myGroupIds.length > 0) {
      const mostActiveGroupAgg = await Message.aggregate([
        { $match: { group: { $in: myGroupIds }, pendingApproval: { $ne: true } } },
        { $group: { _id: "$group", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 1 },
      ]);
      if (mostActiveGroupAgg.length > 0) {
        const group = myGroups.find(
          (g) => g._id.toString() === mostActiveGroupAgg[0]._id.toString(),
        );
        if (group) {
          mostActiveGroup = { name: group.name, messageCount: mostActiveGroupAgg[0].count };
        }
      }
    }

    const daysSinceCreation = Math.floor(
      (Date.now() - new Date(req.user.createdAt).getTime()) / (1000 * 60 * 60 * 24),
    );

    res.status(200).json({
      totalSent,
      imagesSent,
      audiosSent,
      daysSinceCreation,
      mostActiveContact,
      mostActiveGroup,
    });
  } catch (error) {
    logger.error({ err: error }, "Erreur lors du calcul des statistiques personnelles");
    res.status(500).json({ message: "Erreur serveur." });
  }
};
