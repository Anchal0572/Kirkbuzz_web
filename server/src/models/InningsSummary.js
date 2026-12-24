import mongoose from 'mongoose';

const inningsSummarySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    cycle: {
      type: Number,
      required: true,
      default: 1,
    },
    innings: {
      type: Number,
      required: true,
    },
    highlights: {
      type: [String],
      required: true,
      validate: (arr) => Array.isArray(arr) && arr.length === 3,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false }
);

inningsSummarySchema.index({ matchId: 1, cycle: 1, innings: 1 }, { unique: true });

export const InningsSummary =
  mongoose.models.InningsSummary ||
  mongoose.model('InningsSummary', inningsSummarySchema);
