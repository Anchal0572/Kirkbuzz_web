import mongoose from 'mongoose';
import { InningsSummary } from '../models/InningsSummary.js';

const memorySummaries = new Map(); // `${matchId}:${cycle}:${innings}` -> summary

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function resetMemorySummaries() {
  memorySummaries.clear();
}

export async function saveInningsSummary({ matchId, cycle = 1, innings, highlights }) {
  if (isDbConnected()) {
    return InningsSummary.findOneAndUpdate(
      { matchId, cycle, innings },
      { $setOnInsert: { matchId, cycle, innings, highlights, createdAt: new Date() } },
      { upsert: true, new: true }
    ).lean();
  }

  const key = `${matchId}:${cycle}:${innings}`;
  if (!memorySummaries.has(key)) {
    memorySummaries.set(key, {
      matchId,
      cycle,
      innings,
      highlights,
      createdAt: new Date().toISOString(),
    });
  }
  return memorySummaries.get(key);
}

export async function getInningsSummariesForCycle(matchId, cycle) {
  if (isDbConnected()) {
    return InningsSummary.find({ matchId, cycle })
      .sort({ innings: 1 })
      .lean();
  }

  return Array.from(memorySummaries.values())
    .filter((s) => s.matchId === matchId && s.cycle === cycle)
    .sort((a, b) => a.innings - b.innings);
}
