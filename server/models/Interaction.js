const mongoose = require('mongoose');

const InteractionSchema = new mongoose.Schema({
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Session', index: true },
    role: { type: String, enum: ['ai', 'candidate'] },
    content: String, // The text spoken
    relevancyScore: Number, // Only for candidate answers, 0-10
    timestamp: { type: Date, default: Date.now, index: true }
});

// Compound index for session + timestamp queries
InteractionSchema.index({ sessionId: 1, timestamp: -1 });

module.exports = mongoose.model('Interaction', InteractionSchema);
