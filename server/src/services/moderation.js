import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';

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
 * Checks local English + Hindi/Hinglish bad-word list, catching spacing & symbol tricks.
 */
export function checkLocalModeration(text) {
  const decoded = decodeLeetspeak(text);
  // Strip all non-alphanumeric chars to catch tricks like "f*u*c*k" or "b h o s d i"
  const collapsed = decoded.replace(/[^a-z0-9]/g, '');

  for (const word of LOCAL_ABUSE_WORDS) {
    if (collapsed.includes(word)) {
      return {
        allowed: false,
        source: 'local',
        reason: 'Message blocked by chat moderation (inappropriate language).',
      };
    }
  }

  // Check short tokens (e.g. "mc", "bc") on word boundaries
  const tokens = decoded.split(/[^a-z0-9]+/).filter(Boolean);
  for (const tok of tokens) {
    if (SHORT_TOKEN_ABUSE.has(tok)) {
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
  const apiKey = env.geminiApiKey;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return 'ALLOW';
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: `You are a cricket match chat moderator. Reply ONLY with "ALLOW" or "BLOCK".
Normal cricket talk like "he killed that bowler", "deadly yorker", "smashed him" is ALLOWED.
Block hate speech, slurs, harassment, or explicit profanity in English or Hindi/Hinglish.
Message: "${text}"`,
  });

  return (response?.text || '').trim().toUpperCase();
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
