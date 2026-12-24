import { getBallsForCycle } from '../repositories/matchRepository.js';
import {
  findPendingPredictions,
  getLeaderboard,
  markPredictionScored,
} from '../repositories/predictionRepository.js';

export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Exact bucket = 10 pts, adjacent bucket = 3 pts, else 0.
 * "0-5" and "11+" are NOT adjacent (0 pts).
 */
export function calculateBucketPoints(predictedBucket, actualRuns) {
  const actualBucket = getBucketForRuns(actualRuns);
  if (predictedBucket === actualBucket) return 10;

  const isAdjacent =
    (predictedBucket === '0-5' && actualBucket === '6-10') ||
    (predictedBucket === '6-10' && predictedBucket !== actualBucket) ||
    (predictedBucket === '11+' && actualBucket === '6-10');

  return isAdjacent ? 3 : 0;
}

/**
 * Checks whether an over (innings, over) has completed based on ball records.
 */
export function isOverCompleted(balls, innings, over) {
  const inningsBalls = balls.filter((b) => b.innings === innings);
  const overBalls = inningsBalls.filter((b) => b.over === over);
  if (overBalls.length === 0) return false;

  const legalInOver = overBalls.filter((b) => b.isLegal).length;
  if (legalInOver >= 6) return true;

  // Also complete if innings ended (10 wickets) or a later over/innings started.
  const wicketsInInnings = inningsBalls.filter((b) => b.isWicket).length;
  if (wicketsInInnings >= 10) return true;

  return balls.some(
    (b) => b.innings > innings || (b.innings === innings && b.over > over)
  );
}

/**
 * Scores all pending predictions for completed overs in a match.
 * Idempotent: safe to call multiple times or after a server restart.
 */
export async function scorePendingOvers(matchId = 'demo') {
  const pending = await findPendingPredictions(matchId);
  if (pending.length === 0) return { scoredCount: 0, leaderboard: null };

  const ballsByCycle = new Map();
  let scoredCount = 0;

  for (const pred of pending) {
    const cycle = pred.cycle || 1;
    if (!ballsByCycle.has(cycle)) {
      ballsByCycle.set(cycle, await getBallsForCycle(matchId, cycle));
    }
    const balls = ballsByCycle.get(cycle);

    if (!isOverCompleted(balls, pred.innings, pred.over)) {
      continue;
    }

    const overBalls = balls.filter(
      (b) => b.innings === pred.innings && b.over === pred.over
    );
    const totalOverRuns = overBalls.reduce(
      (sum, b) => sum + (Number(b.runs) || 0),
      0
    );
    const points = calculateBucketPoints(pred.bucket, totalOverRuns);

    const updated = await markPredictionScored(pred.id, points);
    if (updated) {
      scoredCount += 1;
    }
  }

  const leaderboard = scoredCount > 0 ? await getLeaderboard(matchId) : null;
  return { scoredCount, leaderboard };
}
