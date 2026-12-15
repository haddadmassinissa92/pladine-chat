"use client";

type User = {
  _id: string;
  username: string;
  email: string;
  avatar: string;
  lastMessage?: {
    text?: string;
    image?: string;
    audio?: string;
    createdAt: string;
    sender: string;
  } | null;
  unreadCount?: number;
};

type Group = {
  _id: string;
  name: string;
  members: User[];
  lastMessage?: {
    text?: string;
    image?: string;
    audio?: string;
    createdAt: string;
    sender: { _id: string; username: string } | string;
  } | null;
  unreadCount?: number;
};

type DiscoverableGroup = {
  _id: string;
  name: string;
  memberCount: number;
  requestPending: boolean;
  createdBy: string;
};

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Search, Plus, Palette, Camera, Moon, Bell, BellOff, Lock, LogOut, Trash2, UserPlus, X, Music, Volume2, UserCheck, Pencil, Ban, Link as LinkIcon, EyeOff, QrCode, Compass, Megaphone, SendHorizontal, Download, Clock, Reply, Smile, BarChart3 } from "lucide-react";
import imageCompression from "browser-image-compression";
import { useChatStore } from "@/store/useChatStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useCallStore } from "@/store/useCallStore";
import Avatar from "./Avatar";
import EmojiPicker from "./EmojiPicker";
import CallModal from "./CallModal";
import {
  WALLPAPERS,
  WALLPAPER_CATEGORY_LABELS,
  getGlobalWallpaper,
  setGlobalWallpaper,
  setGlobalWallpaperImage,
} from "@/lib/wallpaper";
import { RINGTONES, getRingtone, setRingtone } from "@/lib/ringtone";
import {
  NOTIFICATION_SOUNDS,
  getDefaultNotificationSound,
  setDefaultNotificationSound,
  playNotificationSound,
} from "@/lib/notificationSound";
import { ACCENT_COLORS, getAccentColor, setAccentColor } from "@/lib/accentColor";
import {
  subscribeToPushNotifications,
  unsubscribeFromPushNotifications,
  isPushSubscribed,
} from "@/lib/push";
import {
  isConversationHidden,
  isConversationPinned,
  unhideConversation,
  getNickname,
  isConversationManuallyUnread,
  clearManuallyUnread,
} from "@/lib/conversationSettings";
import { getDraft } from "@/lib/drafts";
import { getContactTag, getAllUsedTags } from "@/lib/contactTags";
import {
  getBroadcastLists,
  saveBroadcastList,
  deleteBroadcastList,
} from "@/lib/broadcastLists";

function formatLastMessage(
  msg:
    | {
        text?: string;
        image?: string;
        audio?: string;
      }
    | null
    | undefined,
): string {
  if (!msg) return "";
  if (msg.image) return "📷 Photo";
  if (msg.audio) return "🎤 Message vocal";
  return msg.text || "";
}

function formatTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return date.toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

function toggleTheme(): boolean {
  const html = document.documentElement;
  const isDark = html.classList.toggle("dark");
  localStorage.setItem("theme", isDark ? "dark" : "light");
  return isDark;
}

// Vérifie si le mode "ne pas déranger" est actuellement actif, pour couper
// le son de notification en local sans attendre un aller-retour serveur.
// Se désactive tout seul dès que la date "until" est dépassée.
function isCurrentlyInDoNotDisturb(dnd?: { until?: string | null }): boolean {
  if (!dnd?.until) return false;
  return new Date(dnd.until) > new Date();
}

export default function Sidebar() {
  const {
    users,
    getUsers,
    hasMoreUsers,
    isLoadingMoreUsers,
    loadMoreUsers,
    selectedUser,
    setSelectedUser,
    isUsersLoading,
    groups,
    getGroups,
    selectedGroup,
    setSelectedGroup,
    createGroup,
    discoverableGroups,
    isLoadingDiscoverableGroups,
    getDiscoverableGroups,
    requestToJoinGroup,
    discoverResults,
    isDiscovering,
    discoverUsers,
    addContact,
    contactRequests,
    getContactRequests,
    acceptContactRequest,
    declineContactRequest,
    sentContactRequests,
    typingUserIds,
    handleGlobalUserTyping,
    handleGlobalUserStopTyping,
    typingGroupSenders,
    handleGlobalGroupUserTyping,
    handleGlobalGroupUserStopTyping,
    globalSearchResults,
    isGlobalSearching,
    searchAllConversations,
    clearGlobalSearchResults,
    getSentContactRequests,
    cancelContactRequest,
    previewDiscoverableGroup,
    pendingGroupInvites,
    getPendingGroupInvites,
    respondToGroupInvite,
    sendBroadcastMessage,
    getQuickPreviewMessages,
    sendQuickReply,
    scheduledMessages,
    getScheduledMessages,
    cancelScheduledMessage,
  } = useChatStore();
  const {
    onlineUsers,
    authUser,
    logout,
    logoutAllDevices,
    updateProfile,
    socket,
    changePassword,
    deleteAccount,
    exportAccountData,
    updateUsername,
    updateEmail,
    blockedUsersList,
    getBlockedUsersList,
    toggleBlockUser,
    toggleMuteConversation,
    updateDoNotDisturb,
    myStats,
    getMyStats,
  } = useAuthStore();
  const {
    handleIncomingCall,
    handleCallAccepted,
    handleIceCandidate,
    handleCallRejected,
    handleCallEnded,
    handleRemoteCameraToggled,
    handleGroupCameraToggled,
    handleCallUnavailable,
    handleIncomingGroupCall,
    handleGroupCallParticipants,
    handleGroupCallOffer,
    handleGroupCallAnswer,
    handleGroupIceCandidate,
    handleUserJoinedGroupCall,
    handleUserLeftGroupCall,
    handleCallUpgradedToGroup,
  } = useCallStore();

  const [search, setSearch] = useState("");
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [showMyProfile, setShowMyProfile] = useState(false);
  const [showMyProfileZoom, setShowMyProfileZoom] = useState(false);
  const [showBlockedUsers, setShowBlockedUsers] = useState(false);
  const [showQrCodeOnly, setShowQrCodeOnly] = useState(false);
  const [showBroadcastLists, setShowBroadcastLists] = useState(false);
  const [broadcastListsData, setBroadcastListsData] = useState<
    { id: string; name: string; memberIds: string[] }[]
  >([]);
  const [editingBroadcastList, setEditingBroadcastList] = useState<{
    id: string | null;
    name: string;
    memberIds: string[];
  } | null>(null);
  const [composingBroadcast, setComposingBroadcast] = useState<{
    id: string;
    name: string;
    memberIds: string[];
  } | null>(null);
  const [broadcastText, setBroadcastText] = useState("");
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [broadcastSentFeedback, setBroadcastSentFeedback] = useState("");

  const handleToggleBroadcastMember = (userId: string) => {
    setEditingBroadcastList((prev) =>
      prev
        ? {
            ...prev,
            memberIds: prev.memberIds.includes(userId)
              ? prev.memberIds.filter((id) => id !== userId)
              : [...prev.memberIds, userId],
          }
        : prev,
    );
  };

  const handleSaveBroadcastList = () => {
    if (!editingBroadcastList || !editingBroadcastList.name.trim()) return;
    saveBroadcastList(
      editingBroadcastList.name.trim(),
      editingBroadcastList.memberIds,
      editingBroadcastList.id,
    );
    setBroadcastListsData(getBroadcastLists());
    setEditingBroadcastList(null);
  };

  const handleDeleteBroadcastList = (id: string) => {
    deleteBroadcastList(id);
    setBroadcastListsData(getBroadcastLists());
  };

  const [isExportingAccount, setIsExportingAccount] = useState(false);
  const handleExportAccount = async () => {
    setIsExportingAccount(true);
    await exportAccountData();
    setIsExportingAccount(false);
  };

  const [showScheduledMessages, setShowScheduledMessages] = useState(false);

  // Réponse rapide depuis la liste : répondre à un contact ou un groupe sans
  // ouvrir toute la conversation. Déclenchée par une icône au survol sur
  // ordinateur, ou un clic long sur mobile (pas de survol/clic droit là-bas).
  const [quickReplyTarget, setQuickReplyTarget] = useState<{
    id: string;
    name: string;
    avatar?: string;
    isGroup: boolean;
  } | null>(null);
  const [quickReplyMessages, setQuickReplyMessages] = useState<
    { _id: string; text: string; image?: string; audio?: string; sender: string }[]
  >([]);
  const [isLoadingQuickReply, setIsLoadingQuickReply] = useState(false);
  const [quickReplyText, setQuickReplyText] = useState("");
  const [isSendingQuickReply, setIsSendingQuickReply] = useState(false);
  const [showQuickReplyEmoji, setShowQuickReplyEmoji] = useState(false);
  const handleQuickReplyEmojiSelect = (emoji: string) => {
    setQuickReplyText((prev) => prev + emoji);
  };
  const quickReplyLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleOpenQuickReply = async (
    id: string,
    name: string,
    avatar: string | undefined,
    isGroup: boolean,
  ) => {
    setQuickReplyTarget({ id, name, avatar, isGroup });
    setQuickReplyText("");
    setShowQuickReplyEmoji(false);
    setIsLoadingQuickReply(true);
    const preview = await getQuickPreviewMessages(id, isGroup);
    setQuickReplyMessages(preview);
    setIsLoadingQuickReply(false);
  };

  const handleQuickReplyLongPressStart = (
    id: string,
    name: string,
    avatar: string | undefined,
    isGroup: boolean,
  ) => {
    quickReplyLongPressTimer.current = setTimeout(() => {
      handleOpenQuickReply(id, name, avatar, isGroup);
    }, 500);
  };
  const handleQuickReplyLongPressEnd = () => {
    if (quickReplyLongPressTimer.current) clearTimeout(quickReplyLongPressTimer.current);
  };

  const handleSendQuickReply = async () => {
    if (!quickReplyTarget || !quickReplyText.trim()) return;
    setIsSendingQuickReply(true);
    const result = await sendQuickReply(
      quickReplyTarget.id,
      quickReplyTarget.isGroup,
      quickReplyText.trim(),
    );
    setIsSendingQuickReply(false);
    if (result.success) {
      setQuickReplyTarget(null);
      getUsers();
      getGroups();
    }
  };

  const [showDndMenu, setShowDndMenu] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const handleSetDnd = async (hoursFromNow: number | null) => {
    if (hoursFromNow === null) {
      await updateDoNotDisturb(null);
    } else {
      const until = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
      await updateDoNotDisturb(until.toISOString());
    }
    setShowDndMenu(false);
  };
  const handleSetDndUntilTomorrowMorning = async () => {
    const until = new Date();
    until.setDate(until.getDate() + 1);
    until.setHours(9, 0, 0, 0);
    await updateDoNotDisturb(until.toISOString());
    setShowDndMenu(false);
  };

  const handleSendBroadcast = async () => {
    if (!composingBroadcast || !broadcastText.trim()) return;
    setIsSendingBroadcast(true);
    const result = await sendBroadcastMessage(
      broadcastText.trim(),
      composingBroadcast.memberIds,
    );
    setIsSendingBroadcast(false);
    setBroadcastText("");
    setBroadcastSentFeedback(
      result.success
        ? `Envoyé à ${result.sentCount} personne${result.sentCount > 1 ? "s" : ""}.`
        : `Envoyé à ${result.sentCount}, échec pour ${result.failedCount}.`,
    );
    setTimeout(() => setBroadcastSentFeedback(""), 3000);
  };

  const [showLogoutAllConfirm, setShowLogoutAllConfirm] = useState(false);
  const [isLoggingOutAll, setIsLoggingOutAll] = useState(false);
  const handleLogoutAllDevices = async () => {
    setIsLoggingOutAll(true);
    await logoutAllDevices();
    setIsLoggingOutAll(false);
    setShowLogoutAllConfirm(false);
  };
  const [showMutedList, setShowMutedList] = useState(false);
  const [showSentRequests, setShowSentRequests] = useState(false);
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState("");
  const [emailError, setEmailError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);

  const handleSaveUsername = async () => {
    const result = await updateUsername(usernameDraft);
    if (result.success) {
      setIsEditingUsername(false);
      setUsernameError("");
    } else {
      setUsernameError(result.message);
    }
  };

  const handleSaveEmail = async () => {
    const result = await updateEmail(emailDraft);
    if (result.success) {
      setIsEditingEmail(false);
      setEmailError("");
    } else {
      setEmailError(result.message);
    }
  };

  const shareLink = authUser?.username
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/add/${encodeURIComponent(authUser.username)}`
    : "";

  const handleCopyShareLink = () => {
    navigator.clipboard.writeText(shareLink).then(() => {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    });
  };
  const [showRingtoneMenu, setShowRingtoneMenu] = useState(false);
  const [showHiddenConversations, setShowHiddenConversations] = useState(false);
  const [selectedRingtone, setSelectedRingtone] = useState(() => getRingtone());
  const handleRingtoneChange = (id: string) => {
    setRingtone(id);
    setSelectedRingtone(id);
  };
  const [selectedNotificationSound, setSelectedNotificationSound] = useState(() =>
    getDefaultNotificationSound()
  );
  const [showNotificationSoundMenu, setShowNotificationSoundMenu] = useState(false);
  const handleDefaultNotificationSoundChange = (id: string) => {
    setDefaultNotificationSound(id);
    setSelectedNotificationSound(id);
  };
  const [selectedAccent, setSelectedAccent] = useState(() => getAccentColor());
  const handleAccentChange = (id: string) => {
    setAccentColor(id);
    setSelectedAccent(id);
  };
  const [uploading, setUploading] = useState(false);
  const [avatarUploadError, setAvatarUploadError] = useState("");
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [isDarkMode, setIsDarkMode] = useState(
    () =>
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark"),
  );
  // État des notifications push : vérifie au chargement si on est déjà abonné
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);

  useEffect(() => {
    isPushSubscribed().then(setPushEnabled);
  }, []);

  const handleTogglePush = async () => {
    setPushLoading(true);
    try {
      if (pushEnabled) {
        const result = await unsubscribeFromPushNotifications();
        if (result.success) setPushEnabled(false);
        else if (result.message) alert(result.message);
      } else {
        const result = await subscribeToPushNotifications();
        if (result.success) {
          setPushEnabled(true);
        } else if (result.message) {
          alert(result.message);
        }
      }
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Impossible de modifier les notifications push.",
      );
    } finally {
      setPushLoading(false);
    }
  };

  // Découverte de groupes publics et demandes d'adhésion
  const [showDiscoverGroups, setShowDiscoverGroups] = useState(false);

  // Déclenche une recherche côté serveur (sur toute la base) à chaque
  // changement du champ, avec un léger délai pour ne pas spammer l'API
  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      getUsers(value);
    }, 300);
  };

  // Recherche dans l'annuaire complet (modale "Ajouter un contact"), avec le
  // même principe de délai que la recherche dans ses propres contacts
  const [showAddContact, setShowAddContact] = useState(false);
  const [addContactSearch, setAddContactSearch] = useState("");
  const addContactDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleAddContactSearchChange = (value: string) => {
    setAddContactSearch(value);
    if (addContactDebounceRef.current) clearTimeout(addContactDebounceRef.current);
    addContactDebounceRef.current = setTimeout(() => {
      discoverUsers(value);
    }, 300);
  };
  const handleAddContact = async (userId: string) => {
    await addContact(userId);
  };

  // Recherche globale dans toutes les conversations à la fois
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [globalSearchType, setGlobalSearchType] = useState<string | null>(null);
  const globalSearchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleGlobalSearchChange = (value: string) => {
    setGlobalSearchQuery(value);
    if (globalSearchDebounceRef.current) clearTimeout(globalSearchDebounceRef.current);
    globalSearchDebounceRef.current = setTimeout(() => {
      searchAllConversations(value, globalSearchType || undefined);
    }, 300);
  };
  const handleGlobalSearchTypeChange = (type: string | null) => {
    // Annule toute recherche textuelle en attente (débounce précédent),
    // sinon elle pourrait se déclencher juste après et écraser ces
    // résultats filtrés par un ancien filtre périmé
    if (globalSearchDebounceRef.current) clearTimeout(globalSearchDebounceRef.current);
    setGlobalSearchType(type);
    searchAllConversations(globalSearchQuery, type || undefined);
  };
  const handleGlobalSearchResultClick = (result: {
    sender: { _id: string };
    receiver?: { _id: string };
    group?: { _id: string };
  }) => {
    if (result.group) {
      const fullGroup = groups.find((g: Group) => g._id === result.group?._id);
      if (fullGroup) {
        setSelectedUser(null);
        setSelectedGroup(fullGroup);
      }
    } else {
      const otherId = result.sender._id === authUser?._id ? result.receiver?._id : result.sender._id;
      const fullUser = users.find((u: User) => u._id === otherId);
      if (fullUser) {
        setSelectedGroup(null);
        setSelectedUser(fullUser);
      }
    }
    setShowGlobalSearch(false);
    setGlobalSearchQuery("");
    clearGlobalSearchResults();
  };

  const handleOpenDiscoverGroups = () => {
    setShowDiscoverGroups(true);
    getDiscoverableGroups();
  };

  const handleRequestToJoin = async (groupId: string) => {
    await requestToJoinGroup(groupId);
  };

  // Détecte l'arrivée en bas de la liste des contacts/groupes, pour charger
  // automatiquement la page de contacts suivante (défilement infini)
  const handleContactsScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distanceFromBottom < 100 && hasMoreUsers && !isLoadingMoreUsers) {
      loadMoreUsers();
    }
  };

  // Ouvre la conversation d'un groupe découvrable (aperçu, sans en être membre) :
  // permet d'écrire un message de candidature, en refermant la modale de découverte
  const handlePreviewGroup = (group: DiscoverableGroup) => {
    previewDiscoverableGroup(group);
    setShowDiscoverGroups(false);
  };

  // Thème de fond par défaut, appliqué à toutes les discussions sans réglage propre
  const [globalWallpaper, setGlobalWallpaperState] = useState(() =>
    getGlobalWallpaper(),
  );
  const [showGlobalWallpaperMenu, setShowGlobalWallpaperMenu] = useState(false);
  const globalWallpaperFileInputRef = useRef<HTMLInputElement>(null);

  const handleGlobalWallpaperChange = (id: string) => {
    setGlobalWallpaperState(id);
    setGlobalWallpaper(id);
    setShowGlobalWallpaperMenu(false);
  };

  const handleGlobalWallpaperImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 0.3,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
      });
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        setGlobalWallpaperImage(dataUrl);
        handleGlobalWallpaperChange("custom");
      };
      reader.readAsDataURL(compressed);
    } catch (error) {
      console.error("Erreur de compression du fond:", error);
    }
  };

  useEffect(() => {
    getUsers();
    getGroups();
    getContactRequests();
    getPendingGroupInvites();
  }, [getUsers, getGroups, getContactRequests, getPendingGroupInvites]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      getUsers();
      getGroups();
    };
    const handleNewMessage = (msg: { sender?: string; group?: string }) => {
      refresh();
      // Une conversation "supprimée" localement réapparaît dès qu'un
      // nouveau message y arrive, comme sur WhatsApp
      unhideConversation(msg.group || msg.sender || "");

      // Joue le son de notification propre à cette conversation, sauf si
      // c'est nous-même qui venons d'envoyer ce message, si les
      // notifications sont coupées pour cette conversation précise, ou si
      // le mode "ne pas déranger" est actuellement actif.
      // On relit l'état actuel du store (plutôt que la variable "authUser"
      // de la fermeture de ce composant) pour toujours avoir la dernière
      // liste de conversations en sourdine, même si elle vient de changer
      // sans recharger la page.
      const currentAuthUser = useAuthStore.getState().authUser;
      const conversationId = msg.group || msg.sender || "";
      const isMuted = (currentAuthUser?.mutedConversations || []).includes(conversationId);
      const isDnd = isCurrentlyInDoNotDisturb(currentAuthUser?.doNotDisturb);
      if (msg.sender !== currentAuthUser?._id && !isMuted && !isDnd) {
        playNotificationSound(conversationId);
      }
    };
    socket.on("newMessage", handleNewMessage);
    socket.on("conversationCleared", refresh);
    socket.on("messagesRead", refresh);

    // Un groupe a été renommé, ou des membres y ont été ajoutés/retirés/bloqués :
    // on rafraîchit la liste pour refléter le changement (utile même quand ce
    // groupe n'est pas la conversation actuellement ouverte)
    socket.on("groupUpdated", refresh);
    socket.on("groupInviteReceived", getPendingGroupInvites);

    // On a été retiré d'un groupe : on rafraîchit la liste (il disparaîtra),
    // et si on avait cette conversation ouverte, on la referme
    const handleRemovedFromGroup = ({ groupId }: { groupId: string }) => {
      refresh();
      if (selectedGroup?._id === groupId) {
        setSelectedGroup(null);
      }
    };
    socket.on("removedFromGroup", handleRemovedFromGroup);

    // Une demande d'adhésion à l'un de nos groupes vient d'arriver : on
    // rafraîchit la liste (elle contient déjà les demandes en attente) et on
    // notifie si l'onglet est en arrière-plan
    const handleJoinRequestReceived = ({
      groupName,
    }: {
      groupId: string;
      groupName: string;
    }) => {
      refresh();
      if (
        document.hidden &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification("Nouvelle demande d'adhésion", {
          body: `Quelqu'un souhaite rejoindre "${groupName}"`,
        });
      }
    };
    socket.on("joinRequestReceived", handleJoinRequestReceived);

    // Notre demande d'adhésion a été acceptée : le groupe apparaît dans notre liste,
    // et si on avait l'aperçu de ce groupe ouvert, on bascule vers la vraie
    // conversation (avec les vrais membres, messages, etc.)
    const handleJoinRequestApproved = ({
      group,
    }: {
      group: Group & { _id: string };
    }) => {
      refresh();
      if (selectedGroup?._id === group._id) {
        setSelectedGroup(group);
      }
    };
    socket.on("joinRequestApproved", handleJoinRequestApproved);

    // Notre demande d'adhésion a été refusée : simple information
    const handleJoinRequestRejected = ({
      groupName,
    }: {
      groupId: string;
      groupName: string;
    }) => {
      if (
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification("Demande refusée", {
          body: `Ta demande pour rejoindre "${groupName}" a été refusée.`,
        });
      }
    };
    socket.on("joinRequestRejected", handleJoinRequestRejected);

    // --- Écouteurs d'appel privé (1-à-1) ---
    socket.on("incomingCall", handleIncomingCall);
    socket.on("callAccepted", handleCallAccepted);
    socket.on("iceCandidate", handleIceCandidate);
    socket.on("callRejected", handleCallRejected);
    socket.on("callEnded", handleCallEnded);
    socket.on("callUnavailable", handleCallUnavailable);
    socket.on("cameraToggled", handleRemoteCameraToggled);
    socket.on("groupCameraToggled", handleGroupCameraToggled);
    socket.on("userTyping", handleGlobalUserTyping);
    socket.on("userStopTyping", handleGlobalUserStopTyping);
    socket.on("groupUserTyping", handleGlobalGroupUserTyping);
    socket.on("groupUserStopTyping", handleGlobalGroupUserStopTyping);
    socket.on("contactRequestReceived", getContactRequests);
    socket.on("contactRequestAccepted", refresh);

    // --- Écouteurs d'appel de groupe ---
    socket.on("incomingGroupCall", handleIncomingGroupCall);
    socket.on("groupCallParticipants", handleGroupCallParticipants);
    socket.on("incomingGroupCallOffer", handleGroupCallOffer);
    socket.on("groupCallAnswerReceived", handleGroupCallAnswer);
    socket.on("groupIceCandidate", handleGroupIceCandidate);
    socket.on("userJoinedGroupCall", handleUserJoinedGroupCall);
    socket.on("userLeftGroupCall", handleUserLeftGroupCall);
    socket.on("callUpgradedToGroup", handleCallUpgradedToGroup);

    return () => {
      socket.off("newMessage", handleNewMessage);
      socket.off("conversationCleared", refresh);
      socket.off("messagesRead", refresh);
      socket.off("groupUpdated", refresh);
      socket.off("groupInviteReceived", getPendingGroupInvites);
      socket.off("removedFromGroup", handleRemovedFromGroup);
      socket.off("joinRequestReceived", handleJoinRequestReceived);
      socket.off("joinRequestApproved", handleJoinRequestApproved);
      socket.off("joinRequestRejected", handleJoinRequestRejected);
      socket.off("incomingCall", handleIncomingCall);
      socket.off("callAccepted", handleCallAccepted);
      socket.off("iceCandidate", handleIceCandidate);
      socket.off("callRejected", handleCallRejected);
      socket.off("callEnded", handleCallEnded);
      socket.off("callUnavailable", handleCallUnavailable);
      socket.off("cameraToggled", handleRemoteCameraToggled);
      socket.off("groupCameraToggled", handleGroupCameraToggled);
      socket.off("userTyping", handleGlobalUserTyping);
      socket.off("userStopTyping", handleGlobalUserStopTyping);
      socket.off("groupUserTyping", handleGlobalGroupUserTyping);
      socket.off("groupUserStopTyping", handleGlobalGroupUserStopTyping);
      socket.off("contactRequestReceived", getContactRequests);
      socket.off("contactRequestAccepted", refresh);
      socket.off("incomingGroupCall", handleIncomingGroupCall);
      socket.off("groupCallParticipants", handleGroupCallParticipants);
      socket.off("incomingGroupCallOffer", handleGroupCallOffer);
      socket.off("groupCallAnswerReceived", handleGroupCallAnswer);
      socket.off("groupIceCandidate", handleGroupIceCandidate);
      socket.off("userJoinedGroupCall", handleUserJoinedGroupCall);
      socket.off("userLeftGroupCall", handleUserLeftGroupCall);
      socket.off("callUpgradedToGroup", handleCallUpgradedToGroup);
    };
  }, [
    socket,
    getUsers,
    getGroups,
    selectedGroup,
    setSelectedGroup,
    handleIncomingCall,
    handleCallAccepted,
    handleIceCandidate,
    handleCallRejected,
    handleCallEnded,
    handleCallUnavailable,
    handleRemoteCameraToggled,
    handleGroupCameraToggled,
    handleGlobalUserTyping,
    handleGlobalUserStopTyping,
    handleGlobalGroupUserTyping,
    handleGlobalGroupUserStopTyping,
    getContactRequests,
    handleIncomingGroupCall,
    handleGroupCallParticipants,
    handleGroupCallOffer,
    handleGroupCallAnswer,
    handleGroupIceCandidate,
    handleUserJoinedGroupCall,
    handleUserLeftGroupCall,
    handleCallUpgradedToGroup,
    getPendingGroupInvites,
  ]);

  const toggleMember = (userId: string) => {
    setSelectedMembers((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim() || selectedMembers.length === 0) return;
    const result = await createGroup(groupName, selectedMembers);
    if (result.success) {
      setGroupName("");
      setSelectedMembers([]);
      setShowCreateGroup(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const allowedAvatarTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);
    if (!allowedAvatarTypes.has(file.type.toLowerCase())) {
      setAvatarUploadError("Format d'image non pris en charge.");
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarUploadError("La photo de profil ne doit pas dépasser 5 Mo.");
      input.value = "";
      return;
    }
    setUploading(true);
    setAvatarUploadError("");
    try {
      const result = await updateProfile(file);
      if (result.success) {
        setShowMyProfile(false);
      } else {
        setAvatarUploadError(result.message);
      }
    } finally {
      setUploading(false);
      input.value = "";
    }
  };

  const handleChangePassword = async () => {
    setPasswordError("");
    if (newPassword.length < 6) {
      setPasswordError("Le nouveau mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    const result = await changePassword(currentPassword, newPassword);
    if (result.success) {
      setShowChangePassword(false);
      setCurrentPassword("");
      setNewPassword("");
    } else {
      setPasswordError(result.message);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteError("");
    const result = await deleteAccount(deletePassword);
    if (!result.success) {
      setDeleteError(result.message);
    }
  };

  // Les préférences par conversation (masquée/épinglée) vivent dans le
  // localStorage (lib/conversationSettings), donc pas réactives par défaut :
  // ce compteur est incrémenté à chaque changement ailleurs dans l'app
  // (voir l'évènement "chatSettingsChanged") pour forcer le recalcul du tri
  // et du filtrage ci-dessous.
  const [settingsVersion, setSettingsVersion] = useState(0);
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  useEffect(() => {
    const onSettingsChanged = () => setSettingsVersion((v) => v + 1);
    window.addEventListener("chatSettingsChanged", onSettingsChanged);
    return () =>
      window.removeEventListener("chatSettingsChanged", onSettingsChanged);
  }, []);

  // Groupes et contacts visibles dans la liste : les conversations masquées
  // ("supprimées" localement) sont exclues, et les épinglées remontent en
  // premier au sein de chaque section
  const visibleGroups = groups
    .filter((g: Group) => !isConversationHidden(g._id))
    .sort((a: Group, b: Group) => {
      const pinnedDiff = Number(isConversationPinned(b._id)) - Number(isConversationPinned(a._id));
      return pinnedDiff;
    });
  const visibleUsers = users
    .filter((u: User) => !isConversationHidden(u._id))
    .filter((u: User) => !activeTagFilter || getContactTag(u._id) === activeTagFilter)
    .sort((a: User, b: User) => {
      const pinnedDiff = Number(isConversationPinned(b._id)) - Number(isConversationPinned(a._id));
      return pinnedDiff;
    });

  // Contacts et groupes masqués : le backend les renvoie toujours (masquer
  // est une préférence purement locale), on les isole ici pour permettre de
  // les retrouver et les réafficher — sans ça, une conversation masquée est
  // perdue pour de bon tant qu'aucun nouveau message n'arrive
  const hiddenUsers = users.filter((u: User) => isConversationHidden(u._id));
  const hiddenGroups = groups.filter((g: Group) => isConversationHidden(g._id));
  const handleUnhide = (id: string) => {
    unhideConversation(id);
    window.dispatchEvent(new Event("chatSettingsChanged"));
  };

  // Contacts et groupes en sourdine (notifications coupées), pour les
  // retrouver et les réactiver depuis "Mon profil" sans devoir rouvrir
  // chaque conversation une par une
  const mutedUserIds = authUser?.mutedConversations || [];
  const mutedUsers = users.filter((u: User) => mutedUserIds.includes(u._id));
  const mutedGroups = groups.filter((g: Group) => mutedUserIds.includes(g._id));
  const handleUnmute = (id: string) => {
    toggleMuteConversation(id);
  };

  void settingsVersion; // force le recalcul ci-dessus à chaque changement

  return (
    <aside className="w-full h-full min-w-0 overflow-x-hidden border-r border-zinc-200 dark:border-zinc-800 flex flex-col">
      <CallModal />
      <div className="min-w-0 w-full px-2 py-3 sm:px-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="w-8 h-8 shrink-0 rounded-lg bg-pink-600 text-white flex items-center justify-center font-bold text-sm">
            P
          </div>
          <h2 className="min-w-0 whitespace-nowrap font-bold text-lg">PladiChat</h2>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            onClick={() => setShowAddContact(true)}
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 dark:text-zinc-300 hover:text-accent-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Ajouter un contact"
            title="Ajouter un contact"
          >
            <UserPlus size={20} strokeWidth={2} />
            {contactRequests.length + pendingGroupInvites.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[10px] leading-none rounded-full w-4 h-4 flex items-center justify-center">
                {contactRequests.length + pendingGroupInvites.length}
              </span>
            )}
          </button>
          <button
            onClick={handleOpenDiscoverGroups}
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 dark:text-zinc-300 hover:text-accent-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Découvrir des groupes"
            title="Découvrir des groupes"
          >
            <Compass size={20} strokeWidth={2} />
          </button>
          <button
            onClick={() => setShowGlobalSearch(true)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 dark:text-zinc-300 hover:text-accent-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Rechercher dans mes messages"
            title="Rechercher dans mes messages"
          >
            <Search size={20} strokeWidth={2} />
          </button>
          <button
            onClick={() => setShowCreateGroup(true)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-600 dark:text-zinc-300 hover:text-accent-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Créer un groupe"
            title="Créer un groupe"
          >
            <Plus size={22} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="p-3 border-b border-zinc-200 dark:border-zinc-800">
        <input
          type="text"
          placeholder="Rechercher parmi mes contacts..."
          aria-label="Rechercher parmi mes contacts et groupes"
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          className="w-full border border-zinc-300 dark:border-zinc-700 rounded-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-sm outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-900"
        />
      </div>

      <div
        className="custom-scrollbar flex-1 overflow-y-auto"
        onScroll={handleContactsScroll}
      >
        {visibleGroups.length > 0 && (
          <div className="px-3 pt-2 text-xs font-semibold text-zinc-400 uppercase">
            Groupes
          </div>
        )}
        {visibleGroups.map((group: Group) => (
          <div
            key={group._id}
            role="button"
            tabIndex={0}
            onClick={() => {
              clearManuallyUnread(group._id);
              window.dispatchEvent(new Event("chatSettingsChanged"));
              setSelectedGroup(group);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                clearManuallyUnread(group._id);
                window.dispatchEvent(new Event("chatSettingsChanged"));
                setSelectedGroup(group);
              }
            }}
            onTouchStart={() =>
              handleQuickReplyLongPressStart(group._id, group.name, undefined, true)
            }
            onTouchEnd={handleQuickReplyLongPressEnd}
            onTouchMove={handleQuickReplyLongPressEnd}
            aria-pressed={selectedGroup?._id === group._id}
            className={`group w-full flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-600 ${
              selectedGroup?._id === group._id
                ? "bg-accent-50 dark:bg-accent-950/40 ring-1 ring-inset ring-accent-600/30"
                : ""
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-semibold">
              {group.name[0].toUpperCase()}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium truncate">{group.name}</span>
                {group.lastMessage && (
                  <span className="text-xs text-zinc-400 flex-shrink-0">
                    {formatTime(group.lastMessage.createdAt)}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                {(() => {
                  const typers = typingGroupSenders.filter((t: { groupId: string; }) => t.groupId === group._id);
                  const draft = getDraft(group._id);
                  if (typers.length > 0) {
                    return (
                      <p className="text-sm text-accent-600 dark:text-accent-400 truncate italic">
                        {typers.map((t: { senderName: unknown; }) => t.senderName).join(", ")} en train d&apos;écrire...
                      </p>
                    );
                  }
                  if (draft) {
                    return (
                      <p className="text-sm truncate">
                        <span className="text-red-500">Brouillon : </span>
                        <span className="text-zinc-500 dark:text-zinc-400">{draft}</span>
                      </p>
                    );
                  }
                  return (
                    group.lastMessage && (
                      <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate">
                        {typeof group.lastMessage.sender === "object"
                          ? group.lastMessage.sender.username
                          : ""}
                        : {formatLastMessage(group.lastMessage)}
                      </p>
                    )
                  );
                })()}
                {!!group.unreadCount && (
                  <span className="bg-accent-600 text-white text-xs font-semibold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center flex-shrink-0">
                    {group.unreadCount > 99 ? "99+" : group.unreadCount}
                  </span>
                )}
                {!group.unreadCount && isConversationManuallyUnread(group._id) && (
                  <span className="w-2.5 h-2.5 bg-accent-600 rounded-full flex-shrink-0" />
                )}
              </div>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleOpenQuickReply(group._id, group.name, undefined, true);
              }}
              aria-label="Réponse rapide"
              title="Réponse rapide"
              className="[@media(hover:none)]:hidden flex opacity-0 group-hover:opacity-100 transition shrink-0 text-zinc-400 hover:text-accent-600 p-1.5 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-700"
            >
              <Reply size={16} strokeWidth={2} />
            </button>
          </div>
        ))}

        {isUsersLoading && (
          <p className="text-center text-sm text-zinc-400 mt-4">
            Chargement...
          </p>
        )}

        {!isUsersLoading && visibleUsers.length === 0 && (
          <p className="text-center text-sm text-zinc-400 mt-4 px-4">
            {search
              ? "Aucun contact ne correspond à cette recherche."
              : "Tu n'as encore aucun contact. Utilise le bouton ✚ en haut pour en ajouter."}
          </p>
        )}

        {getAllUsedTags().length > 0 && (
          <div className="px-3 pt-2 flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setActiveTagFilter(null)}
              className={`text-xs px-2.5 py-1 rounded-full border transition ${
                activeTagFilter === null
                  ? "bg-accent-600 text-white border-accent-600"
                  : "border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-accent-600"
              }`}
            >
              Tous
            </button>
            {getAllUsedTags().map((tag) => (
              <button
                key={tag}
                onClick={() => setActiveTagFilter(activeTagFilter === tag ? null : tag)}
                className={`text-xs px-2.5 py-1 rounded-full border transition ${
                  activeTagFilter === tag
                    ? "bg-accent-600 text-white border-accent-600"
                    : "border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-accent-600"
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}

        {visibleUsers.length > 0 && (
          <div className="px-3 pt-2 text-xs font-semibold text-zinc-400 uppercase">
            Contacts
          </div>
        )}

        {visibleUsers.map((user: User) => (
            <div
              key={user._id}
              role="button"
              tabIndex={0}
              onClick={() => {
                clearManuallyUnread(user._id);
                window.dispatchEvent(new Event("chatSettingsChanged"));
                setSelectedUser(user);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  clearManuallyUnread(user._id);
                  window.dispatchEvent(new Event("chatSettingsChanged"));
                  setSelectedUser(user);
                }
              }}
              onTouchStart={() =>
                handleQuickReplyLongPressStart(
                  user._id,
                  getNickname(user._id) || user.username,
                  user.avatar,
                  false,
                )
              }
              onTouchEnd={handleQuickReplyLongPressEnd}
              onTouchMove={handleQuickReplyLongPressEnd}
              aria-pressed={selectedUser?._id === user._id}
              className={`group w-full flex items-center gap-3 p-3 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-600 ${
                selectedUser?._id === user._id
                  ? "bg-accent-50 dark:bg-accent-950/40 ring-1 ring-inset ring-accent-600/30"
                  : ""
              }`}
            >
              <div className="relative">
                <Avatar
                  src={user.avatar}
                  fallback={user.username[0].toUpperCase()}
                  colorClass="bg-accent-600"
                />
                {onlineUsers.includes(user._id) && (
                  <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 border-2 border-white dark:border-zinc-900 rounded-full" />
                )}
              </div>
              <div className="flex-1 min-w-0 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{getNickname(user._id) || user.username}</span>
                    {getContactTag(user._id) && (
                      <span className="text-[10px] shrink-0 bg-accent-50 dark:bg-accent-950 text-accent-700 dark:text-accent-400 px-1.5 py-0.5 rounded-full font-medium">
                        {getContactTag(user._id)}
                      </span>
                    )}
                  </span>
                  {user.lastMessage && (
                    <span className="text-xs text-zinc-400 flex-shrink-0">
                      {formatTime(user.lastMessage.createdAt)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  {typingUserIds.includes(user._id) ? (
                    <p className="text-sm text-accent-600 dark:text-accent-400 truncate italic">
                      en train d&apos;écrire...
                    </p>
                  ) : getDraft(user._id) ? (
                    <p className="text-sm truncate">
                      <span className="text-red-500">Brouillon : </span>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {getDraft(user._id)}
                      </span>
                    </p>
                  ) : (
                    user.lastMessage && (
                      <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate">
                        {formatLastMessage(user.lastMessage)}
                      </p>
                    )
                  )}
                  {!!user.unreadCount && (
                    <span className="bg-accent-600 text-white text-xs font-semibold rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center flex-shrink-0">
                      {user.unreadCount > 99 ? "99+" : user.unreadCount}
                    </span>
                  )}
                  {!user.unreadCount && isConversationManuallyUnread(user._id) && (
                    <span className="w-2.5 h-2.5 bg-accent-600 rounded-full flex-shrink-0" />
                  )}
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenQuickReply(
                    user._id,
                    getNickname(user._id) || user.username,
                    user.avatar,
                    false,
                  );
                }}
                aria-label="Réponse rapide"
                title="Réponse rapide"
                className="[@media(hover:none)]:hidden flex opacity-0 group-hover:opacity-100 transition shrink-0 text-zinc-400 hover:text-accent-600 p-1.5 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-700"
              >
                <Reply size={16} strokeWidth={2} />
              </button>
            </div>
          ))}

        {isLoadingMoreUsers && (
          <p className="text-center text-xs text-zinc-400 py-3">
            Chargement d&apos;autres contacts...
          </p>
        )}

        {/* Lien vers les conversations masquées, uniquement s'il y en a au
            moins une — sans ça, une conversation masquée serait perdue
            pour de bon tant qu'aucun nouveau message n'arrive */}
        {(hiddenUsers.length > 0 || hiddenGroups.length > 0) && (
          <button
            onClick={() => setShowHiddenConversations(true)}
            className="w-full text-center text-xs text-zinc-400 hover:text-accent-600 py-3 border-t border-zinc-100 dark:border-zinc-800 transition"
          >
            Conversations masquées ({hiddenUsers.length + hiddenGroups.length})
          </button>
        )}
      </div>

      {/* Modale : conversations masquées, pour pouvoir les réafficher */}
      {showHiddenConversations && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowHiddenConversations(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Conversations masquées</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {hiddenUsers.length === 0 && hiddenGroups.length === 0 && (
                <p className="text-sm text-zinc-400">Aucune conversation masquée.</p>
              )}
              {hiddenGroups.map((group: Group) => (
                <div
                  key={group._id}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={undefined}
                      fallback={group.name[0]?.toUpperCase()}
                      colorClass="bg-emerald-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">{group.name}</p>
                  </div>
                  <button
                    onClick={() => handleUnhide(group._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white"
                  >
                    Réafficher
                  </button>
                </div>
              ))}
              {hiddenUsers.map((user: User) => (
                <div
                  key={user._id}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={user.avatar}
                      fallback={user.username[0]?.toUpperCase()}
                      colorClass="bg-accent-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">
                      {getNickname(user._id) || user.username}
                    </p>
                  </div>
                  <button
                    onClick={() => handleUnhide(user._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white"
                  >
                    Réafficher
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowHiddenConversations(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {showCreateGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Nouveau groupe</h3>
            <input
              type="text"
              placeholder="Nom du groupe"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            <div className="custom-scrollbar overscroll-contain max-h-48 overflow-y-auto mb-3">
              {users.map((user: User) => (
                <label
                  key={user._id}
                  className="flex items-center gap-2 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={selectedMembers.includes(user._id)}
                    onChange={() => toggleMember(user._id)}
                  />
                  {user.username}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowCreateGroup(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleCreateGroup}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium"
              >
                Créer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : mon propre profil (photo en grand, nom, email) */}
      {showMyProfile && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowMyProfile(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-6 w-full max-w-sm text-center max-h-[85vh] overflow-y-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative mx-auto w-fit">
              <button
                type="button"
                onClick={() => authUser?.avatar && setShowMyProfileZoom(true)}
                disabled={!authUser?.avatar}
                className="block w-fit disabled:cursor-default"
                aria-label="Agrandir ma photo de profil"
              >
                <Avatar
                  src={authUser?.avatar}
                  fallback={authUser?.username?.[0]?.toUpperCase() || "?"}
                  colorClass="bg-accent-600"
                  size="w-24 h-24 text-3xl mx-auto"
                />
              </button>
              <label
                onClick={() => setAvatarUploadError("")}
                className={`absolute bottom-0 right-0 bg-accent-600 hover:bg-accent-700 transition text-white rounded-full w-8 h-8 flex items-center justify-center border-2 border-white dark:border-zinc-900 ${
                  uploading ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                }`}
              >
                <Camera size={14} strokeWidth={2} aria-hidden="true" />
                <span className="sr-only">Choisir une photo de profil</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
                  aria-label="Choisir une photo de profil"
                  disabled={uploading}
                  onChange={handleAvatarChange}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                />
              </label>
            </div>
            {avatarUploadError && (
              <p role="alert" className="text-xs text-red-600 mt-2">
                {avatarUploadError}
              </p>
            )}
            {isEditingUsername ? (
              <div className="flex items-center gap-1 justify-center mt-3">
                <input
                  autoFocus
                  value={usernameDraft}
                  onChange={(e) => setUsernameDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSaveUsername()}
                  className="font-bold text-xl text-center border-b border-accent-600 bg-transparent outline-none w-40"
                />
                <button
                  onClick={handleSaveUsername}
                  className="text-accent-600 hover:text-accent-700 transition"
                  aria-label="Valider le nom d'utilisateur"
                >
                  <UserCheck size={18} strokeWidth={2} />
                </button>
              </div>
            ) : (
              <h3 className="font-bold text-xl mt-3 flex items-center justify-center gap-1.5">
                {authUser?.username}
                <button
                  onClick={() => {
                    setUsernameDraft(authUser?.username || "");
                    setIsEditingUsername(true);
                    setUsernameError("");
                  }}
                  className="text-zinc-400 hover:text-accent-600 transition"
                  aria-label="Modifier le nom d'utilisateur"
                >
                  <Pencil size={14} strokeWidth={2} />
                </button>
              </h3>
            )}
            {usernameError && (
              <p className="text-xs text-red-600 mt-1">{usernameError}</p>
            )}
            {isEditingEmail ? (
              <div className="flex items-center gap-1 justify-center mt-1">
                <input
                  autoFocus
                  type="email"
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSaveEmail()}
                  className="text-sm text-center border-b border-accent-600 bg-transparent outline-none w-48"
                />
                <button
                  onClick={handleSaveEmail}
                  className="text-accent-600 hover:text-accent-700 transition"
                  aria-label="Valider l'adresse email"
                >
                  <UserCheck size={16} strokeWidth={2} />
                </button>
              </div>
            ) : (
              <p className="text-sm text-zinc-500 flex items-center justify-center gap-1.5">
                {authUser?.email}
                <button
                  onClick={() => {
                    setEmailDraft(authUser?.email || "");
                    setIsEditingEmail(true);
                    setEmailError("");
                  }}
                  className="text-zinc-400 hover:text-accent-600 transition"
                  aria-label="Modifier l'adresse email"
                >
                  <Pencil size={12} strokeWidth={2} />
                </button>
              </p>
            )}
            {emailError && (
              <p className="text-xs text-red-600 mt-1">{emailError}</p>
            )}
            {authUser?.createdAt && (
              <p className="text-xs text-zinc-400 mt-1">
                Membre depuis{" "}
                {new Date(authUser.createdAt).toLocaleDateString("fr-FR", {
                  month: "long",
                  year: "numeric",
                })}
              </p>
            )}

            <div className="mt-4">
            <p className="text-xs font-semibold text-zinc-400 uppercase px-2 pb-1 text-left">
              Compte
            </p>
            <div className="space-y-0.5">
            <button
              onClick={() => {
                setShowChangePassword(true);
                setShowMyProfile(false);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Lock size={16} strokeWidth={2} className="shrink-0" />
              Mot de passe
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                getMyStats();
                setShowStats(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <BarChart3 size={16} strokeWidth={2} className="shrink-0" />
              Statistiques
            </button>
            </div>

            <p className="text-xs font-semibold text-zinc-400 uppercase px-2 pt-3 pb-1 text-left">
              Confidentialité
            </p>
            <div className="space-y-0.5">
            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowBlockedUsers(true);
                getBlockedUsersList();
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Ban size={16} strokeWidth={2} className="shrink-0" />
              Utilisateurs bloqués
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowHiddenConversations(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <EyeOff size={16} strokeWidth={2} className="shrink-0" />
              Conversations masquées
              {hiddenUsers.length + hiddenGroups.length > 0 && (
                <span className="text-zinc-400">
                  ({hiddenUsers.length + hiddenGroups.length})
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowMutedList(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <BellOff size={16} strokeWidth={2} className="shrink-0" />
              Notifications coupées
              {mutedUsers.length + mutedGroups.length > 0 && (
                <span className="text-zinc-400">
                  ({mutedUsers.length + mutedGroups.length})
                </span>
              )}
            </button>

            <button
              onClick={() => setShowDndMenu(true)}
              className="w-full flex items-center justify-between px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <span className="flex items-center gap-2">
                <BellOff size={16} strokeWidth={2} />
                Ne pas déranger
              </span>
              <span className="text-xs text-zinc-400">
                {isCurrentlyInDoNotDisturb(authUser?.doNotDisturb)
                  ? `Actif jusqu'à ${new Date(authUser!.doNotDisturb!.until!).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`
                  : "Désactivé"}
              </span>
            </button>
            </div>

            <p className="text-xs font-semibold text-zinc-400 uppercase px-2 pt-3 pb-1 text-left">
              Contacts &amp; messages
            </p>
            <div className="space-y-0.5">
            <button
              onClick={handleCopyShareLink}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <LinkIcon size={16} strokeWidth={2} className="shrink-0" />
              {linkCopied ? "Lien copié !" : "Copier mon lien d'ajout"}
            </button>

            <button
              onClick={() => setShowQrCodeOnly(true)}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <QrCode size={16} strokeWidth={2} className="shrink-0" />
              Mon QR code
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowSentRequests(true);
                getSentContactRequests();
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <UserPlus size={16} strokeWidth={2} className="shrink-0" />
              Demandes envoyées
              {sentContactRequests.length > 0 && (
                <span className="text-zinc-400">({sentContactRequests.length})</span>
              )}
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                setBroadcastListsData(getBroadcastLists());
                setShowBroadcastLists(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Megaphone size={16} strokeWidth={2} className="shrink-0" />
              Listes de diffusion
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                getScheduledMessages();
                setShowScheduledMessages(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Clock size={16} strokeWidth={2} className="shrink-0" />
              Messages programmés
              {scheduledMessages.length > 0 && (
                <span className="text-zinc-400">({scheduledMessages.length})</span>
              )}
            </button>

            <button
              onClick={handleExportAccount}
              disabled={isExportingAccount}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition disabled:opacity-50"
            >
              <Download size={16} strokeWidth={2} className="shrink-0" />
              {isExportingAccount ? "Export en cours..." : "Exporter mes données"}
            </button>
            </div>

            <p className="text-xs font-semibold text-zinc-400 uppercase px-2 pt-3 pb-1 text-left">
              Personnalisation
            </p>
            <div className="space-y-0.5">
            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowGlobalWallpaperMenu(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Palette size={16} strokeWidth={2} className="shrink-0" />
              Fond d&apos;écran
            </button>
            <input
              ref={globalWallpaperFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif"
              className="hidden"
              onChange={handleGlobalWallpaperImageSelect}
            />

            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowRingtoneMenu(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Music size={16} strokeWidth={2} className="shrink-0" />
              Sonnerie d&apos;appel
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowNotificationSoundMenu(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
            >
              <Bell size={16} strokeWidth={2} className="shrink-0" />
              Notification
            </button>

            <div className="px-2 py-2">
              <p className="flex items-center gap-2 text-sm mb-2">
                <Palette size={16} strokeWidth={2} />
                Couleur d&apos;accent
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                {ACCENT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => handleAccentChange(c.id)}
                    aria-label={c.label}
                    title={c.label}
                    className={`w-8 h-8 rounded-full transition ${
                      selectedAccent === c.id
                        ? "ring-2 ring-offset-2 ring-zinc-400 dark:ring-offset-zinc-900"
                        : ""
                    }`}
                    style={{ backgroundColor: c.swatch }}
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between px-2 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <span className="flex items-center gap-2">
                <Moon size={16} strokeWidth={2} />
                Mode sombre
              </span>
              <button
                type="button"
                onClick={() => setIsDarkMode(toggleTheme())}
                aria-label="Basculer le mode sombre"
                className={`relative w-10 h-5 rounded-full transition-colors ${
                  isDarkMode ? "bg-accent-600" : "bg-zinc-300"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform ${
                    isDarkMode ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between px-2 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <span className="flex items-center gap-2">
                <Bell size={16} strokeWidth={2} />
                Notifications push
              </span>
              <button
                type="button"
                onClick={handleTogglePush}
                disabled={pushLoading}
                aria-label="Basculer les notifications push"
                className={`relative w-10 h-5 rounded-full transition-colors disabled:opacity-50 ${
                  pushEnabled ? "bg-accent-600" : "bg-zinc-300"
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform ${
                    pushEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
            </div>

            <p className="text-xs font-semibold text-red-400 uppercase px-2 pt-3 pb-1 text-left">
              Zone sensible
            </p>
            <div className="space-y-0.5">
            <button
              onClick={logout}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
            >
              <LogOut size={16} strokeWidth={2} className="shrink-0" />
              Se déconnecter
            </button>

            <button
              onClick={() => {
                setShowMyProfile(false);
                setShowLogoutAllConfirm(true);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
            >
              <LogOut size={16} strokeWidth={2} className="shrink-0" />
              Se déconnecter de tous les appareils
            </button>

            <button
              onClick={() => {
                setShowDeleteAccount(true);
                setShowMyProfile(false);
              }}
              className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
            >
              <Trash2 size={16} strokeWidth={2} className="shrink-0" />
              Supprimer mon compte
            </button>
            </div>
            </div>

            <button
              onClick={() => setShowMyProfile(false)}
              className="mt-4 w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : conversations en sourdine, pour les réactiver */}
      {showMutedList && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowMutedList(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Notifications coupées</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {mutedUsers.length === 0 && mutedGroups.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Aucune conversation en sourdine.
                </p>
              )}
              {mutedGroups.map((group: Group) => (
                <div key={group._id} className="flex items-center justify-between py-2 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={undefined}
                      fallback={group.name[0]?.toUpperCase()}
                      colorClass="bg-emerald-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">{group.name}</p>
                  </div>
                  <button
                    onClick={() => handleUnmute(group._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white"
                  >
                    Réactiver
                  </button>
                </div>
              ))}
              {mutedUsers.map((user: User) => (
                <div key={user._id} className="flex items-center justify-between py-2 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={user.avatar}
                      fallback={user.username[0]?.toUpperCase()}
                      colorClass="bg-accent-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">
                      {getNickname(user._id) || user.username}
                    </p>
                  </div>
                  <button
                    onClick={() => handleUnmute(user._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white"
                  >
                    Réactiver
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowMutedList(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : demandes de contact envoyées, en attente d'une réponse,
          avec la possibilité de les annuler */}
      {showSentRequests && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowSentRequests(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Demandes envoyées</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {sentContactRequests.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Aucune demande en attente.
                </p>
              )}
              {sentContactRequests.map((user: User) => (
                <div key={user._id} className="flex items-center justify-between py-2 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={user.avatar}
                      fallback={user.username[0]?.toUpperCase()}
                      colorClass="bg-accent-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">{user.username}</p>
                  </div>
                  <button
                    onClick={() => cancelContactRequest(user._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full border border-zinc-300 dark:border-zinc-700"
                  >
                    Annuler
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowSentRequests(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : liste des utilisateurs bloqués, pour pouvoir les
          débloquer sans devoir rouvrir une conversation avec chacun */}
      {showBlockedUsers && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowBlockedUsers(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Utilisateurs bloqués</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {blockedUsersList.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Tu n&apos;as bloqué personne.
                </p>
              )}
              {blockedUsersList.map((user: User) => (
                <div
                  key={user._id}
                  className="flex items-center justify-between py-2 text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={user.avatar}
                      fallback={user.username[0]?.toUpperCase()}
                      colorClass="bg-accent-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">{user.username}</p>
                  </div>
                  <button
                    onClick={() => toggleBlockUser(user._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white"
                  >
                    Débloquer
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowBlockedUsers(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Aperçu plein écran de ma propre photo de profil */}
      {showMyProfileZoom && authUser?.avatar && (
        <div
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-[60] p-4"
          onClick={() => setShowMyProfileZoom(false)}
        >
          <button
            onClick={() => setShowMyProfileZoom(false)}
            className="absolute top-4 right-4 text-white"
            aria-label="Fermer l'aperçu"
          >
            <X size={32} strokeWidth={2} />
          </button>
          <Image
            src={authUser.avatar}
            alt="Ma photo de profil en plein écran"
            width={1200}
            height={1200}
            unoptimized
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        </div>
      )}

      {/* Modale : mon QR code seul, pour le montrer/scanner facilement */}
      {showQrCodeOnly && shareLink && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
          onClick={() => setShowQrCodeOnly(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-6 flex flex-col items-center gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(shareLink)}`}
              alt="Mon QR code d'ajout"
              width={220}
              height={220}
              className="rounded-lg"
            />
            <p className="text-sm text-zinc-500">{authUser?.username}</p>
            <button
              onClick={() => setShowQrCodeOnly(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : réponse rapide depuis la liste, sans ouvrir la conversation */}
      {quickReplyTarget && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setQuickReplyTarget(null)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 mb-3">
              <Avatar
                src={quickReplyTarget.avatar}
                fallback={quickReplyTarget.name[0]?.toUpperCase()}
                colorClass={quickReplyTarget.isGroup ? "bg-emerald-600" : "bg-accent-600"}
                size="w-9 h-9 text-sm"
              />
              <h3 className="font-bold truncate">{quickReplyTarget.name}</h3>
            </div>

            <div className="custom-scrollbar overscroll-contain max-h-48 overflow-y-auto mb-3 flex flex-col gap-1.5 bg-zinc-50 dark:bg-zinc-800/50 rounded-lg p-2">
              {isLoadingQuickReply && (
                <p className="text-sm text-zinc-400 text-center py-4">Chargement...</p>
              )}
              {!isLoadingQuickReply && quickReplyMessages.length === 0 && (
                <p className="text-sm text-zinc-400 text-center py-4">
                  Aucun message pour le moment.
                </p>
              )}
              {!isLoadingQuickReply &&
                quickReplyMessages.map((m) => {
                  const isMine = m.sender === authUser?._id;
                  const label = isMine
                    ? "Toi"
                    : quickReplyTarget.isGroup
                      ? "Membre"
                      : quickReplyTarget.name;
                  const content = m.image ? "📷 Photo" : m.audio ? "🎤 Message vocal" : m.text;
                  return (
                    <div key={m._id} className="text-sm">
                      <span className="font-medium">{label} : </span>
                      <span className="text-zinc-600 dark:text-zinc-300">{content}</span>
                    </div>
                  );
                })}
            </div>

            <div className="relative flex items-center gap-2">
              <input
                type="text"
                autoFocus
                placeholder="Écris ta réponse..."
                value={quickReplyText}
                onChange={(e) => setQuickReplyText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSendQuickReply()}
                className="flex-1 min-w-0 border border-zinc-300 dark:border-zinc-700 rounded-full pl-4 pr-9 py-2 bg-transparent text-sm"
              />
              <button
                type="button"
                onClick={() => setShowQuickReplyEmoji(!showQuickReplyEmoji)}
                aria-label="Ajouter un emoji"
                className="absolute right-[52px] text-zinc-400 hover:text-accent-600 transition"
              >
                <Smile size={18} strokeWidth={2} />
              </button>
              {showQuickReplyEmoji && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setShowQuickReplyEmoji(false)}
                  />
                  <div className="absolute z-20 bottom-full left-1/2 -translate-x-1/2 mb-2">
                    <EmojiPicker onSelect={handleQuickReplyEmojiSelect} />
                  </div>
                </>
              )}
              <button
                onClick={handleSendQuickReply}
                disabled={!quickReplyText.trim() || isSendingQuickReply}
                aria-label="Envoyer"
                className="bg-accent-600 text-white rounded-full w-10 h-10 flex items-center justify-center hover:bg-accent-700 transition disabled:opacity-50 shrink-0"
              >
                <SendHorizontal size={16} strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : statistiques personnelles */}
      {showStats && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowStats(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Statistiques</h3>
            {!myStats ? (
              <p className="text-sm text-zinc-400 text-center py-8">Chargement...</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 mb-1">
                <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-3">
                  <p className="text-2xl font-bold text-accent-600">{myStats.totalSent}</p>
                  <p className="text-xs text-zinc-400">Messages envoyés</p>
                </div>
                <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-3">
                  <p className="text-2xl font-bold text-accent-600">{myStats.daysSinceCreation}</p>
                  <p className="text-xs text-zinc-400">Jours d&apos;ancienneté</p>
                </div>
                <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-3">
                  <p className="text-2xl font-bold text-accent-600">{myStats.imagesSent}</p>
                  <p className="text-xs text-zinc-400">Photos envoyées</p>
                </div>
                <div className="bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-3">
                  <p className="text-2xl font-bold text-accent-600">{myStats.audiosSent}</p>
                  <p className="text-xs text-zinc-400">Audios envoyés</p>
                </div>
                <div className="col-span-2 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-3 flex items-center gap-3">
                  {myStats.mostActiveContact ? (
                    <>
                      <Avatar
                        src={myStats.mostActiveContact.avatar}
                        fallback={myStats.mostActiveContact.username[0]?.toUpperCase()}
                        colorClass="bg-accent-600"
                        size="w-9 h-9 text-sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {myStats.mostActiveContact.username}
                        </p>
                        <p className="text-xs text-zinc-400">
                          Contact le plus actif ({myStats.mostActiveContact.messageCount} messages)
                        </p>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-zinc-400">Aucun contact actif pour le moment.</p>
                  )}
                </div>
                <div className="col-span-2 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl p-3 flex items-center gap-3">
                  {myStats.mostActiveGroup ? (
                    <>
                      <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-semibold shrink-0">
                        {myStats.mostActiveGroup.name[0]?.toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {myStats.mostActiveGroup.name}
                        </p>
                        <p className="text-xs text-zinc-400">
                          Groupe le plus actif ({myStats.mostActiveGroup.messageCount} messages)
                        </p>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-zinc-400">Aucun groupe actif pour le moment.</p>
                  )}
                </div>
              </div>
            )}
            <button
              onClick={() => setShowStats(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : choisir la durée du mode "ne pas déranger" */}
      {showDndMenu && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowDndMenu(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-1">Ne pas déranger</h3>
            <p className="text-xs text-zinc-500 mb-3">
              Se désactive automatiquement à la fin de la durée choisie.
            </p>
            <div className="flex flex-col gap-1">
              <button
                onClick={() => handleSetDnd(1)}
                className="text-left px-3 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                1 heure
              </button>
              <button
                onClick={() => handleSetDnd(8)}
                className="text-left px-3 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                8 heures
              </button>
              <button
                onClick={handleSetDndUntilTomorrowMorning}
                className="text-left px-3 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                Jusqu&apos;à demain 9h00
              </button>
              {isCurrentlyInDoNotDisturb(authUser?.doNotDisturb) && (
                <button
                  onClick={() => handleSetDnd(null)}
                  className="text-left px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                >
                  Désactiver maintenant
                </button>
              )}
            </div>
            <button
              onClick={() => setShowDndMenu(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : liste des messages programmés en attente, avec annulation */}
      {showScheduledMessages && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowScheduledMessages(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Messages programmés</h3>
            <div className="custom-scrollbar overscroll-contain max-h-80 overflow-y-auto flex flex-col gap-1">
              {scheduledMessages.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Aucun message programmé pour le moment.
                </p>
              )}
              {scheduledMessages.map((m: {
                _id: string;
                text: string;
                scheduledFor: string;
                receiver?: { username: string };
                group?: { name: string };
              }) => (
                <div
                  key={m._id}
                  className="py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-medium truncate">
                      {m.group ? m.group.name : m.receiver?.username}
                    </span>
                    <button
                      onClick={() => cancelScheduledMessage(m._id)}
                      className="text-xs shrink-0 px-2.5 py-1 rounded-full border border-red-300 text-red-600 dark:border-red-800"
                    >
                      Annuler
                    </button>
                  </div>
                  <p className="text-zinc-500 dark:text-zinc-400 truncate">{m.text}</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {new Date(m.scheduledFor).toLocaleString("fr-FR", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowScheduledMessages(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : liste des listes de diffusion, avec création/suppression */}
      {showBroadcastLists && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowBroadcastLists(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-1">Listes de diffusion</h3>
            <p className="text-xs text-zinc-500 mb-3">
              Envoie un même message à plusieurs contacts d&apos;un coup :
              chacun le reçoit en privé, sans savoir qui d&apos;autre l&apos;a reçu.
            </p>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1 mb-3">
              {broadcastListsData.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Aucune liste de diffusion pour le moment.
                </p>
              )}
              {broadcastListsData.map((list) => (
                <div
                  key={list.id}
                  className="flex items-center justify-between py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                >
                  <button
                    onClick={() => {
                      setShowBroadcastLists(false);
                      setComposingBroadcast(list);
                    }}
                    className="min-w-0 text-left hover:opacity-70 transition"
                  >
                    <p className="font-medium truncate">{list.name}</p>
                    <p className="text-xs text-zinc-400">
                      {list.memberIds.length} contact{list.memberIds.length > 1 ? "s" : ""}
                    </p>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => setEditingBroadcastList(list)}
                      className="text-zinc-400 hover:text-accent-600 transition"
                      aria-label="Modifier la liste"
                    >
                      <Pencil size={14} strokeWidth={2} />
                    </button>
                    <button
                      onClick={() => handleDeleteBroadcastList(list.id)}
                      className="text-zinc-400 hover:text-red-600 transition"
                      aria-label="Supprimer la liste"
                    >
                      <Trash2 size={14} strokeWidth={2} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              onClick={() =>
                setEditingBroadcastList({ id: null, name: "", memberIds: [] })
              }
              className="w-full flex items-center justify-center gap-2 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition mb-2"
            >
              <Plus size={16} strokeWidth={2} />
              Nouvelle liste
            </button>
            <button
              onClick={() => setShowBroadcastLists(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : créer ou modifier une liste de diffusion */}
      {editingBroadcastList && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">
              {editingBroadcastList.id ? "Modifier la liste" : "Nouvelle liste"}
            </h3>
            <input
              type="text"
              autoFocus
              placeholder="Nom de la liste (ex: Famille)"
              value={editingBroadcastList.name}
              onChange={(e) =>
                setEditingBroadcastList({ ...editingBroadcastList, name: e.target.value })
              }
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            <p className="text-xs text-zinc-400 uppercase mb-1">Contacts</p>
            <div className="custom-scrollbar overscroll-contain max-h-48 overflow-y-auto mb-3">
              {users.map((user: User) => (
                <label
                  key={user._id}
                  className="flex items-center gap-2 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={editingBroadcastList.memberIds.includes(user._id)}
                    onChange={() => handleToggleBroadcastMember(user._id)}
                  />
                  {user.username}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setEditingBroadcastList(null)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveBroadcastList}
                disabled={!editingBroadcastList.name.trim() || editingBroadcastList.memberIds.length === 0}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : composer et envoyer un message à toute une liste de diffusion */}
      {composingBroadcast && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-1">
              Diffuser à &quot;{composingBroadcast.name}&quot;
            </h3>
            <p className="text-xs text-zinc-500 mb-3">
              {composingBroadcast.memberIds.length} destinataire
              {composingBroadcast.memberIds.length > 1 ? "s" : ""}, chacun le
              recevra en message privé.
            </p>
            <textarea
              autoFocus
              placeholder="Écris ton message..."
              value={broadcastText}
              onChange={(e) => setBroadcastText(e.target.value)}
              rows={4}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm resize-none"
            />
            {broadcastSentFeedback && (
              <p className="text-xs text-emerald-600 mb-3">{broadcastSentFeedback}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setComposingBroadcast(null);
                  setBroadcastText("");
                }}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Fermer
              </button>
              <button
                onClick={handleSendBroadcast}
                disabled={!broadcastText.trim() || isSendingBroadcast}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <SendHorizontal size={14} strokeWidth={2} />
                {isSendingBroadcast ? "Envoi..." : "Envoyer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : rechercher un utilisateur dans l'annuaire complet et
          l'ajouter à ses contacts (seule façon de trouver de nouvelles
          personnes ; la liste principale ne montre que ses contacts déjà
          ajoutés) */}
      {showAddContact && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Ajouter un contact</h3>

            {/* Invitations de groupe reçues, en attente d'une réponse */}
            {pendingGroupInvites.length > 0 && (
              <div className="mb-3 pb-3 border-b border-zinc-200 dark:border-zinc-700">
                <p className="text-xs text-zinc-400 uppercase mb-1">
                  Invitations de groupe ({pendingGroupInvites.length})
                </p>
                <div className="flex flex-col gap-1">
                  {pendingGroupInvites.map((invite: { groupId: string; groupName: string; memberCount: number }) => (
                    <div
                      key={invite.groupId}
                      className="py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <Avatar
                          fallback={invite.groupName[0]?.toUpperCase()}
                          colorClass="bg-emerald-600"
                          size="w-9 h-9 text-sm"
                        />
                        <div className="min-w-0">
                          <p className="font-medium truncate">{invite.groupName}</p>
                          <p className="text-xs text-zinc-400">
                            {invite.memberCount} membre{invite.memberCount > 1 ? "s" : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 justify-end">
                        <button
                          onClick={() => respondToGroupInvite(invite.groupId, true)}
                          className="text-xs px-3 py-1.5 rounded-full bg-accent-600 text-white"
                        >
                          Accepter
                        </button>
                        <button
                          onClick={() => respondToGroupInvite(invite.groupId, false)}
                          className="text-xs px-3 py-1.5 rounded-full border border-zinc-300 dark:border-zinc-700"
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Demandes reçues, en attente d'une réponse */}
            {contactRequests.length > 0 && (
              <div className="mb-3 pb-3 border-b border-zinc-200 dark:border-zinc-700">
                <p className="text-xs text-zinc-400 uppercase mb-1">
                  Demandes reçues ({contactRequests.length})
                </p>
                <div className="flex flex-col gap-1">
                  {contactRequests.map((user: User) => (
                    <div
                      key={user._id}
                      className="py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <Avatar
                          src={user.avatar}
                          fallback={user.username[0]?.toUpperCase()}
                          colorClass="bg-accent-600"
                          size="w-9 h-9 text-sm"
                        />
                        <p className="font-medium truncate">{user.username}</p>
                      </div>
                      <div className="flex items-center gap-1.5 justify-end">
                        <button
                          onClick={() => acceptContactRequest(user._id)}
                          className="text-xs px-3 py-1.5 rounded-full bg-accent-600 text-white"
                        >
                          Accepter
                        </button>
                        <button
                          onClick={() => declineContactRequest(user._id)}
                          className="text-xs px-3 py-1.5 rounded-full border border-zinc-300 dark:border-zinc-700"
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <input
              type="text"
              autoFocus
              placeholder="Rechercher par nom ou email..."
              value={addContactSearch}
              onChange={(e) => handleAddContactSearchChange(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-full px-4 py-2 bg-zinc-100 dark:bg-zinc-800 text-sm mb-3"
            />
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto mb-3 flex flex-col gap-1">
              {isDiscovering && (
                <p className="text-sm text-zinc-400">Recherche...</p>
              )}
              {!isDiscovering && addContactSearch.trim() && discoverResults.length === 0 && (
                <p className="text-sm text-zinc-400">Aucun résultat.</p>
              )}
              {!isDiscovering && !addContactSearch.trim() && (
                <p className="text-sm text-zinc-400">
                  Tape un nom d&apos;utilisateur ou un email pour chercher.
                </p>
              )}
              {discoverResults.map((user: User) => (
                <div
                  key={user._id}
                  className="flex items-center justify-between py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      src={user.avatar}
                      fallback={user.username[0]?.toUpperCase()}
                      colorClass="bg-accent-600"
                      size="w-9 h-9 text-sm"
                    />
                    <p className="font-medium truncate">{user.username}</p>
                  </div>
                  <button
                    onClick={() => handleAddContact(user._id)}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white"
                  >
                    Ajouter
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => {
                setShowAddContact(false);
                setAddContactSearch("");
              }}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : recherche dans TOUTES les conversations à la fois */}
      {showGlobalSearch && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowGlobalSearch(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Rechercher dans mes messages</h3>
            <input
              type="text"
              autoFocus
              placeholder="Rechercher un mot..."
              value={globalSearchQuery}
              onChange={(e) => handleGlobalSearchChange(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-full px-4 py-2 bg-transparent text-sm mb-3"
            />
            <div className="flex items-center gap-1.5 mb-3 flex-wrap">
              {[
                { id: null, label: "Tous" },
                { id: "images", label: "Photos" },
                { id: "links", label: "Liens" },
                { id: "audios", label: "Audios" },
              ].map((f) => (
                <button
                  key={f.label}
                  onClick={() => handleGlobalSearchTypeChange(f.id)}
                  className={`text-xs px-2.5 py-1 rounded-full border transition ${
                    globalSearchType === f.id
                      ? "bg-accent-600 text-white border-accent-600"
                      : "border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-accent-600"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="custom-scrollbar overscroll-contain max-h-96 overflow-y-auto flex flex-col gap-1">
              {isGlobalSearching && (
                <p className="text-sm text-zinc-400 text-center py-4">Recherche...</p>
              )}
              {!isGlobalSearching &&
                (globalSearchQuery.trim() || globalSearchType) &&
                globalSearchResults.length === 0 && (
                  <p className="text-sm text-zinc-400 text-center py-4">Aucun résultat.</p>
                )}
              {!isGlobalSearching && !globalSearchQuery.trim() && !globalSearchType && (
                <p className="text-sm text-zinc-400 text-center py-4">
                  Tape un mot, ou choisis un type de contenu ci-dessus.
                </p>
              )}
              {globalSearchResults.map((result: {
                _id: string;
                text: string;
                image?: string;
                audio?: string;
                linkPreview?: { url?: string; title?: string } | null;
                createdAt: string;
                sender: { _id: string; username: string; avatar?: string };
                receiver?: { _id: string; username: string; avatar?: string };
                group?: { _id: string; name: string };
              }) => {
                const conversationLabel = result.group
                  ? result.group.name
                  : result.sender._id === authUser?._id
                    ? result.receiver?.username
                    : result.sender.username;
                const prefix = result.sender._id === authUser?._id ? "Toi : " : "";
                const contentPreview = result.image
                  ? "📷 Photo"
                  : result.audio
                    ? "🎤 Message vocal"
                    : result.linkPreview
                      ? `🔗 ${result.linkPreview.title || result.linkPreview.url}`
                      : result.text;
                return (
                  <button
                    key={result._id}
                    onClick={() => handleGlobalSearchResultClick(result)}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm truncate">
                        {conversationLabel}
                      </span>
                      <span className="text-xs text-zinc-400 shrink-0">
                        {formatTime(result.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate">
                      {prefix}
                      {contentPreview}
                    </p>
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => {
                setShowGlobalSearch(false);
                setGlobalSearchQuery("");
                setGlobalSearchType(null);
                clearGlobalSearchResults();
              }}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : découvrir des groupes publics et demander à les rejoindre */}
      {showDiscoverGroups && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Découvrir des groupes</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto mb-3 flex flex-col gap-1">
              {isLoadingDiscoverableGroups && (
                <p className="text-sm text-zinc-400">Chargement...</p>
              )}
              {!isLoadingDiscoverableGroups && discoverableGroups.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Aucun groupe découvrable pour le moment.
                </p>
              )}
              {discoverableGroups.map((group: DiscoverableGroup) => (
                <div
                  key={group._id}
                  className="flex items-center justify-between py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                >
                  <button
                    onClick={() => handlePreviewGroup(group)}
                    className="min-w-0 text-left hover:opacity-70 transition"
                  >
                    <p className="font-medium truncate">{group.name}</p>
                    <p className="text-xs text-zinc-400">
                      {group.memberCount} membre{group.memberCount > 1 ? "s" : ""}
                      {" · "}Voir la discussion
                    </p>
                  </button>
                  <button
                    onClick={() => handleRequestToJoin(group._id)}
                    disabled={group.requestPending}
                    className="text-xs shrink-0 ml-2 px-3 py-1.5 rounded-full bg-accent-600 text-white disabled:opacity-50 disabled:bg-zinc-400"
                  >
                    {group.requestPending ? "Demande envoyée" : "Rejoindre"}
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowDiscoverGroups(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Barre de profil en bas, style WhatsApp : avatar + nom + menu vers le haut */}
      <div className="relative border-t border-zinc-200 dark:border-zinc-800 p-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMyProfile(true)}
            disabled={uploading}
            className="shrink-0"
            aria-label="Voir mon profil"
          >
            <Avatar
              src={authUser?.avatar}
              fallback={authUser?.username?.[0]?.toUpperCase() || "?"}
              colorClass="bg-accent-600"
              size="w-9 h-9"
            />
          </button>
          <button
            onClick={() => setShowMyProfile(true)}
            disabled={uploading}
            className="flex-1 min-w-0 flex items-center rounded-lg p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition text-left"
          >
            <span className="font-medium text-sm truncate">
              {authUser?.username}
            </span>
          </button>
        </div>

      </div>

      {/* Modale : fond d'écran par défaut de l'application, centrée à l'écran */}
      {showGlobalWallpaperMenu && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Fond d&apos;écran</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {WALLPAPERS.map((w, index) => (
                <div key={w.id}>
                  {w.category !== WALLPAPERS[index - 1]?.category && (
                    <p className="text-xs font-semibold text-zinc-400 uppercase px-3 pt-2 pb-1">
                      {
                        WALLPAPER_CATEGORY_LABELS[
                          w.category as keyof typeof WALLPAPER_CATEGORY_LABELS
                        ]
                      }
                    </p>
                  )}
                  <button
                    onClick={() =>
                      w.id === "custom"
                        ? globalWallpaperFileInputRef.current?.click()
                        : handleGlobalWallpaperChange(w.id)
                    }
                    className={`block w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
                      globalWallpaper === w.id ? "font-semibold" : ""
                    }`}
                  >
                    {w.label}
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowGlobalWallpaperMenu(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {showRingtoneMenu && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Sonnerie d&apos;appel</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {RINGTONES.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between rounded-lg border transition ${
                    selectedRingtone === r.id
                      ? "border-accent-600 bg-accent-50 dark:bg-accent-950"
                      : "border-zinc-200 dark:border-zinc-700 hover:border-accent-600"
                  }`}
                >
                  <button
                    onClick={() => handleRingtoneChange(r.id)}
                    className="flex-1 flex items-center gap-2 text-left px-3 py-2.5 text-sm text-zinc-700 dark:text-zinc-200"
                  >
                    {selectedRingtone === r.id ? (
                      <UserCheck size={16} strokeWidth={2} className="text-accent-600 shrink-0" />
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <span className={selectedRingtone === r.id ? "font-semibold" : ""}>
                      {r.label}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      const audio = new Audio(r.file);
                      audio.play().catch(() => {});
                    }}
                    className="px-3 py-2 text-zinc-400 hover:text-accent-600 transition border-l border-zinc-200 dark:border-zinc-700"
                    aria-label={`Écouter ${r.label}`}
                  >
                    <Volume2 size={16} strokeWidth={2} />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowRingtoneMenu(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : son de notification par défaut, appliqué à tout contact
          ou groupe n'ayant pas de son spécifique choisi */}
      {showNotificationSoundMenu && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Notification</h3>
            <div className="custom-scrollbar overscroll-contain max-h-64 overflow-y-auto flex flex-col gap-1">
              {NOTIFICATION_SOUNDS.map((s) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between rounded-lg border transition ${
                    selectedNotificationSound === s.id
                      ? "border-accent-600 bg-accent-50 dark:bg-accent-950"
                      : "border-zinc-200 dark:border-zinc-700 hover:border-accent-600"
                  }`}
                >
                  <button
                    onClick={() => handleDefaultNotificationSoundChange(s.id)}
                    className="flex-1 flex items-center gap-2 text-left px-3 py-2.5 text-sm text-zinc-700 dark:text-zinc-200"
                  >
                    {selectedNotificationSound === s.id ? (
                      <UserCheck size={16} strokeWidth={2} className="text-accent-600 shrink-0" />
                    ) : (
                      <span className="w-4 shrink-0" />
                    )}
                    <span className={selectedNotificationSound === s.id ? "font-semibold" : ""}>
                      {s.label}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      const audio = new Audio(s.file);
                      audio.play().catch(() => {});
                    }}
                    className="px-3 py-2 text-zinc-400 hover:text-accent-600 transition border-l border-zinc-200 dark:border-zinc-700"
                    aria-label={`Écouter ${s.label}`}
                  >
                    <Volume2 size={16} strokeWidth={2} />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setShowNotificationSoundMenu(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {showChangePassword && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Modifier le mot de passe</h3>
            <input
              type="password"
              placeholder="Mot de passe actuel"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            <input
              type="password"
              placeholder="Nouveau mot de passe"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            {passwordError && (
              <p className="text-red-600 text-sm mb-3">{passwordError}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowChangePassword(false);
                  setCurrentPassword("");
                  setNewPassword("");
                  setPasswordError("");
                }}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleChangePassword}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : confirmation avant de déconnecter tous les appareils
          connectés à ce compte (y compris celui-ci) */}
      {showLogoutAllConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-2">Se déconnecter de tous les appareils ?</h3>
            <p className="text-sm text-zinc-500 mb-4">
              Toutes les sessions actives (téléphone, ordinateur, autres
              navigateurs) seront fermées, y compris celle-ci. Tu devras te
              reconnecter partout.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowLogoutAllConfirm(false)}
                disabled={isLoggingOutAll}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                onClick={handleLogoutAllDevices}
                disabled={isLoggingOutAll}
                className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
              >
                {isLoggingOutAll ? "Déconnexion..." : "Déconnecter tout"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteAccount && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-2 text-red-600">Supprimer mon compte</h3>
            <p className="text-sm text-zinc-500 mb-3">
              Cette action est définitive et irréversible. Entre ton mot de passe pour confirmer.
            </p>
            <input
              type="password"
              placeholder="Mot de passe"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            {deleteError && (
              <p className="text-red-600 text-sm mb-3">{deleteError}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowDeleteAccount(false);
                  setDeletePassword("");
                  setDeleteError("");
                }}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleDeleteAccount}
                className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium"
              >
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
