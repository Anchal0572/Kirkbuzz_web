import { Innings } from '@prisma/client';
import { matchRepository } from '../repositories/match.repository';

export interface ScorecardSummary {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export function formatScorecard(innings: Pick<Innings, 'runs' | 'wickets' | 'legalBalls'>): ScorecardSummary {
  const completedOvers = Math.floor(innings.legalBalls / 6);
  const ballsInOver = innings.legalBalls % 6;
  const runRate =
    innings.legalBalls === 0
      ? 0
      : Number((innings.runs / (innings.legalBalls / 6)).toFixed(2));

  return {
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    overs: `${completedOvers}.${ballsInOver}`,
    runRate,
  };
}

export class MatchService {
  async listMatches() {
    return matchRepository.findAll();
  }

  async getMatchWithScorecard(matchId: string) {
    const match = await matchRepository.findById(matchId);
    if (!match) return null;

    const inningsWithScorecard = match.innings.map((inn) => ({
      ...inn,
      scorecard: formatScorecard(inn),
    }));

    return {
      ...match,
      innings: inningsWithScorecard,
    };
  }
}

export const matchService = new MatchService();
