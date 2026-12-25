import crypto from 'node:crypto';
import { Ball, BallEventType, Innings, Match, MatchStatus } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { isLegalDelivery } from '../services/cricketEngine';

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

// In-memory fallback used only when DATABASE_URL is empty locally.
const memMatches = new Map<string, Match>();
const memInnings = new Map<string, Innings>(); // `${matchId}:${inningsNumber}` -> Innings
const memBalls = new Map<string, Ball[]>(); // matchId -> Ball[]

function useMemory(): boolean {
  return !env.databaseUrl.trim();
}

export class MatchRepository {
  async ensureDemoMatch(): Promise<Match> {
    if (useMemory()) {
      const existing = memMatches.get('demo');
      if (existing) return existing;
      const demo: Match = {
        id: 'demo',
        title: 'IND vs AUS - Live T20I',
        teamA: 'IND',
        teamB: 'AUS',
        status: MatchStatus.LIVE,
        currentInnings: 1,
        createdAt: new Date(),
      };
      memMatches.set('demo', demo);
      return demo;
    }

    return prisma.match.upsert({
      where: { id: 'demo' },
      update: {},
      create: {
        id: 'demo',
        title: 'IND vs AUS - Live T20I',
        teamA: 'IND',
        teamB: 'AUS',
        status: MatchStatus.LIVE,
        currentInnings: 1,
      },
    });
  }

  async findAll(status?: MatchStatus): Promise<Match[]> {
    await this.ensureDemoMatch();
    if (useMemory()) {
      const all = Array.from(memMatches.values());
      return status ? all.filter((m) => m.status === status) : all;
    }
    return prisma.match.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'asc' },
    });
  }

  async findById(id: string): Promise<(Match & { innings: Innings[] }) | null> {
    if (id === 'demo') await this.ensureDemoMatch();
    if (useMemory()) {
      const match = memMatches.get(id);
      if (!match) return null;
      const innings = Array.from(memInnings.values())
        .filter((i) => i.matchId === id)
        .sort((a, b) => a.inningsNumber - b.inningsNumber);
      return { ...match, innings };
    }

    return prisma.match.findUnique({
      where: { id },
      include: { innings: { orderBy: { inningsNumber: 'asc' } } },
    });
  }

  async updateMatchState(
    matchId: string,
    data: { status?: MatchStatus; currentInnings?: number },
  ): Promise<Match> {
    if (useMemory()) {
      const existing = memMatches.get(matchId);
      if (!existing) throw new Error(`Match ${matchId} not found`);
      const updated: Match = { ...existing, ...data };
      memMatches.set(matchId, updated);
      return updated;
    }

    return prisma.match.update({ where: { id: matchId }, data });
  }

  async getOrCreateInnings(
    matchId: string,
    inningsNumber: number,
    battingTeam: string,
    bowlingTeam: string,
  ): Promise<Innings> {
    if (useMemory()) {
      const key = `${matchId}:${inningsNumber}`;
      const existing = memInnings.get(key);
      if (existing) return existing;
      const created: Innings = {
        id: crypto.randomUUID(),
        matchId,
        inningsNumber,
        battingTeam,
        bowlingTeam,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
      };
      memInnings.set(key, created);
      return created;
    }

    return prisma.innings.upsert({
      where: { matchId_inningsNumber: { matchId, inningsNumber } },
      update: {},
      create: { matchId, inningsNumber, battingTeam, bowlingTeam },
    });
  }

  async getBallsSince(matchId: string, since = 0): Promise<Ball[]> {
    if (useMemory()) {
      return (memBalls.get(matchId) ?? []).filter((b) => b.sequenceNumber > since);
    }
    return prisma.ball.findMany({
      where: { matchId, sequenceNumber: { gt: since } },
      orderBy: { sequenceNumber: 'asc' },
    });
  }

  async getLastBall(matchId: string): Promise<Ball | null> {
    if (useMemory()) {
      const list = memBalls.get(matchId) ?? [];
      return list.length > 0 ? list[list.length - 1] : null;
    }
    return prisma.ball.findFirst({
      where: { matchId },
      orderBy: { sequenceNumber: 'desc' },
    });
  }

  async recordBall(input: CreateBallInput): Promise<{ ball: Ball; innings: Innings }> {
    const isLegal = isLegalDelivery(input.eventType);

    if (useMemory()) {
      const list = memBalls.get(input.matchId) ?? [];
      if (list.some((b) => b.sequenceNumber === input.sequenceNumber)) {
        throw new Error(`Duplicate sequenceNumber ${input.sequenceNumber}`);
      }
      const ball: Ball = {
        id: crypto.randomUUID(),
        ...input,
        createdAt: new Date(),
      };
      list.push(ball);
      memBalls.set(input.matchId, list);

      let targetInn: Innings | undefined;
      for (const [k, inn] of memInnings.entries()) {
        if (inn.id === input.inningsId) {
          targetInn = {
            ...inn,
            runs: inn.runs + input.runs + input.extras,
            wickets: inn.wickets + (input.wicket ? 1 : 0),
            legalBalls: inn.legalBalls + (isLegal ? 1 : 0),
          };
          memInnings.set(k, targetInn);
          break;
        }
      }
      if (!targetInn) throw new Error('Innings not found');
      return { ball, innings: targetInn };
    }

    return prisma.$transaction(async (tx) => {
      const ball = await tx.ball.create({ data: input });
      const innings = await tx.innings.update({
        where: { id: input.inningsId },
        data: {
          runs: { increment: input.runs + input.extras },
          wickets: { increment: input.wicket ? 1 : 0 },
          legalBalls: { increment: isLegal ? 1 : 0 },
        },
      });
      return { ball, innings };
    });
  }
}

export const matchRepository = new MatchRepository();
