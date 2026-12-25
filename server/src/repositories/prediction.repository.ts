import crypto from 'node:crypto';
import { Prediction, PredictionBucket } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { userRepository } from './user.repository';

export interface CreatePredictionInput {
  userId: string;
  userName?: string;
  matchId: string;
  inningsId: string;
  targetOver: number;
  predictedBucket: PredictionBucket;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  scoredPredictions: number;
}

// In-memory fallback used only when DATABASE_URL is unset locally.
const memPredictions = new Map<string, Prediction & { userName?: string }>();

function useMemory(): boolean {
  return !env.databaseUrl.trim();
}

export function resetMemoryPredictions(): void {
  memPredictions.clear();
}

export class PredictionRepository {
  async create(input: CreatePredictionInput): Promise<Prediction> {
    if (useMemory()) {
      for (const existing of memPredictions.values()) {
        if (
          existing.userId === input.userId &&
          existing.matchId === input.matchId &&
          existing.inningsId === input.inningsId &&
          existing.targetOver === input.targetOver
        ) {
          const err = new Error('Duplicate prediction for this over') as Error & { code?: string };
          err.code = 'P2002';
          throw err;
        }
      }
      const created: Prediction & { userName?: string } = {
        id: crypto.randomUUID(),
        userId: input.userId,
        userName: input.userName,
        matchId: input.matchId,
        inningsId: input.inningsId,
        targetOver: input.targetOver,
        predictedBucket: input.predictedBucket,
        actualRuns: null,
        points: 0,
        createdAt: new Date(),
      };
      memPredictions.set(created.id, created);
      return created;
    }

    return prisma.prediction.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        inningsId: input.inningsId,
        targetOver: input.targetOver,
        predictedBucket: input.predictedBucket,
      },
    });
  }

  async findByUser(matchId: string, userId: string): Promise<Prediction[]> {
    if (useMemory()) {
      return Array.from(memPredictions.values())
        .filter((p) => p.matchId === matchId && p.userId === userId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }
    return prisma.prediction.findMany({
      where: { matchId, userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findUnscoredForOver(
    matchId: string,
    inningsId: string,
    targetOver: number,
  ): Promise<Prediction[]> {
    if (useMemory()) {
      return Array.from(memPredictions.values()).filter(
        (p) =>
          p.matchId === matchId &&
          p.inningsId === inningsId &&
          p.targetOver === targetOver &&
          p.actualRuns === null,
      );
    }
    return prisma.prediction.findMany({
      where: { matchId, inningsId, targetOver, actualRuns: null },
    });
  }

  /**
   * Atomically scores an unscored prediction. Safe to run twice (no double points).
   */
  async scorePrediction(
    id: string,
    actualRuns: number,
    points: number,
  ): Promise<Prediction | null> {
    if (useMemory()) {
      const existing = memPredictions.get(id);
      if (!existing || existing.actualRuns !== null) return null;
      existing.actualRuns = actualRuns;
      existing.points = points;
      return existing;
    }

    const updated = await prisma.prediction.updateMany({
      where: { id, actualRuns: null },
      data: { actualRuns, points },
    });
    if (updated.count === 0) return null;
    return prisma.prediction.findUnique({ where: { id } });
  }

  async getLeaderboard(matchId: string, limit = 20): Promise<LeaderboardEntry[]> {
    if (useMemory()) {
      const byUser = new Map<string, { name: string; points: number; scoredPredictions: number }>();
      for (const p of memPredictions.values()) {
        if (p.matchId !== matchId) continue;
        let entry = byUser.get(p.userId);
        if (!entry) {
          const user = await userRepository.findById(p.userId);
          entry = {
            name: user?.name ?? p.userName ?? 'Fan',
            points: 0,
            scoredPredictions: 0,
          };
          byUser.set(p.userId, entry);
        }
        if (p.actualRuns !== null) {
          entry.points += p.points;
          entry.scoredPredictions += 1;
        }
      }

      return Array.from(byUser.entries())
        .map(([userId, data]) => ({ userId, ...data }))
        .sort((a, b) => b.points - a.points || b.scoredPredictions - a.scoredPredictions || a.name.localeCompare(b.name))
        .slice(0, limit)
        .map((row, idx) => ({ rank: idx + 1, ...row }));
    }

    const rows = await prisma.prediction.groupBy({
      by: ['userId'],
      where: { matchId, actualRuns: { not: null } },
      _sum: { points: true },
      _count: { id: true },
      orderBy: { _sum: { points: 'desc' } },
      take: limit,
    });

    const userIds = rows.map((r) => r.userId);
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true },
    });
    const nameMap = new Map(users.map((u) => [u.id, u.name]));

    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.userId,
      name: nameMap.get(r.userId) ?? 'Fan',
      points: r._sum.points ?? 0,
      scoredPredictions: r._count.id,
    }));
  }
}

export const predictionRepository = new PredictionRepository();
