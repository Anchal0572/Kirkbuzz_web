const WINDOW_MS = 10_000;
const MAX_REQUESTS = 5;

const userRequests = new Map(); // userId -> number[]

export function resetChatRateLimit() {
  userRequests.clear();
}

/**
 * Per-user sliding window rate limiter: max 5 requests per 10 seconds.
 * Runs before validation/moderation so rejected requests also count.
 */
export function chatRateLimiter(req, res, next) {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const recent = (userRequests.get(userId) || []).filter((ts) => ts > cutoff);

  if (recent.length >= MAX_REQUESTS) {
    userRequests.set(userId, recent);
    return res.status(429).json({
      error: 'Rate limit exceeded: max 5 chat messages per 10 seconds.',
    });
  }

  recent.push(now);
  userRequests.set(userId, recent);
  return next();
}

const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_REQUESTS = 10;
const loginRequestsByIp = new Map(); // ip -> number[]

export function resetLoginRateLimit() {
  loginRequestsByIp.clear();
}

/**
 * Per-IP sliding window rate limiter for login attempts (10 req / 60s).
 */
export function loginRateLimiter(req, res, next) {
  const key = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const cutoff = now - LOGIN_WINDOW_MS;
  const recent = (loginRequestsByIp.get(key) || []).filter((ts) => ts > cutoff);

  if (recent.length >= LOGIN_MAX_REQUESTS) {
    loginRequestsByIp.set(key, recent);
    return res.status(429).json({
      error: 'Too many login attempts. Please wait a minute and try again.',
    });
  }

  recent.push(now);
  loginRequestsByIp.set(key, recent);
  return next();
}
