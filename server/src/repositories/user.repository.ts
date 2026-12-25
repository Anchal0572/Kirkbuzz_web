import { User, UserRole } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
  role?: UserRole;
}

export class UserRepository {
  async findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  }

  async create(input: CreateUserInput): Promise<User> {
    return prisma.user.create({
      data: {
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        role: input.role ?? UserRole.FAN,
      },
    });
  }
}

export const userRepository = new UserRepository();
