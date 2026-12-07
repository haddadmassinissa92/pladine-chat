import type { Metadata } from "next";
import LegalPageShell from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Conditions d’utilisation | PladiChat",
  description: "Règles d’utilisation du service PladiChat.",
  alternates: { canonical: "/conditions-utilisation" },
};

export default function TermsOfUsePage() {
  return (
    <LegalPageShell
      title="Conditions d’utilisation"
      description="En créant un compte ou en utilisant PladiChat, tu acceptes les règles ci-dessous. Si tu ne les acceptes pas, n’utilise pas le service."
    >
      <section>
        <h2 className="text-xl font-bold">1. Le service</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          PladiChat est un service de messagerie qui permet de créer un compte,
          trouver et ajouter des contacts, échanger des messages et des médias,
          participer à des groupes et recevoir des notifications. Certaines
          fonctions peuvent changer, être limitées ou devenir temporairement
          indisponibles.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">2. Compte et sécurité</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 leading-7 text-zinc-600 dark:text-zinc-400">
          <li>
            Fournis des informations exactes et garde tes identifiants
            confidentiels.
          </li>
          <li>
            Tu es responsable des activités effectuées depuis ton compte. Signale
            rapidement tout accès que tu ne reconnais pas.
          </li>
          <li>
            La vérification de l’adresse e-mail peut être requise pour utiliser
            le compte.
          </li>
          <li>
            Tu peux modifier tes informations, exporter tes données ou supprimer
            ton compte depuis les paramètres disponibles dans le service.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-xl font-bold">3. Tes contenus et communications</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Tu conserves tes droits sur les contenus que tu envoies et tu dois
          disposer des droits et autorisations nécessaires pour les partager.
          Tu autorises PladiChat à héberger, traiter et transmettre ces contenus
          dans la mesure nécessaire au fonctionnement de la messagerie et aux
          fonctions que tu demandes.
        </p>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Les messages privés sont destinés aux personnes choisies; les messages
          de groupe sont visibles par les membres concernés. PladiChat ne fournit
          pas actuellement de chiffrement de bout en bout. N’envoie pas par ce
          service de contenu que tu ne souhaites pas faire traiter par le serveur.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">4. Utilisation interdite</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Tu ne dois pas utiliser PladiChat pour enfreindre la loi ou les droits
          d’autrui, harceler ou menacer une personne, diffuser du spam ou des
          logiciels malveillants, usurper une identité, tenter d’accéder sans
          autorisation à un compte ou au service, ni perturber son fonctionnement.
          Le partage de contenus illicites ou dont tu ne détiens pas les droits
          est interdit.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">5. Signalements et mesures de sécurité</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Tu peux bloquer un contact ou envoyer un signalement depuis les
          fonctions prévues. Pour protéger les utilisateurs et le service,
          PladiChat peut examiner les signalements et limiter ou suspendre
          l’accès à un compte en cas d’utilisation abusive ou contraire à ces
          conditions, dans la mesure permise par la loi applicable.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">6. Disponibilité et responsabilités</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          PladiChat est fourni selon sa disponibilité. Des interruptions, retards
          ou pertes de données peuvent survenir, notamment en raison des réseaux
          ou des prestataires techniques. Ne considère pas PladiChat comme un
          service de sauvegarde et conserve ailleurs les contenus importants.
          Aucune clause de ces conditions ne limite les droits ou responsabilités
          qui ne peuvent pas être écartés par la loi applicable.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">7. Propriété intellectuelle</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          L’interface, le nom et les éléments propres à PladiChat restent soumis
          aux droits de leurs titulaires. Tu peux utiliser le service pour son
          usage prévu, mais tu ne peux pas copier, revendre ou exploiter ses
          éléments en dehors des permissions prévues par la loi ou accordées
          par leur titulaire.
        </p>
      </section>

      <section>
        <h2 className="text-xl font-bold">8. Modifications et contact</h2>
        <p className="mt-3 leading-7 text-zinc-600 dark:text-zinc-400">
          Ces conditions peuvent être mises à jour pour refléter l’évolution du
          service ou des règles applicables. La version en vigueur et sa date
          figurent sur cette page. Pour toute question, contacte Haddad Massinissa
          à{" "}
          <a
            className="font-semibold text-accent-700 underline dark:text-accent-300"
            href="mailto:hmassinissa39@gmail.com"
          >
            hmassinissa39@gmail.com
          </a>
          . Le service est exploité depuis l’Algérie; les règles impératives
          applicables à ta situation restent réservées.
        </p>
      </section>
    </LegalPageShell>
  );
}
