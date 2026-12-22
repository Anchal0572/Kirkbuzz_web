import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { User } from '../models/User.js';

// In-memory store used only when Mongoose is not connected (e.g., unit/API tests).
const memoryUsersByEmail = new Map();
const memoryUsersById = new Map();

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

export function resetMemoryUsers() {
  memoryUsersByEmail.clear();
  memoryUsersById.clear();
}

export async function findUserByEmail(email) {
  const normalized = String(email).trim().toLowerCase();
  if (isDbConnected()) {
    return User.findOne({ email: normalized });
  }
  return memoryUsersByEmail.get(normalized) || null;
}

export async function findUserById(id) {
  if (isDbConnected()) {
    return User.findById(id);
  }
  return memoryUsersById.get(String(id)) || null;
}

export async function createUser({ name, email, passwordHash, role = 'fan' }) {
  const normalized = String(email).trim().toLowerCase();
  if (isDbConnected()) {
    return User.create({
      name: String(name).trim(),
      email: normalized,
      passwordHash,
      role,
    });
  }

  if (memoryUsersByEmail.has(normalized)) {
    const err = new Error('Duplicate email');
    err.code = 11000;
    throw err;
  }

  const user = {
    id: crypto.randomUUID(),
    name: String(name).trim(),
    email: normalized,
    passwordHash,
    role,
    createdAt: new Date(),
  };
  memoryUsersByEmail.set(normalized, user);
  memoryUsersById.set(user.id, user);
  return user;
}
