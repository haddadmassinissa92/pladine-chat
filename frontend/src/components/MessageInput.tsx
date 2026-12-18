"use client";

import { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useChatStore } from "@/store/useChatStore";
import { useAuthStore } from "@/store/useAuthStore";
import imageCompression from "browser-image-compression";
import Image from "next/image";
import { Image as ImageIcon, Mic, X, SendHorizontal, Smile, Clock } from "lucide-react";
import EmojiPicker from "./EmojiPicker";
import { getDraft, saveDraft, clearDraft } from "@/lib/drafts";

export default function MessageInput() {
  // etats pour la gestion des messages, les images, la saisie et l'envoi
  const [text, setText] = useState("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const isSendingRef = useRef(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [attachmentTextPreview, setAttachmentTextPreview] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  // Aperçu de lien en direct, pendant la frappe (avant même l'envoi) :
  // détecte une URL dans le texte, récupère son aperçu après une courte
  // pause de frappe, et permet de le retirer sans effacer le texte
  const [linkPreview, setLinkPreview] = useState<{
    url: string;
    title: string;
    description: string;
    image: string;
  } | null>(null);
  const [isLoadingLinkPreview, setIsLoadingLinkPreview] = useState(false);
  const dismissedUrlRef = useRef<string | null>(null);
  const linkPreviewDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleDateTime, setScheduleDateTime] = useState("");
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentPreviewUrlRef = useRef<string | null>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

  // état pour l'affichage du sélecteur d'emojis complet
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  // Le panneau d'emojis mobile est téléporté directement dans <body> via un
  // portail (voir plus bas) pour garantir un vrai positionnement "fixed" par
  // rapport à l'écran, sans être affecté par les animations de la page
  // (transform sur les conteneurs parents) qui casseraient sinon son ancrage.
  // On évite un `setState` dans un effet : le portail ne doit être rendu que
  // côté navigateur, ce qui est déjà garanti par l'environnement client.
  const mounted = typeof window !== "undefined" && typeof document !== "undefined";

  // etats pour la gestion des messages, modification, suppression et réponse
  const sendMessage = useChatStore((state) => state.sendMessage);
  const getLinkPreview = useChatStore((state) => state.getLinkPreview);
  const scheduleMessage = useChatStore((state) => state.scheduleMessage);
  const selectedUser = useChatStore((state) => state.selectedUser);
  const selectedGroup = useChatStore((state) => state.selectedGroup);
  const replyingTo = useChatStore((state) => state.replyingTo);

  // Brouillons : sauvegarde et restauration automatique du texte en cours de
  // rédaction, par conversation. La sauvegarde au moment de changer de
  // conversation est immédiate (pas de debounce) pour ne rien perdre, même
  // si on tapait encore quand on a cliqué sur une autre conversation.
  const conversationId = selectedUser?._id || selectedGroup?._id || null;
  const previousConversationIdRef = useRef<string | null>(null);
  const textRef = useRef(text);

  useEffect(() => {
    textRef.current = text;
  }, [text]);

  useEffect(() => {
    const prevId = previousConversationIdRef.current;
    if (prevId && prevId !== conversationId) {
      saveDraft(prevId, textRef.current);
      window.dispatchEvent(new Event("chatSettingsChanged"));
    }

    const nextText = getDraft(conversationId);
    const rafId = window.requestAnimationFrame(() => {
      setText(nextText);
      previousConversationIdRef.current = conversationId;
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLinkPreview(null);
    dismissedUrlRef.current = null;

    return () => window.cancelAnimationFrame(rafId);
  }, [conversationId]);

  // Sauvegarde aussi en continu pendant la frappe (léger debounce), pour ne
  // pas perdre le brouillon en cas de fermeture accidentelle de l'onglet.
  // Ne prévient pas la sidebar à chaque frappe (uniquement au changement de
  // conversation ci-dessus, et après l'envoi plus bas) pour rester léger.
  useEffect(() => {
    const timeout = setTimeout(() => {
      saveDraft(conversationId, text);
    }, 400);
    return () => clearTimeout(timeout);
  }, [text, conversationId]);

  // Détecte une URL dans le texte en cours de frappe et va chercher son
  // aperçu après une courte pause (comme Discord/Messenger), sans attendre
  // l'envoi du message. Un aperçu explicitement retiré (bouton "x") ne
  // réapparaît pas tant que la même URL reste dans le texte.
  useEffect(() => {
    if (linkPreviewDebounceRef.current) clearTimeout(linkPreviewDebounceRef.current);

    const match = text.match(/(https?:\/\/[^\s]+)/i);
    const url = match ? match[0] : null;

    if (!url) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLinkPreview(null);
      dismissedUrlRef.current = null;
      return;
    }
    if (url === linkPreview?.url || url === dismissedUrlRef.current) return;

    linkPreviewDebounceRef.current = setTimeout(async () => {
      setIsLoadingLinkPreview(true);
      const preview = await getLinkPreview(url);
      setIsLoadingLinkPreview(false);
      if (preview) setLinkPreview(preview);
      else setLinkPreview(null);
    }, 600);

    return () => {
      if (linkPreviewDebounceRef.current) clearTimeout(linkPreviewDebounceRef.current);
    };
  }, [text, getLinkPreview, linkPreview?.url]);

  const setReplyingTo = useChatStore((state) => state.setReplyingTo);

  // etats pour la gestion d'authentication
  const { authUser, socket } = useAuthStore();
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // etats pour la gestion de l'audio recording
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setText(e.target.value);

    if (!socket) return;

    if (selectedUser) {
      socket.emit("typing", {
        receiverId: selectedUser._id,
        senderId: authUser?._id,
      });

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

      typingTimeoutRef.current = setTimeout(() => {
        socket.emit("stopTyping", {
          receiverId: selectedUser._id,
          senderId: authUser?._id,
        });
      }, 1500);
    } else if (selectedGroup) {
      const memberIds = selectedGroup.members?.map(
        (m: { _id: string } | string) => (typeof m === "string" ? m : m._id),
      );

      socket.emit("groupTyping", {
        groupId: selectedGroup._id,
        senderId: authUser?._id,
        senderName: authUser?.username,
        memberIds,
      });

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

      typingTimeoutRef.current = setTimeout(() => {
        socket.emit("groupStopTyping", {
          groupId: selectedGroup._id,
          senderId: authUser?._id,
          memberIds,
        });
      }, 1500);
    }
  };

  // Libère l'URL locale de l'aperçu lorsque le composant est démonté.
  // La création de l'aperçu est effectuée directement lors de la sélection du fichier.
  useEffect(() => {
    return () => {
      if (attachmentPreviewUrlRef.current) {
        URL.revokeObjectURL(attachmentPreviewUrlRef.current);
        attachmentPreviewUrlRef.current = null;
      }
    };
  }, []);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const mime = file.type.toLowerCase().split(";")[0];
    const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);
    const allowedTypes = new Set([
      ...allowedImageTypes, "audio/webm", "audio/ogg", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/wav", "audio/x-wav",
      "video/mp4", "video/webm", "video/quicktime", "video/ogg", "video/x-matroska",
      "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/zip", "application/x-zip-compressed", "application/x-rar-compressed", "application/vnd.rar", "application/x-7z-compressed", "application/rtf", "text/rtf", "application/vnd.oasis.opendocument.text", "application/vnd.oasis.opendocument.spreadsheet", "application/vnd.oasis.opendocument.presentation",
      "text/plain", "text/csv", "application/json", "application/octet-stream",
    ]);
    const allowedExtensions = /\.(pdf|doc|docx|xls|xlsx|ppt|pptx|zip|rar|7z|txt|csv|json|rtf|odt|ods|odp|mp4|webm|mov|ogv|mkv|mp3|m4a|wav|ogg)$/i;
    if (!allowedTypes.has(mime) && !allowedExtensions.test(file.name)) {
      window.alert("Ce type de fichier n'est pas pris en charge. Formats courants : PDF, Word, Excel, PowerPoint, ZIP/RAR, TXT, vidéos et images.");
      e.target.value = "";
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      window.alert("Le fichier ne doit pas dépasser 25 Mo.");
      e.target.value = "";
      return;
    }
    if (!allowedImageTypes.has(mime)) {
      // Libère l'aperçu précédent avant de créer celui du nouveau fichier.
      if (attachmentPreviewUrlRef.current) {
        URL.revokeObjectURL(attachmentPreviewUrlRef.current);
      }

      const objectUrl = URL.createObjectURL(file);
      attachmentPreviewUrlRef.current = objectUrl;
      setAttachmentPreviewUrl(objectUrl);
      setAttachmentTextPreview(null);
      setAttachmentFile(file);
      setImageFile(null);
      setImagePreview(null);

      const extension = file.name.split(".").pop()?.toLowerCase();
      if (["txt", "csv", "json", "rtf"].includes(extension || "")) {
        file.text()
          .then((content) => setAttachmentTextPreview(content.slice(0, 12000)))
          .catch(() => setAttachmentTextPreview("Aperçu du contenu indisponible."));
      }
      return;
    }
    try {
      const compressedFile = await imageCompression(file, { maxSizeMB: 0.5, maxWidthOrHeight: 1280, useWebWorker: true });
      if (attachmentPreviewUrlRef.current) {
        URL.revokeObjectURL(attachmentPreviewUrlRef.current);
        attachmentPreviewUrlRef.current = null;
      }
      setAttachmentPreviewUrl(null);
      setAttachmentTextPreview(null);
      setImageFile(compressedFile);
      setAttachmentFile(null);
      setImagePreview(URL.createObjectURL(compressedFile));
    } catch (error) {
      console.error("Erreur de compression:", error);
      window.alert("Impossible de préparer cette image pour l'envoi.");
    }
  };

  const startRecording = async () => {
    try {
      // Contraintes réduisant la taille du fichier dès la capture : mono (1 canal)
      // et fréquence d'échantillonnage plus basse (16 kHz suffit largement pour
      // de la voix, contre 44-48 kHz par défaut), tout en gardant une bonne
      // qualité vocale grâce à la réduction du bruit et l'annulation d'écho
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      // Le codec Opus (dans un conteneur webm) est déjà très efficace pour la
      // voix ; on limite en plus le débit à 24 kbps, largement suffisant pour
      // une note vocale intelligible tout en réduisant fortement la taille
      const options: MediaRecorderOptions = { audioBitsPerSecond: 24000 };
      if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
        options.mimeType = "audio/webm;codecs=opus";
      }

      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mediaRecorder.mimeType || "audio/webm" });
        if (blob.size > 12 * 1024 * 1024) {
          window.alert("La note vocale dépasse la limite de 12 Mo.");
          setAudioBlob(null);
        } else if (blob.size === 0) {
          window.alert("La note vocale est vide. Réessaie l'enregistrement.");
        } else {
          setAudioBlob(blob);
        }
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (error) {
      console.error("Erreur d'accès au micro:", error);
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const removeAudio = () => {
    setAudioBlob(null);
  };

  const removeImage = () => {
    if (attachmentPreviewUrlRef.current) {
      URL.revokeObjectURL(attachmentPreviewUrlRef.current);
      attachmentPreviewUrlRef.current = null;
    }
    setAttachmentPreviewUrl(null);
    setAttachmentTextPreview(null);
    setImageFile(null);
    setAttachmentFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (mediaInputRef.current) mediaInputRef.current.value = "";
  };

  // Insère l'emoji choisi dans le champ texte, à la position actuelle du
  // curseur (ou à la fin si on ne connaît pas cette position)
  const handleEmojiSelect = (emoji: string) => {
    const input = textInputRef.current;
    const cursorPos = input?.selectionStart ?? text.length;

    const newText = text.slice(0, cursorPos) + emoji + text.slice(cursorPos);
    setText(newText);

    // Le panneau reste ouvert : on peut enchaîner plusieurs emojis
    // d'affilée, il faut le fermer explicitement (bouton ou clic à côté)

    // Replace le curseur juste après l'emoji inséré, une fois le champ mis à jour
    requestAnimationFrame(() => {
      const newCursorPos = cursorPos + emoji.length;
      input?.focus();
      input?.setSelectionRange(newCursorPos, newCursorPos);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingRef.current || (!text.trim() && !imageFile && !attachmentFile && !audioBlob)) return;
    isSendingRef.current = true;

    if (socket && selectedUser) {
      socket.emit("stopTyping", {
        receiverId: selectedUser._id,
        senderId: authUser?._id,
      });
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    setIsSending(true);
    // Capture explicitement l'identifiant du message cité avant l'envoi.
    // Cela évite de perdre la référence si le store est mis à jour pendant
    // l'envoi ou si l'objet message contient une forme différente.
    const replySnapshot = replyingTo
      ? (replyingTo._id || replyingTo.id || replyingTo.messageId || null)
      : null;
    try {
      const result = await sendMessage({
        text,
        image: imageFile,
        attachment: attachmentFile,
        audio: audioBlob,
        replyTo: replySnapshot,
      });

      // En cas d'échec, conserve le texte, les pièces jointes et le contexte
      // de réponse afin que l'utilisateur puisse réessayer sans tout refaire.
      if (!result?.success) {
        window.alert(result?.message || "Impossible d'envoyer le message.");
        return;
      }

      setText("");
      clearDraft(conversationId);
      window.dispatchEvent(new Event("chatSettingsChanged"));
      setLinkPreview(null);
      removeImage();
      removeAudio();
    } catch (error) {
      console.error("Erreur lors de l'envoi du message:", error);
      window.alert("Une erreur est survenue pendant l'envoi. Réessaie.");
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  // Programme le texte actuellement écrit pour un envoi différé, à la
  // date/heure choisie dans la modale (texte uniquement, pas d'image/audio)
  const handleConfirmSchedule = async () => {
    if (!text.trim() || !scheduleDateTime) return;
    setScheduleError("");
    setIsScheduling(true);
    const result = await scheduleMessage(text.trim(), new Date(scheduleDateTime).toISOString());
    setIsScheduling(false);
    if (!result.success) {
      setScheduleError(result.message);
      return;
    }
    setText("");
    clearDraft(conversationId);
    window.dispatchEvent(new Event("chatSettingsChanged"));
    setLinkPreview(null);
    setShowScheduleModal(false);
    setScheduleDateTime("");
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="relative border-t border-zinc-200 dark:border-zinc-800"
    >
      {replyingTo && (
        <div className="mx-3 mt-2 px-3 py-2 flex items-center justify-between gap-2 rounded-xl border-l-2 border-accent-600 bg-accent-50/70 dark:bg-accent-950/30 text-sm">
          <div className="min-w-0 truncate">
            <span className="text-zinc-400">Réponse à : </span>
            {replyingTo.text?.trim() || (replyingTo.image ? "📷 Image" : replyingTo.audio ? "🎤 Message vocal" : replyingTo.attachment?.name ? `📎 ${replyingTo.attachment.name}` : "Message")}
          </div>
          <button
            type="button"
            onClick={() => setReplyingTo(null)}
            className="ml-2 w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200 dark:hover:text-zinc-200 dark:hover:bg-zinc-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Annuler la réponse"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      )}

      {/* Aperçu de lien en direct, pendant la frappe (avant l'envoi) */}
      {(linkPreview || isLoadingLinkPreview) && (
        <div className="px-4 pt-2">
          <div className="relative flex items-center gap-2 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl p-2 pr-9">
            {isLoadingLinkPreview && !linkPreview ? (
              <p className="text-xs text-zinc-400 px-1 py-1">Chargement de l&apos;aperçu...</p>
            ) : (
              linkPreview && (
                <>
                  {linkPreview.image && (
                    <Image
                      src={linkPreview.image}
                      alt=""
                      width={56}
                      height={56}
                      unoptimized
                      className="w-14 h-14 rounded-lg object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    {linkPreview.title && (
                      <p className="text-sm font-semibold truncate">{linkPreview.title}</p>
                    )}
                    {linkPreview.description && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                        {linkPreview.description}
                      </p>
                    )}
                    <p className="text-xs text-zinc-400 truncate">{linkPreview.url}</p>
                  </div>
                </>
              )
            )}
            <button
              type="button"
              onClick={() => {
                dismissedUrlRef.current = linkPreview?.url || null;
                setLinkPreview(null);
              }}
              aria-label="Retirer l'aperçu du lien"
              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200 dark:hover:text-zinc-200 dark:hover:bg-zinc-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            >
              <X size={14} strokeWidth={2} />
            </button>
          </div>
        </div>
      )}

      {attachmentFile && (
        <div className="mx-3 my-2 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800">
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-100 dark:bg-accent-900/40 text-xl">{attachmentFile.type === "application/pdf" || attachmentFile.name.toLowerCase().endsWith(".pdf") ? "📕" : attachmentFile.type.startsWith("video/") ? "🎬" : "📎"}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{attachmentFile.name}</p>
              <p className="text-xs text-zinc-500">{(attachmentFile.size / 1024 / 1024).toFixed(2)} Mo · {attachmentFile.type || "Format non spécifié"}</p>
            </div>
            <button type="button" onClick={removeImage} aria-label="Retirer la pièce jointe" className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-700"><X size={16}/></button>
          </div>
          {attachmentPreviewUrl && (attachmentFile.type === "application/pdf" || attachmentFile.name.toLowerCase().endsWith(".pdf")) && (
            <iframe title={`Aperçu de ${attachmentFile.name}`} src={attachmentPreviewUrl} className="h-64 w-full border-t border-zinc-200 dark:border-zinc-700 bg-white" />
          )}
          {attachmentPreviewUrl && attachmentFile.type.startsWith("video/") && (
            <video controls preload="metadata" src={attachmentPreviewUrl} className="max-h-64 w-full border-t border-zinc-200 dark:border-zinc-700" />
          )}
          {attachmentTextPreview !== null && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words border-t border-zinc-200 dark:border-zinc-700 p-3 text-xs">{attachmentTextPreview || "Fichier texte vide."}</pre>
          )}
          {!attachmentPreviewUrl || (attachmentFile.type !== "application/pdf" && !attachmentFile.name.toLowerCase().endsWith(".pdf") && !attachmentFile.type.startsWith("video/") && attachmentTextPreview === null) ? (
            <p className="border-t border-zinc-200 dark:border-zinc-700 px-3 py-2 text-xs text-zinc-500">Le fichier est prêt à être envoyé. Son format original sera conservé.</p>
          ) : null}
        </div>
      )}

      {imagePreview && (
        <div className="p-3">
          <div className="relative bg-zinc-100 dark:bg-zinc-800 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={removeImage}
              className="absolute top-2 right-2 z-10 bg-black/65 text-white rounded-full w-8 h-8 flex items-center justify-center hover:bg-black/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="Retirer l'image"
            >
              <X size={16} strokeWidth={2.5} />
            </button>
            <Image
              src={imagePreview}
              alt="Aperçu de l'image à envoyer"
              width={500}
              height={500}
              unoptimized
              className="w-full max-h-72 object-contain"
            />
          </div>
          <p className="text-xs text-zinc-400 mt-1.5 text-center">
            Ajoute un message si tu veux, puis clique sur envoyer
          </p>
        </div>
      )}

      {audioBlob && (
        <div className="px-4 py-2 flex items-center gap-2">
          <audio
            controls
            src={URL.createObjectURL(audioBlob)}
            className="h-9 min-w-0 flex-1"
          />
          <button
            type="button"
            onClick={removeAudio}
            className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Retirer l'audio"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
      )}

      <div className="relative p-2 sm:p-3 flex items-end gap-2">
        <div className="flex-1 min-w-0 flex items-center gap-1 sm:gap-2 border border-zinc-300 dark:border-zinc-700 rounded-full px-2 sm:px-3 py-1.5 sm:py-2 bg-white/70 dark:bg-zinc-900/60 focus-within:border-accent-600 focus-within:ring-2 focus-within:ring-accent-600/15 transition-colors">
          <input
            type="file"
            accept="image/*,video/*,audio/*"
            ref={mediaInputRef}
            onChange={handleImageSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => mediaInputRef.current?.click()}
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/40 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Ajouter une photo ou une vidéo"
          >
            <ImageIcon size={22} strokeWidth={2} />
          </button>

          <input
            type="text"
            ref={textInputRef}
            placeholder="Écris un message..."
            aria-label="Écrire un message"
            value={text}
            onChange={handleChange}
            className="flex-1 min-w-0 bg-transparent !border-0 !outline-none !ring-0 !shadow-none focus:!border-0 focus:!outline-none focus:!ring-0 focus-visible:!outline-none focus-visible:!ring-0 text-sm placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
            style={{ border: "none", outline: "none", boxShadow: "none" }}
          />

          <input
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.7z,.txt,.csv,.json,.rtf,.odt,.ods,.odp"
            ref={fileInputRef}
            onChange={handleImageSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-zinc-500 hover:text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Joindre un document ou un autre fichier"
            title="Joindre un document ou un autre fichier"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M16 6.5v11a4.5 4.5 0 0 1-9 0V5a3.5 3.5 0 0 1 7 0v11.5a2 2 0 0 1-4 0V7.5" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-zinc-500 hover:text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Ajouter un emoji"
          >
            <Smile size={22} strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 ${
              isRecording
                ? "text-red-600 bg-red-50 dark:bg-red-950/40 animate-pulse"
                : "text-zinc-500 hover:text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/40"
            }`}
            aria-label="Enregistrer un message audio"
          >
            <Mic size={22} strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => setShowScheduleModal(true)}
            disabled={!text.trim() || !!imageFile || !!attachmentFile || !!audioBlob}
            className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-zinc-500 hover:text-accent-600 hover:bg-accent-50 dark:hover:bg-accent-950/40 transition-colors disabled:opacity-30 disabled:hover:text-zinc-500 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600"
            aria-label="Programmer l'envoi"
            title="Programmer l'envoi (texte uniquement)"
          >
            <Clock size={20} strokeWidth={2} />
          </button>
        </div>

        <button
          type="submit"
          disabled={isSending || (!text.trim() && !imageFile && !attachmentFile && !audioBlob)}
          aria-label="Envoyer"
          className="bg-accent-600 text-white rounded-full w-11 h-11 flex items-center justify-center hover:bg-accent-700 hover:shadow-md hover:shadow-accent-600/20 active:scale-95 transition-all disabled:opacity-50 disabled:hover:shadow-none shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-950"
        >
          <SendHorizontal size={20} strokeWidth={2} />
        </button>
      </div>

      {/* Panneau d'emojis mobile, façon WhatsApp : téléporté dans <body> via
          un portail pour un vrai positionnement fixe (non affecté par les
          animations de la page), glisse depuis le bas de l'écran, prend
          toute la largeur, et ne pousse jamais le reste du contenu. Masqué
          à partir de la taille "sm" (tablette/desktop), où le popover
          classique ci-dessous est utilisé à la place. */}
      {mounted &&
        createPortal(
          <div className="sm:hidden">
            {showEmojiPicker && (
              <div
                className="fixed inset-0 z-30"
                onClick={() => setShowEmojiPicker(false)}
              />
            )}
            <div
              className={`fixed inset-x-0 bottom-0 z-40 transition-transform duration-300 ease-in-out ${
                showEmojiPicker ? "translate-y-0" : "translate-y-full"
              }`}
            >
              <div className="rounded-t-2xl border-t border-x border-zinc-200 dark:border-zinc-700 shadow-lg overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-700">
                  <span className="text-sm font-medium text-zinc-500">
                    Emojis
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEmojiPicker(false)}
                    className="text-zinc-500 hover:text-accent-600 transition"
                    aria-label="Fermer les emojis"
                  >
                    <X size={18} strokeWidth={2} />
                  </button>
                </div>
                <EmojiPicker onSelect={handleEmojiSelect} fullWidth />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* Popover d'emojis desktop : petit panneau centré au-dessus du champ
          de saisie, visible seulement à partir de la taille "sm" */}
      {showEmojiPicker && (
        <div className="hidden sm:block">
          <div
            className="fixed inset-0 z-30"
            onClick={() => setShowEmojiPicker(false)}
          />
          <div className="absolute z-40 bottom-full left-1/2 -translate-x-1/2 mb-2">
            <EmojiPicker onSelect={handleEmojiSelect} />
          </div>
        </div>
      )}

      {/* Modale : programmer l'envoi du texte actuellement écrit à une
          date/heure future (texte uniquement, pas d'image/audio) */}
      {showScheduleModal && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
          onClick={() => setShowScheduleModal(false)}
        >
          <div
            className="bg-white dark:bg-zinc-900 rounded-2xl p-4 w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold mb-3">Programmer l&apos;envoi</h3>
            <input
              type="datetime-local"
              autoFocus
              value={scheduleDateTime}
              // eslint-disable-next-line react-hooks/purity
              min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 16)}
              onChange={(e) => setScheduleDateTime(e.target.value)}
              className="w-full border border-zinc-300 dark:border-zinc-700 rounded-lg px-3 py-2 mb-3 bg-transparent text-sm"
            />
            {scheduleError && (
              <p className="text-xs text-red-600 mb-3">{scheduleError}</p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="flex-1 border border-zinc-300 dark:border-zinc-700 rounded-lg py-2 text-sm"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmSchedule}
                disabled={!scheduleDateTime || isScheduling}
                className="flex-1 bg-accent-600 text-white rounded-lg py-2 text-sm font-medium disabled:opacity-50"
              >
                {isScheduling ? "Programmation..." : "Programmer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
