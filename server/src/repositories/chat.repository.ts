import { ChatMessage, ModerationStatus } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface CreateChatMessageInput {
  userId: string;
  matchId: string;
  message: string;
  moderationStatus?: ModerationStatus;
}

export class ChatRepository {
  async create(input: CreateChatMessageInput): Promise<ChatMessage> {
    return prisma.chatMessage.create({
      data: {
        userId: input.userId,
        matchId: input.matchId,
        message: input.message.trim(),
        moderationStatus: input.moderationStatus ?? ModerationStatus.APPROVED,
      },
    });
  }

  async findRecentByMatch(matchId: string, limit = 50) {
    const rows = await prisma.chatMessage.findMany({
      where: { matchId, moderationStatus: ModerationStatus.APPROVED },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { user: { select: { id: true, name: true } } },
    });
    return rows.reverse();
  }
}

export const chatRepository = new ChatRepository();
