// group.model.js

// Importation du module Mongoose
const mongoose = require("mongoose");

// Définition du schéma principal pour la collection des groupes
const groupSchema = new mongoose.Schema(
  {
    // Nom officiel du groupe de discussion
    name: {
      type: String,
      required: true,
      trim: true,
    },

    // Tableau des identifiants des utilisateurs membres actifs du groupe
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Tableau des identifiants des utilisateurs exclus ou bannis du groupe
    blockedMembers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Membres promus co-administrateurs par le créateur : peuvent gérer
    // les membres, renommer le groupe et le rendre découvrable, mais ne
    // peuvent pas supprimer le groupe ni retirer/bloquer le créateur
    admins: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Membres invités (via "Ajouter des membres" ou à la création) mais
    // qui n'ont pas encore accepté : ils ne font pas partie de "members"
    // tant qu'ils n'ont pas répondu, donc ne voient pas encore le groupe
    // ni ses messages
    pendingInvites: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Indicateur rendant le groupe visible et accessible via une recherche publique
    isDiscoverable: {
      type: Boolean,
      default: false,
    },

    // Tableau des identifiants des utilisateurs en attente d'approbation pour rejoindre le groupe
    joinRequests: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    // Identifiant de l'utilisateur qui a initialement créé le groupe
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  // Injection automatique des propriétés temporelles de création et de modification du groupe
  { timestamps: true },
);

// Index sur le tableau members : utilisé pour charger les groupes d'un utilisateur.
groupSchema.index({ members: 1 });
// Index pour l'exploration des groupes publics/découvrables.
groupSchema.index({ isDiscoverable: 1, createdAt: -1 });

// Publication et exportation du modèle fonctionnel sous l'entité Group
module.exports = mongoose.model("Group", groupSchema);
