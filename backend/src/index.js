// Application entry point.

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { config } from './utils/config.js';
import { pingDB } from './utils/db.js';
import { errorHandler } from './utils/errors.js';
import { redisEnabled } from './utils/redis.js';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import contentRoutes from './routes/content.js';
import publicLiveRoutes from './routes/publicLive.js';
import analyticsRoutes from './routes/analytics.js';

import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './docs/swagger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const app = express();
app.set('trust proxy', 1); // honest IPs for rate-limiting behind a proxy
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Static serving for locally-stored uploads.
app.use('/uploads', express.static(path.join(ROOT, config.upload.dir)));

// Health & docs
app.get('/health', (_req, res) =>
  res.json({
    ok: true,
    uptimeSec: Math.round(process.uptime()),
    redis: redisEnabled() ? 'enabled' : 'disabled',
    upload: config.upload.driver,
    time: new Date().toISOString(),
  })
);
app.get('/', (_req, res) =>
  res.json({
    name: 'Content Broadcasting API',
    docs: '/docs',
    health: '/health',
    public: '/content/live/:teacherId',
  })
);
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { explorer: true }));
app.get('/openapi.json', (_req, res) => res.json(swaggerSpec));

// Authenticated API surface
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/analytics', analyticsRoutes);

// Public student-facing surface
app.use('/content', publicLiveRoutes);

// 404 + error handler must come last
app.use((req, res) => res.status(404).json({ error: `Not found: ${req.method} ${req.originalUrl}` }));
app.use(errorHandler);

(async () => {
  await pingDB();
  app.listen(config.port, () => {
    console.log(`[backend] listening on :${config.port}`);
    console.log(`[backend] docs:    ${config.upload.publicBaseUrl}/docs`);
    console.log(`[backend] health:  ${config.upload.publicBaseUrl}/health`);
    console.log(`[backend] upload:  driver=${config.upload.driver}, max=${config.upload.maxSizeMb}MB`);
    console.log(`[backend] redis:   ${redisEnabled() ? 'enabled' : 'disabled'}`);
  });
})();
