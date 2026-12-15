"use client";

// Définit la structure du message dans l'application de messagerie
type Message = {
  _id: string; // Identifiant unique du message
  sender: string; // Identifiant ou nom de l'expéditeur du message
  receiver: string; // Identifiant ou nom du destinataire (utilisateur ou groupe)
  text: string; // Contenu textuel du message
  image: string; // URL ou chemin vers une image jointe
  audio: string; // URL ou chemin vers un message vocal ou fichier audio joint
  status: string; // État du message (ex: 'sent', 'delivered', 'read')
  createdAt: string; // Date de création du message au format ISO (chaîne de caractères)
  linkPreview?: {
    url?: string;
    title?: string;
    description?: string;
    image?: string;
  };
};

// Définit un type d'objet personnalisé représentant un membre d'un groupe
type GroupMember = {
  _id: string; // Identifiant unique du membre.
  username: string; // Nom d'utilisateur unique du membre
};

// Hooks fondamentaux de React pour la gestion du cycle de vie et des états
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import Avatar from "./Avatar";

// Icône propre et cohérente avec le reste de l'application
import { Palette, ArrowLeft, ArrowDown, MoreVertical, Search, ChevronUp, ChevronDown, X, Ban, Pencil, UserPlus, Users, Eye, EyeOff, UserCheck, Trash2, Bell, BellOff, Pin, Download, Link2, Clock, Circle, Volume2, Calendar, Phone, Video } from "lucide-react";
import { useCallStore } from "@/store/useCallStore";

// Gestionnaires d'états globaux (Zustand) pour le chat et l'authentification
import { useChatStore } from "@/store/useChatStore";
import { useAuthStore } from "@/store/useAuthStore";

// Composant d'interface pour la saisie et l'envoi de nouveaux messages
import MessageInput from "@/components/MessageInput";

// Composant d'interface pour l'affichage visuel d'un message individuel
// (ex: Aujourd'huit, Hier, V nouveau message)
import MessageBubble from "./MessageBubble";

// Bibliothèque tierce pour réduire la taille des images avant l'envoi
import imageCompression from "browser-image-compression";

// Constantes et fonctions utilitaires pour la gestion des arrière-plans de discussion
import {
  WALLPAPERS, // Liste ou objet contenant les fonds d'écran disponibles
  WALLPAPER_CATEGORY_LABELS, // Libellés des sections (couleurs unies, dégradés, animés)
  resolveWallpaper, // Fonction pour identifier ou formater un fond d'écran
  setConversationWallpaper, // Fonction pour appliquer un fond d'écran prédéfini à une discussion
  setConversationWallpaperImage, // Fonction pour appliquer une image personnalisée en fond d'écran
  clearConversationWallpaper, // Fonction pour supprimer le fond d'écran actuel
} from "@/lib/wallpaper";

// Préférences par conversation : épinglage et masquage restent locaux (voir
// lib/conversationSettings) ; les notifications coupées, elles, vivent
// côté serveur (authUser.mutedConversations) car c'est le serveur qui
// décide d'envoyer ou non une notification push.
import {
  isConversationPinned,
  toggleConversationPinned,
  hideConversation,
  getNickname,
  setNickname,
  markConversationUnread,
} from "@/lib/conversationSettings";
import { getContactTag, setContactTag, getAllUsedTags } from "@/lib/contactTags";
import {
  NOTIFICATION_SOUNDS,
  getConversationNotificationSound,
  setConversationNotificationSound,
} from "@/lib/notificationSound";

// Transforme une date en texte lisible pour le séparateur entre deux jours
// ("Aujourd'hui", "Hier", ou une date complète)
function formatDateSeparator(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === now.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";

  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

// Composant principal : affiche la conversation active (en-tête, messages, saisie)
export default function ChatContainer() {
  // Données et actions liées à la conversation, fournies par le store de chat
  const {
    users,
    selectedUser,
    selectedGroup,
    groups,
    removeExpiredMessages,
    messages,
    getMessages,
    loadMoreMessages,
    hasMoreMessages,
    isLoadingMoreMessages,
    markAsRead,
    isMessagesLoading,
    subscribeToMessages,
    unsubscribeFromMessages,
    subscribeToTyping,
    unsubscribeFromTyping,
    isTyping,
    typingGroupUsers,
    setSelectedUser,
    setSelectedGroup,
    deleteGroup,
    renameGroup,
    addMembersToGroup,
    removeMember,
    toggleBlockMember,
    toggleDiscoverable,
    toggleAdmin,
    approveJoinRequest,
    rejectJoinRequest,
    searchMessages,
    clearSearchResults,
    searchResults,
    deleteConversation,
    jumpToDate,
    isViewingAroundDate,
    returnToRecentMessages,
  } = useChatStore();

  // État du menu "gérer le groupe", utilisateur connecté, socket temps réel,
  // et références DOM utilisées pour le défilement et les gestes tactiles
  const [showGroupMenu, setShowGroupMenu] = useState(false);
  const {
    authUser,
    socket,
    toggleBlockUser,
    onlineUsers,
    toggleMuteConversation,
    toggleHideOnlineStatus,
    setDisappearingTimer,
  } = useAuthStore();
  const { startCall, callStatus } = useCallStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const socketConnectionRef = useRef<{ socket: typeof socket; hasConnected: boolean }>({
    socket: null,
    hasConnected: false,
  });
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  // Gestion du menu et du statut de blocage pour une conversation privée
  const [showUserMenu, setShowUserMenu] = useState(false);
  const isBlockedByMe = !!(
    selectedUser && authUser?.blockedUsers?.includes(selectedUser._id)
  );
  const isBlockedMe = !!(
    selectedUser && selectedUser.blockedUsers?.includes(authUser?._id)
  );
  // Aucun message ne peut être envoyé si l'un des deux a bloqué l'autre
  const isBlockedRelationship = isBlockedByMe || isBlockedMe;

  const handleToggleBlock = async () => {
    if (!selectedUser) return;
    await toggleBlockUser(selectedUser._id);
    setShowUserMenu(false);
  };

  // --- Gestion du groupe : renommer, ajouter des membres, gérer les membres ---
  const [showRenameGroup, setShowRenameGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [membersToAdd, setMembersToAdd] = useState<string[]>([]);
  const [showManageMembers, setShowManageMembers] = useState(false);

  // --- Gestion des groupes découvrables et des demandes d'adhésion ---
  const [showJoinRequests, setShowJoinRequests] = useState(false);

  // Confirmation avant suppression définitive d'un groupe
  const [showDeleteGroupConfirm, setShowDeleteGroupConfirm] = useState(false);

  // Modale d'informations sur le contact ou le groupe, ouverte en cliquant
  // sur l'avatar dans l'en-tête (comme sur WhatsApp)
  const [showContactInfo, setShowContactInfo] = useState(false);
  // Image affichée en plein écran depuis la galerie de médias de la fiche contact
  const [fullscreenMediaUrl, setFullscreenMediaUrl] = useState<string | null>(null);

  // --- Recherche dans l'historique de la conversation ---
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentResultIndex, setCurrentResultIndex] = useState(0);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Le message qu'on essaie d'atteindre suite à une navigation dans les résultats ;
  // s'il n'est pas encore chargé, on continue à charger des messages plus anciens
  // jusqu'à le trouver (ou jusqu'à ce qu'il n'y en ait plus)
  const pendingScrollTargetRef = useRef<string | null>(null);
  const conversationId = selectedGroup?._id || selectedUser?._id || null;

  // Aller directement à une date précise de l'historique, sans faire
  // défiler tout ce qu'il y a entre les deux
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerValue, setDatePickerValue] = useState("");
  const handleJumpToDate = async () => {
    if (!conversationId || !datePickerValue) return;
    const result = await jumpToDate(conversationId, isGroupConversation, datePickerValue);
    setShowDatePicker(false);
    if (result.success && result.targetMessageId) {
      setTimeout(() => {
        const el = document.getElementById(result.targetMessageId);
        if (el) {
          el.scrollIntoView({ behavior: "auto", block: "center" });
          setHighlightedMessageId(result.targetMessageId);
          setTimeout(() => setHighlightedMessageId(null), 2000);
        }
      }, 100);
    }
  };
  const handleReturnToRecentMessages = () => {
    if (!conversationId) return;
    returnToRecentMessages(conversationId, isGroupConversation);
  };

  // Groupes que l'on a en commun avec le contact actuellement ouvert
  // (uniquement en conversation privée) : les groupes chargés dans la
  // sidebar contiennent déjà la liste de leurs membres, pas besoin d'appel
  // réseau supplémentaire pour ce calcul
  type GroupWithMembers = {
    _id: string;
    name: string;
    members?: GroupMember[];
  };
  const commonGroups = selectedUser
    ? (groups as GroupWithMembers[]).filter((g) =>
        g.members?.some((m) => m._id === selectedUser._id),
      )
    : [];
  const isGroupConversation = !!selectedGroup;

  // Retire les messages éphémères expirés de l'affichage toutes les 5
  // secondes, pendant qu'une conversation est ouverte
  useEffect(() => {
    const interval = setInterval(() => {
      removeExpiredMessages();
    }, 5000);
    return () => clearInterval(interval);
  }, [removeExpiredMessages]);

  // Messages éphémères : durée actuellement réglée pour CETTE conversation
  // (propre à ce qu'on envoie soi-même ; 0 = désactivé)
  const [showDisappearingMenu, setShowDisappearingMenu] = useState(false);
  const disappearingSeconds = conversationId
    ? Number(authUser?.disappearingTimers?.[conversationId]) || 0
    : 0;
  const DISAPPEARING_OPTIONS = [
    { seconds: 0, label: "Désactivé" },
    { seconds: 86400, label: "24 heures" },
    { seconds: 604800, label: "7 jours" },
    { seconds: 7776000, label: "90 jours" },
  ];
  const handleSetDisappearingTimer = async (seconds: number) => {
    if (!conversationId) return;
    await setDisappearingTimer(conversationId, seconds);
  };

  // Son de notification propre à cette conversation (audible dès qu'un
  // message arrive, même hors de cette conversation)
  const [showNotificationSoundMenu, setShowNotificationSoundMenu] = useState(false);
  const notificationSound = conversationId
    ? getConversationNotificationSound(conversationId)
    : "";
  const handleSetNotificationSound = (soundId: string) => {
    if (!conversationId) return;
    setConversationNotificationSound(conversationId, soundId);
  };

  // Notifications coupées : préférence stockée côté serveur, dérivée
  // directement de authUser (pas besoin d'état local séparé, elle se
  // recalcule automatiquement à chaque changement de conversation ou de
  // authUser). Épinglage : préférence locale (voir lib/conversationSettings).
  const isMuted = !!(
    conversationId && authUser?.mutedConversations?.includes(conversationId)
  );
  const isHiddenFromContact = !!(
    selectedUser && authUser?.hiddenFromOnlineStatus?.includes(selectedUser._id)
  );
  const handleToggleHideOnlineStatus = async () => {
    if (!selectedUser) return;
    await toggleHideOnlineStatus(selectedUser._id);
  };
  const [, setSettingsVersion] = useState(0);
  const [isEditingNickname, setIsEditingNickname] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [isEditingTag, setIsEditingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const isPinned = isConversationPinned(conversationId);
  const nickname = selectedUser ? getNickname(conversationId) : "";
  const contactTag = selectedUser ? getContactTag(conversationId) : "";

  const handleSaveNickname = () => {
    if (!conversationId) return;
    setNickname(conversationId, nicknameDraft);
    setSettingsVersion((version) => version + 1);
    setIsEditingNickname(false);
    window.dispatchEvent(new Event("chatSettingsChanged"));
  };

  const handleSaveTag = (tag: string) => {
    if (!conversationId) return;
    setContactTag(conversationId, tag);
    setSettingsVersion((version) => version + 1);
    setIsEditingTag(false);
    window.dispatchEvent(new Event("chatSettingsChanged"));
  };

  // Nom affiché : le surnom local s'il existe, sinon le nom réel
  const displayName = selectedGroup
    ? selectedGroup.name
    : nickname || selectedUser?.username;

  const handleToggleMute = async () => {
    if (!conversationId) return;
    await toggleMuteConversation(conversationId);
  };

  const handleTogglePin = () => {
    if (!conversationId) return;
    toggleConversationPinned(conversationId);
    setSettingsVersion((version) => version + 1);
    window.dispatchEvent(new Event("chatSettingsChanged"));
  };

  // Marque cette conversation comme non lue (pour se le rappeler plus
  // tard), et referme la conversation puisque la garder ouverte
  // effacerait aussitôt le marquage à la prochaine ouverture
  const handleMarkAsUnread = () => {
    if (!conversationId) return;
    markConversationUnread(conversationId);
    window.dispatchEvent(new Event("chatSettingsChanged"));
    setSelectedUser(null);
    setSelectedGroup(null);
  };

  // Retire la conversation de sa propre liste seulement (les messages
  // restent intacts pour l'autre côté) ; elle réapparaît automatiquement si
  // un nouveau message arrive, comme sur WhatsApp
  const handleHideConversation = () => {
    if (!conversationId) return;
    hideConversation(conversationId);
    window.dispatchEvent(new Event("chatSettingsChanged"));
    setShowContactInfo(false);
    setSelectedUser(null);
    setSelectedGroup(null);
  };

  // Supprime définitivement TOUS les messages de cette conversation, pour
  // tout le monde (pas seulement les siens) ; le contact/groupe reste
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const handleClearMessages = async () => {
    setIsClearing(true);
    await deleteConversation();
    setIsClearing(false);
    setShowClearConfirm(false);
  };

  // Télécharge un export texte de la conversation actuelle
  const handleExportConversation = () => {
    const title = selectedGroup ? selectedGroup.name : selectedUser?.username;
    const lines = messages.map((m: Message) => {
      const senderName = selectedGroup
        ? selectedGroup.members.find((mem: GroupMember) => mem._id === m.sender)?.username || m.sender
        : m.sender === authUser?._id
          ? "Moi"
          : selectedUser?.username;
      const date = new Date(m.createdAt).toLocaleString("fr-FR");
      const content = m.text || (m.image ? "[Image]" : m.audio ? "[Audio]" : "");
      return `[${date}] ${senderName}: ${content}`;
    });
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title || "conversation"}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export mis en page proprement en PDF (contrairement à l'export texte
  // brut ci-dessus) : titre, date de chaque échange, nom de l'expéditeur en
  // gras, séparateurs de jour, retour à la ligne automatique et saut de
  // page automatique quand le contenu dépasse la page en cours
  const handleExportConversationPdf = async () => {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 48;
    const maxWidth = pageWidth - marginX * 2;
    let y = 56;

    const title = selectedGroup ? selectedGroup.name : selectedUser?.username || "Conversation";

    const ensureSpace = (needed: number) => {
      if (y + needed > pageHeight - 40) {
        doc.addPage();
        y = 56;
      }
    };

    // En-tête du document
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text(title, marginX, y);
    y += 20;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(
      `Exporté le ${new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}`,
      marginX,
      y,
    );
    y += 10;
    doc.setDrawColor(220);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 22;

    let lastDateKey = "";

    messages.forEach((m: Message) => {
      const senderName = selectedGroup
        ? selectedGroup.members.find((mem: GroupMember) => mem._id === m.sender)?.username || m.sender
        : m.sender === authUser?._id
          ? "Moi"
          : selectedUser?.username || "";
      const msgDate = new Date(m.createdAt);
      const dateKey = msgDate.toDateString();

      // Séparateur de jour, centré, dès que le jour change
      if (dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        ensureSpace(30);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(140);
        const label = formatDateSeparator(m.createdAt);
        const labelWidth = doc.getTextWidth(label);
        doc.text(label, marginX + (maxWidth - labelWidth) / 2, y);
        y += 18;
      }

      const content =
        m.text || (m.image ? "[Image]" : m.audio ? "[Audio]" : "[Message]");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      const wrapped = doc.splitTextToSize(content, maxWidth) as string[];

      ensureSpace(14 + wrapped.length * 13);

      // Ligne d'en-tête du message : nom en gras, heure en gris à côté
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(30);
      doc.text(senderName, marginX, y);
      const nameWidth = doc.getTextWidth(senderName);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(150);
      doc.text(
        msgDate.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        marginX + nameWidth + 8,
        y,
      );
      y += 14;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      doc.setTextColor(20);
      wrapped.forEach((line: string) => {
        ensureSpace(13);
        doc.text(line, marginX, y);
        y += 13;
      });
      y += 8;
    });

    doc.save(`${title}.pdf`);
  };

  const handleOpenSearch = () => {
    setShowSearch(true);
  };

  const handleCloseSearch = () => {
    setShowSearch(false);
    setSearchQuery("");
    setCurrentResultIndex(0);
    setHighlightedMessageId(null);
    pendingScrollTargetRef.current = null;
    clearSearchResults();
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setCurrentResultIndex(0);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (!conversationId) return;

    searchDebounceRef.current = setTimeout(() => {
      searchMessages(conversationId, isGroupConversation, value);
    }, 300);
  };

  // Tente de faire défiler jusqu'au message ciblé s'il est déjà chargé ; sinon,
  // déclenche le chargement de messages plus anciens et réessaie automatiquement
  // (via l'effet ci-dessous, qui se redéclenche quand "messages" change)
  const scrollToMessageId = (messageId: string) => {
    const el = document.getElementById(messageId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMessageId(messageId);
      pendingScrollTargetRef.current = null;
      setTimeout(() => setHighlightedMessageId(null), 2000);
    } else {
      pendingScrollTargetRef.current = messageId;
      if (hasMoreMessages && conversationId) {
        loadMoreMessages(conversationId, isGroupConversation);
      }
    }
  };

  // Une fois que de nouveaux (anciens) messages ont été chargés, on retente
  // d'atteindre le message ciblé par la recherche s'il y en avait un en attente

  useEffect(() => {
    if (pendingScrollTargetRef.current) {
      scrollToMessageId(pendingScrollTargetRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);


  const goToResult = (index: number) => {
    if (index < 0 || index >= searchResults.length) return;
    setCurrentResultIndex(index);
    scrollToMessageId(searchResults[index]._id);
  };

  const handleNextResult = () => goToResult(currentResultIndex + 1);
  const handlePreviousResult = () => goToResult(currentResultIndex - 1);

  // Dès que de nouveaux résultats de recherche arrivent, on saute automatiquement
  // au premier (comportement classique d'un "Ctrl+F")
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (searchResults.length > 0) {
      setCurrentResultIndex(0);
      scrollToMessageId(searchResults[0]._id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchResults]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // Un membre est bloqué dans le groupe s'il figure dans blockedMembers
  const isMemberBlockedInGroup = (memberId: string) =>
    !!selectedGroup?.blockedMembers?.some(
      (id: string) => id.toString() === memberId,
    );

  // Un membre est co-administrateur du groupe s'il figure dans admins
  const isMemberAdmin = (memberId: string) =>
    !!selectedGroup?.admins?.some((id: string) => id.toString() === memberId);

  // Créateur OU co-administrateur : peut gérer le groupe au quotidien
  // (renommer, ajouter/retirer/bloquer des membres, rendre découvrable).
  // Nommer/démettre un co-admin et supprimer le groupe restent réservés
  // au seul créateur (voir isGroupCreator plus loin, à chaque usage précis).
  const isGroupCreator = selectedGroup?.createdBy === authUser?._id;
  const isGroupAdmin = isGroupCreator || isMemberAdmin(authUser?._id || "");

  const handleToggleAdminRole = async (memberId: string) => {
    if (!selectedGroup) return;
    await toggleAdmin(selectedGroup._id, memberId);
  };

  const handleOpenRenameGroup = () => {
    if (!selectedGroup) return;
    setNewGroupName(selectedGroup.name);
    setShowRenameGroup(true);
    setShowGroupMenu(false);
  };

  const handleRenameGroup = async () => {
    if (!selectedGroup || !newGroupName.trim()) return;
    const result = await renameGroup(selectedGroup._id, newGroupName.trim());
    if (result.success) setShowRenameGroup(false);
  };

  const handleOpenAddMembers = () => {
    setMembersToAdd([]);
    setShowAddMembers(true);
    setShowGroupMenu(false);
  };

  const toggleMemberToAdd = (userId: string) => {
    setMembersToAdd((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  const handleAddMembers = async () => {
    if (!selectedGroup || membersToAdd.length === 0) return;
    const result = await addMembersToGroup(selectedGroup._id, membersToAdd);
    if (result.success) {
      setMembersToAdd([]);
      setShowAddMembers(false);
    }
  };

  const handleOpenManageMembers = () => {
    setShowManageMembers(true);
    setShowGroupMenu(false);
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!selectedGroup) return;
    await removeMember(selectedGroup._id, memberId);
  };

  const handleToggleBlockMember = async (memberId: string) => {
    if (!selectedGroup) return;
    await toggleBlockMember(selectedGroup._id, memberId);
  };

  // Rend le groupe découvrable ou privé (bascule automatique)
  const handleToggleDiscoverable = async () => {
    if (!selectedGroup) return;
    await toggleDiscoverable(selectedGroup._id);
    setShowGroupMenu(false);
  };

  const handleOpenJoinRequests = () => {
    setShowJoinRequests(true);
    setShowGroupMenu(false);
  };

  const handleApproveRequest = async (userId: string) => {
    if (!selectedGroup) return;
    await approveJoinRequest(selectedGroup._id, userId);
  };

  const handleRejectRequest = async (userId: string) => {
    if (!selectedGroup) return;
    await rejectJoinRequest(selectedGroup._id, userId);
  };

  const handleOpenDeleteGroupConfirm = () => {
    setShowDeleteGroupConfirm(true);
    setShowGroupMenu(false);
  };

  // Démarre un appel privé (audio ou vidéo) avec le contact de cette
  // conversation. Les appels de groupe se font désormais uniquement via le
  // bouton "Nouvel appel" de la sidebar, indépendant des groupes créés.
  const handleStartCall = (type: "audio" | "video") => {
    if (callStatus !== "idle" || !selectedUser) return;
    startCall(selectedUser, type);
  };

  const handleConfirmDeleteGroup = () => {
    if (!selectedGroup) return;
    deleteGroup(selectedGroup._id);
    setShowDeleteGroupConfirm(false);
  };

  // Liste des contacts qui ne sont pas déjà membres du groupe, pour la modale d'ajout
  const usersNotInGroup = selectedGroup
    ? users.filter(
        (u: GroupMember) =>
          !selectedGroup.members.some((m: GroupMember) => m._id === u._id) &&
          !selectedGroup.pendingInvites?.some((id: string) => id === u._id),
      )
    : [];

  // Gestion de l'indicateur "nouveaux messages" : sait si on regarde le bas de la
  // conversation, combien de nouveaux messages sont arrivés pendant qu'on a remonté,
  // et mémorise le nombre de messages au tour précédent pour détecter les arrivées
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [newMessagesCount, setNewMessagesCount] = useState(0);
  const previousMessagesLength = useRef(0);

  // Gestion du scroll infini vers le haut : mémorise la hauteur du contenu juste
  // avant de charger des messages plus anciens, pour pouvoir replacer le scroll
  // exactement au même endroit visuellement une fois les nouveaux messages insérés
  const scrollHeightBeforeLoadRef = useRef(0);
  const wasLoadingMoreRef = useRef(false);

  // Gestion du fond d'écran spécifique à la conversation actuelle : fond choisi,
  // image personnalisée éventuelle, état du menu de sélection, et input de fichier caché
  const [wallpaper, setWallpaper] = useState("default");
  const [customWallpaper, setCustomWallpaper] = useState<string | null>(null);
  const [showWallpaperMenu, setShowWallpaperMenu] = useState(false);
  const wallpaperFileInputRef = useRef<HTMLInputElement>(null);

  // Résout le fond réellement affiché : celui propre à cette conversation s'il existe,
  // sinon le fond par défaut global choisi dans le profil
  const resolvedConversationWallpaper = conversationId
    ? resolveWallpaper(conversationId)
    : { id: wallpaper, image: customWallpaper };
  const activeWallpaper = resolvedConversationWallpaper.id;
  const activeCustomWallpaper = resolvedConversationWallpaper.image;

  // Change le fond d'écran de la conversation actuelle et l'enregistre localement
  const handleWallpaperChange = (id: string) => {
    if (!conversationId) return;
    setWallpaper(id);
    setConversationWallpaper(conversationId, id);
    setShowWallpaperMenu(false);
  };

  // Gère le choix d'une image personnalisée comme fond : compression, conversion
  // en base64, puis sauvegarde comme fond de cette conversation
  const handleWallpaperImageSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !conversationId) return;
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 0.3,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
      });
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        setCustomWallpaper(dataUrl);
        setConversationWallpaperImage(conversationId, dataUrl);
        handleWallpaperChange("custom");
      };
      reader.readAsDataURL(compressed);
    } catch (error) {
      console.error("Erreur de compression du fond:", error);
    }
  };

  // Retire le fond spécifique à cette conversation pour revenir au fond par défaut
  const handleResetWallpaper = () => {
    if (!conversationId) return;
    clearConversationWallpaper(conversationId);
    const resolved = resolveWallpaper(conversationId);
    setWallpaper(resolved.id);
    setCustomWallpaper(resolved.image);
    setShowWallpaperMenu(false);
  };

  // Au changement de conversation : charge la première page de messages
  // (les plus récents) et les marque comme lus
  useEffect(() => {
    if (selectedUser) {
      getMessages(selectedUser._id, false);
      markAsRead(selectedUser._id, false);
    } else if (selectedGroup) {
      getMessages(selectedGroup._id, true);
      markAsRead(selectedGroup._id, true);
    }
  }, [selectedUser, selectedGroup, getMessages, markAsRead]);

  // Au changement de conversation : réinitialise l'indicateur de nouveaux messages
  // et repart du principe qu'on est en bas de la conversation. On dépend des
  // identifiants plutôt que des objets entiers pour éviter un déclenchement inutile.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setNewMessagesCount(0);
    setIsNearBottom(true);
    previousMessagesLength.current = 0;
    setShowSearch(false);
    setSearchQuery("");
    setCurrentResultIndex(0);
    setHighlightedMessageId(null);
    clearSearchResults();
  }, [selectedUser?._id, selectedGroup?._id, clearSearchResults]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // S'abonne aux événements socket liés aux messages (nouveau, lu, supprimé, modifié)
  // et se désabonne proprement quand ce n'est plus nécessaire
  useEffect(() => {
    subscribeToMessages(socket);
    return () => unsubscribeFromMessages(socket);
  }, [
    selectedUser?._id,
    selectedGroup?._id,
    socket,
    subscribeToMessages,
    unsubscribeFromMessages,
  ]);

  // Après une reconnexion réseau, recharge la conversation active depuis la
  // base : les événements émis pendant la coupure ne peuvent pas être rejoués
  // par Socket.IO et doivent donc être récupérés par HTTP.
  useEffect(() => {
    if (!socket) return;

    if (socketConnectionRef.current.socket !== socket) {
      socketConnectionRef.current = {
        socket,
        hasConnected: socket.connected,
      };
    }

    const handleSocketReconnect = () => {
      // La première connexion est déjà couverte par le chargement normal
      // déclenché au changement de conversation. On ne recharge qu'après
      // une véritable reconnexion.
      if (!socketConnectionRef.current.hasConnected) {
        socketConnectionRef.current.hasConnected = true;
        return;
      }

      if (selectedUser) {
        getMessages(selectedUser._id, false);
        markAsRead(selectedUser._id, false);
      } else if (selectedGroup) {
        getMessages(selectedGroup._id, true);
        markAsRead(selectedGroup._id, true);
      }
    };

    socket.on("connect", handleSocketReconnect);
    return () => socket.off("connect", handleSocketReconnect);
  }, [socket, selectedUser?._id, selectedGroup?._id, getMessages, markAsRead]);

  // Calcule si l'utilisateur regarde le bas de la conversation ou a remonté dans
  // l'historique ; efface le compteur de nouveaux messages si on revient en bas ;
  // et déclenche le chargement de messages plus anciens si on approche du tout haut
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 100;
    setIsNearBottom(nearBottom);
    if (nearBottom) setNewMessagesCount(0);

    // Scroll infini : si on est proche du haut et qu'il reste des messages plus
    // anciens à charger, on lance le chargement (le store empêche les doublons
    // d'appel grâce à isLoadingMoreMessages)
    if (
      el.scrollTop < 50 &&
      hasMoreMessages &&
      !isLoadingMoreMessages &&
      conversationId
    ) {
      scrollHeightBeforeLoadRef.current = el.scrollHeight;
      loadMoreMessages(conversationId, isGroupConversation);
    }
  };

  // Une fois que les messages plus anciens ont fini de charger, on ajuste la
  // position du scroll pour que le contenu déjà visible ne bouge pas à l'écran
  // (sans ça, l'insertion de messages en haut ferait "sauter" la vue)
  useEffect(() => {
    if (wasLoadingMoreRef.current && !isLoadingMoreMessages) {
      const el = scrollContainerRef.current;
      if (el) {
        const newScrollHeight = el.scrollHeight;
        el.scrollTop = newScrollHeight - scrollHeightBeforeLoadRef.current;
      }
    }
    wasLoadingMoreRef.current = isLoadingMoreMessages;
  }, [isLoadingMoreMessages, messages]);

  // Fait défiler jusqu'en bas de la conversation (appelé au clic sur l'indicateur)
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    setNewMessagesCount(0);
  };

  // À chaque changement de la liste des messages : si on est déjà en bas, on fait
  // défiler automatiquement ; sinon, on incrémente le compteur de nouveaux messages,
  // seulement si le dernier message ne vient pas de nous-même
  useEffect(() => {
    const newMessagesArrived = messages.length > previousMessagesLength.current;

    if (newMessagesArrived) {
      if (isNearBottom) {
        const timeout = setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 100);
        previousMessagesLength.current = messages.length;
        return () => clearTimeout(timeout);
      } else {
        const lastMessage = messages[messages.length - 1];
        const isMine = lastMessage?.sender === authUser?._id;
        if (!isMine) {
          // On fige l'incrément dans une variable avant l'appel, car la référence
          // previousMessagesLength.current sera mise à jour juste après par le
          // code suivant, avant que React n'exécute la fonction de mise à jour.
          const increment = messages.length - previousMessagesLength.current;
          setNewMessagesCount((count) => count + increment);
        }
      }
    }
    previousMessagesLength.current = messages.length;
  }, [messages, authUser, isNearBottom]);

  // Fait défiler vers le bas quand l'indicateur "en train d'écrire" apparaît,
  // uniquement si l'utilisateur regardait déjà le bas de la conversation
  useEffect(() => {
    if (isNearBottom) {
      const timeout = setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
      return () => clearTimeout(timeout);
    }
  }, [isTyping, typingGroupUsers, isNearBottom]);

  // S'abonne/désabonne aux événements socket "en train d'écrire" pour la
  // conversation actuellement sélectionnée (privée ou de groupe)
  useEffect(() => {
    subscribeToTyping();
    return () => unsubscribeFromTyping();
  }, [selectedUser, selectedGroup, socket, subscribeToTyping, unsubscribeFromTyping]);

  // Gestion du geste de glissement tactile (swipe) pour revenir à la liste
  // des conversations sur mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    touchEndX.current = e.changedTouches[0].clientX;
    const distance = touchEndX.current - touchStartX.current;

    if (distance > 100) {
      setSelectedUser(null);
      setSelectedGroup(null);
    }
  };

  // Si aucune conversation n'est sélectionnée, on affiche un simple message d'invite
  if (!selectedUser && !selectedGroup) {
    return (
      <div className="h-full flex items-center justify-center text-zinc-400">
        Sélectionne une conversation pour commencer
      </div>
    );
  }

  // Vérifie si l'utilisateur connecté est bloqué dans le groupe actuellement sélectionné
  const amIBlockedInThisGroup =
    !!selectedGroup && isMemberBlockedInGroup(authUser?._id || "");

  // Nombre de demandes d'adhésion en attente pour ce groupe (visible pour son créateur)
  const pendingJoinRequestsCount = selectedGroup?.joinRequests?.length || 0;

  // Est-on déjà membre du groupe sélectionné ? (false si on ne fait que
  // prévisualiser un groupe découvrable avant d'y être accepté : dans ce cas,
  // selectedGroup.members est vide côté frontend puisqu'on ne les connaît pas encore)
  const isMemberOfSelectedGroup =
    !!selectedGroup &&
    selectedGroup.members.some((m: GroupMember) => m._id === authUser?._id);

  return (
    <div
      className="h-full flex flex-col"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* En-tête : bouton retour (mobile), nom de la conversation,
          menu de fond d'écran, menu bloquer/débloquer, et menu de gestion du groupe */}
      <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-3">
        <button
          onClick={() => {
            setSelectedUser(null);
            setSelectedGroup(null);
          }}
          className="sm:hidden p-1 -ml-1 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
          aria-label="Retour"
        >
          <ArrowLeft size={22} strokeWidth={2} />
        </button>

        {/* Avatar de la conversation : photo de profil pour un contact,
            rond avec initiale pour un groupe (composant partagé avec la sidebar).
            Cliquable pour ouvrir les infos, comme sur WhatsApp. */}
        <button
          onClick={() => setShowContactInfo(true)}
          aria-label="Voir les informations"
          className="shrink-0"
        >
          <Avatar
            src={selectedGroup ? undefined : selectedUser?.avatar}
            fallback={
              selectedGroup
                ? selectedGroup.name[0]?.toUpperCase()
                : selectedUser?.username[0]?.toUpperCase() || "?"
            }
            colorClass={selectedGroup ? "bg-emerald-600" : "bg-accent-600"}
            size="w-9 h-9"
          />
        </button>

        <h2
          onClick={() => setShowContactInfo(true)}
          className="font-bold flex-1 min-w-0 truncate cursor-pointer flex items-center gap-1.5"
        >
          <span className="truncate">{displayName}</span>
          {disappearingSeconds > 0 && (
            <Clock size={14} strokeWidth={2} className="text-zinc-400 shrink-0" />
          )}
        </h2>

        {/* Boutons pour démarrer un appel audio/vidéo : uniquement en
            conversation privée (pas pour les groupes créés), masqués si un
            blocage empêche déjà l'envoi de messages ou si un appel est en cours */}
        {selectedUser && !isBlockedRelationship && callStatus === "idle" && (
          <>
            <button
              onClick={() => handleStartCall("audio")}
              className="shrink-0 text-zinc-600 dark:text-zinc-300 hover:text-accent-600 transition"
              aria-label="Appel audio"
            >
              <Phone size={22} />
            </button>
            <button
              onClick={() => handleStartCall("video")}
              className="shrink-0 text-zinc-600 dark:text-zinc-300 hover:text-accent-600 transition"
              aria-label="Appel vidéo"
            >
              <Video size={26} />
            </button>
          </>
        )}

        {/* Menu "⋮" pour bloquer/débloquer, changer le thème et la recherche,
            visible uniquement en conversation privée */}
        {selectedUser && (
          <div className="relative">
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="text-zinc-600 dark:text-zinc-300 hover:text-accent-600 transition"
              aria-label="Options"
            >
              <MoreVertical size={20} strokeWidth={2} />
            </button>
            {showUserMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowUserMenu(false)}
                />
                <div className="absolute right-0 z-20 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-lg py-1 text-sm w-48 max-w-[calc(100vw-2rem)] max-h-[min(70vh,calc(100dvh-2rem))] overflow-y-auto overscroll-contain custom-scrollbar">
                  <p className="px-4 pt-1 pb-1 text-[10px] font-semibold text-zinc-400 uppercase">
                    Affichage
                  </p>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      handleOpenSearch();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Search size={16} strokeWidth={2} className="shrink-0" />
                    Recherche
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      setDatePickerValue("");
                      setShowDatePicker(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Calendar size={16} strokeWidth={2} className="shrink-0" />
                    Aller à une date
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      setShowWallpaperMenu(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Palette size={16} strokeWidth={2} className="shrink-0" />
                    Thème
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Notifications
                  </p>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      setShowDisappearingMenu(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Clock size={16} strokeWidth={2} className="shrink-0" />
                    Messages éphémères
                    {disappearingSeconds > 0 && (
                      <span className="text-zinc-400">(actif)</span>
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      setShowNotificationSoundMenu(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Volume2 size={16} strokeWidth={2} className="shrink-0" />
                    Notification
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      handleToggleMute();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    {isMuted ? (
                      <BellOff size={16} strokeWidth={2} className="shrink-0" />
                    ) : (
                      <Bell size={16} strokeWidth={2} className="shrink-0" />
                    )}
                    {isMuted ? "Réactiver les notifications" : "Mettre en sourdine"}
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Organisation
                  </p>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      handleTogglePin();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Pin size={16} strokeWidth={2} className="shrink-0" />
                    {isPinned ? "Désépingler" : "Épingler cette conversation"}
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      handleMarkAsUnread();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Circle size={16} strokeWidth={2} className="shrink-0 fill-current" />
                    Marquer comme non lu
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Exporter
                  </p>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      handleExportConversation();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Download size={16} strokeWidth={2} className="shrink-0" />
                    Exporter en .txt
                  </button>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      handleExportConversationPdf();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Download size={16} strokeWidth={2} className="shrink-0" />
                    Exporter en PDF
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-red-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Zone sensible
                  </p>
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      setShowClearConfirm(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                  >
                    <Trash2 size={16} strokeWidth={2} className="shrink-0" />
                    Supprimer la conversation
                  </button>
                  <button
                    onClick={handleToggleBlock}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                  >
                    <Ban size={16} strokeWidth={2} className="shrink-0" />
                    {isBlockedByMe
                      ? `Débloquer ${selectedUser.username}`
                      : `Bloquer ${selectedUser.username}`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Menu "⋮" du groupe : recherche et thème accessibles à tous les
            membres, actions d'administration réservées au créateur */}
        {selectedGroup && (
          <div className="relative">
            <button
              onClick={() => setShowGroupMenu(!showGroupMenu)}
              className="text-zinc-600 dark:text-zinc-300 hover:text-accent-600 transition"
              aria-label="Options du groupe"
            >
              <MoreVertical size={20} strokeWidth={2} />
            </button>
            {showGroupMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowGroupMenu(false)}
                />
                <div className="absolute right-0 z-20 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-lg py-1 text-sm w-52 max-w-[calc(100vw-2rem)] max-h-[min(70vh,calc(100dvh-2rem))] overflow-y-auto overscroll-contain custom-scrollbar">
                  <p className="px-4 pt-1 pb-1 text-[10px] font-semibold text-zinc-400 uppercase">
                    Affichage
                  </p>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      handleOpenSearch();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Search size={16} strokeWidth={2} className="shrink-0" />
                    Recherche
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      setDatePickerValue("");
                      setShowDatePicker(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Calendar size={16} strokeWidth={2} className="shrink-0" />
                    Aller à une date
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      setShowWallpaperMenu(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Palette size={16} strokeWidth={2} className="shrink-0" />
                    Thème
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Notifications
                  </p>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      setShowDisappearingMenu(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Clock size={16} strokeWidth={2} className="shrink-0" />
                    Messages éphémères
                    {disappearingSeconds > 0 && (
                      <span className="text-zinc-400">(actif)</span>
                    )}
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      setShowNotificationSoundMenu(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Volume2 size={16} strokeWidth={2} className="shrink-0" />
                    Notification
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      handleToggleMute();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    {isMuted ? (
                      <BellOff size={16} strokeWidth={2} className="shrink-0" />
                    ) : (
                      <Bell size={16} strokeWidth={2} className="shrink-0" />
                    )}
                    {isMuted ? "Réactiver les notifications" : "Mettre en sourdine"}
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Organisation
                  </p>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      handleTogglePin();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Pin size={16} strokeWidth={2} className="shrink-0" />
                    {isPinned ? "Désépingler" : "Épingler cette conversation"}
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      handleMarkAsUnread();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Circle size={16} strokeWidth={2} className="shrink-0 fill-current" />
                    Marquer comme non lu
                  </button>

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Exporter
                  </p>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      handleExportConversation();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Download size={16} strokeWidth={2} className="shrink-0" />
                    Exporter en .txt
                  </button>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      handleExportConversationPdf();
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                  >
                    <Download size={16} strokeWidth={2} className="shrink-0" />
                    Exporter en PDF
                  </button>

                  {isGroupAdmin && (
                    <>
                      <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                        Administration
                      </p>
                      <button
                        onClick={handleOpenRenameGroup}
                        className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                      >
                        <Pencil size={16} strokeWidth={2} className="shrink-0" />
                        Renommer le groupe
                      </button>
                      <button
                        onClick={handleOpenAddMembers}
                        className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                      >
                        <UserPlus size={16} strokeWidth={2} className="shrink-0" />
                        Inviter des membres
                      </button>
                      <button
                        onClick={handleOpenManageMembers}
                        className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                      >
                        <Users size={16} strokeWidth={2} className="shrink-0" />
                        Gérer les membres
                      </button>
                      <button
                        onClick={handleToggleDiscoverable}
                        className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                      >
                        {selectedGroup.isDiscoverable ? (
                          <EyeOff size={16} strokeWidth={2} className="shrink-0" />
                        ) : (
                          <Eye size={16} strokeWidth={2} className="shrink-0" />
                        )}
                        {selectedGroup.isDiscoverable
                          ? "Rendre le groupe privé"
                          : "Rendre le groupe découvrable"}
                      </button>
                      {pendingJoinRequestsCount > 0 && (
                        <button
                          onClick={handleOpenJoinRequests}
                          className="w-full flex items-center gap-2 text-left px-4 py-2 text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                        >
                          <UserCheck size={16} strokeWidth={2} className="shrink-0" />
                          Demandes d&apos;adhésion ({pendingJoinRequestsCount})
                        </button>
                      )}
                    </>
                  )}

                  <p className="px-4 pt-2 pb-1 text-[10px] font-semibold text-red-400 uppercase border-t border-zinc-100 dark:border-zinc-800 mt-1">
                    Zone sensible
                  </p>
                  <button
                    onClick={() => {
                      setShowGroupMenu(false);
                      setShowClearConfirm(true);
                    }}
                    className="w-full flex items-center gap-2 text-left px-4 py-2 text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                  >
                    <Trash2 size={16} strokeWidth={2} className="shrink-0" />
                    Supprimer la conversation
                  </button>
                  {isGroupCreator && (
                    <button
                      onClick={handleOpenDeleteGroupConfirm}
                      className="w-full flex items-center gap-2 text-left px-4 py-2 text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                    >
                      <Trash2 size={16} strokeWidth={2} className="shrink-0" />
                      Supprimer le groupe
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Barre de recherche dans l'historique de la conversation */}
      {showSearch && (
        <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2">
          <Search size={16} strokeWidth={2} className="text-zinc-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Rechercher dans cette conversation..."
            className="flex-1 min-w-0 bg-transparent outline-none text-sm"
          />
          {searchQuery.trim() && (
            <span className="text-xs text-zinc-400 shrink-0">
              {searchResults.length > 0
                ? `${currentResultIndex + 1}/${searchResults.length}`
                : "0 résultat"}
            </span>
          )}
          <button
            onClick={handlePreviousResult}
            disabled={searchResults.length === 0}
            className="text-zinc-500 hover:text-accent-600 disabled:opacity-30 shrink-0"
            aria-label="Résultat précédent"
          >
            <ChevronUp size={18} strokeWidth={2} />
          </button>
          <button
            onClick={handleNextResult}
            disabled={searchResults.length === 0}
            className="text-zinc-500 hover:text-accent-600 disabled:opacity-30 shrink-0"
            aria-label="Résultat suivant"
          >
            <ChevronDown size={18} strokeWidth={2} />
          </button>
          <button
            onClick={handleCloseSearch}
            className="text-zinc-500 hover:text-accent-600 shrink-0"
            aria-label="Fermer la recherche"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Bandeau d'information affiché quand on prévisualise un groupe découvrable
          dont on n'est pas encore membre : on peut écrire, mais le message restera
          grisé et invisible aux autres tant que le créateur n'a pas approuvé */}
      {selectedGroup && !isMemberOfSelectedGroup && (
        <div className="px-4 py-2 text-center text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950">
          Tu n&apos;es pas encore membre de ce groupe. Envoie un message pour
          demander à le rejoindre — il restera invisible aux membres jusqu&apos;à
          ce que le créateur accepte ta demande.
        </div>
      )}

      {/* Bandeau d'information affiché quand un blocage empêche l'envoi de messages */}
      {isBlockedRelationship && (
        <div className="px-4 py-2 text-center text-xs text-zinc-500 bg-zinc-100 dark:bg-zinc-800">
          {isBlockedByMe
            ? "Tu as bloqué cet utilisateur. Débloque-le pour reprendre la conversation."
            : "Tu ne peux pas envoyer de message à cet utilisateur."}
        </div>
      )}
      {amIBlockedInThisGroup && (
        <div className="px-4 py-2 text-center text-xs text-zinc-500 bg-zinc-100 dark:bg-zinc-800">
          Tu as été bloqué dans ce groupe et ne peux pas y écrire.
        </div>
      )}

      {/* Bandeau affiché après un saut à une date précise, pour revenir
          facilement au fil normal des messages récents */}
      {isViewingAroundDate && (
        <div className="px-4 py-2 flex items-center justify-center gap-2 text-xs bg-accent-50 dark:bg-accent-950 text-accent-700 dark:text-accent-400">
          <Clock size={13} strokeWidth={2} />
          Tu consultes d&apos;anciens messages
          <button
            onClick={handleReturnToRecentMessages}
            className="font-semibold underline hover:no-underline"
          >
            Retour aux messages récents
          </button>
        </div>
      )}

      {/* Zone de messages : conteneur scrollable avec le fond choisi, la liste des
          bulles de messages (avec séparateurs de date), l'indicateur de saisie,
          et le bouton flottant "nouveaux messages" positionné par-dessus */}
      <div className="relative flex-1 min-h-0">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className={`custom-scrollbar h-full overflow-y-auto overscroll-contain p-4 flex flex-col gap-3 ${
            WALLPAPERS.find((w) => w.id === activeWallpaper)?.className || ""
          }`}
          style={
            activeWallpaper === "custom" && activeCustomWallpaper
              ? {
                  backgroundImage: `url(${activeCustomWallpaper})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        >
          {isMessagesLoading && (
            <p className="text-center text-sm text-zinc-400">Chargement...</p>
          )}

          {/* Petit indicateur affiché tout en haut pendant le chargement de
              messages plus anciens (scroll infini) */}
          {isLoadingMoreMessages && (
            <p className="text-center text-xs text-zinc-400 py-2">
              Chargement des messages précédents...
            </p>
          )}

          {messages.map((msg: Message, index: number) => {
            const isMine = msg.sender === authUser?._id;
            const senderName = selectedGroup
              ? selectedGroup.members.find(
                  (m: GroupMember) => m._id === msg.sender,
                )?.username
              : undefined;

            const previousMsg = messages[index - 1];
            const showDateSeparator =
              !previousMsg ||
              new Date(previousMsg.createdAt).toDateString() !==
                new Date(msg.createdAt).toDateString();

            return (
              <div
                key={msg._id}
                id={msg._id}
                className={`w-full ${
                  highlightedMessageId === msg._id
                    ? "rounded-2xl ring-2 ring-amber-400 transition-all"
                    : ""
                }`}
              >
                {showDateSeparator && (
                  <div className="flex justify-center my-3">
                    <span className="text-xs font-medium text-zinc-500 bg-zinc-100 dark:bg-zinc-800 rounded-full px-3 py-1">
                      {formatDateSeparator(msg.createdAt)}
                    </span>
                  </div>
                )}
                <MessageBubble
                  msg={{
                    ...msg,
                    linkPreview: msg.linkPreview
                      ? {
                          ...msg.linkPreview,
                          url: msg.linkPreview.url ?? "",
                          title: msg.linkPreview.title ?? "",
                          description: msg.linkPreview.description ?? "",
                          image: msg.linkPreview.image ?? "",
                        }
                      : msg.linkPreview,
                  }}
                  isMine={isMine}
                  senderName={senderName}
                  isLast={index === messages.length - 1}
                  groupMembers={selectedGroup ? selectedGroup.members : undefined}
                />
              </div>
            );
          })}

          {/* Indicateur "en train d'écrire..." */}
          {(isTyping || typingGroupUsers.length > 0) && (
            <div className="flex flex-col items-start gap-1">
              {typingGroupUsers.length > 0 && (
                <p className="text-xs text-zinc-400 px-1">
                  {typingGroupUsers.map((u: { senderName: unknown; }) => u.senderName).join(", ")}
                  {typingGroupUsers.length > 1
                    ? " sont en train d'écrire..."
                    : " en train d'écrire..."}
                </p>
              )}
              <div className="max-w-xs px-4 py-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800 self-start flex gap-1 items-center">
                <span className="w-2 h-2 bg-zinc-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                <span className="w-2 h-2 bg-zinc-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                <span className="w-2 h-2 bg-zinc-400 rounded-full animate-bounce" />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Bouton flottant "nouveaux messages" : juste la flèche dans un rond sur
            mobile, flèche + texte à partir de la taille "sm" */}
        {newMessagesCount > 0 && (
          <button
            onClick={scrollToBottom}
            aria-label="Aller aux nouveaux messages"
            className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-accent-600 text-white shadow-lg flex items-center gap-2 rounded-full sm:px-4 sm:py-2 w-10 h-10 sm:w-auto sm:h-auto justify-center"
          >
            <ArrowDown size={18} strokeWidth={2.5} className="shrink-0" />
            <span className="hidden sm:inline text-sm font-medium">
              {newMessagesCount} nouveau{newMessagesCount > 1 ? "x" : ""}{" "}
              message
              {newMessagesCount > 1 ? "s" : ""}
            </span>
          </button>
        )}
      </div>

      {/* Barre de saisie du message, masquée si un blocage (privé ou dans le groupe) empêche l'envoi */}
      {!isBlockedRelationship && !amIBlockedInThisGroup && <MessageInput />}

      {/* Input caché pour l'upload d'une image de fond personnalisée,
          déclenché depuis la modale "Thème" ci-dessous */}
      <input
        ref={wallpaperFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleWallpaperImageSelect}
      />

      {/* Modale : fond de cette discussion (déplacée dans le menu "⋮" du contact/groupe) */}
      {showWallpaperMenu && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Thème</h3>
            <div className="custom-scrollbar max-h-64 overflow-y-auto flex flex-col gap-1">
              {WALLPAPERS.map((w, index) => (
                <div key={w.id}>
                  {w.category !== WALLPAPERS[index - 1]?.category && (
                    <p className="text-xs font-semibold text-zinc-400 uppercase px-3 pt-2 pb-1">
                      {WALLPAPER_CATEGORY_LABELS[
                        w.category as keyof typeof WALLPAPER_CATEGORY_LABELS
                      ]}
                    </p>
                  )}
                  <button
                    onClick={() =>
                      w.id === "custom"
                        ? wallpaperFileInputRef.current?.click()
                        : handleWallpaperChange(w.id)
                    }
                    className={`block w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
                      activeWallpaper === w.id ? "font-semibold" : ""
                    }`}
                  >
                    {w.label}
                  </button>
                </div>
              ))}
              <button
                onClick={handleResetWallpaper}
                className="block w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-500 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                Utiliser le fond par défaut
              </button>
            </div>
            <button
              onClick={() => setShowWallpaperMenu(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : durée d'autodestruction des messages qu'on envoie
          soi-même dans cette conversation */}
      {/* Modale : sauter directement à une date précise de l'historique */}
      {showDatePicker && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Aller à une date</h3>
            <input
              type="date"
              autoFocus
              value={datePickerValue}
              max={new Date().toISOString().split("T")[0]}
              onChange={(e) => setDatePickerValue(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setShowDatePicker(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleJumpToDate}
                disabled={!datePickerValue}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
              >
                Aller
              </button>
            </div>
          </div>
        </div>
      )}

      {showDisappearingMenu && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-1">Messages éphémères</h3>
            <p className="text-xs text-zinc-500 mb-3">
              Les messages que tu envoies ici disparaîtront automatiquement
              après la durée choisie. Ce réglage ne concerne que tes propres
              messages, pas ceux que tu reçois.
            </p>
            <div className="flex flex-col gap-1">
              {DISAPPEARING_OPTIONS.map((opt) => (
                <button
                  key={opt.seconds}
                  onClick={() => handleSetDisappearingTimer(opt.seconds)}
                  className={`block w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
                    disappearingSeconds === opt.seconds ? "font-semibold" : ""
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowDisappearingMenu(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modale : son de notification propre à cette conversation, pour
          reconnaître qui écrit rien qu'au son */}
      {showNotificationSoundMenu && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Notification</h3>
            <div className="flex flex-col gap-1">
              <button
                onClick={() => handleSetNotificationSound("")}
                className={`block w-full text-left px-3 py-2 rounded-lg text-sm text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition ${
                  !notificationSound ? "font-semibold" : ""
                }`}
              >
                Son par défaut
              </button>
              {NOTIFICATION_SOUNDS.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                >
                  <button
                    onClick={() => handleSetNotificationSound(s.id)}
                    className={`flex-1 text-left px-3 py-2 text-sm text-zinc-700 dark:text-zinc-200 ${
                      notificationSound === s.id ? "font-semibold" : ""
                    }`}
                  >
                    {s.label}
                  </button>
                  <button
                    onClick={() => {
                      const audio = new Audio(s.file);
                      audio.play().catch(() => {});
                    }}
                    className="px-3 py-2 text-zinc-400 hover:text-accent-600 transition"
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

      {/* Modale : renommer le groupe */}
      {showRenameGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Renommer le groupe</h3>
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setShowRenameGroup(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleRenameGroup}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium"
              >
                Renommer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : inviter des membres (ils doivent accepter avant de
          rejoindre réellement le groupe) */}
      {showAddMembers && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-1">Inviter des membres</h3>
            <p className="text-xs text-zinc-500 mb-3">
              Chaque personne recevra une invitation et devra l&apos;accepter
              pour rejoindre le groupe.
            </p>
            {selectedGroup && (selectedGroup.pendingInvites?.length || 0) > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">
                {selectedGroup.pendingInvites.length} invitation
                {selectedGroup.pendingInvites.length > 1 ? "s" : ""} en attente de réponse.
              </p>
            )}
            <div className="custom-scrollbar max-h-48 overflow-y-auto mb-3">
              {usersNotInGroup.length === 0 && (
                <p className="text-sm text-zinc-400">
                  Tous tes contacts sont déjà dans ce groupe ou déjà invités.
                </p>
              )}
              {usersNotInGroup.map((user: GroupMember) => (
                <label
                  key={user._id}
                  className="flex items-center gap-2 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={membersToAdd.includes(user._id)}
                    onChange={() => toggleMemberToAdd(user._id)}
                  />
                  {user.username}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowAddMembers(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleAddMembers}
                disabled={membersToAdd.length === 0}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
              >
                Inviter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : gérer les membres existants (retirer / bloquer dans le groupe) */}
      {showManageMembers && selectedGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Gérer les membres</h3>
            <div className="custom-scrollbar max-h-64 overflow-y-auto mb-3 flex flex-col gap-1">
              {selectedGroup.members
                .filter(
                  (m: GroupMember) =>
                    m._id !== authUser?._id && m._id !== selectedGroup.createdBy,
                )
                .map((member: GroupMember) => (
                  <div
                    key={member._id}
                    className="flex items-center justify-between py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {member.username}
                      {isMemberAdmin(member._id) && (
                        <span className="text-xs text-accent-600 dark:text-accent-400">
                          (admin)
                        </span>
                      )}
                    </span>
                    <div className="flex gap-2 shrink-0">
                      {isGroupCreator && (
                        <button
                          onClick={() => handleToggleAdminRole(member._id)}
                          className="text-xs text-accent-600"
                        >
                          {isMemberAdmin(member._id)
                            ? "Retirer admin"
                            : "Rendre admin"}
                        </button>
                      )}
                      {(isGroupCreator || !isMemberAdmin(member._id)) && (
                        <>
                          <button
                            onClick={() => handleToggleBlockMember(member._id)}
                            className="text-xs text-amber-600"
                          >
                            {isMemberBlockedInGroup(member._id)
                              ? "Débloquer"
                              : "Bloquer"}
                          </button>
                          <button
                            onClick={() => handleRemoveMember(member._id)}
                            className="text-xs text-red-600"
                          >
                            Retirer
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
            </div>
            <button
              onClick={() => setShowManageMembers(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Confirmation avant suppression définitive du groupe */}
      {showDeleteGroupConfirm && selectedGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-2">Supprimer &quot;{selectedGroup.name}&quot; ?</h3>
            <p className="text-sm text-zinc-500 mb-4">
              Cette action est irréversible : le groupe et tous ses messages
              seront définitivement supprimés pour tous les membres.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowDeleteGroupConfirm(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmDeleteGroup}
                className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : confirmation avant de vider tous les messages de la
          conversation (contact ou groupe), sans supprimer le contact/groupe */}
      {showClearConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-2">Supprimer cette conversation ?</h3>
            <p className="text-sm text-zinc-500 mb-4">
              Tous les messages seront définitivement supprimés pour tout le
              monde. Le contact reste dans ta liste.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                disabled={isClearing}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                onClick={handleClearMessages}
                disabled={isClearing}
                className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
              >
                {isClearing ? "Suppression..." : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : demandes d'adhésion en attente pour ce groupe */}
      {showJoinRequests && selectedGroup && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-3">Demandes d&apos;adhésion</h3>
            <div className="custom-scrollbar max-h-64 overflow-y-auto mb-3 flex flex-col gap-1">
              {(selectedGroup.joinRequests || []).length === 0 && (
                <p className="text-sm text-zinc-400">
                  Aucune demande en attente.
                </p>
              )}
              {(selectedGroup.joinRequests || []).map(
                (requester: GroupMember) => (
                  <div
                    key={requester._id}
                    className="flex items-center justify-between py-2 text-sm border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                  >
                    <span className="truncate">{requester.username}</span>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => handleApproveRequest(requester._id)}
                        className="text-xs text-emerald-600 font-medium"
                      >
                        Accepter
                      </button>
                      <button
                        onClick={() => handleRejectRequest(requester._id)}
                        className="text-xs text-red-600"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                ),
              )}
            </div>
            <button
              onClick={() => setShowJoinRequests(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
      {/* Modale : informations sur le contact ou le groupe (ouverte en
          cliquant sur l'avatar ou le nom, comme la fiche contact de WhatsApp) */}
      {showContactInfo && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowContactInfo(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-6 w-full max-w-sm max-h-[85vh] overflow-y-auto custom-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col items-center text-center mb-4">
              <button
                type="button"
                onClick={() => {
                  const url = selectedGroup ? undefined : selectedUser?.avatar;
                  if (url) setFullscreenMediaUrl(url);
                }}
                disabled={selectedGroup ? true : !selectedUser?.avatar}
                className="disabled:cursor-default"
                aria-label="Agrandir la photo de profil"
              >
                <Avatar
                  src={selectedGroup ? undefined : selectedUser?.avatar}
                  fallback={
                    selectedGroup
                      ? selectedGroup.name[0]?.toUpperCase()
                      : selectedUser?.username[0]?.toUpperCase() || "?"
                  }
                  colorClass={selectedGroup ? "bg-emerald-600" : "bg-accent-600"}
                  size="w-24 h-24 text-3xl"
                />
              </button>
              {isEditingNickname ? (
                <div className="flex items-center gap-1 mt-3">
                  <input
                    autoFocus
                    value={nicknameDraft}
                    onChange={(e) => setNicknameDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSaveNickname()}
                    placeholder={selectedUser?.username}
                    className="font-bold text-xl text-center border-b border-accent-600 bg-transparent outline-none w-40"
                  />
                  <button
                    onClick={handleSaveNickname}
                    className="text-accent-600 hover:text-accent-700 transition"
                    aria-label="Valider le surnom"
                  >
                    <UserCheck size={18} strokeWidth={2} />
                  </button>
                </div>
              ) : (
                <h3 className="font-bold text-xl mt-3 flex items-center gap-1.5">
                  {displayName}
                  {selectedUser && (
                    <button
                      onClick={() => {
                        setNicknameDraft(nickname);
                        setIsEditingNickname(true);
                      }}
                      className="text-zinc-400 hover:text-accent-600 transition"
                      aria-label="Modifier le surnom"
                    >
                      <Pencil size={14} strokeWidth={2} />
                    </button>
                  )}
                </h3>
              )}
              {nickname && selectedUser && !isEditingNickname && (
                <p className="text-xs text-zinc-400">
                  ({selectedUser.username})
                </p>
              )}
              {selectedUser && (
                <p className="text-sm text-zinc-500 mt-1">
                  {onlineUsers.includes(selectedUser._id)
                    ? "En ligne"
                    : "Hors ligne"}
                </p>
              )}
            </div>

            {/* Actions communes aux contacts et aux groupes : notifications
                et suppression locale de la conversation */}
            <div className="border-t border-zinc-200 dark:border-zinc-800 py-3 space-y-1">
              <button
                onClick={handleToggleMute}
                className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                {isMuted ? (
                  <BellOff size={15} strokeWidth={2} className="shrink-0" />
                ) : (
                  <Bell size={15} strokeWidth={2} className="shrink-0" />
                )}
                {isMuted
                  ? "Réactiver les notifications"
                  : "Mettre en sourdine"}
              </button>
              <button
                onClick={handleHideConversation}
                className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
              >
                <EyeOff size={15} strokeWidth={2} className="shrink-0" />
                Masquer cette conversation
              </button>
            </div>

            {/* Détails supplémentaires pour un contact privé */}
            {selectedUser && (
              <div className="border-t border-zinc-200 dark:border-zinc-800 py-3 space-y-3">
                <div>
                  <p className="text-xs text-zinc-400 uppercase">Email</p>
                  <p className="text-sm">{selectedUser.email}</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-400 uppercase mb-1">Étiquette</p>
                  {isEditingTag ? (
                    <div className="flex items-center gap-1">
                      <input
                        autoFocus
                        list="contact-tag-suggestions"
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSaveTag(tagDraft)}
                        placeholder="Famille, Travail, Amis..."
                        className="flex-1 text-sm border-b border-accent-600 bg-transparent outline-none px-1 py-0.5"
                      />
                      <datalist id="contact-tag-suggestions">
                        {getAllUsedTags().map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                      <button
                        onClick={() => handleSaveTag(tagDraft)}
                        className="text-accent-600 hover:text-accent-700 transition"
                        aria-label="Valider l'étiquette"
                      >
                        <UserCheck size={16} strokeWidth={2} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setTagDraft(contactTag);
                        setIsEditingTag(true);
                      }}
                      className="flex items-center gap-1.5 text-sm hover:text-accent-600 transition"
                    >
                      {contactTag ? (
                        <span className="bg-accent-50 dark:bg-accent-950 text-accent-700 dark:text-accent-400 px-2 py-0.5 rounded-full text-xs font-medium">
                          {contactTag}
                        </span>
                      ) : (
                        <span className="text-zinc-400">Ajouter une étiquette</span>
                      )}
                      <Pencil size={12} strokeWidth={2} className="text-zinc-400 shrink-0" />
                    </button>
                  )}
                </div>
                <button
                  onClick={handleToggleHideOnlineStatus}
                  className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 -mx-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                >
                  {isHiddenFromContact ? (
                    <EyeOff size={15} strokeWidth={2} className="shrink-0" />
                  ) : (
                    <Eye size={15} strokeWidth={2} className="shrink-0" />
                  )}
                  {isHiddenFromContact
                    ? `Statut en ligne caché à ${selectedUser.username}`
                    : `Cacher mon statut en ligne à ${selectedUser.username}`}
                </button>
                <div>
                  <p className="text-xs text-zinc-400 uppercase mb-1">
                    Photos ({messages.filter((m: Message) => m.image).length})
                  </p>
                  {messages.filter((m: Message) => m.image).length === 0 ? (
                    <p className="text-sm text-zinc-400">Aucune photo pour le moment.</p>
                  ) : (
                    <div className="custom-scrollbar grid grid-cols-4 gap-1 max-h-40 overflow-y-auto">
                      {messages
                        .filter((m: Message) => m.image)
                        .map((m: Message) => (
                          <button
                            key={m._id}
                            onClick={() => setFullscreenMediaUrl(m.image)}
                            className="aspect-square rounded-lg overflow-hidden"
                          >
                            <Image
                              src={m.image}
                              alt="Photo échangée"
                              width={80}
                              height={80}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-xs text-zinc-400 uppercase mb-1">
                    Audios ({messages.filter((m: Message) => m.audio).length})
                  </p>
                  {messages.filter((m: Message) => m.audio).length === 0 ? (
                    <p className="text-sm text-zinc-400">Aucun audio pour le moment.</p>
                  ) : (
                    <div className="custom-scrollbar max-h-40 overflow-y-auto space-y-2">
                      {messages
                        .filter((m: Message) => m.audio)
                        .map((m: Message) => (
                          <audio
                            key={m._id}
                            controls
                            src={m.audio}
                            className="w-full h-8"
                          />
                        ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-xs text-zinc-400 uppercase mb-1">
                    Liens partagés (
                    {messages.filter((m: Message) => m.linkPreview).length})
                  </p>
                  {messages.filter((m: Message) => m.linkPreview).length === 0 ? (
                    <p className="text-sm text-zinc-400">Aucun lien pour le moment.</p>
                  ) : (
                    <div className="custom-scrollbar max-h-40 overflow-y-auto space-y-1">
                      {messages
                        .filter((m: Message) => m.linkPreview)
                        .map((m: Message) => (
                          <Link
                            key={m._id}
                            href={m.linkPreview?.url ?? "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 text-sm text-accent-600 dark:text-accent-400 hover:underline truncate"
                          >
                            <Link2 size={14} strokeWidth={2} className="shrink-0" />
                            <span className="truncate">
                              {m.linkPreview?.title || m.linkPreview?.url}
                            </span>
                          </Link>
                        ))}
                    </div>
                  )}
                </div>
                {commonGroups.length > 0 && (
                  <div>
                    <p className="text-xs text-zinc-400 uppercase mb-1">
                      Groupes en commun ({commonGroups.length})
                    </p>
                    <div className="custom-scrollbar max-h-40 overflow-y-auto space-y-1">
                      {commonGroups.map((g) => (
                        <button
                          key={g._id}
                          onClick={() => {
                            setShowContactInfo(false);
                            setSelectedUser(null);
                            setSelectedGroup(g);
                          }}
                          className="w-full flex items-center gap-2 text-sm text-left px-2 py-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                        >
                          <Users size={14} strokeWidth={2} className="shrink-0 text-zinc-400" />
                          <span className="truncate">{g.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button
                  onClick={() => {
                    handleToggleBlock();
                    setShowContactInfo(false);
                  }}
                  className="w-full flex items-center gap-2 text-left text-sm text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg px-2 py-2 transition"
                >
                  <Ban size={15} strokeWidth={2} className="shrink-0" />
                  {isBlockedByMe
                    ? `Débloquer ${selectedUser.username}`
                    : `Bloquer ${selectedUser.username}`}
                </button>
              </div>
            )}

            {/* Détails et actions supplémentaires pour un groupe */}
            {selectedGroup && (
              <div className="border-t border-zinc-200 dark:border-zinc-800 py-3">
                <p className="text-sm text-zinc-500 mb-3">
                  {selectedGroup.members.length} membre
                  {selectedGroup.members.length > 1 ? "s" : ""}
                  {selectedGroup.createdAt && (
                    <>
                      {" · "}Créé le{" "}
                      {new Date(selectedGroup.createdAt).toLocaleDateString(
                        "fr-FR",
                      )}
                    </>
                  )}
                </p>

                <p className="text-xs text-zinc-400 uppercase mb-1">Membres</p>
                <div className="custom-scrollbar max-h-48 overflow-y-auto mb-3">
                  {selectedGroup.members.map((member: GroupMember) => (
                    <div
                      key={member._id}
                      className="flex items-center gap-3 py-2"
                    >
                      <Avatar
                        fallback={member.username[0]?.toUpperCase()}
                        colorClass="bg-accent-600"
                        size="w-8 h-8 text-sm"
                      />
                      <span className="text-sm truncate">
                        {member.username}
                        {member._id === selectedGroup.createdBy && (
                          <span className="text-xs text-zinc-400 ml-1">
                            (créateur)
                          </span>
                        )}
                        {member._id !== selectedGroup.createdBy &&
                          isMemberAdmin(member._id) && (
                            <span className="text-xs text-accent-600 dark:text-accent-400 ml-1">
                              (admin)
                            </span>
                          )}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Actions rapides réservées au créateur et aux co-administrateurs */}
                {isGroupAdmin && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800 pt-3 space-y-1">
                    <button
                      onClick={() => {
                        setShowContactInfo(false);
                        handleOpenRenameGroup();
                      }}
                      className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      <Pencil size={15} strokeWidth={2} className="shrink-0" />
                      Renommer le groupe
                    </button>
                    <button
                      onClick={() => {
                        setShowContactInfo(false);
                        handleOpenAddMembers();
                      }}
                      className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      <UserPlus size={15} strokeWidth={2} className="shrink-0" />
                      Inviter des membres
                    </button>
                    <button
                      onClick={handleToggleDiscoverable}
                      className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 rounded-lg text-zinc-700 dark:text-zinc-200 hover:text-accent-600 dark:hover:text-accent-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition"
                    >
                      {selectedGroup.isDiscoverable ? (
                        <EyeOff size={15} strokeWidth={2} className="shrink-0" />
                      ) : (
                        <Eye size={15} strokeWidth={2} className="shrink-0" />
                      )}
                      {selectedGroup.isDiscoverable
                        ? "Rendre le groupe privé"
                        : "Rendre le groupe découvrable"}
                    </button>
                    {isGroupCreator && (
                      <button
                        onClick={() => {
                          setShowContactInfo(false);
                          handleOpenDeleteGroupConfirm();
                        }}
                        className="w-full flex items-center gap-2 text-left text-sm px-2 py-2 rounded-lg text-red-600 dark:text-red-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition"
                      >
                        <Trash2 size={15} strokeWidth={2} className="shrink-0" />
                        Supprimer le groupe
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={() => setShowContactInfo(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Aperçu plein écran d'une photo cliquée depuis la galerie de la fiche contact */}
      {fullscreenMediaUrl && (
        <div
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-[60] p-4"
          onClick={() => setFullscreenMediaUrl(null)}
        >
          <button
            onClick={() => setFullscreenMediaUrl(null)}
            className="absolute top-4 right-4 text-white"
            aria-label="Fermer l'aperçu"
          >
            <X size={32} strokeWidth={2} />
          </button>
          <Image
            src={fullscreenMediaUrl}
            alt="Photo en plein écran"
            width={1200}
            height={1200}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        </div>
      )}
    </div>
  );
}
