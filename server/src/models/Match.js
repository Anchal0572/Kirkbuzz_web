import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    teamA: {
      type: String,
      required: true,
      trim: true,
    },
    teamB: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['live', 'upcoming', 'completed'],
      default: 'live',
    },
    format: {
      type: String,
      default: 'T20',
    },
    venue: {
      type: String,
      default: 'Wankhede Stadium, Mumbai',
    },
  },
  {
    timestamps: true,
  }
);

matchSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = ret.matchId;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
