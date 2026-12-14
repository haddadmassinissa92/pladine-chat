"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/useAuthStore";

export default function SignupPage() {
  const router = useRouter();
  const signup = useAuthStore((state) => state.signup);

  const [form, setForm] = useState({ username: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmationMessage, setConfirmationMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setConfirmationMessage("");
    setLoading(true);

    const result = await signup(form);

    setLoading(false);

    if (result.success) {
      setConfirmationMessage(result.message || "Compte créé. Consulte ta boîte mail pour confirmer ton adresse.");
      // L'utilisateur doit confirmer son adresse avant de se connecter.
      setForm((current) => ({ ...current, password: "" }));
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <form onSubmit={handleSubmit} className="w-full max-w-sm flex flex-col gap-4">
        <h1 className="text-2xl font-bold text-center mb-4">Inscription</h1>

        <input
          type="text"
          placeholder="Nom d'utilisateur"
          autoCapitalize="words"
          maxLength={20}
          required
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
          className="border border-zinc-300 rounded-lg px-4 py-3"
        />
        <input
          type="email"
          placeholder="Email"
          required
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="border border-zinc-300 rounded-lg px-4 py-3"
        />
        <input
          type="password"
          placeholder="Mot de passe"
          required
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className="border border-zinc-300 rounded-lg px-4 py-3"
        />

        {error && <p role="alert" className="text-red-600 text-sm">{error}</p>}
        {confirmationMessage && (
          <div role="status" className="rounded-lg bg-emerald-50 dark:bg-emerald-950 p-3 text-sm text-emerald-700 dark:text-emerald-300">
            {confirmationMessage}
            <a href="/login" className="block mt-2 font-medium underline">Aller à la connexion</a>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !!confirmationMessage}
          className="bg-accent-600 text-white rounded-lg py-3 font-medium hover:bg-accent-700 transition disabled:opacity-50"
        >
          {loading ? "Création..." : "S'inscrire"}
        </button>

        <p className="text-sm text-center text-zinc-500">
          Déjà un compte ?{" "}
          <a href="/login" className="text-accent-600 font-medium">
            Se connecter
          </a>
        </p>
      </form>
    </div>
  );
}