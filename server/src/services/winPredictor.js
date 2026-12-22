import { computeScorecard } from './scorecard.js';

function clampPct(val) {
  if (!Number.isFinite(val)) return 50;
  return Math.max(1, Math.min(99, Math.round(val)));
}

/**
 * Estimates win probability (explicitly labelled "estimate").
 * - First innings: from current run rate and wickets left.
 * - Chase (innings >= 2): from runs needed, balls left, and wickets left.
 * Clamped to 1-99 with zero-division guards.
 */
export function computeWinProbability(balls = []) {
  const card = computeScorecard(balls);

  if (card.innings === 1) {
    const wicketsLeft = Math.max(0, 10 - card.wickets);
    const raw = 50 + (card.runRate - 8.0) * 4 + (wicketsLeft - 5) * 3;
    const battingTeamPct = clampPct(raw);
    return {
      innings: 1,
      battingTeamPct,
      bowlingTeamPct: 100 - battingTeamPct,
      label: 'estimate',
    };
  }

  // Chase (innings >= 2)
  const prevInningsBalls = balls.filter((b) => b.innings === card.innings - 1);
  const prevRuns = prevInningsBalls.reduce(
    (sum, b) => sum + (Number(b.runs) || 0),
    0
  );
  const target = prevRuns + 1;
  const runsNeeded = Math.max(0, target - card.runs);
  const ballsLeft = Math.max(0, 120 - card.legalBalls);
  const wicketsLeft = Math.max(0, 10 - card.wickets);

  let battingTeamPct;
  if (runsNeeded === 0) {
    battingTeamPct = 99;
  } else if (ballsLeft === 0 || wicketsLeft === 0) {
    battingTeamPct = 1;
  } else {
    const requiredRR = (runsNeeded * 6) / ballsLeft;
    const raw = 50 + (card.runRate - requiredRR) * 5 + (wicketsLeft - 5) * 4;
    battingTeamPct = clampPct(raw);
  }

  return {
    innings: card.innings,
    battingTeamPct,
    bowlingTeamPct: 100 - battingTeamPct,
    runsNeeded,
    ballsLeft,
    label: 'estimate',
  };
}
