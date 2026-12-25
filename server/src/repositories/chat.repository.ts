import crypto from 'node:crypto';
import { ChatMessage, ModerationStatus } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { userRepository } from './user.repository';

export interface CreateChatMessageInput {
  userId: string;
  userName?: string;
  matchId: string;
  message: string;
  moderationStatus?: ModerationStatus;
}

export interface ChatMessageWithUser extends ChatMessage {
  user: { id: string; name: string };
}

// In-memory fallback used only when DATABASE_URL is unset locally.
const memChat = new Map<string, (ChatMessage & { userName?: string })[]>();

function useMemory(): boolean {
  return !env.databaseUrl.trim();
}

export function resetMemoryChat(): void {
  memChat.clear();
}

export class ChatRepository {
  async create(input: CreateChatMessageInput): Promise<ChatMessageWithUser> {
    const status = input.moderationStatus ?? ModerationStatus.APPROVED;

    if (useMemory()) {
      const list = memChat.get(input.matchId) ?? [];
      const user = await userRepository.findById(input.userId);
      const record: ChatMessage & { userName?: string } = {
        id: crypto.randomUUID(),
        userId: input.userId,
        userName: user?.name ?? input.userName ?? 'Fan',
        matchId: input.matchId,
        message: input.message.trim(),
        moderationStatus: status,
        createdAt: new Date(),
      };
      list.push(record);
      memChat.set(input.matchId, list);
      return {
        ...record,
        user: { id: record.userId, name: record.userName ?? 'Fan' },
      };
    }

    return prisma.chatMessage.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        message: input.message.trim(),
        moderationStatus: status,
      },
      include: { user: { select: { id: true, name: true } } },
    });
  }

  async findRecentByMatch(matchId: string, limit = 50): Promise<ChatMessageWithUser[]> {
    if (useMemory()) {
      const list = (memChat.get(matchId) ?? []).filter(
        (m) => m.moderationStatus === ModerationStatus.APPROVED,
      );
      return list.slice(-limit).map((m) => ({
        ...m,
        user: { id: m.userId, name: m.userName ?? 'Fan' },
      }));
    }

    const rows = await prisma.chatMessage.findMany({
      where: { matchId, moderationStatus: ModerationStatus.APPROVED },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { user: { select: { id: true, name: true } } },
    });
    return rows.reverse();
  }

  async updateModerationStatus(
    id: string,
    moderationStatus: ModerationStatus,
  ): Promise<ChatMessage | null> {
    if (useMemory()) {
      for (const list of memChat.values()) {
        const target = list.find((m) => m.id === id);
        if (target) {
          target.moderationStatus = moderationStatus;
          return target;
        }
      }
      return null;
    }

    try {
      return await prisma.chatMessage.update({
        where: { id },
        data: { moderationStatus },
      });
    } catch {
      return null;
    }
  }
}

export const chatRepository = new ChatRepository();
