const mongoose = require('mongoose');

const userReportSchema = new mongoose.Schema(
  {
    reporter: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reportedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reason: {
      type: String,
      enum: ['harassment', 'spam', 'inappropriate', 'other'],
      required: true,
    },
    details: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'under_review', 'resolved'],
      default: 'pending',
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model('UserReport', userReportSchema);
