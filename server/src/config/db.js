import mongoose from 'mongoose';
import { env } from './env.js';

/**
 * Connects to MongoDB Atlas using Mongoose when MONGODB_URI is configured.
 */
export async function connectDB(uri = env.mongodbUri) {
  if (!uri) {
    throw new Error('MONGODB_URI is not set in environment variables');
  }

  await mongoose.connect(uri);
  return mongoose.connection;
}
