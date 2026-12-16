process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'pladichat-test-secret-never-use-in-production';

// MongoMemoryServer peut prendre plus de 5 secondes à démarrer (notamment
// au premier lancement, quand le binaire MongoDB doit être initialisé).
jest.setTimeout(60000);
