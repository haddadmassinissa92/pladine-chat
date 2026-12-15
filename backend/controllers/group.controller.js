const Group = require("../models/group.model");
const User = require("../models/user.model");
const { getReceiverSocketId, io, invalidateGroupCache, removeUserFromGroupCalls } = require("../socket");

// Créer un nouveau groupe : le créateur en devient membre immédiatement,
// mais les autres personnes choisies reçoivent une INVITATION (elles ne
// rejoignent le groupe qu'après l'avoir acceptée)
exports.createGroup = async (req, res) => {
  try {
    const { name, members = [] } = req.body;
    const createdBy = req.user._id;

    if (!Array.isArray(members)) {
      return res.status(400).json({ message: "Liste de membres invalide." });
    }
    const invitedMembers = [...new Set(members.map(String))].filter(
      (m) => m !== createdBy.toString(),
    );
    const existingUsers = await User.find({ _id: { $in: invitedMembers } }).select("_id");
    if (existingUsers.length !== invitedMembers.length) {
      return res.status(400).json({ message: "Un ou plusieurs utilisateurs sont introuvables." });
    }

    const group = await Group.create({
      name,
      members: [createdBy],
      pendingInvites: invitedMembers,
      createdBy,
    });

    // Prévient chaque personne invitée en temps réel
    invitedMembers.forEach((memberId) => {
      const socketId = getReceiverSocketId(memberId);
      if (socketId) {
        io.to(socketId).emit("groupInviteReceived", {
          groupId: group._id,
          groupName: group.name,
        });
      }
    });

    res.status(201).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Récupérer les groupes de l'utilisateur connecté
exports.getMyGroups = async (req, res) => {
  try {
    const Message = require("../models/message.model");
    const groups = await Group.find({ members: req.user._id })
      .populate("members", "username")
      .populate("joinRequests", "username")
      .lean();

    if (groups.length === 0) return res.status(200).json([]);

    const groupIds = groups.map((group) => group._id);
    // Une agrégation pour les derniers messages et une pour les compteurs,
    // au lieu de deux requêtes par groupe.
    const [lastMessages, unreadCounts] = await Promise.all([
      Message.aggregate([
        { $match: { group: { $in: groupIds } } },
        { $sort: { createdAt: -1, _id: -1 } },
        { $group: { _id: "$group", message: { $first: "$$ROOT" } } },
        {
          $lookup: {
            from: "users",
            localField: "message.sender",
            foreignField: "_id",
            as: "senderProfile",
          },
        },
        {
          $set: {
            "message.sender": {
              $ifNull: [
                { $arrayElemAt: ["$senderProfile", 0] },
                "$message.sender",
              ],
            },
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
              sender: { _id: "$message.sender._id", username: "$message.sender.username" },
            },
          },
        },
      ]),
      Message.aggregate([
        {
          $match: {
            group: { $in: groupIds },
            sender: { $ne: req.user._id },
            status: { $ne: "read" },
          },
        },
        { $group: { _id: "$group", count: { $sum: 1 } } },
      ]),
    ]);

    const lastMessageByGroup = new Map(lastMessages.map((item) => [item._id.toString(), item.message]));
    const unreadCountByGroup = new Map(unreadCounts.map((item) => [item._id.toString(), item.count]));

    const groupsWithLastMessage = groups.map((group) => ({
      ...group,
      lastMessage: lastMessageByGroup.get(group._id.toString()) || null,
      unreadCount: unreadCountByGroup.get(group._id.toString()) || 0,
    }));

    res.status(200).json(groupsWithLastMessage);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

exports.deleteGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const group = await Group.findById(id);

    if (!group) {
      return res.status(404).json({ message: "Groupe introuvable." });
    }
    const isMember = group.members.some((m) => m.toString() === req.user._id.toString());
  if (!isMember || group.createdBy.toString() !== req.user._id.toString()) {
      return res
        .status(403)
        .json({ message: "Seul le créateur peut supprimer le groupe." });
    }

    await group.deleteOne();
    res.status(200).json({ message: "Groupe supprimé." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Diffuse en temps réel la mise à jour d'un groupe à tous ses membres
const broadcastGroupUpdate = (group) => {
  group.members.forEach((member) => {
    const memberId = member._id ? member._id.toString() : member.toString();
    const memberSocketId = getReceiverSocketId(memberId);
    if (memberSocketId) {
      io.to(memberSocketId).emit("groupUpdated", group);
    }
  });
};

// Vérifie que l'utilisateur connecté est bien le créateur du groupe, sinon
// répond avec une erreur 403 et renvoie null (à utiliser dans les fonctions ci-dessous)
const requireGroupCreator = async (req, res, id) => {
  const group = await Group.findById(id);
  if (!group) {
    res.status(404).json({ message: "Groupe introuvable." });
    return null;
  }
  if (group.createdBy.toString() !== req.user._id.toString()) {
    res.status(403).json({ message: "Action réservée au créateur du groupe." });
    return null;
  }
  return group;
};

// Même chose, mais autorise aussi les co-administrateurs (pas seulement le
// créateur) : utilisé pour les actions de gestion courante du groupe
// (renommer, ajouter/retirer/bloquer des membres, rendre découvrable).
// Nommer ou démettre un co-admin, et supprimer le groupe, restent réservés
// au seul créateur (voir requireGroupCreator ci-dessus).
const requireGroupCreatorOrAdmin = async (req, res, id) => {
  const group = await Group.findById(id);
  if (!group) {
    res.status(404).json({ message: "Groupe introuvable." });
    return null;
  }
  const myId = req.user._id.toString();
  const isMember = group.members.some((m) => m.toString() === myId);
  const isCreator = group.createdBy.toString() === myId;
  const isAdmin = group.admins?.some((a) => a.toString() === myId);
  if (!isMember || (!isCreator && !isAdmin)) {
    res.status(403).json({ message: "Action réservée aux administrateurs du groupe." });
    return null;
  }
  return group;
};

// Promeut ou rétrograde un membre comme co-administrateur du groupe
// (réservé au créateur, qui reste seul décisionnaire sur qui peut gérer le groupe)
exports.toggleAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { memberId } = req.body;

    if (!memberId) {
      return res.status(400).json({ message: "Membre concerné manquant." });
    }

    const group = await requireGroupCreator(req, res, id);
    if (!group) return;

    if (memberId === group.createdBy.toString()) {
      return res
        .status(400)
        .json({ message: "Le créateur est déjà administrateur du groupe." });
    }

    if (!group.members.some((m) => m.toString() === memberId)) {
      return res.status(404).json({ message: "Cet utilisateur n'est pas membre du groupe." });
    }

    const isAlreadyAdmin = group.admins.some((a) => a.toString() === memberId);
    if (isAlreadyAdmin) {
      group.admins = group.admins.filter((a) => a.toString() !== memberId);
    } else {
      group.admins.push(memberId);
    }

    await group.save();
    await group.populate("members", "username");

    broadcastGroupUpdate(group);

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Renomme un groupe existant (réservé au créateur et aux co-administrateurs)
exports.renameGroup = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Le nom du groupe est requis." });
    }

    const group = await requireGroupCreatorOrAdmin(req, res, id);
    if (!group) return;

    group.name = name.trim();
    await group.save();
    await group.populate("members", "username");

    broadcastGroupUpdate(group);

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Invite un ou plusieurs membres à rejoindre un groupe existant (réservé au
// créateur et aux co-administrateurs) : chaque personne reçoit une
// invitation et doit l'accepter avant de rejoindre réellement le groupe
exports.addMembers = async (req, res) => {
  try {
    const { id } = req.params;
    const { members } = req.body; // tableau d'ids d'utilisateurs à inviter

    if (!Array.isArray(members) || members.length === 0) {
      return res.status(400).json({ message: "Aucun membre à inviter." });
    }

    const group = await requireGroupCreatorOrAdmin(req, res, id);
    if (!group) return;

    const currentMemberIds = group.members.map((m) => m.toString());
    const currentInviteIds = group.pendingInvites.map((m) => m.toString());
    const requestedIds = [...new Set(members.map(String))];
    const validUsers = await User.find({ _id: { $in: requestedIds } }).select("_id");
    if (validUsers.length !== requestedIds.length) {
      return res.status(400).json({ message: "Un ou plusieurs utilisateurs sont introuvables." });
    }
    const blockedIds = group.blockedMembers.map(String);
    if (requestedIds.some((m) => blockedIds.includes(m))) {
      return res.status(400).json({ message: "Un utilisateur bloqué ne peut pas être invité." });
    }
    const newInviteIds = requestedIds.filter(
      (m) => !currentMemberIds.includes(m) && !currentInviteIds.includes(m),
    );

    group.pendingInvites = [...group.pendingInvites, ...newInviteIds];
    await group.save();
    await group.populate("members", "username");

    // Prévient chaque personne invitée en temps réel
    newInviteIds.forEach((memberId) => {
      const socketId = getReceiverSocketId(memberId);
      if (socketId) {
        io.to(socketId).emit("groupInviteReceived", {
          groupId: group._id,
          groupName: group.name,
        });
      }
    });

    broadcastGroupUpdate(group);

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Liste les invitations de groupe en attente pour l'utilisateur connecté
exports.getPendingGroupInvites = async (req, res) => {
  try {
    const groups = await Group.find({ pendingInvites: req.user._id }).select(
      "name members",
    );
    const invites = groups.map((g) => ({
      groupId: g._id,
      groupName: g.name,
      memberCount: g.members.length,
    }));
    res.status(200).json({ invites });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Accepte ou refuse une invitation à rejoindre un groupe
exports.respondToGroupInvite = async (req, res) => {
  try {
    const { id } = req.params;
    const { accept } = req.body;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) {
      return res.status(404).json({ message: "Groupe introuvable." });
    }

    const isInvited = group.pendingInvites.some(
      (m) => m.toString() === myId.toString(),
    );
    if (!isInvited) {
      return res.status(403).json({ message: "Aucune invitation en attente pour ce groupe." });
    }

    group.pendingInvites = group.pendingInvites.filter(
      (m) => m.toString() !== myId.toString(),
    );

    if (accept) {
      if (group.blockedMembers.some((m) => m.toString() === myId.toString())) {
        return res.status(403).json({ message: "Tu es bloqué dans ce groupe." });
      }
      if (!group.members.some((m) => m.toString() === myId.toString())) {
        group.members.push(myId);
      }
    }

    await group.save();
    invalidateGroupCache?.(id);
    await group.populate("members", "username");

    broadcastGroupUpdate(group);

    res.status(200).json({ group: accept ? group : null });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Retire définitivement un membre du groupe (réservé au créateur et aux
// co-administrateurs ; un co-admin ne peut pas retirer le créateur ni un autre admin)
exports.removeMember = async (req, res) => {
  try {
    const { id } = req.params;
    const { memberId } = req.body;

    if (!memberId) {
      return res.status(400).json({ message: "Membre à retirer manquant." });
    }

    const group = await requireGroupCreatorOrAdmin(req, res, id);
    if (!group) return;

    if (!group.members.some((m) => m.toString() === memberId)) {
      return res.status(404).json({ message: "Cet utilisateur n'est pas membre du groupe." });
    }
    if (memberId === group.createdBy.toString()) {
      return res
        .status(400)
        .json({ message: "Le créateur ne peut pas se retirer lui-même." });
    }

    const isTargetAdmin = group.admins.some((a) => a.toString() === memberId);
    const isRequesterCreator = group.createdBy.toString() === req.user._id.toString();
    if (isTargetAdmin && !isRequesterCreator) {
      return res
        .status(403)
        .json({ message: "Seul le créateur peut retirer un co-administrateur." });
    }

    group.members = group.members.filter((m) => m.toString() !== memberId);
    // On nettoie aussi la liste des membres bloqués et des co-admins, s'il en faisait partie
    group.blockedMembers = group.blockedMembers.filter(
      (m) => m.toString() !== memberId,
    );
    group.admins = group.admins.filter((a) => a.toString() !== memberId);
    group.pendingInvites = group.pendingInvites.filter((a) => a.toString() !== memberId);
    group.joinRequests = group.joinRequests.filter((a) => a.toString() !== memberId);

    await group.save();
    invalidateGroupCache?.(id);
    removeUserFromGroupCalls?.(id, memberId);
    await group.populate("members", "username");

    broadcastGroupUpdate(group);

    // On informe aussi la personne retirée, pour qu'elle voie disparaître le groupe
    const removedSocketId = getReceiverSocketId(memberId);
    if (removedSocketId) {
      io.to(removedSocketId).emit("removedFromGroup", { groupId: id });
    }

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Bloque ou débloque un membre à l'intérieur du groupe (bascule automatique) :
// un membre bloqué reste visible dans le groupe mais ne peut plus y envoyer
// de messages. Réservé au créateur et aux co-administrateurs (un co-admin ne
// peut pas bloquer le créateur ni un autre admin).
exports.toggleBlockMember = async (req, res) => {
  try {
    const { id } = req.params;
    const { memberId } = req.body;

    if (!memberId) {
      return res.status(400).json({ message: "Membre concerné manquant." });
    }

    const group = await requireGroupCreatorOrAdmin(req, res, id);
    if (!group) return;

    if (!group.members.some((m) => m.toString() === memberId)) {
      return res.status(404).json({ message: "Cet utilisateur n'est pas membre du groupe." });
    }
    if (memberId === group.createdBy.toString()) {
      return res
        .status(400)
        .json({ message: "Le créateur ne peut pas se bloquer lui-même." });
    }

    const isTargetAdmin = group.admins.some((a) => a.toString() === memberId);
    const isRequesterCreator = group.createdBy.toString() === req.user._id.toString();
    if (isTargetAdmin && !isRequesterCreator) {
      return res
        .status(403)
        .json({ message: "Seul le créateur peut bloquer un co-administrateur." });
    }

    const isBlocked = group.blockedMembers.some(
      (m) => m.toString() === memberId,
    );

    if (isBlocked) {
      group.blockedMembers = group.blockedMembers.filter(
        (m) => m.toString() !== memberId,
      );
    } else {
      group.blockedMembers.push(memberId);
    }

    await group.save();
    invalidateGroupCache?.(id);
    if (!isBlocked) removeUserFromGroupCalls?.(id, memberId);
    await group.populate("members", "username");

    broadcastGroupUpdate(group);

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Rend un groupe découvrable ou privé (bascule automatique, réservé au
// créateur et aux co-administrateurs). Un groupe découvrable peut être
// trouvé par d'autres utilisateurs, qui peuvent alors envoyer une demande
// d'adhésion pour le rejoindre.
exports.toggleDiscoverable = async (req, res) => {
  try {
    const { id } = req.params;
    const group = await requireGroupCreatorOrAdmin(req, res, id);
    if (!group) return;

    group.isDiscoverable = !group.isDiscoverable;
    await group.save();
    await group.populate("members", "username");
    await group.populate("joinRequests", "username");

    broadcastGroupUpdate(group);

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Liste les groupes découvrables dont l'utilisateur connecté n'est pas déjà membre
exports.getDiscoverableGroups = async (req, res) => {
  try {
    const myId = req.user._id;

    const groups = await Group.find({
      isDiscoverable: true,
      members: { $ne: myId },
    }).select("name members joinRequests createdBy");

    // On indique pour chaque groupe si une demande est déjà en attente
    const groupsWithStatus = groups.map((group) => ({
      _id: group._id,
      name: group.name,
      memberCount: group.members.length,
      createdBy: group.createdBy,
      requestPending: group.joinRequests.some(
        (u) => u.toString() === myId.toString(),
      ),
    }));

    res.status(200).json(groupsWithStatus);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Envoie une demande d'adhésion à un groupe découvrable
exports.requestToJoin = async (req, res) => {
  try {
    const { id } = req.params;
    const myId = req.user._id;

    const group = await Group.findById(id);
    if (!group) {
      return res.status(404).json({ message: "Groupe introuvable." });
    }
    if (!group.isDiscoverable) {
      return res.status(403).json({ message: "Ce groupe n'est pas découvrable." });
    }
    if (group.members.some((m) => m.toString() === myId.toString())) {
      return res.status(400).json({ message: "Tu es déjà membre de ce groupe." });
    }
    if (group.blockedMembers.some((u) => u.toString() === myId.toString())) {
      return res.status(403).json({ message: "Tu es bloqué dans ce groupe." });
    }
    if (group.pendingInvites.some((u) => u.toString() === myId.toString())) {
      return res.status(400).json({ message: "Tu as déjà une invitation en attente." });
    }
    if (group.joinRequests.some((u) => u.toString() === myId.toString())) {
      return res.status(400).json({ message: "Demande déjà envoyée." });
    }

    group.joinRequests.push(myId);
    await group.save();

    // On prévient le créateur du groupe en temps réel
    const creatorSocketId = getReceiverSocketId(group.createdBy.toString());
    if (creatorSocketId) {
      io.to(creatorSocketId).emit("joinRequestReceived", {
        groupId: group._id,
        groupName: group.name,
      });
    }

    res.status(200).json({ message: "Demande envoyée." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Accepte la demande d'adhésion d'un utilisateur (réservé au créateur)
exports.approveJoinRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    const group = await requireGroupCreator(req, res, id);
    if (!group) return;

    if (!group.joinRequests.some((u) => u.toString() === userId)) {
      return res.status(400).json({ message: "Aucune demande de cet utilisateur." });
    }
    const requestedUser = await User.findById(userId).select("_id");
    if (!requestedUser) return res.status(404).json({ message: "Utilisateur introuvable." });
    if (group.blockedMembers.some((u) => u.toString() === userId)) {
      return res.status(403).json({ message: "Cet utilisateur est bloqué dans le groupe." });
    }

    group.joinRequests = group.joinRequests.filter(
      (u) => u.toString() !== userId,
    );
    if (!group.members.some((u) => u.toString() === userId)) group.members.push(userId);
    await group.save();
    invalidateGroupCache?.(id);
    await group.populate("members", "username");
    await group.populate("joinRequests", "username");

    broadcastGroupUpdate(group);

    // On révèle à tout le monde les messages que cette personne avait envoyés
    // pendant qu'elle n'était pas encore membre (son "message de candidature")
    const Message = require("../models/message.model");
    const revealedMessages = await Message.find({
      group: id,
      sender: userId,
      pendingApproval: true,
    }).populate("replyTo", "text");

    if (revealedMessages.length > 0) {
      await Message.updateMany(
        { group: id, sender: userId, pendingApproval: true },
        { pendingApproval: false },
      );

      group.members.forEach((member) => {
        const memberId = member._id ? member._id.toString() : member.toString();
        const memberSocketId = getReceiverSocketId(memberId);
        if (memberSocketId) {
          revealedMessages.forEach((msg) => {
            io.to(memberSocketId).emit("newMessage", {
              ...msg.toObject(),
              pendingApproval: false,
            });
          });
        }
      });
    }

    // On prévient la personne acceptée, pour qu'elle voie apparaître le groupe
    const approvedSocketId = getReceiverSocketId(userId);
    if (approvedSocketId) {
      io.to(approvedSocketId).emit("joinRequestApproved", { group });
    }

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};

// Refuse la demande d'adhésion d'un utilisateur (réservé au créateur)
exports.rejectJoinRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    const group = await requireGroupCreator(req, res, id);
    if (!group) return;
    if (!group.joinRequests.some((u) => u.toString() === userId)) {
      return res.status(400).json({ message: "Aucune demande de cet utilisateur." });
    }

    group.joinRequests = group.joinRequests.filter(
      (u) => u.toString() !== userId,
    );
    await group.save();
    await group.populate("members", "username");
    await group.populate("joinRequests", "username");

    broadcastGroupUpdate(group);

    // On supprime le(s) message(s) de candidature de cette personne, puisqu'elle
    // n'a pas été acceptée : ils ne seront jamais vus par les autres membres
    const Message = require("../models/message.model");
    const rejectedMessages = await Message.find({
      group: id,
      sender: userId,
      pendingApproval: true,
    }).select("_id");
    await Message.deleteMany({ group: id, sender: userId, pendingApproval: true });

    const rejectedSocketId = getReceiverSocketId(userId);
    if (rejectedSocketId) {
      io.to(rejectedSocketId).emit("joinRequestRejected", {
        groupId: group._id,
        groupName: group.name,
      });
      rejectedMessages.forEach((msg) => {
        io.to(rejectedSocketId).emit("messageDeleted", { messageId: msg._id });
      });
    }

    res.status(200).json(group);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Erreur serveur." });
  }
};
