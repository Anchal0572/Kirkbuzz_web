import crypto from 'node:crypto';
import { User, UserRole } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  role?: UserRole;
}

// Fallback store used only when DATABASE_URL is not configured (local dev/tests without Postgres).
const memoryUsersByEmail = new Map<string, User>();
const memoryUsersById = new Map<string, User>();

function useMemoryFallback(): boolean {
  return !env.databaseUrl.trim();
}

export class UserRepository {
  async findById(id: string): Promise<User | null> {
    if (useMemoryFallback()) {
      return memoryUsersById.get(id) ?? null;
    }
    return prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase();
    if (useMemoryFallback()) {
      return memoryUsersByEmail.get(normalized) ?? null;
    }
    return prisma.user.findUnique({ where: { email: normalized } });
  }

  async create(input: CreateUserInput): Promise<User> {
    const normalized = input.email.trim().toLowerCase();
    if (useMemoryFallback()) {
      if (memoryUsersByEmail.has(normalized)) {
        const err = new Error('Unique constraint failed on email') as Error & { code?: string };
        err.code = 'P2002';
        throw err;
      }
      const user: User = {
        id: crypto.randomUUID(),
        name: input.name.trim(),
        email: normalized,
        passwordHash: input.passwordHash,
        role: input.role ?? UserRole.FAN,
        createdAt: new Date(),
      };
      memoryUsersByEmail.set(normalized, user);
      memoryUsersById.set(user.id, user);
      return user;
    }

    return prisma.user.create({
      data: {
        name: input.name.trim(),
        email: normalized,
        passwordHash: input.passwordHash,
        role: input.role ?? UserRole.FAN,
      },
    });
  }
}

export const userRepository = new UserRepository();
