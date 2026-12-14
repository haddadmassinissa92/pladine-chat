// Importation de la bibliothèque permettant de générer et vérifier les JSON Web Tokens
const jwt = require('jsonwebtoken');

// Importation du modèle User pour vérifier l'existence de l'utilisateur en base de données
const User = require('../models/user.model');

// Middleware de protection des routes exigeant une authentification préalable
exports.protect = async (req, res, next) => {
  try {
    // Le jeton vient de l'en-tête "Authorization: Bearer ..." (appli mobile) ou, à
    // défaut, du cookie httpOnly (site web)
    const authHeader = req.headers.authorization || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const token = bearerToken || req.cookies.token;

    // Bloc de sécurité : interruption si aucun jeton d'accès n'est présent
    if (!token) {
      return res.status(401).json({ message: 'Non autorisé, aucun token fourni.' });
    }

    // Décodage et vérification de la validité du jeton à l'aide de la clé secrète du serveur
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

    // Le jeton de 2 minutes réservé au socket (voir getSocketToken) ne doit
    // jamais ouvrir l'API : s'il fuite, il ne sert qu'à se connecter en temps réel
    if (decoded.purpose) {
      return res.status(401).json({ message: 'Non autorisé, token invalide.' });
    }

    // Recherche de l'utilisateur associé à l'ID du jeton en excluant le mot de passe par sécurité
    const user = await User.findById(decoded.userId).select('-password');

    // Bloc de sécurité : interruption si le compte utilisateur a été supprimé ou n'existe plus
    if (!user) {
      return res.status(401).json({ message: 'Utilisateur introuvable.' });
    }

    // Les comptes explicitement non vérifiés ne peuvent accéder aux routes privées.
    // Les anciens documents sans champ isVerified restent compatibles.
    if (user.isVerified === false) {
      return res.status(403).json({ message: "Confirme ton adresse email pour accéder à ton compte.", needsVerification: true });
    }

    // Bloc de sécurité : le jeton a été émis avant un "Déconnexion de tous les
    // appareils" ou un changement de mot de passe : il est périmé même s'il n'a
    // pas expiré, et la reconnexion est exigée
    if (decoded.tokenVersion !== user.tokenVersion) {
      return res.status(401).json({ message: 'Session expirée, reconnecte-toi.' });
    }

    // Injection des données de l'utilisateur authentifié dans l'objet de requête (req)
    req.user = user;

    // Autorisation de passage permettant d'exécuter la fonction ou la route suivante
    next();
  } catch (error) {
    // Jeton expiré, altéré ou corrompu : refus d'accès (cas normal, pas une erreur serveur)
    res.status(401).json({ message: 'Non autorisé, token invalide.' });
  }
};
