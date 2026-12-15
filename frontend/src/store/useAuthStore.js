// store/useAuthStore.js

// importation des bibliothèques nécessaires
import { create } from "zustand";
import { axiosInstance } from "@/lib/axios";
import { io } from "socket.io-client";

// Définition de l'URL du socket à partir des variables d'environnement
const SOCKET_URL = process.env.NEXT_PUBLIC_API_URL;

// Création du store d'authentification avec Zustand
export const useAuthStore = create((set, get) => ({
  onlineUsers: [],
  authUser: null,
  socket: null,
  onlinePollInterval: null,
  socketVisibilityHandler: null,
  isCheckingAuth: true,

  // Fonction pour vérifier l'authentification de l'utilisateur
  checkAuth: async () => {
    try {
      const res = await axiosInstance.get("/auth/me");
      set({ authUser: res.data, isCheckingAuth: false });
      get().connectSocket();
    } catch {
      set({ authUser: null, isCheckingAuth: false });
    }
  },

  // L'inscription crée un compte en attente de confirmation email.
  // Aucune session n'est ouverte avant la validation du lien reçu.
  signup: async (data) => {
    try {
      const res = await axiosInstance.post("/auth/signup", data);
      return {
        success: true,
        verificationRequired: !!res.data.verificationRequired,
        verificationEmailSent: !!res.data.verificationEmailSent,
        email: res.data.email,
        message: res.data.message,
      };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Fonction pour connecter un utilisateur existant
  login: async (data) => {
    try {
      const res = await axiosInstance.post("/auth/login", data);
      set({ authUser: res.data });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
        needsVerification: error.response?.data?.needsVerification || false,
      };
    }
  },

  // Confirme l'adresse email via le jeton reçu par lien, et connecte
  // directement l'utilisateur si c'est valide
  verifyEmail: async (token) => {
    try {
      const res = await axiosInstance.get(`/auth/verify-email/${token}`);
      set({ authUser: res.data });
      get().connectSocket();
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Redemande un email de confirmation (compte créé mais email jamais reçu)
  resendVerification: async (email) => {
    try {
      const res = await axiosInstance.post("/auth/resend-verification", { email });
      return { success: true, message: res.data.message };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Demande l'envoi d'un email de réinitialisation de mot de passe
  forgotPassword: async (email) => {
    try {
      const res = await axiosInstance.post("/auth/forgot-password", { email });
      return { success: true, message: res.data.message };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Définit le nouveau mot de passe via le jeton reçu par lien
  resetPassword: async (token, password) => {
    try {
      const res = await axiosInstance.post(`/auth/reset-password/${token}`, { password });
      return { success: true, message: res.data.message };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Fonction pour déconnecter l'utilisateur
  logout: async () => {
    await axiosInstance.post("/auth/logout");
    get().disconnectSocket();
    set({ authUser: null });
  },

  // Déconnecte tous les appareils connectés à ce compte (y compris celui-ci)
  logoutAllDevices: async () => {
    try {
      await axiosInstance.post("/auth/logout-all-devices");
      get().disconnectSocket();
      set({ authUser: null });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Fonction pour demander la permission de notification à l'utilisateur
  requestNotificationPermission: () => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  },

  // Fonction pour connecter le socket de l'utilisateur. Une seule instance
  // est conservée : Socket.IO gère lui-même les reconnexions et redemande un
  // jeton frais via auth() à chaque nouvelle négociation.
  connectSocket: () => {
    const { authUser, socket } = get();
    if (!authUser || typeof window === "undefined") return;

    if (socket) {
      // Ne crée jamais une deuxième instance pour remplacer une socket
      // momentanément déconnectée. Si elle n'est pas déjà en reconnexion,
      // on relance simplement cette même instance.
      if (!socket.connected && !socket.active) socket.connect();
      return;
    }

    const newSocket = io(SOCKET_URL, {
      autoConnect: false,
      auth: (callback) => {
        axiosInstance
          .get("/auth/socket-token")
          .then((res) => callback({ token: res.data.token }))
          .catch(() => callback({}));
      },
    });

    set({ socket: newSocket });

    newSocket.on("connect_error", (error) => {
      // Une session invalide ne pourra pas être réparée par une reconnexion.
      // Les erreurs réseau temporaires restent gérées par Socket.IO.
      if (error?.message === "AUTH_INVALID" && get().socket === newSocket) {
        get().disconnectSocket();
      }
    });

    const refreshOnlineUsers = async () => {
      if (get().socket !== newSocket || !newSocket.connected) return;
      try {
        const res = await axiosInstance.get("/users/online");
        if (get().socket === newSocket) set({ onlineUsers: res.data });
      } catch {
        // La présence sera actualisée à la prochaine diffusion ou vérification.
      }
    };

    newSocket.on("getOnlineUsers", (userIds) => {
      if (get().socket === newSocket) set({ onlineUsers: userIds });
    });
    newSocket.on("connect", refreshOnlineUsers);

    get().requestNotificationPermission();

    const interval = setInterval(refreshOnlineUsers, 10000);
    set({ onlinePollInterval: interval });

    // Un seul écouteur de visibilité pour toute la durée de la session.
    const visibilityHandler = () => {
      if (document.visibilityState !== "visible") return;
      const currentSocket = get().socket;
      if (currentSocket && !currentSocket.connected && !currentSocket.active) {
        currentSocket.connect();
      }
    };
    document.addEventListener("visibilitychange", visibilityHandler);
    set({ socketVisibilityHandler: visibilityHandler });

    newSocket.connect();
  },

  // Arrête proprement tous les éléments associés à la connexion : socket,
  // sondage de présence et écouteur de visibilité.
  disconnectSocket: () => {
    const { socket, onlinePollInterval, socketVisibilityHandler } = get();
    if (onlinePollInterval) clearInterval(onlinePollInterval);
    if (socketVisibilityHandler && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", socketVisibilityHandler);
    }
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }
    set({
      socket: null,
      onlinePollInterval: null,
      socketVisibilityHandler: null,
      onlineUsers: [],
    });
  },

  // Fonction pour mettre à jour la photo de profil
  updateProfile: async (file) => {
    const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];
    if (!file || !allowedTypes.includes(file.type?.toLowerCase())) {
      return { success: false, message: "Format d'image non pris en charge." };
    }
    if (file.size > 5 * 1024 * 1024) {
      return { success: false, message: "La photo de profil ne doit pas dépasser 5 Mo." };
    }
    try {
      const formData = new FormData();
      formData.append("avatar", file);
      const res = await axiosInstance.put("/users/profile", formData);
      set({ authUser: res.data });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Fonction pour changer le mot de passe
  changePassword: async (currentPassword, newPassword) => {
    try {
      await axiosInstance.put("/users/change-password", {
        currentPassword,
        newPassword,
      });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Fonction pour supprimer définitivement le compte
  deleteAccount: async (password) => {
    try {
      await axiosInstance.delete("/users/account", { data: { password } });
      get().disconnectSocket();
      set({ authUser: null });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Télécharge une sauvegarde complète du compte : profil, contacts,
  // groupes, tous les messages (depuis le serveur), et toutes les
  // préférences propres à cet appareil (surnoms, étiquettes, couleur,
  // sonnerie, fonds d'écran, listes de diffusion...), regroupées
  // automatiquement en cherchant toutes les clés locales de l'application
  exportAccountData: async () => {
    try {
      const res = await axiosInstance.get("/users/export-data");

      const preferences = {};
      if (typeof window !== "undefined") {
        Object.keys(localStorage)
          .filter((key) => key.startsWith("chat"))
          .forEach((key) => {
            try {
              preferences[key] = JSON.parse(localStorage.getItem(key));
            } catch {
              preferences[key] = localStorage.getItem(key);
            }
          });
      }

      const fullExport = { ...res.data, preferences };

      const blob = new Blob([JSON.stringify(fullExport, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pladichat-export-${new Date().toISOString().split("T")[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);

      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Fonction pour bloquer ou débloquer un utilisateur (bascule automatique)
  toggleBlockUser: async (userId) => {
    try {
      const res = await axiosInstance.put(`/users/block/${userId}`);
      set({
        authUser: {
          ...get().authUser,
          blockedUsers: res.data.blockedUsers,
        },
        // Si on débloque depuis la page de profil, on retire aussi
        // l'entrée de la liste détaillée affichée là-bas
        blockedUsersList: res.data.blocked
          ? get().blockedUsersList
          : get().blockedUsersList.filter((u) => u._id !== userId),
      });
      return { success: true, blocked: res.data.blocked };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Coupe ou réactive les notifications push pour une conversation précise
  // (id d'un contact ou d'un groupe). Stocké côté serveur, car c'est le
  // serveur qui décide d'envoyer ou non une notification push.
  toggleMuteConversation: async (conversationId) => {
    try {
      const res = await axiosInstance.put(`/users/mute/${conversationId}`);
      const current = get().authUser?.mutedConversations || [];
      set({
        authUser: {
          ...get().authUser,
          mutedConversations: res.data.muted
            ? [...current, conversationId]
            : current.filter((id) => id !== conversationId),
        },
      });
      return res.data.muted;
    } catch (error) {
      console.error(error);
      return get().authUser?.mutedConversations?.includes(conversationId) || false;
    }
  },

  // Cache (ou réaffiche) mon propre statut "en ligne" à un contact précis
  toggleHideOnlineStatus: async (contactId) => {
    try {
      const res = await axiosInstance.put(`/users/hide-online-status/${contactId}`);
      const current = get().authUser?.hiddenFromOnlineStatus || [];
      set({
        authUser: {
          ...get().authUser,
          hiddenFromOnlineStatus: res.data.hidden
            ? [...current, contactId]
            : current.filter((id) => id !== contactId),
        },
      });
      return res.data.hidden;
    } catch (error) {
      console.error(error);
      return get().authUser?.hiddenFromOnlineStatus?.includes(contactId) || false;
    }
  },

  // Met à jour le mode "ne pas déranger" (activation et/ou plage horaire).
  // Capture automatiquement le décalage de fuseau horaire actuel du
  // navigateur, pour que le serveur puisse comparer correctement même s'il
  // tourne lui-même dans un autre fuseau.
  // Active le mode "ne pas déranger" jusqu'à une date/heure précise
  // (passer null pour le désactiver manuellement avant l'échéance) — se
  // désactive de toute façon tout seul une fois cette date dépassée
  updateDoNotDisturb: async (until) => {
    try {
      const res = await axiosInstance.put("/users/do-not-disturb", { until });
      set({
        authUser: { ...get().authUser, doNotDisturb: res.data.doNotDisturb },
      });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Récupère les statistiques personnelles (messages envoyés, contact et
  // groupe les plus actifs, etc.), calculées à la demande côté serveur
  myStats: null,
  getMyStats: async () => {
    try {
      const res = await axiosInstance.get("/users/my-stats");
      set({ myStats: res.data });
    } catch (error) {
      console.error(error);
    }
  },

  // Change le nom d'utilisateur du compte connecté
  updateUsername: async (username) => {
    try {
      const res = await axiosInstance.put("/users/username", { username });
      set({ authUser: res.data });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Change l'adresse email du compte connecté
  updateEmail: async (email) => {
    try {
      const res = await axiosInstance.put("/users/email", { email });
      set({ authUser: res.data });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Règle (ou désactive avec 0) la durée d'autodestruction des messages
  // qu'on envoie soi-même dans une conversation précise
  setDisappearingTimer: async (conversationId, seconds) => {
    try {
      const res = await axiosInstance.put(`/users/disappearing-timer/${conversationId}`, {
        seconds,
      });
      set({
        authUser: {
          ...get().authUser,
          disappearingTimers: res.data.disappearingTimers,
        },
      });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Erreur",
      };
    }
  },

  // Liste détaillée des utilisateurs bloqués, pour la page de profil
  blockedUsersList: [],
  getBlockedUsersList: async () => {
    try {
      const res = await axiosInstance.get("/users/blocked-list");
      set({ blockedUsersList: res.data.blockedUsers });
    } catch (error) {
      console.error(error);
    }
  },
}));
