import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { createUser, findUserByEmail } from '../repositories/userRepository.js';

/**
 * Seeds the single admin user from ADMIN_EMAIL and ADMIN_PASSWORD env vars.
 * Idempotent: skips if credentials are missing or the admin already exists.
 */
export async function seedAdmin({
  email = env.adminEmail,
  password = env.adminPassword,
  name = 'Admin',
} = {}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !password) {
    return null;
  }

  const existing = await findUserByEmail(normalizedEmail);
  if (existing) {
    return existing;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  return createUser({
    name,
    email: normalizedEmail,
    passwordHash,
    role: 'admin',
  });
}
