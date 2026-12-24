import { callLLM } from '../utils/ai.js';

const LOCAL_ABUSE_WORDS = [
  // English profanity / slurs
  'fuck',
  'fucker',
  'motherfucker',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dickhead',
  'cunt',
  'whore',
  'slut',
  'nigger',
  'faggot',
  // Hindi / Hinglish profanity / slurs
  'madarchod',
  'bhenchod',
  'behenchod',
  'bhosdike',
  'bhosdi',
  'chutiya',
  'chutiye',
  'gandu',
  'gaandu',
  'harami',
  'kamina',
  'kamine',
  'randi',
  'laude',
  'lodu',
];

const SHORT_TOKEN_ABUSE = new Set(['mc', 'bc']);

const LOCAL_ABUSE_SET = new Set(LOCAL_ABUSE_WORDS);

function decodeLeetspeak(str) {
  return str
    .toLowerCase()
    .replace(/@/g, 'a')
    .replace(/4/g, 'a')
    .replace(/3/g, 'e')
    .replace(/1/g, 'i')
    .replace(/!/g, 'i')
    .replace(/0/g, 'o')
    .replace(/\$/g, 's')
    .replace(/5/g, 's')
    .replace(/7/g, 't');
}

/**
 * Joins consecutive single-character tokens into one word so spaced/symbol tricks
 * like "f u c k", "f*u*c*k", or "b.h.o.s.d.i" are caught WITHOUT merging normal words
 * like "Rohit's hit!" -> "rohitshit" or "Wash it away" -> "washitaway".
 */
function buildCandidateTokens(decoded) {
  const rawTokens = decoded.split(/[^a-z0-9]+/).filter(Boolean);
  const candidates = new Set(rawTokens);

  let run = '';
  for (const tok of rawTokens) {
    if (tok.length === 1) {
      run += tok;
    } else {
      if (run.length >= 2) candidates.add(run);
      run = '';
    }
  }
  if (run.length >= 2) candidates.add(run);

  return candidates;
}

/**
 * Checks local English + Hindi/Hinglish bad-word list using whole-word matching
 * and single-character-run joining (no false positives on substrings across words).
 */
export function checkLocalModeration(text) {
  const decoded = decodeLeetspeak(text);
  const candidates = buildCandidateTokens(decoded);

  for (const tok of candidates) {
    if (LOCAL_ABUSE_SET.has(tok) || SHORT_TOKEN_ABUSE.has(tok)) {
      return {
        allowed: false,
        source: 'local',
        reason: 'Message blocked by chat moderation (inappropriate language).',
      };
    }
  }

  return { allowed: true, source: 'local' };
}

async function defaultGeminiCheck(text) {
  const prompt = `You are a cricket match chat moderator. Reply ONLY with "ALLOW" or "BLOCK".
Normal cricket talk like "he killed that bowler", "deadly yorker", "smashed him" is ALLOWED.
Block hate speech, slurs, harassment, or explicit profanity in English or Hindi/Hinglish.
Message: "${text}"`;

  const { text: reply } = await callLLM(prompt, { timeoutMs: 3000 });
  return reply.trim().toUpperCase();
}

/**
 * Runs local word-list moderation first, then Gemini with a 3-second timeout.
 * If Gemini fails or times out, falls back safely to the local check result.
 */
export async function moderateMessage(
  text,
  { geminiCheck = defaultGeminiCheck, timeoutMs = 3000 } = {}
) {
  const localResult = checkLocalModeration(text);
  if (!localResult.allowed) {
    return localResult;
  }

  try {
    const verdict = await Promise.race([
      geminiCheck(text),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Gemini moderation timeout')), timeoutMs)
      ),
    ]);

    if (typeof verdict === 'string' && verdict.includes('BLOCK')) {
      return {
        allowed: false,
        source: 'gemini',
        reason: 'Message flagged by AI moderation.',
      };
    }
    return { allowed: true, source: 'gemini' };
  } catch {
    // Gemini failed or timed out — local word list already passed, allow safely.
    return { allowed: true, source: 'fallback' };
  }
}
