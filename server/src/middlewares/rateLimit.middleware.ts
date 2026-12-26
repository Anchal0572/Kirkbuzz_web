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
const CHAT_MAX_MESSAGES = 10;
const chatRequestsByUser = new Map<string, number[]>();

export function resetChatRateLimit(): void {
  chatRequestsByUser.clear();
}

/**
 * Per-user sliding window: maximum 10 chat messages per 10 seconds (429 on 11th).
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
      error: 'Rate limit exceeded: maximum 10 messages per 10 seconds.',
    });
    return;
  }

  recent.push(now);
  chatRequestsByUser.set(userId, recent);
  next();
}

const ASK_WINDOW_MS = 30_000;
const ASK_MAX_REQUESTS = 10;
const askRequestsByKey = new Map<string, number[]>();

export function resetAskRateLimit(): void {
  askRequestsByKey.clear();
}

/**
 * Rate limits Ask the Match endpoint: max 10 requests per 30 seconds per user/IP.
 */
export function askRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const userId = (req as Request & { user?: { id?: string } }).user?.id;
  const key = userId || req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const cutoff = now - ASK_WINDOW_MS;
  const recent = (askRequestsByKey.get(key) ?? []).filter((ts) => ts > cutoff);

  if (recent.length >= ASK_MAX_REQUESTS) {
    askRequestsByKey.set(key, recent);
    res.status(429).json({
      error: 'Too many questions. Please wait a few seconds before asking again.',
    });
    return;
  }

  recent.push(now);
  askRequestsByKey.set(key, recent);
  next();
}
