import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase, getDbMode } from './config/db.js';
import { authRouter } from './routes/auth.js';
import { projectsRouter } from './routes/projects.js';
import { promptsRouter } from './routes/prompts.js';
import { datasetsRouter } from './routes/datasets.js';
import { evaluatorsRouter } from './routes/evaluators.js';
import { runsRouter } from './routes/runs.js';
import { analyticsRouter } from './routes/analytics.js';
import { apiKeysRouter } from './routes/apiKeys.js';
import { ciRouter } from './routes/ci.js';
import { getProviderStatuses } from './providers/index.js';
import { setSocketServer } from './services/socketHub.js';
import { errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down.' } },
    }),
  );
  app.use(
    pinoHttp({
      logger,
      autoLogging: {
        ignore: (req) => req.url === '/api/v1/health',
      },
    }),
  );

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'promptlab-arena-api',
      version: '1.0.0',
      dbMode: getDbMode(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/providers', (_req, res) => {
    res.json({ providers: getProviderStatuses() });
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/projects', projectsRouter);
  app.use('/api/v1/projects/:projectId/prompts', promptsRouter);
  app.use('/api/v1/projects/:projectId/datasets', datasetsRouter);
  app.use('/api/v1/projects/:projectId/evaluators', evaluatorsRouter);
  app.use('/api/v1/projects/:projectId/runs', runsRouter);
  app.use('/api/v1/projects/:projectId/analytics', analyticsRouter);
  app.use('/api/v1/projects/:projectId/api-keys', apiKeysRouter);
  app.use('/api/v1/ci', ciRouter);
  app.use('/api/ci', ciRouter);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  app.use(errorHandler);
  return app;
}

async function bootstrap() {
  await connectDatabase();

  const app = createApp();
  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    },
  });
  setSocketServer(io);

  io.on('connection', (socket) => {
    logger.debug({ socketId: socket.id }, 'Socket.io client connected');
    socket.emit('system:event', {
      type: 'SOCKET::CONNECTED',
      message: 'Mission Control telemetry channel online',
      timestamp: new Date().toISOString(),
    });

    socket.on('disconnect', () => {
      logger.debug({ socketId: socket.id }, 'Socket.io client disconnected');
    });
  });

  server.listen(env.API_PORT, () => {
    logger.info(
      { port: env.API_PORT, dbMode: getDbMode(), corsOrigin: env.CORS_ORIGIN },
      'PROMPTLAB ARENA API online',
    );
  });

  const shutdown = async () => {
    logger.info('Shutting down PROMPTLAB ARENA API...');
    io.close();
    server.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  bootstrap().catch((err) => {
    logger.fatal({ err }, 'Fatal startup failure');
    process.exit(1);
  });
}
