// Création explicite des index MongoDB définis dans les modèles Mongoose.
// À exécuter une fois lors d'un déploiement ou d'une maintenance planifiée.
require("dotenv").config();
const mongoose = require("mongoose");
const logger = require("../logger");

// Charger les modèles afin que Mongoose enregistre leurs schémas et index.
require("../models/user.model");
require("../models/message.model");
require("../models/group.model");
require("../models/pushSubscription.model");
require("../models/mobilePushToken.model");
require("../models/scheduledMessage.model");

async function main() {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI est absent.");
  await mongoose.connect(process.env.MONGO_URI, { dbName: "ChatApp" });
  await Promise.all(Object.values(mongoose.connection.models).map((model) => model.createIndexes()));
  logger.info("Index MongoDB vérifiés/créés avec succès.");
  await mongoose.disconnect();
}

main().catch(async (error) => {
  logger.error({ err: error }, "Échec de création des index MongoDB.");
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
