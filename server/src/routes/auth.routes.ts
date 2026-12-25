import { UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { isPrismaUniqueError } from '../config/prisma';
import { AuthenticatedRequest, requireAuth } from '../middlewares/auth.middleware';
import { authRateLimiter } from '../middlewares/rateLimit.middleware';
import { userRepository } from '../repositories/user.repository';
import { sanitizeUser } from '../services/user.service';

const router = Router();
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signAuthToken(userId: string, email: string, role: UserRole): string {
  return jwt.sign({ sub: userId, email, role }, env.jwtSecret, { expiresIn: '7d' });
}

router.post('/signup', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { name, email, password } = (req.body ?? {}) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };

    if (typeof name !== 'string' || typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'name, email, and password are required' });
      return;
    }

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 60) {
      res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
      return;
    }
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    const existing = await userRepository.findByEmail(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'Email is already registered' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Always force role to FAN — never trust client-supplied role values.
    const user = await userRepository.create({
      name: trimmedName,
      email: normalizedEmail,
      passwordHash,
      role: UserRole.FAN,
    });

    const token = signAuthToken(user.id, user.email, user.role);
    res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (isPrismaUniqueError(err) || code === 'P2002') {
      res.status(409).json({ error: 'Email is already registered' });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/login', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password } = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
    };

    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !email.trim() ||
      !password.trim()
    ) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const token = signAuthToken(user.id, user.email, user.role);
    res.status(200).json({ token, user: sanitizeUser(user) });
  } catch {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.status(200).json({ user: req.user });
});

router.post('/logout', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', message: 'Logged out successfully' });
});

export default router;
