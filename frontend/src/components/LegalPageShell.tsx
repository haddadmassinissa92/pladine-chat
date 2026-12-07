import Link from "next/link";
import type { ReactNode } from "react";

type LegalPageShellProps = {
  title: string;
  description: string;
  children: ReactNode;
};

export default function LegalPageShell({
  title,
  description,
  children,
}: LegalPageShellProps) {
  return (
    <main className="h-dvh overflow-y-auto bg-zinc-50 text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <nav className="mb-8 flex items-center justify-between gap-4">
          <Link
            href="/login"
            className="text-sm font-semibold text-accent-700 hover:underline dark:text-accent-300"
          >
            ← Retour à PladiChat
          </Link>
          <Link
            href="/signup"
            className="rounded-full bg-accent-600 px-4 py-2 text-sm font-semibold text-white hover:bg-accent-700"
          >
            Créer un compte
          </Link>
        </nav>

        <header className="mb-8">
          <p className="mb-2 text-sm font-bold uppercase tracking-[0.18em] text-accent-700 dark:text-accent-300">
            PladiChat · Informations légales
          </p>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-4 max-w-2xl leading-7 text-zinc-600 dark:text-zinc-400">
            {description}
          </p>
          <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-500">
            Dernière mise à jour : 7 décembre 2026
          </p>
        </header>

        <article className="space-y-8 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-9">
          {children}
        </article>

        <footer className="flex flex-wrap gap-x-6 gap-y-2 py-8 text-sm text-zinc-500">
          <Link className="hover:text-accent-700 dark:hover:text-accent-300" href="/politique-confidentialite">
            Politique de confidentialité
          </Link>
          <Link className="hover:text-accent-700 dark:hover:text-accent-300" href="/conditions-utilisation">
            Conditions d’utilisation
          </Link>
          <Link className="hover:text-accent-700 dark:hover:text-accent-300" href="/login">
            Connexion
          </Link>
        </footer>
      </div>
    </main>
  );
}
