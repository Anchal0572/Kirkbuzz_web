import { getBallsForCycle } from '../repositories/matchRepository.js';
import { saveInningsSummary } from '../repositories/summaryRepository.js';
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

function highlightsNumbersAreValid(highlights, facts) {
  const allowed = new Set();
  function walk(val) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      allowed.add(String(val));
      allowed.add(String(Math.round(val)));
      allowed.add(val.toFixed(1));
      allowed.add(val.toFixed(2));
      return;
    }
    if (typeof val === 'string') {
      const m = val.match(/\b\d+(?:\.\d+)?\b/g);
      if (m) m.forEach((n) => allowed.add(n));
      return;
    }
    if (Array.isArray(val)) val.forEach(walk);
    else if (val && typeof val === 'object') Object.values(val).forEach(walk);
  }
  walk(facts);

  for (const line of highlights) {
    const nums = String(line).match(/\b\d+(?:\.\d+)?\b/g) || [];
    if (!nums.every((n) => allowed.has(n))) return false;
  }
  return true;
}

/**
 * Generates EXACTLY 3 highlights from DB facts after an innings ends, verifies
 * numbers against computed facts, and persists them in the database.
 */
export async function generateInningsSummary(matchId, innings, cycle = 1) {
  const balls = await getBallsForCycle(matchId, cycle);
  const facts = computeMatchFacts(balls, { innings });
  const fallback = buildCodeHighlights(facts);
  let highlights = fallback;

  try {
    const prompt = `Summarize Innings ${innings} in EXACTLY 3 short bullet highlights using ONLY these JSON facts. Return a JSON array of 3 strings.
Facts: ${JSON.stringify(facts)}`;
    const { text } = await callLLM(prompt, { timeoutMs: 3500 });
    const match = text.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (
        Array.isArray(parsed) &&
        parsed.length === 3 &&
        highlightsNumbersAreValid(parsed, facts)
      ) {
        highlights = parsed.map((s) => String(s));
      }
    }
  } catch {
    highlights = fallback;
  }

  await saveInningsSummary({ matchId, cycle, innings, highlights });
  return highlights;
}
