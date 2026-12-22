import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Ball } from '../models/Ball.js';
import { Match } from '../models/Match.js';

const memoryMatches = new Map();
const memoryBalls = new Map(); // matchId -> Array<ball>

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function resetMemoryMatchData() {
  memoryMatches.clear();
  memoryBalls.clear();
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

export async function getBallsSince(matchId, since = 0) {
  const minSeq = Number.isFinite(Number(since)) ? Number(since) : 0;
  if (isDbConnected()) {
    const docs = await Ball.find({ matchId, seq: { $gt: minSeq } })
      .sort({ seq: 1 })
      .lean();
    return docs.map((d) => ({ ...d, id: String(d._id) }));
  }

  const list = memoryBalls.get(matchId) || [];
  return list
    .filter((b) => b.seq > minSeq)
    .sort((a, b) => a.seq - b.seq);
}

export async function getLastBall(matchId) {
  if (isDbConnected()) {
    const doc = await Ball.findOne({ matchId }).sort({ seq: -1 }).lean();
    return doc ? { ...doc, id: String(doc._id) } : null;
  }

  const list = memoryBalls.get(matchId) || [];
  if (list.length === 0) return null;
  return list.reduce((max, cur) => (cur.seq > max.seq ? cur : max), list[0]);
}

export async function getBallsForInnings(matchId, innings) {
  if (isDbConnected()) {
    const docs = await Ball.find({ matchId, innings }).sort({ seq: 1 }).lean();
    return docs.map((d) => ({ ...d, id: String(d._id) }));
  }

  const list = memoryBalls.get(matchId) || [];
  return list
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);
}

export async function createBall(ballData) {
  if (isDbConnected()) {
    const created = await Ball.create(ballData);
    return created.toJSON();
  }

  const list = memoryBalls.get(ballData.matchId) || [];
  const duplicate = list.some((b) => b.seq === ballData.seq);
  if (duplicate) {
    const err = new Error(`Duplicate seq ${ballData.seq} for match ${ballData.matchId}`);
    err.code = 11000;
    throw err;
  }

  const saved = {
    id: crypto.randomUUID(),
    extraType: 'none',
    ...ballData,
    createdAt: new Date().toISOString(),
  };
  list.push(saved);
  memoryBalls.set(ballData.matchId, list);
  return saved;
}

export async function updateBallCommentaryStyles(matchId, seq, commentaryStyles) {
  if (isDbConnected()) {
    const updated = await Ball.findOneAndUpdate(
      { matchId, seq },
      {
        $set: {
          commentaryStyles,
          commentary: commentaryStyles.englishPro || undefined,
        },
      },
      { new: true }
    ).lean();
    return updated ? { ...updated, id: String(updated._id) } : null;
  }

  const list = memoryBalls.get(matchId) || [];
  const target = list.find((b) => b.seq === seq);
  if (!target) return null;
  target.commentaryStyles = commentaryStyles;
  if (commentaryStyles.englishPro) {
    target.commentary = commentaryStyles.englishPro;
  }
  return { ...target };
}
