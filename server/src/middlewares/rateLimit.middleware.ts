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
