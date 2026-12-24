import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    seq: {
      type: Number,
      required: true,
    },
    cycle: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    innings: {
      type: Number,
      required: true,
      default: 1,
    },
    over: {
      type: Number,
      required: true,
    },
    ballInOver: {
      type: Number,
      required: true,
    },
    batsman: {
      type: String,
      required: true,
    },
    bowler: {
      type: String,
      required: true,
    },
    runs: {
      type: Number,
      required: true,
      default: 0,
    },
    isWicket: {
      type: Boolean,
      required: true,
      default: false,
    },
    isLegal: {
      type: Boolean,
      required: true,
      default: true,
    },
    extraType: {
      type: String,
      enum: ['none', 'wide', 'noball'],
      default: 'none',
    },
    commentary: {
      type: String,
      required: true,
    },
    commentaryStyles: {
      hinglishFunny: { type: String, default: '' },
      englishPro: { type: String, default: '' },
      short: { type: String, default: '' },
    },
  },
  {
    timestamps: true,
  }
);

// Enforce unique sequence number per match so balls never duplicate or repeat.
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
// Fast current-cycle replay and over/innings queries.
ballSchema.index({ matchId: 1, cycle: 1, seq: 1 });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });

ballSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Ball = mongoose.models.Ball || mongoose.model('Ball', ballSchema);
