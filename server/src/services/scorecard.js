/**
 * Computes live scorecard strictly from ball documents of the latest innings.
 * Overs are formatted as "<completedOvers>.<ballsInCurrentOver>" using only legal balls.
 * Run rate = runs / (legalBalls / 6), safely returning 0 when legalBalls is 0.
 */
export function computeScorecard(balls = []) {
  if (!Array.isArray(balls) || balls.length === 0) {
    return {
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    };
  }

  const currentInnings = balls.reduce(
    (max, b) => (b.innings > max ? b.innings : max),
    1
  );

  const inningsBalls = balls.filter((b) => b.innings === currentInnings);
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;

  for (const ball of inningsBalls) {
    runs += Number(ball.runs) || 0;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;
  }

  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  const overs = `${completedOvers}.${ballsInCurrentOver}`;
  const runRate =
    legalBalls === 0 ? 0 : Number((runs / (legalBalls / 6)).toFixed(2));

  return {
    innings: currentInnings,
    runs,
    wickets,
    legalBalls,
    overs,
    runRate,
  };
}
