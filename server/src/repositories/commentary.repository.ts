import { AICommentary } from '@prisma/client';
import { prisma } from '../config/prisma';

export class CommentaryRepository {
  async upsertForBall(
    matchId: string,
    ballId: string,
    commentary: string,
  ): Promise<AICommentary> {
    return prisma.aICommentary.upsert({
      where: { ballId },
      update: { commentary },
      create: { matchId, ballId, commentary },
    });
  }

  async findByMatch(matchId: string, limit = 50): Promise<AICommentary[]> {
    return prisma.aICommentary.findMany({
      where: { matchId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}

export const commentaryRepository = new CommentaryRepository();
