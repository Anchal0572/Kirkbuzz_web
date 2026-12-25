import { NextFunction, Request, Response } from 'express';

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
const requestsByIp = new Map<string, number[]>();

export function resetAuthRateLimit(): void {
  requestsByIp.clear();
}

export function authRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const recent = (requestsByIp.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= MAX_REQUESTS) {
    requestsByIp.set(key, recent);
    res.status(429).json({ error: 'Too many authentication requests. Try again shortly.' });
    return;
  }

  recent.push(now);
  requestsByIp.set(key, recent);
  next();
}

const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_MESSAGES = 5;
const chatRequestsByUser = new Map<string, number[]>();

export function resetChatRateLimit(): void {
  chatRequestsByUser.clear();
}

/**
 * Per-user sliding window: maximum 5 chat messages per 10 seconds (429 on 6th).
 */
export function chatRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const userId = (req as Request & { user?: { id?: string } }).user?.id;
  if (!userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const now = Date.now();
  const cutoff = now - CHAT_WINDOW_MS;
  const recent = (chatRequestsByUser.get(userId) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= CHAT_MAX_MESSAGES) {
    chatRequestsByUser.set(userId, recent);
    res.status(429).json({
      error: 'Rate limit exceeded: maximum 5 messages per 10 seconds.',
    });
    return;
  }

  recent.push(now);
  chatRequestsByUser.set(userId, recent);
  next();
}
