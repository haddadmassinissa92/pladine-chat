"use client";

import { useState } from "react";
import { Languages, Loader2, Copy, RotateCcw } from "lucide-react";
import { axiosInstance } from "@/lib/axios";

const LANGUAGES = [
  ["fr", "Français"], ["en", "English"], ["ar", "العربية"], ["mg", "Malagasy"],
  ["es", "Español"], ["de", "Deutsch"], ["pt", "Português"], ["it", "Italiano"],
] as const;

export default function MessageTranslation({ messageId, isMine }: { messageId: string; isMine: boolean }) {
  const [open, setOpen] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState("fr");
  const [translatedText, setTranslatedText] = useState("");
  const [sourceLanguage, setSourceLanguage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const translate = async () => {
    setOpen(true);
    if (translatedText) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await axiosInstance.post(`/translation/${messageId}`, { targetLanguage });
      setTranslatedText(data.translatedText);
      setSourceLanguage(data.detectedSourceLanguage || null);
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Traduction indisponible. Réessaie plus tard.");
    } finally {
      setLoading(false);
    }
  };

  const changeLanguage = async (language: string) => {
    setTargetLanguage(language);
    setTranslatedText("");
    setError("");
    setOpen(true);
    setLoading(true);
    try {
      const { data } = await axiosInstance.post(`/translation/${messageId}`, { targetLanguage: language });
      setTranslatedText(data.translatedText);
      setSourceLanguage(data.detectedSourceLanguage || null);
    } catch (err: unknown) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Traduction indisponible. Réessaie plus tard.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`mt-2 text-xs ${isMine ? "text-white/80" : "text-zinc-500 dark:text-zinc-400"}`}>
      {!open ? (
        <button type="button" onClick={translate} className="inline-flex items-center gap-1 rounded-md hover:underline">
          <Languages size={13} /> Traduire
        </button>
      ) : (
        <div className="rounded-lg border border-current/20 p-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Traduction{sourceLanguage ? ` · ${sourceLanguage.toUpperCase()}` : ""}</span>
            <select aria-label="Langue cible" value={targetLanguage} onChange={(event) => changeLanguage(event.target.value)} className="max-w-32 rounded border border-current/30 bg-transparent px-1 py-1">
              {LANGUAGES.map(([code, label]) => <option key={code} value={code} className="text-black">{label}</option>)}
            </select>
          </div>
          {loading ? <span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> Traduction…</span> : null}
          {error ? <p role="alert" className="text-red-500">{error}</p> : null}
          {translatedText ? <p className="whitespace-pre-wrap break-words text-sm">{translatedText}</p> : null}
          <div className="flex gap-3">
            {translatedText ? <button type="button" onClick={() => navigator.clipboard?.writeText(translatedText)} className="inline-flex items-center gap-1 hover:underline"><Copy size={12} /> Copier</button> : null}
            <button type="button" onClick={() => { setOpen(false); setTranslatedText(""); setError(""); }} className="inline-flex items-center gap-1 hover:underline"><RotateCcw size={12} /> Masquer</button>
          </div>
        </div>
      )}
    </div>
  );
}
