import { describe, expect, it } from 'vitest';
import { computeScorecard } from '../src/utils/scorecard.js';
import { computeWinProbability } from '../src/utils/winPredictor.js';

describe('client scorecard utility', () => {
  it('handles empty balls safely', () => {
    expect(computeScorecard([])).toEqual({
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    });
  });

  it('ignores wides/no-balls when counting overs but includes their runs', () => {
    const balls = [
      { innings: 1, runs: 4, isWicket: false, isLegal: true },
      { innings: 1, runs: 1, isWicket: false, isLegal: false },
      { innings: 1, runs: 2, isWicket: false, isLegal: true },
      { innings: 1, runs: 0, isWicket: true, isLegal: true },
    ];
    expect(computeScorecard(balls)).toEqual({
      innings: 1,
      runs: 7,
      wickets: 1,
      legalBalls: 3,
      overs: '0.3',
      runRate: 14,
    });
  });
});

describe('client winPredictor utility', () => {
  it('always returns label="estimate" and clamps between 1 and 99', () => {
    const empty = computeWinProbability([]);
    expect(empty.label).toBe('estimate');
    expect(empty.battingTeamPct).toBeGreaterThanOrEqual(1);
    expect(empty.battingTeamPct).toBeLessThanOrEqual(99);

    const high = computeWinProbability([
      { innings: 1, runs: 36, isWicket: false, isLegal: true },
    ]);
    expect(high.battingTeamPct).toBe(99);
    expect(high.bowlingTeamPct).toBe(1);
  });

  it('handles chase completed and all-out without dividing by zero', () => {
    const won = computeWinProbability([
      { innings: 1, runs: 10, isWicket: false, isLegal: true },
      { innings: 2, runs: 11, isWicket: false, isLegal: true },
    ]);
    expect(won.battingTeamPct).toBe(99);

    const lost = computeWinProbability([
      { innings: 1, runs: 120, isWicket: false, isLegal: true },
      ...Array.from({ length: 10 }, () => ({
        innings: 2,
        runs: 0,
        isWicket: true,
        isLegal: true,
      })),
    ]);
    expect(lost.battingTeamPct).toBe(1);
  });
});
