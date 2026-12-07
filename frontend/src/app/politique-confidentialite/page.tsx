import type { Metadata } from "next";
import LegalPageShell from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Politique de confidentialité | PladiChat",
  description: "Comment PladiChat collecte, utilise et protège les données personnelles.",
  alternates: { canonical: "/politique-confidentialite" },
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      title="Politique de confidentialité"
      description="Cette page explique quelles données sont nécessaires au fonctionnement de PladiChat, pourquoi elles sont utilisées et comment demander leur accès ou leur suppression."
    >
      <section>
        <h2 className="text-xl font-bold">1. Responsable et contact</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Le service PladiChat est exploité par Haddad Massinissa, en Algérie.
          Pour toute question ou demande relative à tes données personnelles,
          écris à{" "}
          <a
            className="font-semibold text-accent-700 underline dark:text-accent-300"
            href="mailto:hmassinissa39@gmail.com"
          >
            hmassinissa39@gmail.com
          </a>
          .
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">2. Données traitées</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Selon les fonctions que tu utilises, PladiChat peut traiter :
        </p>
        <ul className="mt-3 list-disc space-y-2 pl-6 leading-7 text-zinc-600 dark:text-zinc-400">
          <li>
            les informations du compte : nom d’utilisateur, adresse e-mail,
            empreinte hachée du mot de passe, photo de profil et dates liées au compte;
          </li>
          <li>
            les données de communication : messages privés et de groupe, images,
            messages vocaux, réactions, réponses, modifications et états de lecture;
          </li>
          <li>
            les données de réseau : contacts, demandes de contact, groupes,
            invitations, blocages et signalements;
          </li>
          <li>
            les données de fonctionnement : statut en ligne, dernière activité,
            préférences de notification et jetons push des appareils où tu les actives;
          </li>
          <li>
            les préférences et brouillons enregistrés localement dans le navigateur
            ou sur l’appareil, ainsi que des données techniques nécessaires au
            fonctionnement et à la sécurité.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-bold">3. Utilisation des données</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Ces données servent à créer et sécuriser ton compte, acheminer tes
          messages vers leurs destinataires, afficher tes contacts et groupes,
          gérer les notifications que tu actives, répondre aux demandes de
          vérification ou de réinitialisation de mot de passe, et protéger le
          service contre les abus.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">4. Messages et chiffrement</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Les messages et pièces jointes sont traités par le serveur pour assurer
          la messagerie et sont stockés dans les services utilisés par PladiChat.
          À ce jour, PladiChat ne propose pas de chiffrement de bout en bout :
          les messages ne doivent donc pas être considérés comme lisibles uniquement
          par les participants. Les personnes à qui tu envoies un message, ainsi
          que les membres concernés d’un groupe, peuvent en voir le contenu.
        </p>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Les messages éphémères sont supprimés selon leur date d’expiration;
          leur suppression technique peut ne pas être instantanée.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">5. Prestataires</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Pour faire fonctionner le service, certaines données peuvent être
          traitées par les prestataires techniques configurés : Vercel
          (hébergement du site), Render (hébergement du serveur), MongoDB
          (base de données), Cloudinary (stockage des images et médias),
          Resend (e-mails de compte), Expo et les services de notifications
          d’Apple ou de Google lorsque les notifications push sont utilisées.
          Ces prestataires traitent les données nécessaires à leurs services
          conformément à leurs propres conditions et politiques.
        </p>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Les contenus sont également communiqués aux destinataires que tu
          sélectionnes dans PladiChat. Ils ne sont pas publiés dans un annuaire
          public par cette politique.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">6. Conservation et suppression</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Les données sont conservées aussi longtemps que nécessaire au
          fonctionnement du compte et des conversations, sauf si une durée
          différente est imposée par la loi ou nécessaire à la sécurité du
          service. Les messages éphémères suivent leur expiration. La suppression
          d’un compte depuis les paramètres lance la suppression des données
          associées; certains journaux ou sauvegardes techniques peuvent subsister
          temporairement chez les prestataires.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">7. Tes choix et tes demandes</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 leading-7 text-zinc-600 dark:text-zinc-400">
          <li>
            Tu peux consulter et modifier certaines informations depuis ton profil
            et tes paramètres.
          </li>
          <li>
            Tu peux demander un export de tes données ou supprimer ton compte dans
            les paramètres de l’application.
          </li>
          <li>
            Tu peux activer ou désactiver les notifications push depuis les
            paramètres de ton appareil et de PladiChat.
          </li>
          <li>
            Pour exercer les droits applicables dans ton pays, contacte le
            responsable à l’adresse indiquée plus haut. Une vérification
            raisonnable de ton identité peut être nécessaire.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-bold">8. Sécurité et modifications</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Des mesures techniques et organisationnelles sont mises en œuvre pour
          protéger les comptes et les données. Aucun service en ligne ne peut
          toutefois garantir une sécurité absolue. Cette politique peut évoluer;
          sa date de mise à jour sera indiquée en haut de page. Les changements
          importants seront signalés dans le service lorsque cela est approprié.
        </p>
      </section>
    </LegalPageShell>
  );
}
