import { Ball, BallEventType, Innings, Match, MatchStatus } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface CreateBallInput {
  matchId: string;
  inningsId: string;
  sequenceNumber: number;
  overNumber: number;
  ballNumber: number;
  runs: number;
  extras: number;
  wicket: boolean;
  eventType: BallEventType;
  commentary: string;
}

export class MatchRepository {
  async findAll(status?: MatchStatus): Promise<Match[]> {
    return prisma.match.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'asc' },
    });
  }

  async findById(id: string): Promise<(Match & { innings: Innings[] }) | null> {
    return prisma.match.findUnique({
      where: { id },
      include: { innings: { orderBy: { inningsNumber: 'asc' } } },
    });
  }

  async createMatch(data: {
    id?: string;
    title: string;
    teamA: string;
    teamB: string;
    status?: MatchStatus;
  }): Promise<Match> {
    return prisma.match.create({ data });
  }

  async getOrCreateInnings(
    matchId: string,
    inningsNumber: number,
    battingTeam: string,
    bowlingTeam: string,
  ): Promise<Innings> {
    return prisma.innings.upsert({
      where: { matchId_inningsNumber: { matchId, inningsNumber } },
      update: {},
      create: { matchId, inningsNumber, battingTeam, bowlingTeam },
    });
  }

  async getBallsSince(matchId: string, since = 0): Promise<Ball[]> {
    return prisma.ball.findMany({
      where: { matchId, sequenceNumber: { gt: since } },
      orderBy: { sequenceNumber: 'asc' },
    });
  }

  async getLastBall(matchId: string): Promise<Ball | null> {
    return prisma.ball.findFirst({
      where: { matchId },
      orderBy: { sequenceNumber: 'desc' },
    });
  }

  async recordBall(input: CreateBallInput): Promise<Ball> {
    const isLegal =
      input.eventType !== BallEventType.WIDE &&
      input.eventType !== BallEventType.NO_BALL;

    return prisma.$transaction(async (tx) => {
      const ball = await tx.ball.create({ data: input });
      await tx.innings.update({
        where: { id: input.inningsId },
        data: {
          runs: { increment: input.runs + input.extras },
          wickets: { increment: input.wicket ? 1 : 0 },
          legalBalls: { increment: isLegal ? 1 : 0 },
        },
      });
      return ball;
    });
  }
}

export const matchRepository = new MatchRepository();
