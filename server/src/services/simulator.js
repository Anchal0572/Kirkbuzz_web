import { EventEmitter } from 'node:events';
import {
  createBall,
  ensureDemoMatch,
  getCurrentCycleBalls,
} from '../repositories/matchRepository.js';
import { hasConnectedViewers } from '../ws/matchSocket.js';
import {
  buildTemplateCommentary,
  enqueueCommentaryUpgrade,
} from './commentary.js';
import { generateInningsSummary } from './inningsSummary.js';
import { scorePendingOvers } from './predictionScorer.js';
import { sendWicketNotification } from './pushService.js';

export const matchEvents = new EventEmitter();

const BATTING_LINEUP_A = [
  'Rohit Sharma',
  'Yashasvi Jaiswal',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Rishabh Pant',
  'Hardik Pandya',
  'Ravindra Jadeja',
  'Axar Patel',
  'Kuldeep Yadav',
  'Jasprit Bumrah',
  'Arshdeep Singh',
];

const BATTING_LINEUP_B = [
  'Travis Head',
  'Mitchell Marsh',
  'Josh Inglis',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Tim David',
  'Matthew Wade',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
  'Josh Hazlewood',
];

const BOWLERS_B = [
  'Mitchell Starc',
  'Josh Hazlewood',
  'Pat Cummins',
  'Adam Zampa',
  'Glenn Maxwell',
  'Marcus Stoinis',
];

const BOWLERS_A = [
  'Jasprit Bumrah',
  'Arshdeep Singh',
  'Hardik Pandya',
  'Kuldeep Yadav',
  'Axar Patel',
  'Ravindra Jadeja',
];

const OUTCOME_TABLE = [
  { weight: 28, runs: 0, isWicket: false, isLegal: true, extraType: 'none', text: 'Dot ball! Tight line outside off, defended back.' },
  { weight: 28, runs: 1, isWicket: false, isLegal: true, extraType: 'none', text: 'Pushed into the gap for a quick single.' },
  { weight: 10, runs: 2, isWicket: false, isLegal: true, extraType: 'none', text: 'Driven through mid-wicket, they come back for two.' },
  { weight: 3, runs: 3, isWicket: false, isLegal: true, extraType: 'none', text: 'Timed well into the deep, three runs taken!' },
  { weight: 13, runs: 4, isWicket: false, isLegal: true, extraType: 'none', text: 'FOUR! Cracked through the covers to the boundary!' },
  { weight: 7, runs: 6, isWicket: false, isLegal: true, extraType: 'none', text: 'SIX! Clean strike, sails high over long-on!' },
  { weight: 4, runs: 0, isWicket: true, isLegal: true, extraType: 'none', text: 'OUT! Clean bowled! Huge breakthrough for the bowling side!' },
  { weight: 4, runs: 1, isWicket: false, isLegal: false, extraType: 'wide', text: 'Wide ball! Strays down the leg side, extra run.' },
  { weight: 3, runs: 1, isWicket: false, isLegal: false, extraType: 'noball', text: 'No-ball! Overstepped the crease, free hit coming up!' },
];

const TOTAL_WEIGHT = OUTCOME_TABLE.reduce((sum, item) => sum + item.weight, 0);

// Per-match sequential queue so timer ticks and admin simulate calls never collide on seq.
const matchQueues = new Map(); // matchId -> Promise

function runInMatchQueue(matchId, task) {
  const prev = matchQueues.get(matchId) || Promise.resolve();
  const next = prev.then(task, task);
  matchQueues.set(
    matchId,
    next.finally(() => {
      if (matchQueues.get(matchId) === next) {
        matchQueues.delete(matchId);
      }
    })
  );
  return next;
}

function pickRandomOutcome() {
  let roll = Math.random() * TOTAL_WEIGHT;
  for (const item of OUTCOME_TABLE) {
    roll -= item.weight;
    if (roll <= 0) return item;
  }
  return OUTCOME_TABLE[0];
}

function normalizeOutcome(override) {
  if (!override) return pickRandomOutcome();

  const isLegal = override.isLegal ?? true;
  const isWicket = Boolean(override.isWicket);
  const runs = Number(override.runs ?? (isLegal ? 0 : 1));
  const extraType = override.extraType || (isLegal ? 'none' : 'wide');
  const text =
    override.commentary ||
    (isWicket
      ? 'OUT! Wicket falls!'
      : !isLegal
        ? `${extraType === 'noball' ? 'No-ball' : 'Wide'}! Extra run.`
        : `${runs} run(s) scored.`);

  return { runs, isWicket, isLegal, extraType, text };
}

/**
 * Replays an innings' balls to determine current striker and non-striker.
 * Rules:
 * - Swap on odd running runs (for wide/no-ball, penalty 1 run does not rotate strike).
 * - On wicket, new batter replaces dismissed striker.
 * - At end of over (6th legal ball), swap striker and non-striker.
 */
export function getCreaseState(inningsBalls, batters) {
  let striker = batters[0];
  let nonStriker = batters[1];
  let nextBatterIdx = 2;

  for (const ball of inningsBalls) {
    const runningRuns = ball.isLegal
      ? Number(ball.runs) || 0
      : Math.max(0, (Number(ball.runs) || 0) - 1);

    if (ball.isWicket) {
      striker = batters[Math.min(nextBatterIdx, batters.length - 1)];
      nextBatterIdx += 1;
    } else if (runningRuns % 2 === 1) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }

    if (ball.isLegal && ball.ballInOver === 6) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }
  }

  return { striker, nonStriker };
}

/**
 * Returns true if the given cycle's 2nd innings has finished (120 legal balls, 10 wickets, or target passed).
 */
export function isMatchCycleComplete(cycleBalls) {
  if (!Array.isArray(cycleBalls) || cycleBalls.length === 0) return false;
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);
  if (inn2Balls.length === 0) return false;

  const inn1Runs = cycleBalls
    .filter((b) => b.innings === 1)
    .reduce((s, b) => s + (Number(b.runs) || 0), 0);
  const inn2Runs = inn2Balls.reduce((s, b) => s + (Number(b.runs) || 0), 0);
  const inn2Legal = inn2Balls.filter((b) => b.isLegal).length;
  const inn2Wickets = inn2Balls.filter((b) => b.isWicket).length;

  return inn2Legal >= 120 || inn2Wickets >= 10 || inn2Runs >= inn1Runs + 1;
}

/**
 * Computes the EXACT next over that has not started yet for a match cycle:
 * - Before any ball: { cycle: 1, innings: 1, over: 1 }
 * - After cycle finishes (innings 2 done): { cycle: lastCycle + 1, innings: 1, over: 1 }
 * - After innings 1 ends (120 legal balls or 10 wickets): { cycle: lastCycle, innings: 2, over: 1 }
 * - Otherwise: { cycle: lastCycle, innings: lastInnings, over: currentStartedOver + 1 }
 */
export function getNextPredictableOver(cycleBalls) {
  if (!Array.isArray(cycleBalls) || cycleBalls.length === 0) {
    return { cycle: 1, innings: 1, over: 1 };
  }

  const last = cycleBalls[cycleBalls.length - 1];
  const lastCycle = last.cycle || 1;

  if (isMatchCycleComplete(cycleBalls)) {
    return { cycle: lastCycle + 1, innings: 1, over: 1 };
  }

  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  if (last.innings === 1) {
    const inn1Legal = inn1Balls.filter((b) => b.isLegal).length;
    const inn1Wickets = inn1Balls.filter((b) => b.isWicket).length;
    if (inn1Legal >= 120 || inn1Wickets >= 10) {
      return { cycle: lastCycle, innings: 2, over: 1 };
    }
    const maxOver = inn1Balls.reduce((m, b) => (b.over > m ? b.over : m), 1);
    return { cycle: lastCycle, innings: 1, over: maxOver + 1 };
  }

  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);
  const maxOver2 = inn2Balls.reduce((m, b) => (b.over > m ? b.over : m), 1);
  return { cycle: lastCycle, innings: 2, over: maxOver2 + 1 };
}

async function generateNextBallInternal(matchId, overrideOutcome) {
  if (matchId === 'demo') {
    await ensureDemoMatch();
  }

  const cycleBalls = await getCurrentCycleBalls(matchId);
  const lastBall = cycleBalls.length > 0 ? cycleBalls[cycleBalls.length - 1] : null;
  const nextSeq = lastBall ? lastBall.seq + 1 : 1;
  let cycle = lastBall ? lastBall.cycle || 1 : 1;
  let innings = lastBall ? lastBall.innings : 1;

  let inningsBalls = cycleBalls.filter((b) => b.innings === innings);
  let legalBalls = inningsBalls.filter((b) => b.isLegal).length;
  let wickets = inningsBalls.filter((b) => b.isWicket).length;
  let inningsRuns = inningsBalls.reduce((s, b) => s + (Number(b.runs) || 0), 0);

  let target = null;
  if (innings === 2) {
    const inn1Runs = cycleBalls
      .filter((b) => b.innings === 1)
      .reduce((s, b) => s + (Number(b.runs) || 0), 0);
    target = inn1Runs + 1;
  }

  const targetPassed = innings === 2 && target !== null && inningsRuns >= target;
  const inningsEnded = legalBalls >= 120 || wickets >= 10 || targetPassed;

  let completedInnings = null;
  let completedCycle = cycle;
  if (inningsEnded) {
    completedInnings = innings;
    completedCycle = cycle;
    if (innings === 1) {
      innings = 2;
    } else {
      // Match cycle complete (2 innings finished) -> start next cycle at innings 1.
      cycle += 1;
      innings = 1;
    }
    inningsBalls = [];
    legalBalls = 0;
    wickets = 0;
  }

  const outcome = normalizeOutcome(overrideOutcome);

  let over;
  let ballInOver;
  if (outcome.isLegal) {
    const nextLegal = legalBalls + 1;
    over = Math.floor((nextLegal - 1) / 6) + 1;
    ballInOver = ((nextLegal - 1) % 6) + 1;
  } else {
    over = Math.floor(legalBalls / 6) + 1;
    ballInOver = legalBalls % 6;
  }

  const isFirstTeamBatting = innings === 1;
  const batters = isFirstTeamBatting ? BATTING_LINEUP_A : BATTING_LINEUP_B;
  const bowlers = isFirstTeamBatting ? BOWLERS_B : BOWLERS_A;

  const { striker, nonStriker } = getCreaseState(inningsBalls, batters);
  const bowler = bowlers[(over - 1) % bowlers.length];

  const ballDraft = {
    matchId,
    seq: nextSeq,
    cycle,
    innings,
    over,
    ballInOver,
    batsman: striker,
    nonStriker,
    bowler,
    runs: outcome.runs,
    isWicket: outcome.isWicket,
    isLegal: outcome.isLegal,
    extraType: outcome.extraType,
  };
  const commentaryStyles = buildTemplateCommentary(ballDraft);

  const savedBall = await createBall({
    ...ballDraft,
    commentary: commentaryStyles.englishPro,
    commentaryStyles,
  });

  // Save to DB first, then emit event for live subscribers (never wait for AI).
  matchEvents.emit('ball', savedBall);

  if (savedBall.isWicket) {
    sendWicketNotification(savedBall).catch(() => {});
  }

  // Upgrade commentary in background batches only when viewers are connected.
  enqueueCommentaryUpgrade(savedBall, {
    hasViewers: hasConnectedViewers,
    onUpgraded: (payload) => matchEvents.emit('commentary', payload),
  });

  // Detect if the ball just saved finished its innings (120 legal balls, 10 wickets, or target passed).
  const newLegalCount = legalBalls + (outcome.isLegal ? 1 : 0);
  const newWicketCount = wickets + (outcome.isWicket ? 1 : 0);
  const newInningsRuns =
    inningsBalls.reduce((s, b) => s + (Number(b.runs) || 0), 0) + outcome.runs;
  let inn2Target = null;
  if (innings === 2) {
    const inn1RunsAfter = cycleBalls
      .filter((b) => b.innings === 1)
      .reduce((s, b) => s + (Number(b.runs) || 0), 0);
    inn2Target = inn1RunsAfter + 1;
  }
  const justCompletedInnings =
    newLegalCount >= 120 ||
    newWicketCount >= 10 ||
    (innings === 2 && inn2Target !== null && newInningsRuns >= inn2Target);

  if (justCompletedInnings) {
    generateInningsSummary(matchId, innings, cycle)
      .then((highlights) => {
        matchEvents.emit('innings_summary', {
          matchId,
          cycle,
          innings,
          highlights,
        });
      })
      .catch(() => {});
  }

  // Score any newly completed overs and notify live leaderboard subscribers.
  const { scoredCount, leaderboard } = await scorePendingOvers(matchId);
  if (scoredCount > 0 && leaderboard) {
    matchEvents.emit('leaderboard', { matchId, leaderboard });
  }

  return savedBall;
}

/**
 * Generates and persists the next ball through a per-match queue so seq never collides.
 */
export function generateNextBall(matchId = 'demo', overrideOutcome = null) {
  return runInMatchQueue(matchId, () =>
    generateNextBallInternal(matchId, overrideOutcome)
  );
}

/**
 * Runs a continuous 2.5s ball simulator for the "demo" match.
 */
export function startDemoSimulator({ intervalMs = 2500 } = {}) {
  let inFlight = false;

  const timer = setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      await generateNextBall('demo');
    } catch (err) {
      console.error('Simulator tick error:', err.message);
    } finally {
      inFlight = false;
    }
  }, intervalMs);

  return () => clearInterval(timer);
}
