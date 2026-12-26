import { matchRepository } from '../repositories/match.repository';
import { getPlayersForBall } from './aiCommentary.service';
import { isLegalDelivery } from './cricketEngine';

export interface InningsHighlightSummary {
  matchId: string;
  cycle: number;
  inningsNumber: number;
  battingTeam: string;
  score: number;
  wickets: number;
  overs: string;
  highlights: [string, string, string];
  createdAt: string;
}

const summariesByKey = new Map<string, InningsHighlightSummary>();

function summaryKey(matchId: string, cycle: number, inningsNumber: number): string {
  return `${matchId}:${cycle}:${inningsNumber}`;
}

/**
 * Generates an exactly-3-highlight grounded innings summary computed solely from stored balls.
 */
export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  inningsNumber: number,
  battingTeam: string,
): Promise<InningsHighlightSummary> {
  const key = summaryKey(matchId, cycle, inningsNumber);
  const existing = summariesByKey.get(key);
  if (existing) return existing;

  const match = await matchRepository.findById(matchId);
  const inn = match?.innings.find(
    (i) => i.cycle === cycle && i.inningsNumber === inningsNumber,
  );
  const balls = inn
    ? (await matchRepository.getBallsByCycle(matchId, cycle)).filter(
        (b) => b.inningsId === inn.id,
      )
    : [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let extras = 0;
  const batterRuns = new Map<string, number>();

  for (const b of balls) {
    runs += b.runs + b.extras;
    extras += b.extras;
    if (b.wicket) wickets += 1;
    if (isLegalDelivery(b.eventType)) legalBalls += 1;
    if (b.runs === 4) fours += 1;
    if (b.runs === 6) sixes += 1;
    const { batterName } = getPlayersForBall(b.sequenceNumber);
    batterRuns.set(batterName, (batterRuns.get(batterName) ?? 0) + b.runs);
  }

  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? ((runs / legalBalls) * 6).toFixed(2) : '0.00';

  const topBatter = Array.from(batterRuns.entries()).sort((a, b) => b[1] - a[1])[0];

  const highlights: [string, string, string] = [
    `${battingTeam} finished Innings ${inningsNumber} at ${runs}/${wickets} in ${overs} overs (RR ${runRate}).`,
    topBatter
      ? `Top scorer: ${topBatter[0]} with ${topBatter[1]} runs.`
      : `No individual batter runs recorded in this innings.`,
    `Boundary count: ${fours} four(s) and ${sixes} six(es), with ${extras} extra run(s) conceded.`,
  ];

  const summary: InningsHighlightSummary = {
    matchId,
    cycle,
    inningsNumber,
    battingTeam,
    score: runs,
    wickets,
    overs,
    highlights,
    createdAt: new Date().toISOString(),
  };

  summariesByKey.set(key, summary);
  return summary;
}

export function getInningsSummaries(matchId: string): InningsHighlightSummary[] {
  return Array.from(summariesByKey.values())
    .filter((s) => s.matchId === matchId)
    .sort((a, b) => b.cycle - a.cycle || b.inningsNumber - a.inningsNumber);
}
