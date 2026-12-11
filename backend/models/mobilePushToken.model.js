const mongoose = require('mongoose');

const mobilePushTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    token: {
      type: String,
      required: true,
      unique: true,
    },
  },
  { timestamps: true },
);

mobilePushTokenSchema.index({ user: 1 });

module.exports = mongoose.model('MobilePushToken', mobilePushTokenSchema);
