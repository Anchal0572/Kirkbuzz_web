import crypto from 'node:crypto';
import { AICommentary } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';

export interface SaveAICommentaryInput {
  matchId: string;
  ballId: string;
  commentary: string;
}

// In-memory fallback used only when DATABASE_URL is unset locally.
const memCommentaryByBallId = new Map<string, AICommentary>();

function useMemory(): boolean {
  return !env.databaseUrl.trim();
}

export function resetMemoryAICommentary(): void {
  memCommentaryByBallId.clear();
}

export class AICommentaryRepository {
  async findByBallId(ballId: string): Promise<AICommentary | null> {
    if (useMemory()) {
      return memCommentaryByBallId.get(ballId) ?? null;
    }
    return prisma.aICommentary.findUnique({ where: { ballId } });
  }

  async upsertByBallId(input: SaveAICommentaryInput): Promise<AICommentary> {
    const cleanText = input.commentary.trim();

    if (useMemory()) {
      const existing = memCommentaryByBallId.get(input.ballId);
      const record: AICommentary = existing
        ? { ...existing, commentary: cleanText }
        : {
            id: crypto.randomUUID(),
            matchId: input.matchId,
            ballId: input.ballId,
            commentary: cleanText,
            createdAt: new Date(),
          };
      memCommentaryByBallId.set(input.ballId, record);
      return record;
    }

    return prisma.aICommentary.upsert({
      where: { ballId: input.ballId },
      update: { commentary: cleanText },
      create: {
        matchId: input.matchId,
        ballId: input.ballId,
        commentary: cleanText,
      },
    });
  }

  async findByMatch(matchId: string, limit = 100): Promise<AICommentary[]> {
    if (useMemory()) {
      return Array.from(memCommentaryByBallId.values())
        .filter((c) => c.matchId === matchId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit);
    }

    return prisma.aICommentary.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}

export const aiCommentaryRepository = new AICommentaryRepository();
