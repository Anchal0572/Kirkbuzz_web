import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ChatMessage } from '../models/ChatMessage.js';

const memoryMessages = new Map(); // matchId -> Array<msg>

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function resetMemoryChat() {
  memoryMessages.clear();
}

export async function createChatMessage({
  matchId,
  userId,
  userName = 'Fan',
  text,
}) {
  if (isDbConnected()) {
    const created = await ChatMessage.create({
      matchId,
      userId: String(userId),
      userName,
      text,
      createdAt: new Date(),
    });
    return created.toJSON();
  }

  const list = memoryMessages.get(matchId) || [];
  const msg = {
    id: crypto.randomUUID(),
    matchId,
    userId: String(userId),
    userName,
    text,
    createdAt: new Date().toISOString(),
  };
  list.push(msg);
  memoryMessages.set(matchId, list);
  return { ...msg };
}

export async function getRecentChatMessages(matchId, limit = 50) {
  if (isDbConnected()) {
    const docs = await ChatMessage.find({ matchId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    return docs.reverse().map((d) => ({ ...d, id: String(d._id) }));
  }

  const list = memoryMessages.get(matchId) || [];
  return list.slice(-limit).map((m) => ({ ...m }));
}
