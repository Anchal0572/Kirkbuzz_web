import { BallEventType } from '@prisma/client';
import { env } from '../config/env';
import { aiCommentaryRepository } from '../repositories/aiCommentary.repository';
import { emitAICommentary } from '../sockets/matchSocket';

export interface BallCommentaryInput {
  matchId: string;
  ballId: string;
  matchTitle: string;
  battingTeam: string;
  bowlingTeam: string;
  batterName: string;
  bowlerName: string;
  runs: number;
  extras: number;
  wicket: boolean;
  eventType: BallEventType;
  score: number;
  wickets: number;
  overs: string;
  fallbackCommentary: string;
}

export interface GeneratedCommentaryResult {
  commentary: string;
  source: 'gemini' | 'fallback' | 'cache';
}

export interface GenerateOptions {
  aiGenerate?: (prompt: string, timeoutMs: number) => Promise<string>;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

const DEFAULT_BATTERS = [
  'Rohit Sharma',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Hardik Pandya',
  'Rishabh Pant',
];

const DEFAULT_BOWLERS = [
  'Pat Cummins',
  'Mitchell Starc',
  'Josh Hazlewood',
  'Adam Zampa',
  'Glenn Maxwell',
];

export function getPlayersForBall(sequenceNumber: number): {
  batterName: string;
  bowlerName: string;
} {
  const idx = Math.max(0, sequenceNumber - 1);
  return {
    batterName: DEFAULT_BATTERS[Math.floor(idx / 6) % DEFAULT_BATTERS.length],
    bowlerName: DEFAULT_BOWLERS[Math.floor(idx / 6) % DEFAULT_BOWLERS.length],
  };
}

export function buildGroundedPrompt(input: BallCommentaryInput): string {
  const facts = {
    match: input.matchTitle,
    battingTeam: input.battingTeam,
    bowlingTeam: input.bowlingTeam,
    batter: input.batterName,
    bowler: input.bowlerName,
    runs: input.runs,
    extras: input.extras,
    wicket: input.wicket,
    eventType: input.eventType,
    currentScore: `${input.score}/${input.wickets}`,
    overs: input.overs,
  };

  return [
    'Write EXACTLY one short, natural, exciting cricket commentary sentence (max 24 words).',
    'STRICT RULES:',
    '- Use ONLY the JSON ball facts below.',
    '- Do NOT invent player statistics, career records, partnerships, venues, or extra events.',
    '- Do NOT contradict runs, extras, wicket, score, or overs.',
    '- Return plain text only (no quotes, no markdown, no bullet points).',
    `BALL FACTS: ${JSON.stringify(facts)}`,
  ].join('\n');
}

export function generateFallbackCommentary(input: BallCommentaryInput): string {
  if (input.wicket) {
    return `WICKET! ${input.bowlerName} dismisses ${input.batterName}! ${input.battingTeam} move to ${input.score}/${input.wickets} (${input.overs} ov).`;
  }
  if (input.eventType === BallEventType.WIDE) {
    return `Wide ball from ${input.bowlerName}, ${input.extras} extra run added. ${input.battingTeam} ${input.score}/${input.wickets} (${input.overs} ov).`;
  }
  if (input.eventType === BallEventType.NO_BALL) {
    return `No-ball by ${input.bowlerName}! ${input.extras + input.runs} added to ${input.battingTeam}'s total (${input.score}/${input.wickets}).`;
  }
  if (input.runs === 6) {
    return `SIX! ${input.batterName} launches ${input.bowlerName} into the stands! ${input.battingTeam} ${input.score}/${input.wickets} (${input.overs} ov).`;
  }
  if (input.runs === 4) {
    return `FOUR! Crisp boundary by ${input.batterName} off ${input.bowlerName}. ${input.battingTeam} ${input.score}/${input.wickets} (${input.overs} ov).`;
  }
  if (input.runs === 0 && input.extras === 0) {
    return `Dot ball by ${input.bowlerName} to ${input.batterName}. ${input.battingTeam} ${input.score}/${input.wickets} (${input.overs} ov).`;
  }
  return input.fallbackCommentary;
}

async function callGeminiAPI(prompt: string, timeoutMs: number): Promise<string> {
  const apiKey = env.geminiApiKey;
  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new Error('GEMINI_API_KEY not configured');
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
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 80,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = (data.candidates?.[0]?.content?.parts?.[0]?.text ?? '')
      .replace(/^["']|["']$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!text) {
      throw new Error('Empty Gemini commentary response');
    }
    return text.slice(0, 240);
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AICommentaryService {
  private inFlight = new Set<string>();

  async generateForBall(
    input: BallCommentaryInput,
    options: GenerateOptions = {},
  ): Promise<GeneratedCommentaryResult> {
    // 1. Reuse persisted commentary to avoid duplicate AI calls.
    const existing = await aiCommentaryRepository.findByBallId(input.ballId);
    if (existing) {
      return { commentary: existing.commentary, source: 'cache' };
    }

    const timeoutMs = options.timeoutMs ?? 4000;
    const maxRetries = options.maxRetries ?? 2;
    const retryDelayMs = options.retryDelayMs ?? 300;
    const aiGenerate = options.aiGenerate ?? callGeminiAPI;
    const prompt = buildGroundedPrompt(input);

    let generated: string | null = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        const line = await Promise.race([
          aiGenerate(prompt, timeoutMs),
          new Promise<string>((_, reject) =>
            setTimeout(() => reject(new Error('Gemini commentary timeout')), timeoutMs),
          ),
        ]);
        if (line && line.trim()) {
          generated = line.trim();
          break;
        }
      } catch {
        if (attempt < maxRetries) {
          await sleep(retryDelayMs * (attempt + 1));
        }
      }
    }

    const commentary = generated ?? generateFallbackCommentary(input);
    const source: 'gemini' | 'fallback' = generated ? 'gemini' : 'fallback';

    await aiCommentaryRepository.upsertByBallId({
      matchId: input.matchId,
      ballId: input.ballId,
      commentary,
    });

    return { commentary, source };
  }

  /**
   * Fire-and-forget wrapper called after the live ball has already been broadcast.
   * Deduplicates concurrent calls for the same ballId and never throws to callers.
   */
  async generateAndBroadcastAsync(
    input: BallCommentaryInput,
    options: GenerateOptions = {},
  ): Promise<void> {
    if (this.inFlight.has(input.ballId)) return;
    this.inFlight.add(input.ballId);

    try {
      const result = await this.generateForBall(input, options);
      emitAICommentary(input.matchId, {
        ballId: input.ballId,
        commentary: result.commentary,
        source: result.source,
      });
    } catch {
      // Never allow AI failures to impact the live match feed.
    } finally {
      this.inFlight.delete(input.ballId);
    }
  }
}

export const aiCommentaryService = new AICommentaryService();
