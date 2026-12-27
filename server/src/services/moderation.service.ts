import { env } from '../config/env';

const LOCAL_ABUSE_WORDS = new Set([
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
  'randi',
  'mc',
  'bc',
]);

function decodeLeetspeak(str: string): string {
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

function buildCandidateTokens(decoded: string): Set<string> {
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
 * Strips HTML tags and control characters to prevent XSS payloads.
 */
export function sanitizeMessageText(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
}

export function checkLocalModeration(text: string): { allowed: boolean; reason?: string } {
  if (/\b(idiot|kutta|kutte|kamina|saala)\b|\bkill (you|u)\b/i.test(text)) {
    return { allowed: false, reason: 'Message blocked by chat moderation.' };
  }
  const decoded = decodeLeetspeak(text);
  const candidates = buildCandidateTokens(decoded);

  for (const tok of candidates) {
    if (LOCAL_ABUSE_WORDS.has(tok)) {
      return {
        allowed: false,
        reason: 'Message blocked by chat moderation (inappropriate language).',
      };
    }
  }
  return { allowed: true };
}

async function callGeminiModeration(text: string, timeoutMs: number): Promise<string> {
  const apiKey = env.geminiApiKey;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    return 'ALLOW';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are a cricket fan chat moderator. Reply ONLY "ALLOW" or "BLOCK". Normal cricket talk like "he killed that bowler" is ALLOW. Message: ${JSON.stringify(text)}`,
              },
            ],
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return (data.candidates?.[0]?.content?.parts?.[0]?.text ?? 'ALLOW').trim().toUpperCase();
  } finally {
    clearTimeout(timer);
  }
}

export async function moderateChatMessage(
  text: string,
  options: { aiCheck?: (t: string) => Promise<string>; timeoutMs?: number } = {},
): Promise<{ allowed: boolean; source: 'local' | 'ai' | 'fallback'; reason?: string }> {
  const local = checkLocalModeration(text);
  if (!local.allowed) {
    return { allowed: false, source: 'local', reason: local.reason };
  }

  const timeoutMs = options.timeoutMs ?? 3000;
  const aiCheck = options.aiCheck ?? ((t: string) => callGeminiModeration(t, timeoutMs));

  try {
    const verdict = await Promise.race([
      aiCheck(text),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('AI moderation timeout')), timeoutMs),
      ),
    ]);

    if (verdict.includes('BLOCK')) {
      return {
        allowed: false,
        source: 'ai',
        reason: 'Message blocked by AI moderation.',
      };
    }
    return { allowed: true, source: 'ai' };
  } catch {
    // Safe fallback: local word list already passed, never block the live app.
    return { allowed: true, source: 'fallback' };
  }
}
