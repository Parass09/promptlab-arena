import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';
import { seedDemoWorkspace } from '../services/seedData.js';

let memoryServer: { stop: () => Promise<boolean> } | null = null;
let dbMode: 'mongodb' | 'in-memory' = 'mongodb';

export function getDbMode() {
  return dbMode;
}

export async function connectDatabase(options: { skipSeed?: boolean } = {}): Promise<void> {
  mongoose.set('strictQuery', true);

  try {
    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 2500,
    });
    dbMode = 'mongodb';
    logger.info({ uri: env.MONGODB_URI }, 'Connected to MongoDB');
  } catch (err) {
    if (env.NODE_ENV !== 'production' && env.ALLOW_INMEMORY_MONGO) {
      logger.warn(
        'Local MongoDB not reachable — starting embedded mongodb-memory-server for local dev',
      );
      const { MongoMemoryServer } = await import('mongodb-memory-server');
      const mongod = await MongoMemoryServer.create({
        instance: { dbName: 'promptlab_arena' },
      });
      memoryServer = mongod;
      const uri = mongod.getUri();
      await mongoose.connect(uri);
      dbMode = 'in-memory';
      logger.info({ uri }, 'Connected to embedded MongoDB (local dev fallback)');
    } else {
      logger.error({ err }, 'Failed to connect to MongoDB');
      throw err;
    }
  }

  if (!options.skipSeed) {
    await seedDemoWorkspace();
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
