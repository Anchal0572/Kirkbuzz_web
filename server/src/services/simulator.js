import { EventEmitter } from 'node:events';
import {
  createBall,
  ensureDemoMatch,
  getBallsForInnings,
  getLastBall,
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
 * Generates and persists the next ball for a match, resuming seq/innings/over from DB.
 * Saves to DB first, then emits 'ball' on matchEvents.
 */
export async function generateNextBall(matchId = 'demo', overrideOutcome = null) {
  if (matchId === 'demo') {
    await ensureDemoMatch();
  }

  const lastBall = await getLastBall(matchId);
  const nextSeq = lastBall ? lastBall.seq + 1 : 1;
  let innings = lastBall ? lastBall.innings : 1;

  const inningsBalls = await getBallsForInnings(matchId, innings);
  let legalBalls = inningsBalls.filter((b) => b.isLegal).length;
  let wickets = inningsBalls.filter((b) => b.isWicket).length;

  // Start next innings when 20 overs (120 legal balls) or 10 wickets are reached.
  let completedInnings = null;
  if (legalBalls >= 120 || wickets >= 10) {
    completedInnings = innings;
    innings += 1;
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

  const isFirstTeamBatting = innings % 2 === 1;
  const batters = isFirstTeamBatting ? BATTING_LINEUP_A : BATTING_LINEUP_B;
  const bowlers = isFirstTeamBatting ? BOWLERS_B : BOWLERS_A;

  const batsman = batters[Math.min(wickets, batters.length - 1)];
  const bowler = bowlers[(over - 1) % bowlers.length];

  const ballDraft = {
    matchId,
    seq: nextSeq,
    innings,
    over,
    ballInOver,
    batsman,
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

  // Generate 3-highlight summary in background when an innings finishes.
  if (completedInnings !== null) {
    generateInningsSummary(matchId, completedInnings)
      .then((highlights) => {
        matchEvents.emit('innings_summary', {
          matchId,
          innings: completedInnings,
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
