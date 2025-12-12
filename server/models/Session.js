const mongoose = require('mongoose');

const SessionSchema = new mongoose.Schema({
  candidateName: String,
  resumeText: String, // The parsed content
  status: {
    type: String,
    enum: ['pending', 'active', 'completed'],
    default: 'pending',
    index: true // Add index for efficient status queries
  },
  createdAt: { type: Date, default: Date.now, index: true }
});

module.exports = mongoose.model('Session', SessionSchema);
