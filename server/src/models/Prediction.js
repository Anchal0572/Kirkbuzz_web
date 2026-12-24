import mongoose from 'mongoose';

export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

const predictionSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    userName: {
      type: String,
      default: 'Fan',
    },
    matchId: {
      type: String,
      required: true,
      index: true,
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
      min: 1,
    },
    over: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
    },
    bucket: {
      type: String,
      required: true,
      enum: VALID_BUCKETS,
    },
    points: {
      type: Number,
      required: true,
      default: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'scored'],
      default: 'pending',
    },
  },
  {
    timestamps: true,
  }
);

// One prediction per user per (matchId, cycle, innings, over)
predictionSchema.index(
  { userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 },
  { unique: true }
);

predictionSchema.set('toJSON', {
  transform(_doc, ret) {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Prediction =
  mongoose.models.Prediction || mongoose.model('Prediction', predictionSchema);
