import { isOverCompleted } from './predictionScorer.js';
import { computeScorecard } from './scorecard.js';

/**
 * Computes structured match facts strictly from DB balls (current cycle).
 */
export function computeMatchFacts(balls = [], { innings: targetInnings } = {}) {
  const scorecard = computeScorecard(balls);
  const innings = targetInnings || scorecard.innings;
  const inningsBalls = balls.filter((b) => b.innings === innings);

  const batters = {};
  const bowlers = {};
  const wicketsList = [];
  const extras = { total: 0, wides: 0, noBalls: 0 };

  for (const ball of inningsBalls) {
    // Extras tracking
    if (!ball.isLegal) {
      extras.total += Number(ball.runs) || 0;
      if (ball.extraType === 'wide') extras.wides += 1;
      if (ball.extraType === 'noball') extras.noBalls += 1;
    }

    // Batter stats
    if (!batters[ball.batsman]) {
      batters[ball.batsman] = {
        name: ball.batsman,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        strikeRate: 0,
      };
    }
    const bat = batters[ball.batsman];
    if (ball.isLegal) {
      bat.runs += Number(ball.runs) || 0;
      bat.balls += 1;
      if (ball.runs === 4) bat.fours += 1;
      if (ball.runs === 6) bat.sixes += 1;
    } else if (ball.extraType === 'noball') {
      bat.balls += 1;
    }
    if (ball.isWicket) {
      bat.out = true;
      wicketsList.push({
        seq: ball.seq,
        over: ball.over,
        batsman: ball.batsman,
        bowler: ball.bowler,
      });
    }
    bat.strikeRate =
      bat.balls > 0 ? Number(((bat.runs / bat.balls) * 100).toFixed(1)) : 0;

    // Bowler stats
    if (!bowlers[ball.bowler]) {
      bowlers[ball.bowler] = {
        name: ball.bowler,
        runs: 0,
        legalBalls: 0,
        overs: '0.0',
        wickets: 0,
        economy: 0,
      };
    }
    const bowl = bowlers[ball.bowler];
    bowl.runs += Number(ball.runs) || 0;
    if (ball.isLegal) bowl.legalBalls += 1;
    if (ball.isWicket) bowl.wickets += 1;
    bowl.overs = `${Math.floor(bowl.legalBalls / 6)}.${bowl.legalBalls % 6}`;
    bowl.economy =
      bowl.legalBalls > 0
        ? Number((bowl.runs / (bowl.legalBalls / 6)).toFixed(2))
        : 0;
  }

  const batterList = Object.values(batters).sort((a, b) => b.runs - a.runs);
  const topScorer = batterList[0] || null;

  const bowlerList = Object.values(bowlers).sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  );
  const topWicketTaker = bowlerList[0] || null;

  // Last completed over in this innings
  const distinctOvers = [...new Set(inningsBalls.map((b) => b.over))].sort(
    (a, b) => b - a
  );
  let lastCompletedOver = null;
  for (const ov of distinctOvers) {
    if (isOverCompleted(balls, innings, ov)) {
      const overBalls = inningsBalls.filter((b) => b.over === ov);
      lastCompletedOver = {
        innings,
        over: ov,
        runs: overBalls.reduce((s, b) => s + (Number(b.runs) || 0), 0),
        wickets: overBalls.filter((b) => b.isWicket).length,
      };
      break;
    }
  }

  const innCard = computeScorecard(inningsBalls);

  // Target & required run rate for innings 2
  let target = null;
  let runsNeeded = null;
  let ballsLeft = null;
  let requiredRate = null;
  if (innings === 2) {
    const inn1Runs = balls
      .filter((b) => b.innings === 1)
      .reduce((s, b) => s + (Number(b.runs) || 0), 0);
    target = inn1Runs + 1;
    runsNeeded = Math.max(0, target - innCard.runs);
    ballsLeft = Math.max(0, 120 - innCard.legalBalls);
    requiredRate =
      ballsLeft > 0 ? Number(((runsNeeded * 6) / ballsLeft).toFixed(2)) : 0;
  }

  return {
    innings,
    score: `${innCard.runs}/${innCard.wickets}`,
    runs: innCard.runs,
    wickets: innCard.wickets,
    overs: innCard.overs,
    legalBalls: innCard.legalBalls,
    runRate: innCard.runRate,
    target,
    runsNeeded,
    ballsLeft,
    requiredRate,
    extras,
    lastCompletedOver,
    topScorer,
    topWicketTaker,
    batters,
    bowlers,
    wicketsList,
  };
}
