import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Prediction } from '../models/Prediction.js';

const memoryPredictions = new Map(); // id -> prediction

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function resetMemoryPredictions() {
  memoryPredictions.clear();
}

export async function createPrediction({
  userId,
  userName = 'Fan',
  matchId,
  cycle = 1,
  innings,
  over,
  bucket,
}) {
  if (isDbConnected()) {
    const created = await Prediction.create({
      userId: String(userId),
      userName,
      matchId,
      cycle,
      innings,
      over,
      bucket,
      points: 0,
      status: 'pending',
    });
    return created.toJSON();
  }

  for (const existing of memoryPredictions.values()) {
    if (
      existing.userId === String(userId) &&
      existing.matchId === matchId &&
      (existing.cycle || 1) === cycle &&
      existing.innings === innings &&
      existing.over === over
    ) {
      const err = new Error('Duplicate prediction for this over');
      err.code = 11000;
      throw err;
    }
  }

  const pred = {
    id: crypto.randomUUID(),
    userId: String(userId),
    userName,
    matchId,
    cycle,
    innings,
    over,
    bucket,
    points: 0,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  memoryPredictions.set(pred.id, pred);
  return { ...pred };
}

export async function findPendingPredictions(matchId) {
  if (isDbConnected()) {
    const docs = await Prediction.find({ matchId, status: 'pending' }).lean();
    return docs.map((d) => ({ ...d, id: String(d._id) }));
  }

  return Array.from(memoryPredictions.values())
    .filter((p) => p.matchId === matchId && p.status === 'pending')
    .map((p) => ({ ...p }));
}

export async function findPredictionsByUser(matchId, userId) {
  if (isDbConnected()) {
    const docs = await Prediction.find({
      matchId,
      userId: String(userId),
    })
      .sort({ innings: -1, over: -1 })
      .lean();
    return docs.map((d) => ({ ...d, id: String(d._id) }));
  }

  return Array.from(memoryPredictions.values())
    .filter((p) => p.matchId === matchId && p.userId === String(userId))
    .sort((a, b) => b.innings - a.innings || b.over - a.over)
    .map((p) => ({ ...p }));
}

/**
 * Atomically marks a pending prediction as scored.
 * Safe to run twice: if already scored, returns null without modifying points.
 */
export async function markPredictionScored(id, points) {
  if (isDbConnected()) {
    const updated = await Prediction.findOneAndUpdate(
      { _id: id, status: 'pending' },
      { $set: { status: 'scored', points } },
      { new: true }
    ).lean();
    return updated ? { ...updated, id: String(updated._id) } : null;
  }

  const pred = memoryPredictions.get(String(id));
  if (!pred || pred.status !== 'pending') {
    return null;
  }
  pred.status = 'scored';
  pred.points = points;
  return { ...pred };
}

export async function getLeaderboard(matchId) {
  if (isDbConnected()) {
    const rows = await Prediction.aggregate([
      { $match: { matchId } },
      {
        $group: {
          _id: '$userId',
          name: { $first: '$userName' },
          points: {
            $sum: {
              $cond: [{ $eq: ['$status', 'scored'] }, '$points', 0],
            },
          },
          scoredCount: {
            $sum: {
              $cond: [{ $eq: ['$status', 'scored'] }, 1, 0],
            },
          },
          pendingCount: {
            $sum: {
              $cond: [{ $eq: ['$status', 'pending'] }, 1, 0],
            },
          },
        },
      },
      { $sort: { points: -1, scoredCount: -1, name: 1 } },
    ]);

    return rows.map((r) => ({
      userId: r._id,
      name: r.name || 'Fan',
      points: r.points,
      scoredCount: r.scoredCount,
      pendingCount: r.pendingCount,
    }));
  }

  const byUser = new Map();
  for (const p of memoryPredictions.values()) {
    if (p.matchId !== matchId) continue;
    if (!byUser.has(p.userId)) {
      byUser.set(p.userId, {
        userId: p.userId,
        name: p.userName || 'Fan',
        points: 0,
        scoredCount: 0,
        pendingCount: 0,
      });
    }
    const entry = byUser.get(p.userId);
    if (p.status === 'scored') {
      entry.points += p.points;
      entry.scoredCount += 1;
    } else {
      entry.pendingCount += 1;
    }
  }

  return Array.from(byUser.values()).sort(
    (a, b) =>
      b.points - a.points ||
      b.scoredCount - a.scoredCount ||
      a.name.localeCompare(b.name)
  );
}

export async function countScoredPredictions() {
  if (isDbConnected()) {
    return Prediction.countDocuments({ status: 'scored' });
  }
  let count = 0;
  for (const p of memoryPredictions.values()) {
    if (p.status === 'scored') count += 1;
  }
  return count;
}
