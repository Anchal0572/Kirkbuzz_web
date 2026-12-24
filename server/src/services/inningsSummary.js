import { getCurrentCycleBalls } from '../repositories/matchRepository.js';
import { callLLM } from '../utils/ai.js';
import { computeMatchFacts } from './matchFacts.js';

export function buildCodeHighlights(facts) {
  const h1 = `Innings ${facts.innings} finished at ${facts.score} in ${facts.overs} overs (RR ${facts.runRate}).`;
  const h2 = facts.topScorer
    ? `Top scorer: ${facts.topScorer.name} with ${facts.topScorer.runs} runs off ${facts.topScorer.balls} balls (SR ${facts.topScorer.strikeRate}).`
    : `Total ${facts.runs} runs scored in the innings.`;
  const bowlers = Object.values(facts.bowlers).sort(
    (a, b) => b.wickets - a.wickets || a.economy - b.economy
  );
  const topBowler = bowlers[0];
  const h3 = topBowler
    ? `Best bowling: ${topBowler.name} took ${topBowler.wickets} wicket(s) for ${topBowler.runs} runs.`
    : `${facts.wickets} wickets fell in the innings.`;

  return [h1, h2, h3];
}

/**
 * Generates a 3-highlight summary from DB facts after an innings ends.
 */
export async function generateInningsSummary(matchId, innings) {
  const balls = await getCurrentCycleBalls(matchId);
  const facts = computeMatchFacts(balls, { innings });
  const fallback = buildCodeHighlights(facts);

  try {
    const prompt = `Summarize Innings ${innings} in EXACTLY 3 short bullet highlights using ONLY these JSON facts. Return a JSON array of 3 strings.
Facts: ${JSON.stringify(facts)}`;
    const { text } = await callLLM(prompt, { timeoutMs: 3500 });
    const match = text.match(/\[[\s\S]*\]/);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]);
    if (Array.isArray(parsed) && parsed.length === 3) {
      return parsed.map((s) => String(s));
    }
    return fallback;
  } catch {
    return fallback;
  }
}
