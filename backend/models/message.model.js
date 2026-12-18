// message.model.js

// Importation de Mongoose.
const mongoose = require("mongoose");

// Définition du schéma de message.
const messageSchema = new mongoose.Schema(
  {
    // Référence à l'utilisateur qui envoie le message.
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // Référence à l'utilisateur qui reçoit le message.
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    // Référence au groupe dans lequel le message est envoyé.
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
    },

    // Contenu textuel du message.
    text: {
      type: String,
      trim: true,
    },

    // URL ou chemin du fichier audio joint.
    audio: {
      type: String,
      default: "",
    },

    // URL ou chemin de l'image jointe.
    image: {
      type: String,
      default: "",
    },

    // Pièce jointe générique (documents, vidéos et nouveaux formats).
    // Les champs image/audio historiques restent présents pour compatibilité.
    attachment: {
      url: { type: String, default: '' },
      name: { type: String, default: '' },
      mimeType: { type: String, default: '' },
      size: { type: Number, default: 0 },
      kind: { type: String, enum: ['image', 'audio', 'video', 'file', ''], default: '' },
    },

    // État d'avancement de la distribution du message.
    status: {
      type: String,
      enum: ["sent", "delivered", "read"],
      default: "sent",
    },

    // Date et heure précises de la lecture du message.
    readAt: {
      type: Date,
      default: null,
    },

    // Liste des membres du groupe ayant vu ce message précis (contrairement
    // à "status"/"readAt" ci-dessus, qui ne retiennent qu'un lu générique ;
    // utilisé uniquement pour les messages de groupe, pour afficher "Vu par
    // Untel, Untel")
    readBy: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Liste des réactions et émojis laissés par les utilisateurs.
    reactions: [
      {
        emoji: { type: String, required: true },
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
      },
    ],

    pinnedAt: {
      type: Date,
      default: null,
    },

    pinnedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Métadonnées extraites pour l'aperçu visuel d'un lien web.
    linkPreview: {
      url: String,
      title: String,
      description: String,
      image: String,
    },

    // Indicateur de mise en attente de modération ou de validation.
    pendingApproval: {
      type: Boolean,
      default: false,
    },

    // Indicateur stipulant si le contenu textuel a été modifié après envoi.
    edited: {
      type: Boolean,
      default: false,
    },

    // Historique des versions précédentes du texte, avant chaque
    // modification (la version actuelle, elle, reste dans le champ "text"
    // ci-dessus) — permet d'afficher "voir les modifications précédentes"
    editHistory: [
      {
        text: String,
        editedAt: Date,
      },
    ],

    // Référence au message d'origine en cas de réponse ciblée.
    replyTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },

    // Date d'expiration (messages éphémères) : si définie, MongoDB
    // supprime automatiquement ce document une fois cette date passée (voir
    // l'index TTL juste en dessous). Reste à null pour un message normal.
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  // Options du schéma pour la gestion automatique des dates de création et de modification.
  { timestamps: true }
);

// Exportation du modèle Mongoose pour l'utiliser dans l'application.
// Index TTL : MongoDB vérifie périodiquement (environ toutes les 60
// secondes) les documents dont "expiresAt" est dépassé, et les supprime
// automatiquement. expireAfterSeconds: 0 = suppression exactement à la
// date indiquée par expiresAt (pas de délai supplémentaire).
messageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Indexes composites alignés sur les requêtes réellement utilisées par les
// conversations : historique privé dans les deux sens, historique de groupe,
// dernier message et compteur des messages non lus. Ils évitent les scans
// complets de la collection lorsque l'historique grandit.
messageSchema.index({ sender: 1, receiver: 1, createdAt: -1 });
messageSchema.index({ receiver: 1, sender: 1, createdAt: -1 });
messageSchema.index({ group: 1, createdAt: -1 });
messageSchema.index({ receiver: 1, sender: 1, status: 1 });
messageSchema.index({ group: 1, sender: 1, status: 1 });

module.exports = mongoose.model("Message", messageSchema);
