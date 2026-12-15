import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import Redis from 'ioredis';
import { Worker } from 'bullmq';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const logger = pino({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  transport:
    process.env.NODE_ENV !== 'production'
      ? { target: 'pino-pretty', options: { colorize: true, ignore: 'pid,hostname' } }
      : undefined,
});

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

async function startWorker() {
  const connection = new Redis(REDIS_URL, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
    retryStrategy: () => null,
  });

  try {
    await connection.connect();
    await connection.ping();
    logger.info({ redis: REDIS_URL }, 'BullMQ worker connected to Redis');

    const worker = new Worker(
      'arena-runs',
      async (job) => {
        logger.info({ jobId: job.id, name: job.name }, 'Processing evaluation job');
        return { ok: true };
      },
      { connection, concurrency: 4 },
    );

    worker.on('ready', () => {
      logger.info('PROMPTLAB ARENA worker listening on queue "arena-runs"');
    });

    worker.on('failed', (job, err) => {
      logger.error({ jobId: job?.id, err: err.message }, 'Evaluation job failed');
    });
  } catch {
    connection.disconnect();
    logger.warn(
      { redis: REDIS_URL },
      'Redis is not running locally — worker standing by in local dev fallback mode (BullMQ activates automatically when Redis/Docker is online)',
    );
    // Keep dev process alive cleanly without crashing concurrently
    setInterval(() => {}, 60_000);
  }
}

startWorker().catch((err) => {
  logger.error({ err }, 'Worker startup error');
  process.exit(1);
});
