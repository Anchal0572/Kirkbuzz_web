import { User } from '@prisma/client';

export type PublicUser = Omit<User, 'passwordHash'>;

export function sanitizeUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}
