"use client";

// Import des hooks React et des composants nécessaires
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useChatStore } from "@/store/useChatStore";
import { useAuthStore } from "@/store/useAuthStore";
import EmojiPicker from "./EmojiPicker";
import MessageTranslation from "./MessageTranslation";
import Avatar from "./Avatar";
import { SmilePlus, Plus, X, Check, CheckCheck, Forward, Reply, MoreHorizontal, Pin, Flag, Copy, Pencil, Trash2, Image as ImageIcon, Video, FileText, Link2, Mic } from "lucide-react";
import { axiosInstance } from "@/lib/axios";

// Type volontairement souple : couvre à la fois la forme d'un contact
// ({_id, username, avatar}) et celle d'un groupe ({_id, name}), pour la
// modale de transfert de message qui affiche les deux dans une même liste
type ForwardTarget = {
  _id: string;
  username?: string;
  name?: string;
  avatar?: string;
};

type Reaction = {
  emoji: string;
  user: string | { _id: string; username: string };
};

type MessageActionPosition = {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
  viewport: { top: number; left: number; width: number; height: number };
};

// TypeScript type definition for a message object
type Message = {
  _id: string;
  sender: string;
  receiver: string;
  text: string;
  image: string;
  audio: string;
  attachment?: { url: string; name: string; mimeType: string; size: number; kind: string } | null;
  status: string;
  readAt?: string | null;
  readBy?: string[];
  createdAt: string;
  edited?: boolean;
  editHistory?: { text: string; editedAt: string }[];
  reactions?: Reaction[];
  pinnedAt?: string | null;
  pinnedBy?: string | { _id: string; username: string } | null;
  linkPreview?: {
    url: string;
    title: string;
    description: string;
    image: string;
  } | null;
  pendingApproval?: boolean;
  replyTo?: {
    _id: string;
    text?: string;
    image?: string;
    audio?: string;
    attachment?: { name?: string; kind?: string; mimeType?: string } | null;
    linkPreview?: { url?: string; title?: string } | null;
  } | null;
};

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

function formatReadTime(dateString: string): string {
  return new Date(dateString).toLocaleTimeString("fr-FR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatEditDateTime(dateString: string): string {
  return new Date(dateString).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getReactionUserId(user: Reaction["user"]): string {
  return typeof user === "object" ? user._id : user;
}

export default function MessageBubble({
  msg,
  isMine,
  senderName,
  isLast = false,
  groupMembers,
}: {
  msg: Message;
  isMine: boolean;
  senderName?: string;
  isLast?: boolean;
  groupMembers?: { _id: string; username: string }[];
}) {
  const [showMenu, setShowMenu] = useState(false);
  const [showSeenBy, setShowSeenBy] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(msg.text);
  const [showImagePreview, setShowImagePreview] = useState(false);
  const [attachmentPreview, setAttachmentPreview] = useState<{ name: string; mime: string; url: string; text?: string; office?: boolean } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showFullEmojiPicker, setShowFullEmojiPicker] = useState(false);
  const [messageActionPosition, setMessageActionPosition] =
    useState<MessageActionPosition | null>(null);
  const [emojiPickerPosition, setEmojiPickerPosition] = useState<{
    left: number;
    top: number;
    width: number;
    maxGridHeight: number;
    viewport: { top: number; left: number; width: number; height: number };
  } | null>(null);
  const [isTextExpanded, setIsTextExpanded] = useState(false);
  const [showForwardModal, setShowForwardModal] = useState(false);
  const [showEditHistory, setShowEditHistory] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState("other");
  const [reportDetails, setReportDetails] = useState("");
  const [reportError, setReportError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [forwardSearch, setForwardSearch] = useState("");
  const [forwardedToId, setForwardedToId] = useState<string | null>(null);
  const messageBubbleRef = useRef<HTMLDivElement | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchActive = useRef(false);
  const touchLongPressTriggered = useRef(false);
  const lastTouchEnd = useRef(0);
  const emojiPickerScrollContainer = useRef<HTMLElement | null>(null);

  // Vitesse de lecture du message vocal : cycle 1x → 1.5x → 2x → 1x,
  // comme sur WhatsApp
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const cyclePlaybackRate = () => {
    const next = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  // Longueur au-delà de laquelle un message texte est raccourci avec
  // un bouton "Lire la suite" (comme sur WhatsApp/Messenger)
  const TEXT_TRUNCATE_LENGTH = 300;
  const isLongText = msg.text && msg.text.length > TEXT_TRUNCATE_LENGTH;
  const displayedText =
    isLongText && !isTextExpanded
      ? `${msg.text.slice(0, TEXT_TRUNCATE_LENGTH)}...`
      : msg.text;

  const {
    deleteMessage,
    editMessage,
    setReplyingTo,
    reactToMessage,
    forwardMessage,
    togglePinMessage,
    users,
    groups,
  } = useChatStore();
  const { authUser } = useAuthStore();

  const getMessageActionPosition = (
    desiredWidth: number,
    desiredHeight: number,
  ): MessageActionPosition | null => {
    const bubble = messageBubbleRef.current?.getBoundingClientRect();
    if (!bubble) return null;

    const scrollContainer =
      messageBubbleRef.current?.closest<HTMLElement>(".overflow-y-auto");
    const bounds = scrollContainer?.getBoundingClientRect();
    const viewport = {
      top: bounds?.top ?? 0,
      left: bounds?.left ?? 0,
      width: bounds?.width ?? window.innerWidth,
      height: bounds?.height ?? window.innerHeight,
    };
    const maxWidth = Math.max(0, viewport.width - 16);
    const width = Math.min(desiredWidth, maxWidth);
    const spaceAbove = Math.max(0, bubble.top - viewport.top - 8);
    const spaceBelow = Math.max(
      0,
      viewport.top + viewport.height - bubble.bottom - 8,
    );
    const placeAbove =
      spaceAbove >= Math.min(desiredHeight, 180) || spaceAbove >= spaceBelow;
    const maxHeight = Math.max(
      64,
      Math.min(
        desiredHeight,
        placeAbove ? spaceAbove : spaceBelow,
        viewport.height - 16,
      ),
    );
    const top = placeAbove
      ? Math.max(viewport.top + 8, bubble.top - maxHeight - 8)
      : Math.min(
          bubble.bottom + 8,
          viewport.top + viewport.height - maxHeight - 8,
        );
    const left = Math.max(
      viewport.left + 8,
      Math.min(
        isMine ? bubble.right - width : bubble.left,
        viewport.left + viewport.width - width - 8,
      ),
    );

    return { left, top, width, maxHeight, viewport };
  };

  const openMessageMenu = () => {
    const position = getMessageActionPosition(300, 360);
    if (!position) return;
    setShowReactionPicker(false);
    setMessageActionPosition(position);
    setShowMenu(true);
  };

  const toggleQuickReactions = () => {
    if (showReactionPicker) {
      setShowReactionPicker(false);
      setMessageActionPosition(null);
      return;
    }

    const position = getMessageActionPosition(320, 52);
    if (!position) return;
    setShowMenu(false);
    setMessageActionPosition(position);
    setShowReactionPicker(true);
  };

  const closeMessageActions = () => {
    setShowMenu(false);
    setShowReactionPicker(false);
    setMessageActionPosition(null);
  };

  const handleContextMenu = (event: React.MouseEvent) => {
    event.preventDefault();
    if (touchActive.current || Date.now() - lastTouchEnd.current < 700) return;
    openMessageMenu();
  };

  const handleTouchStart = () => {
    touchActive.current = true;
    touchLongPressTriggered.current = false;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      touchLongPressTriggered.current = true;
    }, 500);
  };

  const handleTouchEnd = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    touchActive.current = false;
    lastTouchEnd.current = Date.now();
    if (touchLongPressTriggered.current) openMessageMenu();
    touchLongPressTriggered.current = false;
  };

  const handleTouchCancel = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    touchActive.current = false;
    touchLongPressTriggered.current = false;
  };

  const handleTouchMove = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    touchLongPressTriggered.current = false;
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(msg.text);
    closeMessageActions();
  };

  const closeFullEmojiPicker = () => {
    setShowFullEmojiPicker(false);
    setEmojiPickerPosition(null);
  };

  const openFullEmojiPicker = (event: React.MouseEvent<HTMLButtonElement>) => {
    const anchor = event.currentTarget.getBoundingClientRect();
    const scrollContainer =
      messageBubbleRef.current?.closest<HTMLElement>(".overflow-y-auto") ?? null;
    emojiPickerScrollContainer.current = scrollContainer;
    const bounds = scrollContainer?.getBoundingClientRect();
    const viewport = {
      top: bounds?.top ?? 0,
      left: bounds?.left ?? 0,
      width: bounds?.width ?? window.innerWidth,
      height: bounds?.height ?? window.innerHeight,
    };
    const right = viewport.left + viewport.width;
    const bottom = viewport.top + viewport.height;
    const width = Math.min(288, window.innerWidth - 16, viewport.width - 16);
    const maxPanelHeight = Math.min(460, viewport.height - 16);
    const spaceAbove = Math.max(0, anchor.top - viewport.top - 8);
    const spaceBelow = Math.max(0, bottom - anchor.bottom - 8);
    const placeAbove = spaceAbove >= Math.min(360, maxPanelHeight) || spaceAbove >= spaceBelow;
    const availableHeight = Math.min(maxPanelHeight, placeAbove ? spaceAbove : spaceBelow);
    const centeredLeft = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.max(
      viewport.left + 8,
      Math.min(centeredLeft, right - width - 8),
    );
    const top = placeAbove
      ? anchor.top - availableHeight - 8
      : anchor.bottom + 8;

    closeMessageActions();
    setEmojiPickerPosition({
      left,
      top,
      width,
      maxGridHeight: Math.max(64, availableHeight - 56),
      viewport,
    });
    setShowFullEmojiPicker(true);
  };

  useEffect(() => {
    return () => {
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!showMenu && !showReactionPicker) return undefined;

    const closeOnLayoutChange = () => closeMessageActions();
    const scrollContainer =
      messageBubbleRef.current?.closest<HTMLElement>(".overflow-y-auto");
    scrollContainer?.addEventListener("scroll", closeOnLayoutChange, {
      passive: true,
    });
    window.addEventListener("resize", closeOnLayoutChange);

    return () => {
      scrollContainer?.removeEventListener("scroll", closeOnLayoutChange);
      window.removeEventListener("resize", closeOnLayoutChange);
    };
  }, [showMenu, showReactionPicker]);

  useEffect(() => {
    if (!showFullEmojiPicker) return undefined;

    const closeOnLayoutChange = () => closeFullEmojiPicker();
    const scrollContainer = emojiPickerScrollContainer.current;
    scrollContainer?.addEventListener("scroll", closeOnLayoutChange, { passive: true });
    window.addEventListener("resize", closeOnLayoutChange);

    return () => {
      scrollContainer?.removeEventListener("scroll", closeOnLayoutChange);
      window.removeEventListener("resize", closeOnLayoutChange);
    };
  }, [showFullEmojiPicker]);

  const handleDeleteClick = () => {
    setShowMenu(false);
    setShowDeleteConfirm(true);
  };

  const handleConfirmDelete = () => {
    deleteMessage(msg._id);
    setShowDeleteConfirm(false);
  };

  const handleReply = () => {
    setReplyingTo(msg);
    closeMessageActions();
  };

  const handlePin = async () => {
    const result = await togglePinMessage(msg._id);
    if (!result.success) {
      window.alert(result.message);
      return;
    }
    setShowMenu(false);
  };

  const submitReport = async () => {
    if (reporting) return;
    setReporting(true);
    setReportError("");
    try {
      const senderId = msg.sender;
      await axiosInstance.post(`/users/report/${senderId}`, {
        reason: reportReason,
        details: [
          `Message signalé (${msg._id}).`,
          msg.text ? `Contenu : ${msg.text.slice(0, 300)}` : "Le message contient une pièce jointe.",
          reportDetails.trim(),
        ].filter(Boolean).join(" ").slice(0, 500),
      });
      setShowReportModal(false);
      setReportDetails("");
      setShowMenu(false);
      window.alert("Merci. Ton signalement a été transmis pour examen.");
    } catch (error) {
      setReportError(
        (error as { response?: { data?: { message?: string } } }).response?.data?.message ||
          "Impossible d'envoyer le signalement. Réessaie.",
      );
    } finally {
      setReporting(false);
    }
  };

  const handleEditSave = () => {
    editMessage(msg._id, editText);
    setIsEditing(false);
  };

  const handleImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowImagePreview(true);
  };

  const handleAttachmentPreview = async () => {
    const attachment = msg.attachment;
    if (!attachment?.url) return;
    const mime = String(attachment.mimeType || "application/octet-stream").split(";")[0].toLowerCase();
    const name = attachment.name || "Pièce jointe";
    const extension = name.split(".").pop()?.toLowerCase() || "";
    const isText = mime.startsWith("text/") || ["json", "xml", "md", "log", "csv"].includes(extension);
    const isOffice = /\.(docx?|xlsx?|pptx?)$/i.test(name);
    setPreviewError("");
    setPreviewLoading(true);
    setAttachmentPreview({ name, mime, url: "", office: isOffice });
    try {
      if (isText) {
        const response = await axiosInstance.get(`/messages/download/${msg._id}`, { responseType: "blob" });
        const text = await response.data.text();
        setAttachmentPreview({ name, mime, url: "", text });
      } else {
        const response = await axiosInstance.get(`/messages/download/${msg._id}`, { responseType: "blob" });
        const blobUrl = URL.createObjectURL(response.data);
        setAttachmentPreview({ name, mime, url: blobUrl, office: isOffice });
      }
    } catch (error) {
      console.error("Erreur d'aperçu de la pièce jointe:", error);
      setPreviewError("Impossible de charger l'aperçu. Tu peux toujours télécharger le fichier.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAttachmentDownload = async () => {
    try {
      const response = await axiosInstance.get(`/messages/download/${msg._id}`, { responseType: "blob" });
      const blobUrl = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = msg.attachment?.name || "piece-jointe";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (error) {
      console.error("Erreur de téléchargement de la pièce jointe:", error);
      window.alert("Impossible de télécharger ce fichier. Réessaie.");
    }
  };

  // Téléchargement d'une photo envoyée comme msg.image (distincte des pièces jointes).
  const handleImageDownload = async () => {
    try {
      const response = await axiosInstance.get(`/messages/download-image/${msg._id}`, {
        responseType: "blob",
      });
      const blobUrl = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `pladichat-photo-${msg._id}.${
        response.data.type.includes("png") ? "png" :
        response.data.type.includes("webp") ? "webp" :
        response.data.type.includes("gif") ? "gif" : "jpg"
      }`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (error) {
      console.error("Erreur de téléchargement de la photo:", error);
      window.alert("Impossible de télécharger cette photo. Réessaie.");
    }
  };

  const handleReact = (emoji: string) => {
    reactToMessage(msg._id, emoji);
    closeMessageActions();
    closeFullEmojiPicker();
  };

  // Regroupe les réactions par emoji avec leur nombre
  const groupedReactions = (msg.reactions || []).reduce(
    (acc: { emoji: string; count: number; mine: boolean }[], r) => {
      const existing = acc.find((g) => g.emoji === r.emoji);
      const isMine = getReactionUserId(r.user) === authUser?._id;
      if (existing) {
        existing.count += 1;
        if (isMine) existing.mine = true;
      } else {
        acc.push({ emoji: r.emoji, count: 1, mine: isMine });
      }
      return acc;
    },
    [],
  );

  return (
    <div className={`group relative flex w-full flex-col ${isMine ? "items-end" : "items-start"}`}>
      <div className={`relative flex w-full items-center gap-1 ${isMine ? "flex-row-reverse" : "flex-row"}`}>
        {isEditing ? (
          <div className="flex gap-2 items-center">
            <input
              type="text"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="border border-zinc-300 dark:border-zinc-700 rounded-lg px-2 py-1 text-sm bg-transparent"
              autoFocus
            />
            <button
              onClick={handleEditSave}
              className="text-accent-600 text-sm font-medium"
            >
              OK
            </button>
          </div>
        ) : (
          <div
            ref={messageBubbleRef}
            onContextMenu={handleContextMenu}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            onDoubleClick={() => handleReact("❤️")}
            className={`max-w-xs px-4 py-2 rounded-2xl cursor-pointer ${
              msg.pendingApproval
                ? "opacity-50 bg-zinc-200 dark:bg-zinc-700 self-end"
                : isMine
                  ? "bg-accent-600 text-white self-end"
                  : "bg-zinc-100 dark:bg-zinc-800 self-start"
            }`}
          >
            {!isMine && senderName && (
              <div className="text-xs font-semibold text-accent-600 mb-1">
                {senderName}
              </div>
            )}

            {msg.replyTo && (() => {
              const quoted = msg.replyTo;
              const quotedText = quoted.text?.trim() || "";
              const attachmentKind = quoted.attachment?.kind?.toLowerCase() || "";
              const quotedUrl = quoted.linkPreview?.url || (quotedText.match(/https?:\/\/[^\s]+/i)?.[0] ?? "");
              const isVideo = attachmentKind === "video" || /\.(mp4|mov|webm|m4v)(?:\?|$)/i.test(quoted.attachment?.name || "");
              const isDocument = Boolean(quoted.attachment?.name) && !isVideo && attachmentKind !== "audio";
              let QuoteIcon = null;
              let quoteLabel = "";
              let quoteContent = quotedText;
              if (quoted.image) { QuoteIcon = ImageIcon; quoteLabel = "Image"; quoteContent = ""; }
              else if (isVideo) { QuoteIcon = Video; quoteLabel = "Vidéo"; quoteContent = quoted.attachment?.name || ""; }
              else if (quoted.audio || attachmentKind === "audio") { QuoteIcon = Mic; quoteLabel = "Message vocal"; quoteContent = ""; }
              else if (isDocument) { QuoteIcon = FileText; quoteLabel = "Document"; quoteContent = quoted.attachment?.name || ""; }
              else if (quoted.linkPreview || quotedUrl) { QuoteIcon = Link2; quoteLabel = "Lien"; quoteContent = quoted.linkPreview?.title || quotedUrl || quotedText; }
              return (
                <div className="text-xs opacity-75 border-l-2 pl-2 mb-1 truncate flex items-center gap-1.5 min-w-0" title={quoteContent || quoteLabel || "Message"}>
                  {QuoteIcon ? <QuoteIcon size={13} className="shrink-0" /> : null}
                  {quoteLabel ? <span className="font-semibold shrink-0">{quoteLabel}</span> : null}
                  {quoteContent ? <span className="truncate">{quoteLabel ? `· ${quoteContent}` : quoteContent}</span> : (!quoteLabel ? <span>Message</span> : null)}
                </div>
              );
            })()}
            {msg.pinnedAt && (
              <div className="mb-1 flex items-center gap-1 text-[11px] opacity-75">
                <Pin size={12} />
                <span>Épinglé</span>
              </div>
            )}
            {msg.image && (
              <Image
                src={msg.image}
                alt="Image envoyée"
                width={220}
                height={220}
                onClick={handleImageClick}
                className="rounded-lg mb-1 max-w-full h-auto cursor-zoom-in"
              />
            )}

            {msg.attachment?.url && msg.attachment.kind === "video" && (
              <div className="mb-2">
                <video ref={videoRef} controls playsInline preload="auto" src={`/api/messages/download/${msg._id}?inline=true`} className="max-w-full max-h-80 rounded-lg mb-1" onError={(event) => console.error("Échec de lecture vidéo PladiChat:", event.currentTarget.error, msg.attachment?.url)} />
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => 
                    { const video = videoRef.current; if (!video) return; if (video.requestFullscreen) 
                      void video.requestFullscreen(); else if (video.requestFullscreen) 
                      video.requestFullscreen(); }} 
                      className="text-xs font-semibold text-accent-600 hover:underline">
                        Plein écran</button>
                  <button type="button" onClick={handleAttachmentDownload} 
                    className="text-xs font-semibold text-accent-600 hover:underline">
                    Télécharger la vidéo ({msg.attachment.name})
                  </button>
                </div>
              </div>
            )}
            {msg.attachment?.url && msg.attachment.kind !== "video" && msg.attachment.kind !== "image" && msg.attachment.kind !== "audio" && (
              <div className="mb-2 flex max-w-full items-center gap-3 rounded-xl border border-zinc-300 dark:border-zinc-600 px-3 py-2">
                <span className="text-xl">📎</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{msg.attachment.name || "Pièce jointe"}</span><span className="block text-xs opacity-60">{msg.attachment.mimeType || "Fichier"} · {((msg.attachment.size || 0) / 1024 / 1024).toFixed(2)} Mo</span></span>
                <button type="button" onClick={handleAttachmentPreview} className="shrink-0 text-xs font-semibold text-accent-600 hover:underline">Aperçu</button>
                <button type="button" onClick={handleAttachmentDownload} className="shrink-0 text-xs font-semibold hover:underline">Télécharger</button>
              </div>
            )}
            {msg.audio && (
              <div className="flex items-center gap-1.5 mb-1">
                <audio
                  ref={audioRef}
                  controls
                  src={msg.audio}
                  className="max-w-full"
                  onLoadedMetadata={() => {
                    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
                  }}
                />
                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  className="shrink-0 text-xs font-semibold px-1.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-600 text-zinc-500 hover:text-accent-600 hover:border-accent-600 transition"
                  aria-label="Changer la vitesse de lecture"
                >
                  {playbackRate}x
                </button>
              </div>
            )}

            {msg.text && (
              <span className="whitespace-pre-wrap break-words">
                {displayedText}
                {isLongText && (
                  <>
                    {" "}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsTextExpanded(!isTextExpanded);
                      }}
                      className={`font-semibold underline underline-offset-2 ${
                        isMine
                          ? "text-accent-100 hover:text-white"
                          : "text-accent-600 dark:text-accent-400 hover:text-accent-700 dark:hover:text-accent-300"
                      }`}
                    >
                      {isTextExpanded ? "Réduire" : "Lire la suite"}
                    </button>
                  </>
                )}
              </span>
            )}

            {msg.text && !isEditing && (
              <MessageTranslation messageId={msg._id} isMine={isMine} />
            )}

            {/* Carte d'aperçu du lien, affichée si le message contient une URL
                dont on a pu récupérer les métadonnées (titre, description, image) */}
            {msg.linkPreview && (
              <a
                href={msg.linkPreview.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className={`block mt-2 rounded-lg overflow-hidden border ${
                  isMine
                    ? "border-accent-400 bg-accent-700"
                    : "border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900"
                }`}
              >
                {msg.linkPreview.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={msg.linkPreview.image}
                    alt=""
                    className="w-full max-h-40 object-cover"
                  />
                )}
                <div className="p-2">
                  {msg.linkPreview.title && (
                    <p className="text-xs font-semibold line-clamp-1">
                      {msg.linkPreview.title}
                    </p>
                  )}
                  {msg.linkPreview.description && (
                    <p className="text-xs opacity-70 line-clamp-2">
                      {msg.linkPreview.description}
                    </p>
                  )}
                  <p className="text-xs opacity-50 mt-1 truncate">
                    {msg.linkPreview.url}
                  </p>
                </div>
              </a>
            )}

            {msg.edited && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEditHistory(true);
                }}
                className="text-xs opacity-60 hover:opacity-100 ml-1 underline underline-offset-2"
              >
                (modifié)
              </button>
            )}
            {isMine && (
              <span className="inline-flex ml-2 opacity-70 align-middle">
                {msg.status === "read" ? (
                  <CheckCheck size={14} strokeWidth={2} />
                ) : (
                  <Check size={14} strokeWidth={2} />
                )}
              </span>
            )}
          </div>
        )}

        {/* Bouton discret pour réagir, visible au survol (desktop) */}
        {!isEditing && (
          <div className="relative z-20 w-0 shrink-0 self-stretch">
            <div
              role="toolbar"
              aria-label="Actions du message"
              className={`absolute top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-1 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity duration-150 ${
                isMine ? "right-2" : "left-2"
              }`}
            >
              <button
                onClick={handleReply}
                className="p-1.5 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-accent-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-600"
                aria-label="Répondre au message"
                title="Répondre"
              >
                <Reply size={17} strokeWidth={2} />
              </button>
              <button
                onClick={toggleQuickReactions}
                className="p-1.5 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-accent-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-600"
                aria-label="Réagir"
                title="Réagir"
              >
                <SmilePlus size={17} strokeWidth={2} />
              </button>
              <button
                onClick={() => {
                  if (showMenu) closeMessageActions();
                  else openMessageMenu();
                }}
                className="p-1.5 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-accent-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-600"
                aria-label="Plus d'actions"
                title="Plus d'actions"
              >
                <MoreHorizontal size={17} strokeWidth={2} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Affichage des réactions déjà posées sous la bulle */}
      {groupedReactions.length > 0 && (
        <div className="flex gap-1 mt-1 flex-wrap">
          {groupedReactions.map((g) => (
            <button
              key={g.emoji}
              onClick={() => handleReact(g.emoji)}
              className={`text-xs rounded-full px-2 py-0.5 border ${
                g.mine
                  ? "bg-accent-100 dark:bg-accent-900 border-accent-400"
                  : "bg-zinc-100 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700"
              }`}
            >
              {g.emoji} {g.count > 1 && g.count}
            </button>
          ))}
        </div>
      )}

      {showFullEmojiPicker && emojiPickerPosition && typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed z-[60]"
              style={{
                top: emojiPickerPosition.viewport.top,
                left: emojiPickerPosition.viewport.left,
                width: emojiPickerPosition.viewport.width,
                height: emojiPickerPosition.viewport.height,
              }}
              onClick={closeFullEmojiPicker}
            />
            <div
              className="fixed z-[70]"
              style={{
                top: emojiPickerPosition.top,
                left: emojiPickerPosition.left,
                width: emojiPickerPosition.width,
              }}
            >
              <EmojiPicker
                onSelect={handleReact}
                maxGridHeight={emojiPickerPosition.maxGridHeight}
              />
            </div>
          </>,
          document.body,
        )}

      {isMine && !groupMembers && isLast && msg.status === "read" && msg.readAt && (
        <div className="text-xs text-zinc-400 mt-1 text-right w-full">
          Vu à {formatReadTime(msg.readAt)}
        </div>
      )}

      {isMine && groupMembers && (msg.readBy?.length || 0) > 0 && (
        <div className="relative text-right w-full">
          <button
            onClick={() => setShowSeenBy(!showSeenBy)}
            className="text-xs text-zinc-400 hover:text-accent-600 mt-1 transition"
          >
            Vu par {msg.readBy!.length}
          </button>
          {showSeenBy && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setShowSeenBy(false)}
              />
              <div className="absolute z-20 right-0 bottom-full mb-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-lg py-1 text-sm w-44 max-w-[calc(100vw-2rem)] max-h-[min(60vh,calc(100dvh-2rem))] overflow-y-auto overscroll-contain custom-scrollbar text-left">
                {msg.readBy!.map((userId) => {
                  const member = groupMembers.find((m) => m._id === userId);
                  return (
                    <p key={userId} className="px-3 py-1 truncate">
                      {member?.username || "Utilisateur"}
                    </p>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {msg.pendingApproval && (
        <div className="text-xs text-amber-600 mt-1 text-right w-full">
          En attente d&apos;approbation par le créateur du groupe
        </div>
      )}

      {(showMenu || showReactionPicker) &&
        messageActionPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed z-40 bg-transparent"
              style={{
                top: messageActionPosition.viewport.top,
                left: messageActionPosition.viewport.left,
                width: messageActionPosition.viewport.width,
                height: messageActionPosition.viewport.height,
              }}
              onClick={closeMessageActions}
            />
            <div
              className="fixed z-50"
              style={{
                top: messageActionPosition.top,
                left: messageActionPosition.left,
                width: messageActionPosition.width,
                maxHeight: messageActionPosition.maxHeight,
              }}
            >
              {showReactionPicker ? (
                <div
                  role="toolbar"
                  aria-label="Réactions rapides"
                  className="flex w-full items-center justify-between gap-1 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl px-2 py-1"
                >
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      onClick={() => handleReact(emoji)}
                      aria-label={`Réagir avec ${emoji}`}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:scale-110 transition"
                    >
                      {emoji}
                    </button>
                  ))}
                  <button
                    onClick={openFullEmojiPicker}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-accent-600 transition"
                    aria-label="Plus d'emojis"
                  >
                    <Plus size={19} strokeWidth={2} />
                  </button>
                </div>
              ) : (
                <div className="custom-scrollbar w-full max-h-full overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1 text-sm">
                  <div className="flex items-center justify-between gap-1 px-3 py-2 border-b border-zinc-200 dark:border-zinc-700">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        onClick={() => handleReact(emoji)}
                        aria-label={`Réagir avec ${emoji}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full text-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:scale-110 transition"
                      >
                        {emoji}
                      </button>
                    ))}
                    <button
                      onClick={openFullEmojiPicker}
                      className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-accent-600 transition"
                      aria-label="Plus d'emojis"
                    >
                      <Plus size={19} strokeWidth={2} />
                    </button>
                  </div>
                  <button
                    onClick={handleCopy}
                    className="flex w-full items-center gap-2 text-left px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Copy size={15} strokeWidth={2} />
                    Copier
                  </button>
                  <button
                    onClick={handleReply}
                    className="flex w-full items-center gap-2 text-left px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Reply size={15} strokeWidth={2} />
                    Répondre
                  </button>
                  <button
                    onClick={() => {
                      closeMessageActions();
                      setShowForwardModal(true);
                      setForwardedToId(null);
                    }}
                    className="flex w-full items-center gap-2 text-left px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Forward size={15} strokeWidth={2} />
                    Transférer
                  </button>
                  <button
                    onClick={handlePin}
                    className="flex w-full items-center gap-2 text-left px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Pin size={15} strokeWidth={2} />
                    {msg.pinnedAt ? "Désépingler" : "Épingler"}
                  </button>
                  {!isMine && (
                    <button
                      onClick={() => {
                        closeMessageActions();
                        setReportError("");
                        setShowReportModal(true);
                      }}
                      className="flex w-full items-center gap-2 text-left px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Flag size={15} strokeWidth={2} />
                      Signaler
                    </button>
                  )}
                  {isMine && (
                    <>
                      <button
                        onClick={() => {
                          setIsEditing(true);
                          closeMessageActions();
                        }}
                        className="flex w-full items-center gap-2 text-left px-4 py-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Pencil size={15} strokeWidth={2} />
                        Modifier
                      </button>
                      <button
                        onClick={handleDeleteClick}
                        className="flex w-full items-center gap-2 text-left px-4 py-2.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        <Trash2 size={15} strokeWidth={2} />
                        Supprimer
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </>,
          document.body,
        )}

      {/* Modale : historique des versions précédentes d'un message modifié */}
      {showReportModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => !reporting && setShowReportModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="font-bold mb-2">Signaler ce message</h3>
            <p className="text-sm text-zinc-500 mb-3">Le signalement inclura le message et son auteur pour examen.</p>
            <select
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm mb-3"
            >
              <option value="harassment">Harcèlement</option>
              <option value="spam">Spam</option>
              <option value="inappropriate">Contenu inapproprié</option>
              <option value="other">Autre</option>
            </select>
            <textarea
              value={reportDetails}
              onChange={(event) => setReportDetails(event.target.value)}
              maxLength={150}
              placeholder="Détails facultatifs"
              className="w-full min-h-20 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm"
            />
            {reportError && <p role="alert" className="mt-2 text-sm text-red-600">{reportError}</p>}
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => setShowReportModal(false)}
                disabled={reporting}
                className="flex-1 rounded-lg border border-zinc-300 dark:border-zinc-700 py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={submitReport}
                disabled={reporting}
                className="flex-1 rounded-lg bg-accent-600 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {reporting ? "Envoi..." : "Envoyer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : historique des versions précédentes d'un message modifié */}
      {showEditHistory && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowEditHistory(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Historique des modifications</h3>
            <div className="custom-scrollbar max-h-72 overflow-y-auto flex flex-col gap-3">
              <div>
                <p className="text-xs text-zinc-400 mb-0.5">Version actuelle</p>
                <p className="text-sm bg-accent-50 dark:bg-accent-950 rounded-lg px-3 py-2">
                  {msg.text}
                </p>
              </div>
              {(msg.editHistory || [])
                .slice()
                .reverse()
                .map((version, index) => (
                  <div key={index}>
                    <p className="text-xs text-zinc-400 mb-0.5">
                      Avant le {formatEditDateTime(version.editedAt)}
                    </p>
                    <p className="text-sm bg-zinc-100 dark:bg-zinc-800 rounded-lg px-3 py-2 text-zinc-500 dark:text-zinc-400">
                      {version.text}
                    </p>
                  </div>
                ))}
            </div>
            <button
              onClick={() => setShowEditHistory(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Confirmation avant suppression d'un message */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm">
            <h3 className="font-bold mb-2">Supprimer ce message ?</h3>
            <p className="text-sm text-zinc-500 mb-4">
              Cette action est irréversible.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmDelete}
                className="flex-1 bg-red-600 text-white rounded-lg py-2 text-sm font-medium"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale : choisir vers quelle conversation transférer ce message */}
      {showForwardModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowForwardModal(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Transférer vers...</h3>
            <input
              type="text"
              autoFocus
              placeholder="Rechercher..."
              value={forwardSearch}
              onChange={(e) => setForwardSearch(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-full px-4 py-2 bg-transparent text-sm mb-3"
            />
            <div className="custom-scrollbar max-h-72 overflow-y-auto flex flex-col gap-1">
              {(groups as ForwardTarget[])
                .filter((g) => (g.name ?? "").toLowerCase().includes(forwardSearch.toLowerCase()))
                .map((g) => {
                  const groupName = g.name ?? "Groupe";

                  return (
                    <button
                      key={g._id}
                      onClick={async () => {
                        const result = await forwardMessage(msg, { groupId: g._id });
                        if (result.success) setForwardedToId(g._id);
                      }}
                      disabled={forwardedToId === g._id}
                      className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition disabled:opacity-50"
                    >
                      <Avatar
                        fallback={groupName[0]?.toUpperCase() ?? "G"}
                        colorClass="bg-emerald-600"
                        size="w-9 h-9 text-sm"
                      />
                      <span className="truncate flex-1">{groupName}</span>
                      {forwardedToId === g._id && (
                        <Check size={16} strokeWidth={2} className="text-emerald-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              {(users as ForwardTarget[])
                .filter((u) => u.username?.toLowerCase().includes(forwardSearch.toLowerCase()))
                .map((u) => (
                  <button
                    key={u._id}
                    onClick={async () => {
                      const result = await forwardMessage(msg, { userId: u._id });
                      if (result.success) setForwardedToId(u._id);
                    }}
                    disabled={forwardedToId === u._id}
                    className="w-full flex items-center gap-2 text-left px-2 py-2 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 transition disabled:opacity-50"
                  >
                    <Avatar
                      src={u.avatar}
                      fallback={u.username?.[0]?.toUpperCase() ?? "U"}
                      colorClass="bg-accent-600"
                      size="w-9 h-9 text-sm"
                    />
                    <span className="truncate flex-1">{u.username}</span>
                    {forwardedToId === u._id && (
                      <Check size={16} strokeWidth={2} className="text-emerald-600 shrink-0" />
                    )}
                  </button>
                ))}
            </div>
            <button
              onClick={() => setShowForwardModal(false)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm mt-3"
            >
              {forwardedToId ? "Terminé" : "Annuler"}
            </button>
          </div>
        </div>
      )}

      {attachmentPreview && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black/95 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`Aperçu de ${attachmentPreview.name}`}>
          <div className="mb-3 flex items-center justify-between gap-3 text-white">
            <span className="truncate text-sm font-semibold">{attachmentPreview.name}</span>
            <button type="button" onClick={() => { if (attachmentPreview.url) URL.revokeObjectURL(attachmentPreview.url); setAttachmentPreview(null); setPreviewError(""); }} aria-label="Fermer l'aperçu"><X size={26} /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-white text-black">
            {previewLoading ? <div className="p-6 text-center">Chargement de l&apos;aperçu…</div> : previewError ? <div className="p-6 text-center">{previewError}</div> : attachmentPreview.text !== undefined ? <pre className="whitespace-pre-wrap break-words p-4 text-sm">{attachmentPreview.text}</pre> : attachmentPreview.mime === "application/pdf" ? <iframe title={attachmentPreview.name} src={attachmentPreview.url} className="h-full min-h-[70vh] w-full" /> : attachmentPreview.office ? <iframe title={attachmentPreview.name} src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(msg.attachment?.url || "")}`} className="h-full min-h-[70vh] w-full" /> : <div className="p-6 text-center">L&apos;aperçu intégré n&apos;est pas disponible pour ce format. Télécharge le fichier pour l&apos;ouvrir.</div>}
          </div>
          <div className="pt-3 text-right"><button type="button" onClick={handleAttachmentDownload} className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black">Télécharger</button></div>
        </div>
      )}

      {/* Aperçu de l'image en plein écran */}
      {showImagePreview && msg.image && (
        <div
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4"
          onClick={() => setShowImagePreview(false)}
        >
          <div className="absolute top-4 right-4 z-10 flex items-center gap-3">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                void handleImageDownload();
              }}
              className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-zinc-200"
            >
              Télécharger la photo
            </button>
            <button
              type="button"
              onClick={() => setShowImagePreview(false)}
              className="text-white"
              aria-label="Fermer l'aperçu"
            >
              <X size={32} strokeWidth={2} />
            </button>
          </div>
          <Image
            src={msg.image}
            alt="Image en plein écran"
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
