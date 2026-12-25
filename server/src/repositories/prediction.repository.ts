import { Prediction, PredictionBucket } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface CreatePredictionInput {
  userId: string;
  matchId: string;
  inningsId: string;
  targetOver: number;
  predictedBucket: PredictionBucket;
}

export class PredictionRepository {
  async create(input: CreatePredictionInput): Promise<Prediction> {
    return prisma.prediction.create({ data: input });
  }

  async findByUser(matchId: string, userId: string): Promise<Prediction[]> {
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
    return prisma.prediction.findMany({
      where: { matchId, inningsId, targetOver, actualRuns: null },
    });
  }

  async scorePrediction(
    id: string,
    actualRuns: number,
    points: number,
  ): Promise<Prediction | null> {
    const updated = await prisma.prediction.updateMany({
      where: { id, actualRuns: null },
      data: { actualRuns, points },
    });
    if (updated.count === 0) return null;
    return prisma.prediction.findUnique({ where: { id } });
  }

  async getLeaderboard(matchId: string, limit = 20) {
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

    return rows.map((r) => ({
      userId: r.userId,
      name: nameMap.get(r.userId) ?? 'Fan',
      points: r._sum.points ?? 0,
      scoredPredictions: r._count.id,
    }));
  }
}

export const predictionRepository = new PredictionRepository();
