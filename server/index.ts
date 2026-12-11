import dotenv from 'dotenv';
dotenv.config({ path: '.env.local', override: false });
dotenv.config({ override: false });

// Fail-fast env validation — must run before any module that reads env at load.
import { loadEnv } from './config/env.js';
try {
  loadEnv();
} catch (err) {
  // eslint-disable-next-line no-console
  console.error((err as Error).message);
  process.exit(1);
}

import { createApp } from './app.js';
import { connectToMongoDB, getDb } from './db/mongodb.js';
import { ensureCoreIndexes } from './db/ensureIndexes.js';
import { initPluginWebSocket } from './routes/plugin.js';
import { initAdminChatWebSocket } from './routes/adminChat.js';
import { initRedis } from './lib/redis.js';
import { logger } from './lib/logger.js';

const app = createApp();
const BASE_PORT = Number(process.env.PORT) || 3001;

logger.info(
  { prefix: process.env.VERCEL ? '' : '/api' },
  'mcp.server.registered: POST /mcp (Streamable HTTP, stateless) + GET /mcp/sse (legacy)'
);

const validateStripeConfig = () => {
  const checks: Array<[string, string | undefined, string]> = [
    ['STRIPE_SECRET_KEY', process.env.STRIPE_SECRET_KEY, 'Stripe payments will not work'],
    [
      'STRIPE_PRICE_ID_USD',
      process.env.STRIPE_PRICE_ID_USD || process.env.STRIPE_PRICE_ID,
      'Subscription checkout will not work',
    ],
    ['STRIPE_PRICE_ID_BRL', process.env.STRIPE_PRICE_ID_BRL, 'BRL pricing will not be available'],
    [
      'STRIPE_WEBHOOK_SECRET',
      process.env.STRIPE_WEBHOOK_SECRET,
      'Webhook events will not be processed',
    ],
  ];
  for (const [name, value, warning] of checks) {
    if (!value) console.warn(`⚠️  ${name} is not configured. ${warning}.`);
    else console.log(`✅ ${name} configured`);
  }
};

const testMongoConnection = async () => {
  try {
    await connectToMongoDB();
    console.log('✅ MongoDB connection established');
    return true;
  } catch (error) {
    console.error('❌ MongoDB connection failed:', error);
    return false;
  }
};

const testPrismaConnection = async () => {
  try {
    const { prisma } = await import('./db/prisma.js');
    await prisma.$connect();
    console.log('✅ Prisma connected to MongoDB');
    return true;
  } catch (error) {
    console.error('❌ Prisma connection failed:', error);
    return false;
  }
};

// Serverless handler for Vercel
const handler = async (req: any, res: any) => {
  app(req, res);
};

// Local dev: bind to port + bootstrap WebSocket
if (!process.env.VERCEL) {
  (async () => {
    validateStripeConfig();

    const mongoConnected = await testMongoConnection();
    if (!mongoConnected) {
      console.warn('⚠️  MongoDB connection failed, but server will start anyway');
      console.warn('⚠️  Make sure MONGODB_URI is set in your .env file');
    } else {
      // Ensure hot-path indexes once at startup (idempotent, non-blocking).
      ensureCoreIndexes(getDb()).catch(() => {});
      // Apps da casa com "Entrar com Visant" (idempotente, não apaga nada).
      import('./lib/oauth-first-party.js').then((m) => m.seedFirstPartyClients()).catch(() => {});
    }

    testPrismaConnection().catch(() => {
      console.warn('⚠️  Prisma connection test failed, but server will start anyway');
    });

    const redisConnected = await initRedis();
    if (!redisConnected) {
      if (process.env.NODE_ENV === 'production') {
        console.warn('⚠️  Redis connection failed, continuing without cache');
      }
    }

    const tryListen = (
      port: number
    ): Promise<{ server: ReturnType<typeof app.listen>; port: number }> =>
      new Promise((resolve, reject) => {
        const s = app.listen(port, '0.0.0.0', () => resolve({ server: s, port }));
        s.once('error', (err: any) => {
          if (err.code === 'EADDRINUSE') {
            s.close();
            resolve(tryListen(port + 1));
          } else {
            reject(err);
          }
        });
      });

    const { server, port: PORT } = await tryListen(BASE_PORT);

    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📝 Make sure MONGODB_URI is configured in your .env file`);

    server.timeout = 600000;
    server.keepAliveTimeout = 650000;
    server.headersTimeout = 660000;

    initPluginWebSocket(server);
    initAdminChatWebSocket(server);

    // Self-scheduled safety net for missed payment webhooks — no external
    // cron required. Disabled in dev unless explicitly enabled.
    if (
      process.env.NODE_ENV === 'production' ||
      process.env.ENABLE_PAYMENT_RECONCILIATION === 'true'
    ) {
      const { startPaymentReconciliationScheduler } =
        await import('./services/paymentReconciliation.js');
      startPaymentReconciliationScheduler();
    }
  })();
}

export default handler;
