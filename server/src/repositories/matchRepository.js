import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';

const memoryMatches = new Map();
const memoryBalls = new Map(); // matchId -> Array<ball> (sorted by seq ascending)
const currentCycleCache = new Map(); // matchId -> { cycle: number, balls: Array<ball> }

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function resetMemoryMatchData() {
  memoryMatches.clear();
  memoryBalls.clear();
  currentCycleCache.clear();
}

export function invalidateCycleCache(matchId) {
  if (matchId) {
    currentCycleCache.delete(matchId);
  } else {
    currentCycleCache.clear();
  }
}

const DEMO_MATCH = {
  matchId: 'demo',
  title: 'IND vs AUS - Live T20',
  teamA: 'IND',
  teamB: 'AUS',
  status: 'live',
  format: 'T20',
  venue: 'Wankhede Stadium, Mumbai',
};

export async function ensureDemoMatch() {
  if (isDbConnected()) {
    return Match.findOneAndUpdate(
      { matchId: 'demo' },
      { $setOnInsert: DEMO_MATCH, $set: { status: 'live' } },
      { upsert: true, new: true }
    ).lean();
  }

  if (!memoryMatches.has('demo')) {
    memoryMatches.set('demo', { ...DEMO_MATCH, id: 'demo' });
  } else {
    memoryMatches.get('demo').status = 'live';
  }
  return memoryMatches.get('demo');
}

export async function listMatches() {
  await ensureDemoMatch();
  if (isDbConnected()) {
    const docs = await Match.find().sort({ createdAt: 1 }).lean();
    return docs.map((d) => ({ ...d, id: d.matchId }));
  }
  return Array.from(memoryMatches.values());
}

export async function findMatchById(matchId) {
  if (matchId === 'demo') {
    return ensureDemoMatch();
  }
  if (isDbConnected()) {
    const doc = await Match.findOne({ matchId }).lean();
    return doc ? { ...doc, id: doc.matchId } : null;
  }
  return memoryMatches.get(matchId) || null;
}

export async function countBalls(matchId) {
  if (isDbConnected()) {
    return Ball.countDocuments({ matchId });
  }
  return (memoryBalls.get(matchId) || []).length;
}

export async function getLastBall(matchId) {
  const cached = currentCycleCache.get(matchId);
  if (cached && cached.balls.length > 0) {
    return cached.balls[cached.balls.length - 1];
  }

  if (isDbConnected()) {
    const doc = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
    return doc ? { ...doc, id: String(doc._id) } : null;
  }

  const list = memoryBalls.get(matchId) || [];
  if (list.length === 0) return null;
  return list[list.length - 1];
}

/**
 * Returns the cached list of balls belonging ONLY to the match's latest cycle.
 * Never loads historical cycles.
 */
export async function getCurrentCycleBalls(matchId) {
  const cached = currentCycleCache.get(matchId);
  if (cached) {
    return cached.balls;
  }

  const last = await getLastBall(matchId);
  const cycle = last?.cycle || 1;
  if (!last) {
    const entry = { cycle: 1, balls: [] };
    currentCycleCache.set(matchId, entry);
    return entry.balls;
  }

  let balls;
  if (isDbConnected()) {
    const docs = await Ball.find({ matchId, cycle }).sort({ seq: 1 }).lean();
    balls = docs.map((d) => ({ ...d, id: String(d._id) }));
  } else {
    const list = memoryBalls.get(matchId) || [];
    balls = list.filter((b) => (b.cycle || 1) === cycle);
  }

  currentCycleCache.set(matchId, { cycle, balls });
  return balls;
}

export async function getBallsForCycle(matchId, cycle) {
  const cached = currentCycleCache.get(matchId);
  if (cached && cached.cycle === cycle) {
    return cached.balls;
  }

  if (isDbConnected()) {
    const docs = await Ball.find({ matchId, cycle }).sort({ seq: 1 }).lean();
    return docs.map((d) => ({ ...d, id: String(d._id) }));
  }

  const list = memoryBalls.get(matchId) || [];
  return list.filter((b) => (b.cycle || 1) === cycle);
}

/**
 * Bounded replay rule:
 * - When `since` is missing or <= 0: return all balls of the CURRENT cycle only.
 * - When `since` > 0: return every ball with `seq > since` in ascending order across cycles.
 */
export async function getBallsSince(matchId, since = 0) {
  const minSeq = Number.isFinite(Number(since)) ? Number(since) : 0;
  if (minSeq <= 0) {
    const cycleBalls = await getCurrentCycleBalls(matchId);
    return [...cycleBalls];
  }

  // Fast path: if requested seq is inside (or at/after the start of) current cached cycle.
  const cached = currentCycleCache.get(matchId);
  if (cached && cached.balls.length > 0) {
    const firstCycleSeq = cached.balls[0].seq;
    if (minSeq >= firstCycleSeq - 1) {
      return cached.balls.filter((b) => b.seq > minSeq);
    }
  }

  if (isDbConnected()) {
    const docs = await Ball.find({ matchId, seq: { $gt: minSeq } })
      .sort({ seq: 1 })
      .lean();
    return docs.map((d) => ({ ...d, id: String(d._id) }));
  }

  const list = memoryBalls.get(matchId) || [];
  // Binary search since memoryBalls is kept sorted by seq ascending.
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].seq <= minSeq) lo = mid + 1;
    else hi = mid;
  }
  return list.slice(lo);
}

export async function getBallsForInnings(matchId, innings, cycle) {
  if (cycle !== undefined) {
    const cycleBalls = await getBallsForCycle(matchId, cycle);
    return cycleBalls.filter((b) => b.innings === innings);
  }
  const current = await getCurrentCycleBalls(matchId);
  return current.filter((b) => b.innings === innings);
}

export async function createBall(ballData) {
  const cycle = ballData.cycle || 1;
  const normalized = { extraType: 'none', ...ballData, cycle };

  let saved;
  if (isDbConnected()) {
    const created = await Ball.create(normalized);
    saved = created.toJSON();
  } else {
    const list = memoryBalls.get(normalized.matchId) || [];
    const last = list.length > 0 ? list[list.length - 1] : null;
    if (last && normalized.seq <= last.seq) {
      const duplicate = list.some((b) => b.seq === normalized.seq);
      if (duplicate) {
        const err = new Error(`Duplicate seq ${normalized.seq} for match ${normalized.matchId}`);
        err.code = 11000;
        throw err;
      }
    }

    saved = {
      id: crypto.randomUUID(),
      ...normalized,
      createdAt: new Date().toISOString(),
    };
    list.push(saved);
    memoryBalls.set(normalized.matchId, list);
  }

  // Update in-memory current-cycle cache in O(1).
  const cached = currentCycleCache.get(saved.matchId);
  if (!cached || saved.cycle > cached.cycle) {
    currentCycleCache.set(saved.matchId, { cycle: saved.cycle, balls: [saved] });
  } else if (saved.cycle === cached.cycle) {
    cached.balls.push(saved);
  }

  return saved;
}

export async function updateBallCommentaryStyles(matchId, seq, commentaryStyles) {
  let updated = null;
  if (isDbConnected()) {
    const doc = await Ball.findOneAndUpdate(
      { matchId, seq },
      {
        $set: {
          commentaryStyles,
          commentary: commentaryStyles.englishPro || undefined,
        },
      },
      { new: true }
    ).lean();
    updated = doc ? { ...doc, id: String(doc._id) } : null;
  } else {
    const list = memoryBalls.get(matchId) || [];
    const target = list.find((b) => b.seq === seq);
    if (target) {
      target.commentaryStyles = commentaryStyles;
      if (commentaryStyles.englishPro) {
        target.commentary = commentaryStyles.englishPro;
      }
      updated = { ...target };
    }
  }

  if (updated) {
    const cached = currentCycleCache.get(matchId);
    if (cached) {
      const item = cached.balls.find((b) => b.seq === seq);
      if (item) {
        item.commentaryStyles = commentaryStyles;
        if (commentaryStyles.englishPro) {
          item.commentary = commentaryStyles.englishPro;
        }
      }
    }
  }

  return updated;
}

/**
 * Helper for scripts/loadTest.mjs to populate historical balls without per-ball overhead.
 */
export function seedMemoryBallsForLoadTest(matchId, balls) {
  memoryBalls.set(matchId, balls);
  invalidateCycleCache(matchId);
}
