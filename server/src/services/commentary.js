import { updateBallCommentaryStyles } from '../repositories/matchRepository.js';
import { callLLM } from '../utils/ai.js';

/**
 * Builds instant 1-line commentary in 3 styles from ball data (zero LLM wait).
 */
export function buildTemplateCommentary(ball) {
  const { bowler, batsman, runs, isWicket, isLegal, extraType, over, ballInOver } = ball;
  const ballLabel = `${Math.max(0, over - 1)}.${ballInOver}`;

  if (isWicket) {
    return {
      hinglishFunny: `${bowler} ne ${batsman} ki gilli uda di! Tata bye-bye!`,
      englishPro: `${bowler} to ${batsman}, OUT! Crucial breakthrough at ${ballLabel}.`,
      short: `W! ${batsman} out off ${bowler}`,
    };
  }

  if (!isLegal) {
    const label = extraType === 'noball' ? 'No-ball' : 'Wide';
    return {
      hinglishFunny: `${bowler} ki line bhatak gayi — ${label}! Free ka 1 run!`,
      englishPro: `${bowler} strays, ${label} called. Extra run added.`,
      short: `${label} (+1) by ${bowler}`,
    };
  }

  if (runs === 6) {
    return {
      hinglishFunny: `${batsman} ne ball ko stadium ke bahar bhej diya! Rocket SIX!`,
      englishPro: `${bowler} to ${batsman}, SIX! Clean strike launched over long-on.`,
      short: `6! ${batsman} smashes ${bowler}`,
    };
  }

  if (runs === 4) {
    return {
      hinglishFunny: `${batsman} ka kadak chauka! Fielder sirf dekhte reh gaye!`,
      englishPro: `${bowler} to ${batsman}, FOUR! Pierces the gap to the boundary.`,
      short: `4! ${batsman} off ${bowler}`,
    };
  }

  if (runs === 0) {
    return {
      hinglishFunny: `${bowler} ki tight ball, ${batsman} ne izzat se block kiya.`,
      englishPro: `${bowler} to ${batsman}, no run. Watchful defence on a good length.`,
      short: `0 runs • ${batsman}`,
    };
  }

  return {
    hinglishFunny: `${batsman} ne halke haath se khel ke ${runs} run chura liye.`,
    englishPro: `${bowler} to ${batsman}, ${runs} run${runs > 1 ? 's' : ''} worked into the gap.`,
    short: `${runs} run${runs > 1 ? 's' : ''} • ${batsman}`,
  };
}

/**
 * Rejects AI commentary lines that contradict the actual ball outcome (wrong runs or wicket).
 */
export function validateCommentaryAgainstBall(ball, line) {
  const lower = String(line || '').toLowerCase();
  if (!lower.trim()) return false;

  const mentionsWicket = /\b(out|wicket|bowled|caught|lbw|timber|dismissed)\b/.test(lower);
  const mentionsSix = /\b(six|sixer|maximum|chhakka)\b/.test(lower);
  const mentionsFour = /\b(four|chauka)\b/.test(lower);

  if (ball.isWicket) {
    return mentionsWicket;
  }
  if (mentionsWicket) {
    return false;
  }

  if (ball.runs !== 6 && mentionsSix) return false;
  if (ball.runs !== 4 && mentionsFour) return false;

  return true;
}

const pendingQueue = new Map(); // matchId -> Array<ball>
let lastBatchAt = 0;
let backoffUntil = 0;
let batchTimer = null;
const MIN_BATCH_INTERVAL_MS = 5000;
const MAX_BATCH_SIZE = 5;
const RATE_LIMIT_BACKOFF_MS = 30_000;

export function resetCommentaryStateForTest() {
  pendingQueue.clear();
  lastBatchAt = 0;
  backoffUntil = 0;
  if (batchTimer) {
    clearTimeout(batchTimer);
    batchTimer = null;
  }
}

export function enqueueCommentaryUpgrade(
  ball,
  { hasViewers = () => false, onUpgraded = () => {} } = {}
) {
  if (!hasViewers(ball.matchId)) {
    return;
  }

  const list = pendingQueue.get(ball.matchId) || [];
  list.push(ball);
  pendingQueue.set(ball.matchId, list);

  if (batchTimer) return;
  batchTimer = setTimeout(async () => {
    batchTimer = null;
    await flushCommentaryBatch(ball.matchId, { hasViewers, onUpgraded });
  }, MIN_BATCH_INTERVAL_MS);
}

export async function flushCommentaryBatch(
  matchId,
  { hasViewers = () => true, onUpgraded = () => {} } = {}
) {
  const list = pendingQueue.get(matchId) || [];
  if (list.length === 0) return 0;

  if (!hasViewers(matchId)) {
    pendingQueue.set(matchId, []);
    return 0;
  }

  const now = Date.now();
  if (now < backoffUntil) {
    return 0;
  }
  if (now - lastBatchAt < MIN_BATCH_INTERVAL_MS && list.length < MAX_BATCH_SIZE) {
    return 0;
  }

  const batch = list.splice(0, MAX_BATCH_SIZE);
  const ballBySeq = new Map(batch.map((b) => [b.seq, b]));
  pendingQueue.set(matchId, list);
  lastBatchAt = now;

  try {
    const prompt = `Generate crisp 1-line cricket commentary in 3 styles for each ball below.
Use ONLY the facts provided for each ball — never invent wrong runs or wickets.
Return ONLY a valid JSON array of objects: [{"seq": number, "hinglishFunny": string, "englishPro": string, "short": string}].
Balls: ${JSON.stringify(
      batch.map((b) => ({
        seq: b.seq,
        batsman: b.batsman,
        bowler: b.bowler,
        runs: b.runs,
        isWicket: b.isWicket,
        isLegal: b.isLegal,
        extraType: b.extraType,
      }))
    )}`;

    const { text } = await callLLM(prompt, { timeoutMs: 4000 });
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) return 0;

    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed)) return 0;

    let upgradedCount = 0;
    for (const item of parsed) {
      const ball = ballBySeq.get(item?.seq);
      if (
        !ball ||
        !item.hinglishFunny ||
        !item.englishPro ||
        !item.short
      ) {
        continue;
      }

      const styles = {
        hinglishFunny: String(item.hinglishFunny).slice(0, 180),
        englishPro: String(item.englishPro).slice(0, 180),
        short: String(item.short).slice(0, 80),
      };

      // Reject AI lines that contradict the ball (wrong runs or wicket).
      if (
        !validateCommentaryAgainstBall(ball, styles.englishPro) ||
        !validateCommentaryAgainstBall(ball, styles.short)
      ) {
        continue;
      }

      await updateBallCommentaryStyles(matchId, item.seq, styles);
      onUpgraded({ matchId, seq: item.seq, commentaryStyles: styles });
      upgradedCount += 1;
    }
    return upgradedCount;
  } catch (err) {
    // Back off on 429 rate-limit errors to respect free-tier quotas.
    if (/429|rate limit|quota/i.test(String(err?.message || ''))) {
      backoffUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
    }
    return 0;
  }
}
