import { renewCreditsIfNeeded } from '../middleware/subscription.js';
import express from 'express';
import Stripe from 'stripe';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { verifyBotId } from '../middleware/botid.js';
import { getDb, connectToMongoDB } from '../db/mongodb.js';
import { ObjectId } from 'mongodb';
import {
  getCreditsByAmount,
  getCreditPackage,
  getCreditPackagePrice,
} from '../../src/utils/creditPackages.js';
import { abacatepayService } from '../services/abacatepayService.js';
import { prisma } from '../db/prisma.js';
import { rateLimit } from 'express-rate-limit';
import { validateSafeId } from '../utils/securityValidation.js';
import { FRONTEND_BASE_URL, CLUB_BASE_URL } from '../lib/mcp-constants.js';
import { FREE_GENERATIONS_LIMIT, FREE_MONTHLY_CREDITS } from '../lib/credits.js';
import { claimPaymentEvent, releasePaymentEvent } from '../lib/paymentIdempotency.js';
import {
  getStripePlanInfo as planInfoFromStripe,
  findOrCreateSubscriber,
  type StripePlanInfo,
} from '../services/subscriptionCheckoutService.js';
import { enforceBrandQuotaOnDowngrade, getBrandQuota, getSeatOverview } from '../lib/brandQuota.js';

// API rate limiter - general authenticated endpoints
// Using express-rate-limit for CodeQL recognition
const apiRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_API_WINDOW_MS || '60000', 10),
  max: parseInt(process.env.RATE_LIMIT_MAX_API || '60', 10),
  message: { error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Payment endpoints rate limiter - strict limits for financial operations
// Using express-rate-limit for CodeQL recognition
const paymentRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_PAYMENT_WINDOW_MS || '60000', 10),
  max: parseInt(process.env.RATE_LIMIT_MAX_PAYMENT || '10', 10),
  message: { error: 'Too many payment requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Webhook rate limiter - for incoming webhooks
// Using express-rate-limit for CodeQL recognition
const webhookRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WEBHOOK_WINDOW_MS || '60000', 10),
  max: parseInt(process.env.RATE_LIMIT_MAX_WEBHOOK || '100', 10),
  message: { error: 'Too many webhook requests.' },
  standardHeaders: true,
  legacyHeaders: false,
});
import { isValidObjectId } from '../utils/validation.js';
import { grantBoxyDownloads, revokeBoxyDownloads } from '../lib/partner-boxy.js';

const router = express.Router();

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_PRICE_ID_USD = process.env.STRIPE_PRICE_ID_USD || process.env.STRIPE_PRICE_ID || '';
const STRIPE_PRICE_ID_BRL = process.env.STRIPE_PRICE_ID_BRL || '';
const FRONTEND_URL = FRONTEND_BASE_URL;

// Helper function to get the first valid frontend URL from environment variable
// Handles cases where FRONTEND_URL contains multiple comma-separated URLs
const getFrontendUrl = (): string => {
  const rawUrl = FRONTEND_URL || 'http://localhost:3000';

  // Split by comma if multiple URLs are provided
  const urls = rawUrl
    .split(',')
    .map((url) => url.trim())
    .filter((url) => url.length > 0);

  // Get the first URL
  const firstUrl = urls[0] || 'http://localhost:3000';

  // Validate URL format
  try {
    const url = new URL(firstUrl);
    // Remove trailing slashes
    return url.toString().replace(/\/+$/, '');
  } catch (error) {
    // If invalid, log warning and return default
    console.warn('⚠️ Invalid FRONTEND_URL format, using default:', firstUrl);
    return 'http://localhost:3000';
  }
};

if (!STRIPE_SECRET_KEY) {
  console.error('❌ STRIPE_SECRET_KEY is not configured. Stripe functionality will not work.');
}

if (!STRIPE_PRICE_ID_USD) {
  console.error('❌ STRIPE_PRICE_ID_USD is not configured. Subscription checkout will not work.');
}

// Helper function to get price ID based on currency
const getPriceId = (currency?: string): string => {
  if (currency === 'BRL' && STRIPE_PRICE_ID_BRL) {
    return STRIPE_PRICE_ID_BRL;
  }
  return STRIPE_PRICE_ID_USD; // Default to USD
};

const stripe = STRIPE_SECRET_KEY
  ? new Stripe(STRIPE_SECRET_KEY, {
      apiVersion: '2025-10-29.clover',
      // Fetch-based client (vs node:http): identical in production on
      // Node 18+, and interceptable by MSW in tests.
      httpClient: Stripe.createFetchHttpClient(),
    })
  : null;

/**
 * Reembolso total / chargeback de PRODUTO AVULSO → tira o entitlement.
 *
 * Charge → payment_intent → checkout session (metadata.kind='product' + sku).
 * Assinatura NÃO é tratada aqui: customer.subscription.* já cuida dela. O
 * Fundador one-time (metadata.club) também fica de fora, de propósito: é tier,
 * não entitlement, e pede decisão do dono antes de rebaixar alguém.
 *
 * Erro de rede/Stripe sobe pro handler → 500 → o Stripe reenvia. A revogação é
 * idempotente (revokeProductGrant), então o reenvio é seguro.
 */
const revokeProductForPayment = async (
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
  reason: 'refund' | 'dispute',
  eventId: string
): Promise<void> => {
  const paymentIntentId = typeof paymentIntent === 'string' ? paymentIntent : paymentIntent?.id;
  if (!paymentIntentId || !stripe) {
    console.warn('⚠️ Revoke skipped: no payment_intent on event', { reason, eventId });
    return;
  }

  const sessions = await stripe.checkout.sessions.list({
    payment_intent: paymentIntentId,
    limit: 1,
  });
  const session = sessions.data[0];
  if (!session) {
    console.log('ℹ️ Revoke skipped: no checkout session for payment', { reason, paymentIntentId });
    return;
  }
  if (
    session.mode !== 'payment' ||
    session.metadata?.kind !== 'product' ||
    !session.metadata?.sku
  ) {
    console.log('ℹ️ Revoke skipped: not a product purchase', {
      reason,
      sessionId: session.id,
      mode: session.mode,
    });
    return;
  }

  const { revokeProductGrant } = await import('../services/productGrantService.js');
  const result = await revokeProductGrant({ sessionId: session.id });

  // Sem e-mail no log (mesma regra do /auth/session-from-checkout).
  console.warn('🚫 Product entitlement revoked by ' + reason + ':', {
    sku: result.sku || session.metadata.sku,
    userId: result.userId,
    sessionId: session.id,
    revokedNow: result.revoked,
    alreadyRevoked: result.already,
    eventId,
  });
};

/**
 * Reembolso total / chargeback de PACOTE DE CRÉDITOS → retira os créditos ainda não usados.
 * Decisão do dono (2026-12): tira até o que foi comprado, sem deixar saldo negativo; o que
 * já foi gasto fica. Assinatura não entra aqui (o cancelamento já volta o usuário pro free).
 * Idempotente por payment_intent: o Stripe pode mandar refund e dispute do mesmo pagamento.
 */
export const clawbackCreditsForPayment = async (
  db: ReturnType<typeof getDb>,
  paymentIntent: string | Stripe.PaymentIntent | null | undefined,
  reason: 'refund' | 'dispute',
  eventId: string
): Promise<void> => {
  const paymentIntentId = typeof paymentIntent === 'string' ? paymentIntent : paymentIntent?.id;
  if (!paymentIntentId) return;

  const tx = await db
    .collection('transactions')
    .findOne({ stripePaymentIntentId: paymentIntentId, type: 'purchase' });
  const credits = Number(tx?.credits) || 0;
  if (!tx || credits <= 0) return; // não é pacote de crédito

  const claimed = await claimPaymentEvent(db, 'stripe', `clawback:${paymentIntentId}`);
  if (!claimed) return;

  try {
    const before = await db.collection('users').findOneAndUpdate(
      { _id: tx.userId },
      [
        {
          $set: {
            totalCreditsEarned: {
              $max: [0, { $subtract: [{ $ifNull: ['$totalCreditsEarned', 0] }, credits] }],
            },
          },
        },
      ],
      { returnDocument: 'before' }
    );
    const had = Number(before?.totalCreditsEarned) || 0;
    const removed = Math.min(had, credits);
    await db.collection('transactions').updateOne(
      { _id: tx._id },
      {
        $set: {
          status: reason === 'refund' ? 'refunded' : 'disputed',
          creditsClawedBack: removed,
          updatedAt: new Date(),
        },
      }
    );
    console.warn(`🚫 Credits clawed back by ${reason}:`, {
      userId: tx.userId,
      purchased: credits,
      removed,
      alreadySpent: credits - removed,
      eventId,
    });
  } catch (err) {
    await releasePaymentEvent(db, 'stripe', `clawback:${paymentIntentId}`);
    throw err;
  }
};

const recordTransaction = async (
  db: ReturnType<typeof getDb>,
  transaction: {
    userId: ObjectId;
    type: 'purchase' | 'subscription';
    status?: string | null;
    credits?: number;
    amount?: number | null;
    currency?: string | null;
    description?: string | null;
    stripeSessionId?: string | null;
    stripePaymentIntentId?: string | null;
    stripeCustomerId?: string | null;
  }
) => {
  try {
    const now = new Date();
    const query: any = { userId: transaction.userId };
    if (transaction.stripeSessionId) {
      query.stripeSessionId = transaction.stripeSessionId;
    } else if (transaction.stripePaymentIntentId) {
      query.stripePaymentIntentId = transaction.stripePaymentIntentId;
    } else {
      query.createdAt = { $gte: new Date(now.getTime() - 1000) };
    }

    const payload = {
      userId: transaction.userId,
      type: transaction.type,
      status: transaction.status || 'pending',
      credits: transaction.credits,
      amount: transaction.amount ?? 0,
      currency: (transaction.currency || 'USD').toUpperCase(),
      description: transaction.description,
      stripeSessionId: transaction.stripeSessionId,
      stripePaymentIntentId: transaction.stripePaymentIntentId,
      stripeCustomerId: transaction.stripeCustomerId,
      updatedAt: now,
    };

    await db.collection('transactions').updateOne(
      query,
      {
        $set: payload,
        $setOnInsert: { createdAt: now },
      },
      { upsert: true }
    );
  } catch (transactionError: any) {
    console.error('❌ Failed to record transaction:', transactionError.message);
  }
};

const mapTransactionDocument = (transaction: any) => {
  const createdAt =
    transaction.createdAt instanceof Date
      ? transaction.createdAt
      : transaction.createdAt
        ? new Date(transaction.createdAt)
        : new Date();

  return {
    id: transaction._id?.toString() ?? `${transaction.userId}-${createdAt.getTime()}`,
    type: transaction.type || 'purchase',
    credits: transaction.credits ?? null,
    amount: transaction.amount ?? 0,
    currency: (transaction.currency || 'USD').toUpperCase(),
    status: transaction.status || 'pending',
    description: transaction.description || '',
    createdAt: createdAt.toISOString(),
    stripeSessionId: transaction.stripeSessionId || null,
    stripePaymentIntentId: transaction.stripePaymentIntentId || null,
  };
};

const formatStripeSessionTransaction = (
  session: Stripe.Checkout.Session,
  type: 'purchase' | 'subscription',
  credits?: number
) => {
  const createdAt =
    typeof session.created === 'number' ? new Date(session.created * 1000) : new Date();

  const paymentIntentId =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.payment_intent?.id;

  return {
    id: `${session.id}-${type}`,
    type,
    credits: typeof credits === 'number' ? credits : null,
    amount: session.amount_total ?? 0,
    currency: (session.currency || 'USD').toUpperCase(),
    status: session.payment_status || 'pending',
    description: type === 'subscription' ? 'Subscription checkout' : 'Credit purchase',
    createdAt: createdAt.toISOString(),
    stripeSessionId: session.id,
    stripePaymentIntentId: paymentIntentId || null,
  };
};

const formatStripeSubscriptionTransaction = (subscription: Stripe.Subscription) => {
  const primaryItem = subscription.items.data[0];
  const price = primaryItem?.price;
  const amount = price?.unit_amount ?? 0;
  const currency = price?.currency ?? 'USD';
  const creditsMeta = price?.metadata?.monthlyCredits;
  const credits = creditsMeta ? parseInt(creditsMeta, 10) : undefined;
  const periodStart = (subscription as any).current_period_start as number | undefined;
  const createdAt = periodStart ? new Date(periodStart * 1000) : new Date();

  return {
    id: `subscription-${subscription.id}-${periodStart || 'unknown'}`,
    type: 'subscription',
    credits: typeof credits === 'number' ? credits : null,
    amount,
    currency: currency.toUpperCase(),
    status: subscription.status,
    description: price?.nickname || 'Subscription renewal',
    createdAt: createdAt.toISOString(),
    stripeSessionId: null,
    stripePaymentIntentId: null,
  };
};

const fetchStripeTransactionsForCustomer = async (customerId: string) => {
  if (!stripe) {
    return [];
  }

  const transactions: any[] = [];

  const sessions = await stripe.checkout.sessions.list({
    customer: customerId,
    limit: 100,
  });

  for (const session of sessions.data) {
    if (session.mode === 'payment') {
      const metadataCredits = session.metadata?.credits
        ? parseInt(session.metadata.credits, 10)
        : undefined;
      const normalizedCurrency = session.currency ? session.currency.toUpperCase() : undefined;
      const amountReference = session.amount_subtotal ?? session.amount_total ?? 0;
      const creditsByAmount =
        amountReference > 0 ? getCreditsByAmount(amountReference, normalizedCurrency) : 0;

      const credits =
        metadataCredits && metadataCredits > 0
          ? metadataCredits
          : creditsByAmount > 0
            ? creditsByAmount
            : undefined;

      transactions.push(formatStripeSessionTransaction(session, 'purchase', credits));
    } else if (session.mode === 'subscription') {
      transactions.push(formatStripeSessionTransaction(session, 'subscription'));
    }
  }

  if (transactions.length < 20) {
    const subscriptionList = await stripe.subscriptions.list({
      customer: customerId,
      status: 'all',
      limit: 50,
    });

    subscriptionList.data.forEach((subscription) => {
      transactions.push(formatStripeSubscriptionTransaction(subscription));
    });
  }

  transactions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return transactions.slice(0, 100);
};

// Helper function to get subscription tier and monthly credits from Stripe metadata.
// A regra mora em services/subscriptionCheckoutService.ts desde 14/09/2026, pra
// o /auth/session-from-checkout ler o mesmo tier que este webhook grava.
const getStripePlanInfo = (subscriptionId: string): Promise<StripePlanInfo | null> =>
  planInfoFromStripe(stripe, subscriptionId);

// Helper function to calculate next reset date based on subscription period
const calculateCreditsResetDate = (subscription: Stripe.Subscription): Date => {
  // current_period_end exists on Stripe.Subscription but TypeScript may not recognize it
  const periodEnd = (subscription as any).current_period_end as number;
  if (!periodEnd) {
    throw new Error('Subscription current_period_end is missing');
  }
  return new Date(periodEnd * 1000);
};

// Create checkout session for subscription
router.post(
  '/create-checkout-session',
  paymentRateLimiter,
  verifyBotId,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      if (!stripe) {
        console.error('❌ Stripe is not configured');
        return res.status(500).json({
          error:
            'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment variables.',
        });
      }

      const { currency, locale } = req.body || {};
      const priceId = getPriceId(currency);

      console.log('🔍 Checkout session request:', { currency, locale, priceId });

      if (!priceId) {
        console.error('❌ Price ID not configured');
        return res.status(500).json({
          error:
            'Stripe price ID not configured. Please set STRIPE_PRICE_ID_USD or STRIPE_PRICE_ID_BRL in your environment variables.',
        });
      }

      // Verify price exists in Stripe
      try {
        await stripe.prices.retrieve(priceId);
      } catch (priceError: any) {
        console.error('❌ Invalid price ID:', priceError.message);
        return res.status(400).json({
          error: `Invalid price ID: ${priceError.message}. Please check your STRIPE_PRICE_ID configuration.`,
        });
      }

      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      // Get or create Stripe customer
      let user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        console.error('❌ User not found:', userId);
        return res.status(404).json({ error: 'User not found' });
      }

      let customerId = user.stripeCustomerId;

      if (!customerId) {
        console.log('📝 Creating new Stripe customer for user:', user.email);
        const customer = await stripe.customers.create({
          email: user.email,
          metadata: {
            userId: userId,
          },
        });
        customerId = customer.id;

        await db
          .collection('users')
          .updateOne({ _id: new ObjectId(userId) }, { $set: { stripeCustomerId: customerId } });
        console.log('✅ Created Stripe customer:', customerId);
      }

      // Get normalized frontend URL (handles comma-separated URLs)
      const normalizedFrontendUrl = getFrontendUrl();

      console.log('🔗 Creating checkout session:', {
        customerId,
        priceId,
        successUrl: `${normalizedFrontendUrl}?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${normalizedFrontendUrl}?canceled=true`,
      });

      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        payment_method_types: ['card'],
        mode: 'subscription',
        line_items: [
          {
            price: priceId,
            quantity: 1,
          },
        ],
        locale: locale || 'auto',
        allow_promotion_codes: true, // Enable promotion codes/coupons
        success_url: `${normalizedFrontendUrl}?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${normalizedFrontendUrl}?canceled=true`,
      });

      console.log('✅ Checkout session created:', session.id);

      res.json({ sessionId: session.id, url: session.url });
    } catch (error: any) {
      console.error('❌ Checkout session error:', error);
      // Log more details in development
      if (process.env.NODE_ENV === 'development') {
        console.error('Error details:', {
          message: error.message,
          type: error.type,
          code: error.code,
          statusCode: error.statusCode,
        });
      }
      next(error);
    }
  }
);

// Create customer portal session
router.post(
  '/create-portal-session',
  paymentRateLimiter,
  verifyBotId,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      if (!stripe) {
        return res.status(500).json({
          error:
            'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment variables.',
        });
      }

      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user || !user.stripeCustomerId) {
        return res.status(400).json({ error: 'No subscription found' });
      }

      const session = await stripe.billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: getFrontendUrl(),
      });

      res.json({ url: session.url });
    } catch (error) {
      next(error);
    }
  }
);

// Get subscription status
router.get(
  '/subscription-status',
  apiRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }
      // A tela de saldo aplica a mesma renovação da geração: sem isso mostrava a data vencida
      // e o uso do mês passado até a próxima geração.
      Object.assign(user, (await renewCreditsIfNeeded(user, db)) ?? {});

      const freeGenerationsUsed = user.freeGenerationsUsed || 0;
      const subscriptionStatus = user.subscriptionStatus || 'free';
      const subscriptionTier = user.subscriptionTier || 'free';
      const hasActiveSubscription = subscriptionStatus === 'active';
      const monthlyCredits = user.monthlyCredits || 20;
      const creditsUsed = user.creditsUsed || 0;
      const creditsRemaining = Math.max(0, monthlyCredits - creditsUsed);
      const creditsResetDate = user.creditsResetDate || null;
      const totalCreditsEarned = user.totalCreditsEarned ?? 0;
      const totalCredits = (totalCreditsEarned ?? 0) + creditsRemaining;

      // Fetch plan metadata if user has active subscription
      let planMetadata = null;
      let planName = null;

      if (hasActiveSubscription && subscriptionTier !== 'free') {
        // Try to find the product by tier in metadata or by matching productId pattern
        // Find active products of type subscription_plan
        const products = await prisma.product.findMany({
          where: {
            type: 'subscription_plan',
            isActive: true,
          },
        });

        // Match manually to avoid JSON filtering issues on MongoDB
        const product = products.find(
          (p) =>
            (p.metadata as any)?.tier === subscriptionTier || p.productId.includes(subscriptionTier)
        );

        if (product) {
          planMetadata = product.metadata;
          planName = product.name;
        }
      }

      // Brand billing + seats (plan task 2.9 / Fase 4 task 4.5): both are
      // independent quota lookups (advisory — must never break
      // subscription-status), so run them concurrently instead of serially.
      // getBrandQuota/getSeatOverview also share brandQuota.ts's in-memory
      // Product cache (60s TTL), so this doesn't re-hit Mongo for products.
      const [brandQuotaResult, seatQuotaResult] = await Promise.allSettled([
        getBrandQuota(user),
        getSeatOverview(user),
      ]);
      const brandQuota: {
        used: number;
        max: number | null;
        tier: string;
        graceUntil?: string | null;
        atRisk?: { id: string; name: string }[];
      } | null = brandQuotaResult.status === 'fulfilled' ? brandQuotaResult.value : null;
      const seatQuota: { totalEditors: number; maxPerBrand: number | null; tier: string } | null =
        seatQuotaResult.status === 'fulfilled' ? seatQuotaResult.value : null;

      res.json({
        subscriptionStatus,
        subscriptionTier,
        hasActiveSubscription,
        freeGenerationsUsed,
        freeGenerationsRemaining: Math.max(0, FREE_GENERATIONS_LIMIT - freeGenerationsUsed),
        monthlyCredits,
        creditsUsed,
        creditsRemaining,
        creditsResetDate,
        totalCreditsEarned,
        totalCredits,
        canGenerate: hasActiveSubscription
          ? totalCredits > 0
          : freeGenerationsUsed < FREE_GENERATIONS_LIMIT && totalCredits > 0,
        planMetadata,
        planName,
        brandQuota,
        seatQuota,
        /**
         * O customer do Stripe, pra quem consome esta rota poder abrir o portal
         * de cobrança AUTENTICADO.
         *
         * Sem ele, o Visant Club não tinha como criar a sessão do portal no
         * servidor e caía num link público onde o membro — que já está logado —
         * digita o e-mail de novo e espera um magic link. O código do Club que
         * usa este campo já existe e está escrito esperando exatamente por ele
         * (`app/api/billing-portal/route.ts`, e o tipo em `lib/visantlabs.ts`
         * já o declara opcional): o recurso estava pronto dos dois lados e
         * invisível por um campo que não era devolvido.
         *
         * O valor já vinha sendo GRAVADO em toda compra pelo Stripe
         * (`productGrantService`, na criação da conta e com backfill quando ela
         * já existia sem ele). Só não saía daqui.
         *
         * `?? null` e não `undefined`: quem lê precisa distinguir "esta conta
         * não tem customer" de "esta versão da API não fala sobre customer".
         * Omitir o campo faz as duas coisas parecerem a mesma.
         *
         * Sobre expor `cus_...` ao dono da conta: ele é um identificador, não
         * uma credencial — sozinho não abre nada, porque criar sessão de portal
         * exige a chave secreta, que não sai daqui. Quem chama esta rota já
         * está autenticado e só enxerga o próprio registro.
         */
        stripeCustomerId: user.stripeCustomerId ?? null,
        /* De onde vem a cobrança do Club (18/11/2026). Quem assinou pela Hubla
         * não tem customer no Stripe, e o Club mandava essa pessoa pro portal
         * do Stripe, que não conhece o e-mail dela. `null` = Stripe ou manual. */
        clubSource: (user as { clubSource?: string }).clubSource ?? null,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get the headline subscription plan. Resilient by design: prefers a live Stripe
// price when correctly configured, otherwise falls back to the admin-managed DB
// product (the real source of truth via /admin/products), then to sane defaults.
// Always returns 200 so the pricing page and the `payments-plans` tool never break.
router.get('/plans', apiRateLimiter, async (req, res) => {
  const { currency } = req.query;
  const currencyCode = String(currency || '').toUpperCase() === 'BRL' ? 'BRL' : 'USD';

  const defaults = () => ({
    priceId: '',
    tier: 'premium',
    monthlyCredits: 100,
    amount: currencyCode === 'BRL' ? 19.9 : 9,
    currency: currencyCode,
    interval: 'month',
    productName: 'Premium',
    description: '',
  });

  // Admin-managed DB product (source of truth used by SubscriptionPlansGrid).
  const fromDbProduct = async () => {
    try {
      const product = await prisma.product.findFirst({
        where: { isActive: true, type: 'subscription_plan' },
        orderBy: { displayOrder: 'asc' },
      });
      if (!product) return null;
      const meta = (product.metadata as Record<string, any>) || {};
      const amount = currencyCode === 'BRL' ? (product.priceBRL ?? 0) : (product.priceUSD ?? 0);
      return {
        priceId: '',
        tier: meta.tier || 'premium',
        monthlyCredits:
          product.credits || (meta.monthlyCredits ? parseInt(meta.monthlyCredits, 10) : 100),
        amount,
        currency: currencyCode,
        interval: meta.interval || 'month',
        productName: product.name || 'Premium',
        description: product.description || '',
      };
    } catch (e: any) {
      console.warn('⚠️ DB plan fallback failed:', e.message);
      return null;
    }
  };

  try {
    const priceId = getPriceId(currency as string);

    // Preferred path: live Stripe price (only when stripe + a valid price are configured).
    if (stripe && priceId) {
      try {
        const price = await stripe.prices.retrieve(priceId);
        const productId = typeof price.product === 'string' ? price.product : price.product?.id;
        const product = productId ? await stripe.products.retrieve(productId) : null;
        const metadata = product?.metadata || {};
        // Same reconciled fallback ladder as getStripePlanInfo above.
        const tier = metadata.tier || 'premium';
        const monthlyCredits = metadata.monthlyCredits
          ? parseInt(metadata.monthlyCredits, 10)
          : tier === 'premium'
            ? 100
            : tier === 'pro'
              ? 500
              : tier === 'agency'
                ? 1000
                : tier === 'starter'
                  ? 50
                  : tier === 'vision'
                    ? 1000
                    : 3;
        return res.json({
          priceId,
          tier,
          monthlyCredits,
          amount: price.unit_amount ? price.unit_amount / 100 : 0,
          currency: price.currency.toUpperCase(),
          interval: price.recurring?.interval || 'month',
          productName: product?.name || 'Premium',
          description: product?.description || '',
        });
      } catch (priceError: any) {
        console.warn(
          '⚠️ Stripe price unavailable, falling back to DB products:',
          priceError.message
        );
      }
    }

    // Fallback: admin-managed DB product, then defaults.
    const dbPlan = await fromDbProduct();
    return res.json(dbPlan || defaults());
  } catch (error: any) {
    console.error('❌ Error fetching plans, returning defaults:', error.message);
    return res.json(defaults());
  }
});

// Get all active products (credit packages and subscription plans) from database
router.get('/products', apiRateLimiter, async (_req, res, next) => {
  try {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { displayOrder: 'asc' },
    });
    res.json(products);
  } catch (error) {
    console.error('❌ Error fetching public products:', error);
    next(error);
  }
});

// Get usage info
// POST /claim-club — "reivindicar acesso": comprou o Fundador antes de ter conta,
// então o webhook não achou o user. Aqui o membro logado busca no Stripe uma compra
// de fundador (metadata.club) com o email dele e aplica o grant vitalício.
router.post('/claim-club', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;
    const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const clubTiers = ['club', 'fundador', 'visantista'];
    if (
      user.subscriptionStatus === 'active' &&
      clubTiers.includes((user.subscriptionTier || '').toLowerCase())
    ) {
      return res.json({ granted: true, already: true, tier: user.subscriptionTier });
    }
    if (!stripe) return res.status(500).json({ error: 'Stripe not configured' });

    const email = (user.email || '').toLowerCase();
    if (!email) return res.json({ granted: false, reason: 'no-email' });

    // O claim casa a compra SÓ pelo e-mail, então o e-mail tem que ser provado:
    // sem isso, quem soubesse o e-mail de um comprador criava conta com ele
    // (signup não verifica) e levava o Fundador vitalício. Login Google conta
    // como prova (o Google entrega o e-mail da conta autenticada).
    if (user.emailVerified !== true && !user.googleId) {
      return res.json({ granted: false, reason: 'verify-email' });
    }

    // Procura uma sessão paga de fundador com esse email
    let found: Stripe.Checkout.Session | null = null;
    let starting_after: string | undefined;
    for (let p = 0; p < 10; p++) {
      const list = await stripe.checkout.sessions.list({
        limit: 100,
        status: 'complete',
        ...(starting_after ? { starting_after } : {}),
      });
      for (const s of list.data) {
        const sEmail = (s.customer_email || s.customer_details?.email || '').toLowerCase();
        if (s.payment_status === 'paid' && s.metadata?.club && sEmail && sEmail === email) {
          found = s;
          break;
        }
      }
      if (found || !list.has_more) break;
      starting_after = list.data[list.data.length - 1].id;
    }

    if (!found) return res.json({ granted: false, reason: 'no-purchase' });

    const grantTier = (found.metadata?.tier as string) || 'club';
    // Valida que a sessão é de fato uma compra de fundador paga (não só um
    // e-mail que bateu): tier precisa ser de club e o valor precisa ser > 0.
    if (!clubTiers.includes(grantTier.toLowerCase())) {
      return res.json({ granted: false, reason: 'invalid-tier' });
    }
    if (!found.amount_total || found.amount_total <= 0) {
      return res.json({ granted: false, reason: 'not-paid' });
    }

    // Idempotência: carimba ESTA sessão do Stripe como reivindicada antes de
    // aplicar o grant — espelha o webhook. Sem isso, qualquer mudança futura de
    // tier (downgrade, ajuste de admin, race entre abas) reabriria a mesma
    // compra velha pra re-zerar `creditsUsed` = refil de créditos infinito.
    const claimed = await claimPaymentEvent(db, 'stripe', found.id);
    if (!claimed) {
      return res.json({ granted: false, reason: 'already-claimed' });
    }

    const isLifetime = found.metadata?.lifetime === 'true';
    const grantCredits = parseInt(found.metadata?.monthlyCredits || '1000', 10);
    const resetDate = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
    const farFuture = new Date('2100-01-01T00:00:00Z');
    const custId = typeof found.customer === 'string' ? found.customer : undefined;

    try {
      await db.collection('users').updateOne(
        { _id: user._id },
        {
          $set: {
            subscriptionStatus: 'active',
            subscriptionTier: grantTier,
            subscriptionEndDate: isLifetime ? farFuture : resetDate,
            monthlyCredits: grantCredits,
            creditsUsed: 0,
            creditsResetDate: resetDate,
            ...(custId ? { stripeCustomerId: custId } : {}),
            'metadata.clubFounder': isLifetime,
          },
        }
      );
    } catch (grantError) {
      // Grant falhou: libera o carimbo pra permitir nova tentativa.
      await releasePaymentEvent(db, 'stripe', found.id);
      throw grantError;
    }
    return res.json({ granted: true, tier: grantTier, lifetime: isLifetime });
  } catch (e) {
    next(e);
  }
});

router.get('/usage', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;

    const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    Object.assign(user, (await renewCreditsIfNeeded(user, db)) ?? {});
    const freeGenerationsUsed = user.freeGenerationsUsed || 0;
    const hasActiveSubscription = user.subscriptionStatus === 'active';
    const monthlyCredits = user.monthlyCredits || 20;
    const creditsUsed = user.creditsUsed || 0;
    const creditsRemaining = Math.max(0, monthlyCredits - creditsUsed);
    const creditsResetDate = user.creditsResetDate || null;
    const totalCreditsEarned = user.totalCreditsEarned ?? 0;
    const totalCredits = (totalCreditsEarned ?? 0) + creditsRemaining;

    res.json({
      freeGenerationsUsed,
      freeGenerationsRemaining: Math.max(0, FREE_GENERATIONS_LIMIT - freeGenerationsUsed),
      hasActiveSubscription,
      monthlyCredits,
      creditsUsed,
      creditsRemaining,
      creditsResetDate,
      totalCreditsEarned,
      totalCredits,
      canGenerate: hasActiveSubscription
        ? totalCredits > 0
        : freeGenerationsUsed < FREE_GENERATIONS_LIMIT && totalCredits > 0,
    });
  } catch (error) {
    next(error);
  }
});

// Get transactions history
router.get('/transactions', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ error: 'User ID not found in request' });
    }

    await connectToMongoDB();
    const db = getDb();
    const userObjectId = new ObjectId(userId);

    const storedTransactions = await db
      .collection('transactions')
      .find({ userId: userObjectId })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray();

    if (storedTransactions.length > 0) {
      return res.json(storedTransactions.map(mapTransactionDocument));
    }

    const user = await db.collection('users').findOne({ _id: userObjectId });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!stripe || !user.stripeCustomerId) {
      return res.json([]);
    }

    const fallbackTransactions = await fetchStripeTransactionsForCustomer(user.stripeCustomerId);
    return res.json(fallbackTransactions);
  } catch (error) {
    next(error);
  }
});

// Verify subscription manually (fallback when webhook fails)
router.post(
  '/verify-subscription',
  paymentRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      if (!stripe) {
        return res.status(500).json({ error: 'Stripe is not configured' });
      }

      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const customerId = user.stripeCustomerId;
      if (!customerId) {
        return res.status(400).json({ error: 'No Stripe customer ID found for this user' });
      }

      console.log('🔍 Verifying subscription manually for user:', { userId, customerId });

      try {
        // List all subscriptions for this customer
        const subscriptions = await stripe.subscriptions.list({
          customer: customerId,
          status: 'all',
          limit: 10,
        });

        const activeSubscription = subscriptions.data.find(
          (sub) => sub.status === 'active' || sub.status === 'trialing'
        );

        if (activeSubscription) {
          const subscriptionId = activeSubscription.id;
          console.log('✅ Found active subscription:', subscriptionId);

          // Get plan info from Stripe metadata
          const planInfo = await getStripePlanInfo(subscriptionId);
          const tier = planInfo?.tier || 'premium';
          const monthlyCredits = planInfo?.monthlyCredits || 100;
          const creditsResetDate = calculateCreditsResetDate(activeSubscription);

          // Update user in database
          await db.collection('users').updateOne(
            { _id: new ObjectId(userId) },
            {
              $set: {
                subscriptionStatus: activeSubscription.status === 'active' ? 'active' : 'trialing',
                subscriptionTier: tier,
                stripeSubscriptionId: subscriptionId,
                stripeCustomerId: customerId,
                subscriptionEndDate: creditsResetDate,
                monthlyCredits: monthlyCredits,
                creditsResetDate: creditsResetDate,
              },
            }
          );

          console.log('✅ Subscription verified and updated:', {
            userId,
            subscriptionId,
            status: activeSubscription.status,
            tier,
            monthlyCredits,
          });

          // Return updated subscription status
          const updatedUser = await db.collection('users').findOne({ _id: new ObjectId(userId) });
          return res.json({
            success: true,
            message: 'Subscription verified and updated',
            subscriptionStatus: updatedUser?.subscriptionStatus || 'active',
            subscriptionTier: tier,
            monthlyCredits,
            creditsResetDate: creditsResetDate.toISOString(),
          });
        } else {
          // No active subscription found
          console.log('ℹ️ No active subscription found for customer:', customerId);

          // Check if user has subscription status that should be updated.
          // Assinatura do Club pela Hubla não mora no Stripe: "sem assinatura
          // no Stripe" não diz nada sobre ela (quem desliga é o member_removed).
          if (
            user.clubSource !== 'hubla' &&
            (user.subscriptionStatus === 'active' || user.subscriptionStatus === 'trialing')
          ) {
            // Update to canceled if no active subscription exists
            await db.collection('users').updateOne(
              { _id: new ObjectId(userId) },
              {
                $set: {
                  subscriptionStatus: 'canceled',
                  subscriptionTier: 'free',
                  monthlyCredits: FREE_MONTHLY_CREDITS,
                },
              }
            );

            return res.json({
              success: true,
              message: 'No active subscription found. Status updated to canceled.',
              subscriptionStatus: 'canceled',
              subscriptionTier: 'free',
            });
          }

          return res.json({
            success: false,
            message: 'No active subscription found',
            subscriptionStatus: user.subscriptionStatus || 'free',
          });
        }
      } catch (stripeError: any) {
        console.error('❌ Error verifying subscription with Stripe:', {
          error: stripeError.message,
          customerId,
        });
        return res.status(500).json({
          error: 'Failed to verify subscription with Stripe',
          message: stripeError.message,
        });
      }
    } catch (error: any) {
      console.error('❌ Error in verify-subscription endpoint:', error);
      next(error);
    }
  }
);

// Create PIX checkout session for credit purchase
router.post(
  '/create-pix-checkout',
  paymentRateLimiter,
  verifyBotId,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      if (!stripe) {
        console.error('❌ Stripe is not configured');
        return res.status(500).json({
          error:
            'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment variables.',
        });
      }

      const { credits, currency } = req.body || {};

      if (!credits || credits <= 0) {
        return res.status(400).json({ error: 'Invalid credits amount' });
      }

      if (currency !== 'BRL') {
        return res.status(400).json({ error: 'PIX is only available for BRL currency' });
      }

      // Get credit package info
      const creditPackage = getCreditPackage(credits);
      if (!creditPackage) {
        return res.status(400).json({ error: 'Credit package not found' });
      }

      const price = getCreditPackagePrice(credits, currency);
      if (!price || price <= 0) {
        return res.status(400).json({ error: 'Invalid price for credit package' });
      }

      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      // Get or create Stripe customer
      let user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        console.error('❌ User not found:', userId);
        return res.status(404).json({ error: 'User not found' });
      }

      let customerId = user.stripeCustomerId;

      // If customer exists, verify it's valid in Stripe
      if (customerId) {
        try {
          await stripe.customers.retrieve(customerId);
          console.log('✅ Verified existing Stripe customer:', customerId);
        } catch (error: any) {
          // Customer doesn't exist in Stripe, clear it and create a new one
          if (error.code === 'resource_missing') {
            console.warn('⚠️ Customer not found in Stripe, creating new one. Old ID:', customerId);
            customerId = null;
          } else {
            throw error;
          }
        }
      }

      if (!customerId) {
        console.log('📝 Creating new Stripe customer for user:', user.email);
        const customer = await stripe.customers.create({
          email: user.email,
          metadata: {
            userId: userId,
          },
        });
        customerId = customer.id;

        await db
          .collection('users')
          .updateOne({ _id: new ObjectId(userId) }, { $set: { stripeCustomerId: customerId } });
        console.log('✅ Created Stripe customer:', customerId);
      }

      // Get normalized frontend URL (handles comma-separated URLs)
      const normalizedFrontendUrl = getFrontendUrl();

      // Convert price to cents (minor units)
      const unitAmount = Math.round(price * 100);

      console.log('🔗 Creating PIX checkout session:', {
        customerId,
        credits,
        price,
        unitAmount,
        currency,
        frontendUrl: normalizedFrontendUrl,
      });

      // Build URLs properly using URL constructor
      let successUrl: string;
      let cancelUrl: string;

      try {
        const baseUrl = new URL(normalizedFrontendUrl);
        const successUrlObj = new URL('/pricing', baseUrl);
        successUrlObj.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');
        successUrlObj.searchParams.set('success', 'true');
        successUrl = successUrlObj.toString();

        const cancelUrlObj = new URL('/pricing', baseUrl);
        cancelUrlObj.searchParams.set('canceled', 'true');
        cancelUrl = cancelUrlObj.toString();
      } catch (urlError: any) {
        console.error('❌ Invalid URL format:', {
          frontendUrl: normalizedFrontendUrl,
          error: urlError.message,
        });
        return res.status(500).json({
          error: 'Invalid URL configuration. Please check FRONTEND_URL environment variable.',
        });
      }

      // Build session config - use customer OR customer_email (not both)
      const sessionConfig: any = {
        line_items: [
          {
            price_data: {
              currency: 'brl',
              product_data: {
                name: `${credits} Credits`,
                description: `Credit package - ${credits} credits`,
                metadata: {
                  credits: credits.toString(),
                },
              },
              unit_amount: unitAmount,
            },
            quantity: 1,
          },
        ],
        mode: 'payment',
        payment_method_types: ['pix'],
        allow_promotion_codes: true, // Enable promotion codes/coupons
        metadata: {
          credits: credits.toString(),
          userId: userId,
          type: 'credit_purchase',
          userEmail: user.email || '',
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
      };

      // Use customer if available, otherwise use customer_email
      // Stripe doesn't allow both at the same time
      if (customerId) {
        try {
          // Double-check customer exists before adding
          await stripe.customers.retrieve(customerId);
          sessionConfig.customer = customerId;
          console.log('✅ Using Stripe customer ID for PIX checkout:', customerId);
        } catch (customerError: any) {
          console.warn(
            '⚠️ Customer invalid when creating session, using customer_email instead:',
            customerError.message
          );
          // Fallback to customer_email if customer is invalid
          if (user.email) {
            sessionConfig.customer_email = user.email;
          }
        }
      } else {
        // No customer ID, use customer_email
        if (user.email) {
          sessionConfig.customer_email = user.email;
          console.log('✅ Using customer_email for PIX checkout:', user.email);
        }
      }

      const session = await stripe.checkout.sessions.create(sessionConfig);

      console.log('✅ PIX checkout session created:', session.id);

      res.json({
        sessionId: session.id,
        url: session.url,
      });
    } catch (error: any) {
      console.error('❌ PIX checkout session error:', error);

      // Handle Stripe errors specifically
      if (error.type && error.type.startsWith('Stripe')) {
        const statusCode = error.statusCode || 400;
        let errorMessage = error.message || 'Stripe error occurred';

        // Check if PIX is not enabled
        if (
          errorMessage.includes('payment method type provided: pix is invalid') ||
          (errorMessage.includes('Pix') && errorMessage.includes('invalid'))
        ) {
          errorMessage =
            'PIX payment method is not enabled in your Stripe account. Please enable PIX in Stripe Dashboard: https://dashboard.stripe.com/account/payments/settings';
        }

        console.error('Stripe error details:', {
          message: errorMessage,
          type: error.type,
          code: error.code,
          statusCode,
          param: error.param,
        });

        return res.status(statusCode).json({
          error: errorMessage,
          code: error.code,
          type: error.type,
        });
      }

      // Handle other errors
      if (process.env.NODE_ENV === 'development') {
        console.error('Error details:', {
          message: error.message,
          type: error.type,
          code: error.code,
          statusCode: error.statusCode,
          stack: error.stack,
        });
      }

      next(error);
    }
  }
);

// Create credit checkout session for card payments (dynamic checkout for authenticated users)
router.post(
  '/create-credit-checkout',
  paymentRateLimiter,
  verifyBotId,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      if (!stripe) {
        console.error('❌ Stripe is not configured');
        return res.status(500).json({
          error:
            'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment variables.',
        });
      }

      const { credits, currency } = req.body || {};

      if (!credits || credits <= 0) {
        return res.status(400).json({ error: 'Invalid credits amount' });
      }

      if (!currency || (currency !== 'USD' && currency !== 'BRL')) {
        return res.status(400).json({ error: 'Invalid currency. Must be USD or BRL' });
      }

      // Get credit package info
      const creditPackage = getCreditPackage(credits);
      if (!creditPackage) {
        return res.status(400).json({ error: 'Credit package not found' });
      }

      const price = getCreditPackagePrice(credits, currency);
      if (!price || price <= 0) {
        return res.status(400).json({ error: 'Invalid price for credit package' });
      }

      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      // Get or create Stripe customer
      let user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        console.error('❌ User not found:', userId);
        return res.status(404).json({ error: 'User not found' });
      }

      let customerId = user.stripeCustomerId;

      // If customer exists, verify it's valid in Stripe
      if (customerId) {
        try {
          await stripe.customers.retrieve(customerId);
          console.log('✅ Verified existing Stripe customer:', customerId);
        } catch (error: any) {
          // Customer doesn't exist in Stripe, clear it and create a new one
          if (error.code === 'resource_missing') {
            console.warn('⚠️ Customer not found in Stripe, creating new one. Old ID:', customerId);
            customerId = null;
          } else {
            throw error;
          }
        }
      }

      if (!customerId) {
        console.log('📝 Creating new Stripe customer for user:', user.email);
        const customer = await stripe.customers.create({
          email: user.email,
          metadata: {
            userId: userId,
          },
        });
        customerId = customer.id;

        await db
          .collection('users')
          .updateOne({ _id: new ObjectId(userId) }, { $set: { stripeCustomerId: customerId } });
        console.log('✅ Created Stripe customer:', customerId);
      }

      // Get normalized frontend URL (handles comma-separated URLs)
      const normalizedFrontendUrl = getFrontendUrl();

      // Convert price to cents (minor units)
      const unitAmount = Math.round(price * 100);
      const currencyLower = currency.toLowerCase();

      console.log('🔗 Creating credit checkout session:', {
        customerId,
        credits,
        price,
        unitAmount,
        currency: currencyLower,
        frontendUrl: normalizedFrontendUrl,
      });

      // Build URLs properly using URL constructor
      let successUrl: string;
      let cancelUrl: string;

      try {
        const baseUrl = new URL(normalizedFrontendUrl);
        const successUrlObj = new URL('/pricing', baseUrl);
        successUrlObj.searchParams.set('session_id', '{CHECKOUT_SESSION_ID}');
        successUrlObj.searchParams.set('success', 'true');
        successUrl = successUrlObj.toString();

        const cancelUrlObj = new URL('/pricing', baseUrl);
        cancelUrlObj.searchParams.set('canceled', 'true');
        cancelUrl = cancelUrlObj.toString();
      } catch (urlError: any) {
        console.error('❌ Invalid URL format:', {
          frontendUrl: normalizedFrontendUrl,
          error: urlError.message,
        });
        return res.status(500).json({
          error: 'Invalid URL configuration. Please check FRONTEND_URL environment variable.',
        });
      }

      // Try to use stripeProductId if available, otherwise use price_data
      let lineItems: Stripe.Checkout.SessionCreateParams.LineItem[];

      if (creditPackage.stripeProductId) {
        // Use existing product - need to find or create price for this currency
        // For now, use price_data as fallback since we need dynamic pricing
        lineItems = [
          {
            price_data: {
              currency: currencyLower,
              product_data: {
                name: `${credits} Credits`,
                description: `Credit package - ${credits} credits`,
                metadata: {
                  credits: credits.toString(),
                },
              },
              unit_amount: unitAmount,
            },
            quantity: 1,
          },
        ];
      } else {
        // Use price_data directly
        lineItems = [
          {
            price_data: {
              currency: currencyLower,
              product_data: {
                name: `${credits} Credits`,
                description: `Credit package - ${credits} credits`,
                metadata: {
                  credits: credits.toString(),
                },
              },
              unit_amount: unitAmount,
            },
            quantity: 1,
          },
        ];
      }

      // Build session config
      const sessionConfig: Stripe.Checkout.SessionCreateParams = {
        line_items: lineItems,
        mode: 'payment',
        payment_method_types: ['card'],
        allow_promotion_codes: true, // Enable promotion codes/coupons
        client_reference_id: userId, // User ID for webhook identification
        metadata: {
          credits: credits.toString(),
          userId: userId,
          type: 'credit_purchase',
          userEmail: user.email || '',
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
      };

      // Use customer if available, otherwise use customer_email
      // Stripe doesn't allow both at the same time
      if (customerId) {
        try {
          // Double-check customer exists before adding
          await stripe.customers.retrieve(customerId);
          sessionConfig.customer = customerId;
          console.log('✅ Using Stripe customer ID for credit checkout:', customerId);
        } catch (customerError: any) {
          console.warn(
            '⚠️ Customer invalid when creating session, using customer_email instead:',
            customerError.message
          );
          // Fallback to customer_email if customer is invalid
          if (user.email) {
            sessionConfig.customer_email = user.email;
          }
        }
      } else {
        // No customer ID, use customer_email
        if (user.email) {
          sessionConfig.customer_email = user.email;
          console.log('✅ Using customer_email for credit checkout:', user.email);
        }
      }

      const session = await stripe.checkout.sessions.create(sessionConfig);

      console.log('✅ Credit checkout session created:', session.id);

      res.json({
        sessionId: session.id,
        url: session.url,
      });
    } catch (error: any) {
      console.error('❌ Credit checkout session error:', error);

      // Handle Stripe errors specifically
      if (error.type && error.type.startsWith('Stripe')) {
        const statusCode = error.statusCode || 400;
        const errorMessage = error.message || 'Stripe error occurred';

        console.error('Stripe error details:', {
          message: errorMessage,
          type: error.type,
          code: error.code,
          statusCode,
          param: error.param,
        });

        return res.status(statusCode).json({
          error: errorMessage,
          code: error.code,
          type: error.type,
        });
      }

      // Handle other errors
      if (process.env.NODE_ENV === 'development') {
        console.error('Error details:', {
          message: error.message,
          type: error.type,
          code: error.code,
          statusCode: error.statusCode,
          stack: error.stack,
        });
      }

      next(error);
    }
  }
);

// Get PIX QR Code and payment details from session
router.get(
  '/pix-qrcode/:sessionId',
  apiRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      if (!stripe) {
        return res.status(500).json({ error: 'Stripe is not configured' });
      }

      const { sessionId } = req.params;

      if (!sessionId) {
        return res.status(400).json({ error: 'Session ID is required' });
      }

      // Retrieve the checkout session
      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ['payment_intent'],
      });

      // Verify user owns this session
      const userId = req.userId!;
      if (session.metadata?.userId !== userId) {
        return res.status(403).json({ error: 'Unauthorized access to this session' });
      }

      // Check if session is for PIX
      if (!session.payment_method_types?.includes('pix')) {
        return res.status(400).json({ error: 'This session is not for PIX payment' });
      }

      // Get payment intent to access PIX details
      let pixCode: string | null = null;
      let qrCode: string | null = null;

      if (session.payment_intent) {
        const paymentIntentId =
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent.id;

        try {
          const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
            expand: ['payment_method'],
          });

          // For PIX, the details are in payment_method_options.pix
          const pixOptions = (paymentIntent as any).payment_method_options?.pix;
          if (pixOptions) {
            pixCode = pixOptions.pix_string || null;
            // QR Code is typically a data URL or can be generated from pix_string
          }

          // Alternative: check if there's a payment method with PIX details
          if (paymentIntent.payment_method && typeof paymentIntent.payment_method === 'object') {
            const paymentMethod = paymentIntent.payment_method as any;
            if (paymentMethod.pix) {
              pixCode = paymentMethod.pix.pix_string || pixCode;
            }
          }
        } catch (error: any) {
          console.warn('⚠️ Could not retrieve payment intent for PIX details:', error.message);
        }
      }

      // If payment is still pending, we can redirect to Stripe's hosted checkout
      // which will show the QR code. For programmatic access, we return the session URL
      // The frontend can open this URL or we can use Stripe's API to get the QR code

      res.json({
        sessionId: session.id,
        status: session.payment_status,
        pixCode: pixCode,
        qrCode: qrCode, // May be null if payment intent not yet created
        checkoutUrl: session.url, // URL to Stripe's hosted checkout with QR code
        amount: session.amount_total,
        currency: session.currency,
        expiresAt: session.expires_at ? new Date(session.expires_at * 1000).toISOString() : null,
        metadata: session.metadata,
      });
    } catch (error: any) {
      console.error('❌ Error retrieving PIX QR Code:', error);
      if (error.code === 'resource_missing') {
        return res.status(404).json({ error: 'Session not found' });
      }
      next(error);
    }
  }
);

// Hubla webhook (caixa do curso, e-books e assinatura do Club) →
// grantProduct/revokeProductGrant e tier do Club.
// Lógica e contrato em services/hublaWebhook.ts e services/hublaClubService.ts.
router.post('/hubla', webhookRateLimiter, async (req, res) => {
  const { handleHublaWebhook } = await import('../services/hublaWebhook.js');
  const { grantProduct, revokeProductGrant, ProductGrantRevokedError } =
    await import('../services/productGrantService.js');
  const club = await import('../services/hublaClubService.js');
  const clubDeps = async () => {
    await connectToMongoDB();
    return {
      db: getDb(),
      findOrCreateUser: (input: { email: string; name?: string }) => findOrCreateSubscriber(input),
    };
  };
  const result = await handleHublaWebhook(
    { headers: req.headers, body: req.body },
    {
      grantProduct,
      revokeProductGrant,
      isRevokedError: (err) => err instanceof ProductGrantRevokedError,
      activateClub: async (input) => club.activateHublaClub(await clubDeps(), input),
      deactivateClub: async (input) => club.deactivateHublaClub(await clubDeps(), input),
      renewClubCredits: async (input) => club.renewHublaClubCredits(await clubDeps(), input),
      sendAccessLink: async (input) => {
        const { criarAvisoDeCompra } = await import('../services/hublaAviso.js');
        const { criarLinkMagico } = await import('../services/magicLinkService.js');
        const { enviarEmailDeCompra, podeAvisarCompra } = await import('../services/clubMail.js');
        await criarAvisoDeCompra({
          criarLinkMagico,
          enviarEmailDeCompra,
          podeAvisarCompra,
          base: CLUB_BASE_URL,
        })(input);
      },
      // Uma vez por compra (subscription.id): o reenvio da Hubla não duplica o e-mail.
      claimAviso: async (subscriptionId) => {
        const { claimPaymentEvent } = await import('../lib/paymentIdempotency.js');
        await connectToMongoDB();
        return claimPaymentEvent(getDb(), 'hubla', `aviso-compra:${subscriptionId}`);
      },
      releaseAviso: async (subscriptionId) => {
        const { releasePaymentEvent } = await import('../lib/paymentIdempotency.js');
        await connectToMongoDB();
        await releasePaymentEvent(getDb(), 'hubla', `aviso-compra:${subscriptionId}`);
      },
      recordPurchase: async (c) => {
        const { registrarCompra } = await import('../services/hublaCompras.js');
        await connectToMongoDB();
        await registrarCompra(getDb(), c);
      },
      notificarDono: async (aviso, chave) => {
        const { avisarDono } = await import('../services/avisoDono.js');
        if (aviso.tipo !== 'teste') {
          const { claimPaymentEvent } = await import('../lib/paymentIdempotency.js');
          await connectToMongoDB();
          if (!(await claimPaymentEvent(getDb(), 'hubla', chave))) return;
        }
        await avisarDono(aviso);
      },
      log: (level, msg, data) => console[level](msg, data ?? {}),
    }
  );
  res.status(result.status).json(result.body);
});
router.get('/hubla', (_req, res) => res.status(200).json({ ok: true }));

// Stripe webhook handler
router.post('/webhook', webhookRateLimiter, async (req, res) => {
  const isDev = process.env.NODE_ENV !== 'production';

  // Check if this is an AbacatePay webhook
  const webhookSecretQuery = req.query.webhookSecret || req.query.secret;
  const webhookSecretHeader = req.headers['x-abacatepay-secret'] || req.headers['x-webhook-secret'];
  const sig = req.headers['stripe-signature'];

  // AbacatePay detection: has secret (header or query) and no stripe-signature
  const abacateSecret = webhookSecretHeader || webhookSecretQuery;
  if (abacateSecret && !sig) {
    // CRIT-003: Log deprecation warning for query param usage
    if (webhookSecretQuery && !webhookSecretHeader) {
      console.warn(
        '⚠️ DEPRECATED: AbacatePay webhook secret in URL query param. Use X-AbacatePay-Secret header instead.'
      );
    }

    console.log('🔍 Detected AbacatePay webhook, processing...');
    try {
      // Validate webhook secret - REQUIRED in production (CRIT-002/003 fix)
      const abacateWebhookSecret =
        process.env.ABACATE_WEBHOOK_SECRET ||
        process.env.ABACATEPAY_WEBHOOK_SECRET ||
        process.env.ABACATEPAY_WEBHHOOK_SECRET;

      // In production, REQUIRE secret to be configured
      if (!isDev && !abacateWebhookSecret) {
        console.error('❌ ABACATEPAY_WEBHOOK_SECRET not configured in production');
        return res.status(500).json({ error: 'Webhook verification not configured' });
      }

      if (abacateWebhookSecret) {
        const secretValue =
          typeof abacateSecret === 'string'
            ? abacateSecret
            : Array.isArray(abacateSecret)
              ? abacateSecret[0]
              : String(abacateSecret);

        if (secretValue !== abacateWebhookSecret) {
          console.error('❌ AbacatePay webhook secret validation failed');
          return res.status(401).json({ error: 'Invalid webhook secret' });
        }
        console.log('✅ AbacatePay webhook secret validated');
      } else if (isDev) {
        console.warn('⚠️ [DEV ONLY] AbacatePay webhook validation skipped');
      }

      // Log full body structure for debugging
      console.log('📥 AbacatePay webhook body structure:', JSON.stringify(req.body, null, 2));

      const { event, data } = req.body;

      // Try multiple possible locations for billId
      const billId =
        data?.id ||
        data?.billId ||
        data?.billing?.id ||
        req.body?.id ||
        req.body?.billId ||
        req.body?.billing?.id;

      console.log('📥 AbacatePay webhook received:', {
        event,
        billId,
        dataKeys: data ? Object.keys(data) : [],
        bodyKeys: Object.keys(req.body),
        dataId: data?.id,
        bodyId: req.body?.id,
      });

      if (event === 'billing.paid' || event === 'billing.payment_received') {
        // billId was already extracted above
        if (!billId) {
          console.error(
            '❌ Bill ID is missing from webhook. Body structure:',
            JSON.stringify(req.body, null, 2)
          );
          return res.status(400).json({ error: 'Bill ID is missing' });
        }

        // Validate billId format to prevent NoSQL injection
        const billIdValidation = validateSafeId(billId);
        if (!billIdValidation.valid) {
          return res
            .status(400)
            .json({ error: `Invalid bill ID format: ${billIdValidation.error}` });
        }

        await connectToMongoDB();
        const db = getDb();

        // Find payment in database (billId is now validated)
        let payment = await db.collection('payments').findOne({ billId });

        // Use webhook data directly - it already contains payment status
        // Check pixQrCode status from webhook first (most reliable)
        const pixQrCodeStatus = data?.pixQrCode?.status || data?.pixQrCode?.paymentStatus;
        const pixQrCodeAmount = data?.pixQrCode?.amount;
        const pixQrCodeMetadata = data?.pixQrCode?.metadata || {};

        // Determine if payment is confirmed from webhook data
        const isPaidFromWebhook = pixQrCodeStatus === 'PAID' || pixQrCodeStatus === 'CONFIRMED';

        // Fallback to API call only if webhook doesn't have clear status
        let billingStatus: any = null;
        let amountPaidInCents = pixQrCodeAmount || 0;
        let isPaid = isPaidFromWebhook;

        if (!isPaidFromWebhook && pixQrCodeStatus) {
          // If webhook has status but not PAID, use it
          console.log('📥 Using status from webhook:', pixQrCodeStatus);
          isPaid = false;
        } else if (!pixQrCodeStatus) {
          // Only call API if webhook doesn't have status info
          console.log('📞 Webhook missing status, calling API...');
          try {
            billingStatus = await abacatepayService.getPaymentStatus(billId);
            amountPaidInCents = billingStatus.amount || amountPaidInCents;
            isPaid =
              billingStatus.status === 'PAID' ||
              billingStatus.status === 'CONFIRMED' ||
              billingStatus.status === 'ACTIVE+';
            console.log('📥 API returned status:', billingStatus.status);
          } catch (apiError: any) {
            console.warn('⚠️ API call failed, using webhook data:', apiError.message);
            // Continue with webhook data
          }
        }

        if (isPaid) {
          // Extract actual amount paid (in cents) - prefer webhook data
          if (!amountPaidInCents && billingStatus) {
            amountPaidInCents = billingStatus.amount || 0;
          }

          // Use getCreditsByAmount to identify the correct package (supports coupons)
          let credits = 0;

          // Try to get credits from metadata first
          if (pixQrCodeMetadata.credits) {
            credits = parseInt(pixQrCodeMetadata.credits, 10);
            console.log('📦 Using credits from webhook metadata:', credits);
          } else if (payment && payment.credits) {
            credits = payment.credits;
            console.log('📦 Using credits from payment record:', credits);
          } else if (amountPaidInCents > 0) {
            credits = getCreditsByAmount(amountPaidInCents, 'BRL');
            console.log('📦 Calculated credits from amount paid:', { amountPaidInCents, credits });
          }

          if (credits <= 0) {
            console.error('❌ Invalid credits amount:', {
              billId,
              amountPaidInCents,
              credits,
              metadata: pixQrCodeMetadata,
            });
            return res.status(400).json({ error: 'Invalid credits amount' });
          }

          // Find user - try metadata first, then payment record, then email
          let user = null;
          let userId: ObjectId | null = null;

          // Try userId from metadata first (most reliable)
          if (pixQrCodeMetadata.userId) {
            try {
              userId = new ObjectId(pixQrCodeMetadata.userId);
              user = await db.collection('users').findOne({ _id: userId });
              if (user) {
                console.log('👤 Found user by metadata userId:', pixQrCodeMetadata.userId);
              }
            } catch (idError: any) {
              console.warn('⚠️ Invalid userId in metadata:', pixQrCodeMetadata.userId);
            }
          }

          // Fallback to payment record
          if (!user && payment && payment.userId) {
            userId =
              payment.userId instanceof ObjectId ? payment.userId : new ObjectId(payment.userId);
            user = await db.collection('users').findOne({ _id: userId });
            if (user) {
              console.log('👤 Found user by payment record userId');
            }
          }

          // Fallback to email from customer data
          const customerEmail = data?.pixQrCode?.customer?.email || data?.customer?.email;
          if (!user && customerEmail) {
            user = await db.collection('users').findOne({ email: emailMatch(customerEmail) });
            if (user) {
              userId = user._id;
              console.log('👤 Found user by email:', customerEmail);
            }
          }

          if (!user || !userId) {
            console.error('❌ User not found for AbacatePay payment:', {
              billId,
              userId,
              metadataUserId: pixQrCodeMetadata.userId,
              email: customerEmail,
              paymentUserId: payment?.userId,
            });
            return res.status(404).json({ error: 'User not found' });
          }

          // Idempotency: AbacatePay retries webhooks and this payment can also
          // arrive via /abacate-webhook or the reconciliation job
          const claimed = await claimPaymentEvent(db, 'abacatepay', billId);
          if (!claimed) {
            return res.json({ received: true, duplicate: true });
          }

          // Add credits to user
          let updateResult;
          try {
            updateResult = await db
              .collection('users')
              .updateOne({ _id: userId }, { $inc: { totalCreditsEarned: credits } });
          } catch (grantError) {
            await releasePaymentEvent(db, 'abacatepay', billId);
            throw grantError;
          }

          if (updateResult.modifiedCount > 0) {
            console.log('✅ Credits added via AbacatePay webhook:', {
              userId,
              credits,
              billId,
              source: pixQrCodeMetadata.credits
                ? 'metadata'
                : payment?.credits
                  ? 'payment_record'
                  : 'calculated',
            });
            // Keep payment record in sync so the reconciliation job skips it
            await db
              .collection('payments')
              .updateOne({ billId }, { $set: { status: 'paid', paidAt: new Date() } });
          } else {
            console.warn('⚠️ Credit update returned 0 modified documents:', {
              userId,
              matchedCount: updateResult.matchedCount,
            });
          }

          return res.json({ received: true, credits });
        } else {
          const status = pixQrCodeStatus || billingStatus?.status || 'UNKNOWN';
          console.log('⏳ Payment not yet confirmed:', status);
          return res.json({ received: true, status });
        }
      } else {
        console.log('📥 AbacatePay webhook event (not payment):', event);
        return res.json({ received: true });
      }
    } catch (error: any) {
      console.error('❌ AbacatePay webhook processing error:', error);
      return res.status(500).json({ error: error.message || 'Webhook processing failed' });
    }
  }

  // Continue with Stripe webhook processing
  if (!stripe) {
    return res
      .status(500)
      .send(
        'Stripe is not configured. Please set STRIPE_SECRET_KEY in your environment variables.'
      );
  }

  const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!sig || !stripeWebhookSecret) {
    return res
      .status(400)
      .send(
        'Webhook secret not configured. Please set STRIPE_WEBHOOK_SECRET in your environment variables.'
      );
  }

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, stripeWebhookSecret);
  } catch (err: any) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  await connectToMongoDB();
  const db = getDb();

  try {
    switch (event.type) {
      // Pagamento assíncrono (PIX/boleto): `completed` chega com payment_status='unpaid' e o
      // dinheiro só cai depois, em `async_payment_succeeded`. Os dois caem no mesmo fluxo;
      // a trava por session.id impede conceder duas vezes. Assinar o evento no endpoint do Stripe.
      case 'checkout.session.async_payment_succeeded':
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        console.log(`📥 Processing ${event.type} event:`, {
          sessionId: session.id,
          mode: session.mode,
          paymentStatus: session.payment_status,
          customerId: session.customer,
          customerEmail: session.customer_email || session.customer_details?.email,
        });

        // Sem pagamento confirmado não se concede nada (antes creditava o PIX de quem fechou o QR).
        if (session.payment_status === 'unpaid') {
          console.log(
            '⏳ Checkout ainda não pago, aguardando async_payment_succeeded:',
            session.id
          );
          break;
        }

        if (session.mode === 'subscription') {
          const subscriptionId = session.subscription as string;
          const customerId = session.customer as string;
          const customerEmail = session.customer_email || session.customer_details?.email;

          if (!subscriptionId) {
            console.error('❌ No subscription ID found in checkout session:', session.id);
            break;
          }

          if (!customerId) {
            console.error('❌ No customer ID found in checkout session:', session.id);
            break;
          }

          console.log('✅ Checkout session completed for subscription:', {
            subscriptionId,
            customerId,
            customerEmail,
          });

          try {
            console.log('📡 Retrieving subscription from Stripe:', subscriptionId);
            const subscription: Stripe.Subscription =
              await stripe!.subscriptions.retrieve(subscriptionId);
            const periodEnd = (subscription as any).current_period_end as number | undefined;
            console.log('✅ Subscription retrieved:', {
              status: subscription.status,
              currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
            });

            // Get plan info from Stripe metadata
            console.log('📦 Getting plan info from Stripe metadata...');
            const planInfo = await getStripePlanInfo(subscriptionId);
            const tier = planInfo?.tier || 'premium';
            const monthlyCredits = planInfo?.monthlyCredits || 100;
            const creditsResetDate = calculateCreditsResetDate(subscription);

            console.log('📋 Plan info:', {
              tier,
              monthlyCredits,
              creditsResetDate: creditsResetDate.toISOString(),
            });

            // Try to find user by stripeCustomerId first, then by email (for Payment Links)
            console.log('🔍 Searching for user by stripeCustomerId:', customerId);
            let user = await db.collection('users').findOne({ stripeCustomerId: customerId });

            if (!user && customerEmail) {
              // Payment Link case: find user by email and associate customerId.
              // As duas grafias: a conta criada por compra guarda o e-mail em
              // minúsculas, e o Stripe devolve como a pessoa digitou.
              console.log('🔍 User not found by customerId, searching by email:', customerEmail);
              user = await db
                .collection('users')
                .findOne({ email: { $in: [customerEmail, customerEmail.toLowerCase()] } });

              if (user) {
                // Associate the Stripe customer with our user
                console.log('🔗 Associating Stripe customer with user:', user._id);
                await db
                  .collection('users')
                  .updateOne({ _id: user._id }, { $set: { stripeCustomerId: customerId } });
                console.log('✅ Associated Stripe customer with user:', user._id);
              }
            }

            // Try searching by subscriptionId if still not found
            if (!user && subscriptionId) {
              console.log(
                '🔍 User not found by customerId/email, searching by subscriptionId:',
                subscriptionId
              );
              user = await db.collection('users').findOne({ stripeSubscriptionId: subscriptionId });
            }

            // Assinou antes de ter conta: a conta nasce aqui, sem senha.
            //
            // Até 14/09/2026 este caso caía no `else` lá embaixo e só escrevia
            // "User not found for customer": a pessoa pagava a assinatura do
            // Club pela landing e não recebia tier nenhum. Entra depois por
            // Google ou pelo e-mail de "definir senha" (/auth/forgot-password).
            if (!user && customerEmail) {
              const subscriber = await findOrCreateSubscriber({
                email: customerEmail,
                name: session.customer_details?.name || undefined,
                stripeCustomerId: customerId,
              });
              user = await db.collection('users').findOne({ _id: new ObjectId(subscriber.id) });
              console.log('🆕 Conta criada pela assinatura (sem senha):', {
                userId: subscriber.id,
                created: subscriber.created,
              });
            }

            if (user) {
              console.log('👤 User found, updating subscription status:', {
                userId: user._id,
                email: user.email,
                currentStatus: user.subscriptionStatus,
                currentTier: user.subscriptionTier,
              });

              // Idempotência, a mesma do ramo do Club. Há DOIS endpoints de
              // webhook no Stripe apontando pra esta URL, então toda sessão
              // chega duas vezes: sem a trava, a segunda zerava o `creditsUsed`
              // e gravava a transação em dobro.
              const claimed = await claimPaymentEvent(db, 'stripe', session.id);
              if (!claimed) {
                console.log('⏭️ Assinatura: sessão já processada, pulando:', session.id);
                break;
              }

              const checkoutSetData: Record<string, any> = {
                subscriptionStatus: 'active',
                subscriptionTier: tier,
                stripeSubscriptionId: subscriptionId,
                stripeCustomerId: customerId, // Ensure customerId is set
                subscriptionEndDate: creditsResetDate,
                monthlyCredits: monthlyCredits,
                creditsUsed: 0, // Reset credits when subscription starts
                creditsResetDate: creditsResetDate,
              };
              // Agency tier: Stripe quantity = contracted active brands (brand quota).
              if (tier === 'agency' && planInfo?.quantity && planInfo.quantity >= 1) {
                checkoutSetData['metadata.agencyBrandQuantity'] = planInfo.quantity;
              }

              let updateResult;
              try {
                updateResult = await db
                  .collection('users')
                  .updateOne({ _id: user._id }, { $set: checkoutSetData });
              } catch (grantError) {
                await releasePaymentEvent(db, 'stripe', session.id);
                throw grantError;
              }

              if (updateResult.modifiedCount > 0) {
                console.log('✅ User subscription activated successfully:', {
                  userId: user._id,
                  monthlyCredits,
                  tier,
                  creditsResetDate: creditsResetDate.toISOString(),
                });

                const paymentIntentId =
                  typeof session.payment_intent === 'string'
                    ? session.payment_intent
                    : session.payment_intent?.id;

                await recordTransaction(db, {
                  userId: user._id,
                  type: 'subscription',
                  status: session.payment_status || subscription.status,
                  credits: monthlyCredits,
                  amount: session.amount_total ?? null,
                  currency: session.currency,
                  description: `${tier} subscription`,
                  stripeSessionId: session.id,
                  stripePaymentIntentId: paymentIntentId || undefined,
                  stripeCustomerId: customerId,
                });
              } else {
                console.warn('⚠️ User update returned 0 modified documents:', { userId: user._id });
              }
            } else {
              console.error('❌ User not found for customer:', {
                customerId,
                customerEmail,
                subscriptionId,
                suggestion:
                  'User may not exist in database or customer was not created during checkout',
              });
            }
          } catch (error: any) {
            console.error('❌ Error processing checkout.session.completed:', {
              error: error.message,
              stack: error.stack,
              subscriptionId,
              customerId,
            });
            // 500 pro Stripe reenviar: a trava já foi liberada no ponto da falha.
            // Engolir aqui respondia 200 e o pagante ficava sem a assinatura.
            throw error;
          }
        } else if (session.mode === 'payment') {
          // One-time credit purchase (includes PIX payments)
          const customerIdRaw = session.customer;
          const customerId =
            typeof customerIdRaw === 'string' ? customerIdRaw : (customerIdRaw as any)?.id || null;
          const customerEmail = session.customer_email || session.customer_details?.email;
          const paymentMethodTypes = session.payment_method_types || [];

          console.log('✅ Checkout session completed for one-time payment:', {
            sessionId: session.id,
            customerId,
            customerEmail,
            paymentMethodTypes,
            isPix: paymentMethodTypes.includes('pix'),
          });

          try {
            if (!stripe) {
              console.error('❌ Stripe is not configured');
              break;
            }

            // ── PRODUTO AVULSO (e-book etc.) ──────────────────────────────
            // A visantismo vende produto avulso com metadata.kind='product' +
            // metadata.sku (api/checkout.js). Concede ENTITLEMENT, não crédito
            // e não tier — o comprador NÃO entra no Club.
            //
            // Esta é a VERDADE do acesso. O /auth/session-from-checkout que o
            // success_url dispara é só conveniência: se o comprador fechar a
            // aba depois de pagar, o grant tem que ter acontecido aqui.
            // Idempotente por session.id (reprocessar é seguro).
            if (session.metadata?.kind === 'product' && session.metadata?.sku) {
              const sku = String(session.metadata.sku);
              const buyerEmail = customerEmail;

              if (!buyerEmail) {
                console.error('❌ Product purchase without email — cannot grant:', {
                  sessionId: session.id,
                  sku,
                });
                break;
              }

              try {
                const { grantProduct } = await import('../services/productGrantService.js');
                const result = await grantProduct({
                  email: buyerEmail,
                  sku,
                  sessionId: session.id,
                  source: 'stripe',
                  name: session.customer_details?.name || undefined,
                  stripeCustomerId: customerId || undefined,
                });

                console.log('✅ Product entitlement processed:', {
                  sku,
                  email: buyerEmail,
                  userId: result.userId,
                  granted: result.granted,
                  accountCreated: result.created,
                  sessionId: session.id,
                });
              } catch (grantError: any) {
                console.error('❌ Failed to grant product entitlement:', {
                  sku,
                  email: buyerEmail,
                  sessionId: session.id,
                  error: grantError?.message || String(grantError),
                });
                throw grantError; // grantProduct é idempotente por session.id: o reenvio é seguro
              }
              break; // não cai em club/tier nem no fluxo de créditos
            }
            // ──────────────────────────────────────────────────────────────

            // ── Visant Club: grant de tier por pagamento ÚNICO (Fundador vitalício) ──
            // A visantismo vende o Fundador como one-time com metadata.tier (ex: 'club')
            // e metadata.lifetime='true'. Aqui viramos o tier do usuário e saímos —
            // NÃO passa pelo fluxo de créditos abaixo.
            if (session.metadata?.club) {
              const grantTier = (session.metadata?.tier as string) || 'club';
              const isLifetime = session.metadata?.lifetime === 'true';
              const grantCredits = parseInt(session.metadata?.monthlyCredits || '1000', 10);
              const resetDate = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
              const farFuture = new Date('2100-01-01T00:00:00Z');

              let clubUser = customerId
                ? await db.collection('users').findOne({ stripeCustomerId: customerId })
                : null;
              if (!clubUser && customerEmail) {
                clubUser = await db
                  .collection('users')
                  .findOne({ email: emailMatch(customerEmail) });
                if (clubUser && customerId) {
                  await db
                    .collection('users')
                    .updateOne({ _id: clubUser._id }, { $set: { stripeCustomerId: customerId } });
                }
              }

              if (clubUser) {
                // Idempotency: Stripe redelivers webhooks em timeout/5xx. Sem
                // claim, um redelivery re-zera o `creditsUsed` do fundador (e
                // re-grava a transação). Reivindica DEPOIS de achar o user —
                // assim um redelivery antes do cadastro, ou o /claim-club
                // manual, ainda conseguem aplicar o grant quando o user existir.
                const claimed = await claimPaymentEvent(db, 'stripe', session.id);
                if (!claimed) {
                  console.log('⏭️ Visant Club: sessão já processada, pulando:', session.id);
                  break;
                }

                // ── Numeração ATÔMICA da vaga vitalícia ────────────────────
                // O lote é finito (30 vagas) e o preço sobe a cada venda, mas
                // quem contava era a landing, lendo o Stripe ANTES do
                // pagamento. Sessão criada e ainda não paga não era contada,
                // então N pessoas no checkout ao mesmo tempo compravam todas
                // "a mesma vaga": o lote de 30 podia virar 40 vitalícios.
                //
                // Aqui é o único lugar onde o dinheiro vira acesso E existe
                // banco transacional. Um `$inc` com upsert é atômico no
                // Mongo, então este número é o real, sem corrida possível.
                //
                // Overflow NÃO bloqueia o acesso: a pessoa pagou e tem
                // direito. O que ele faz é deixar de acontecer em silêncio —
                // marca o registro e grita no log, pra decidir entre honrar a
                // vaga extra ou reembolsar. Falha silenciosa aqui é o que
                // transforma um bug de contagem em passivo descoberto meses
                // depois.
                let numeroDaVaga: number | null = null;
                let vagaAlemDoLote = false;
                if (isLifetime) {
                  try {
                    const slots = parseInt(process.env.CLUB_FOUNDER_SLOTS || '30', 10);
                    const contador = await db
                      .collection('counters')
                      .findOneAndUpdate(
                        { _id: 'club_founder_seat' as any },
                        { $inc: { seq: 1 } },
                        { upsert: true, returnDocument: 'after' }
                      );
                    numeroDaVaga = (contador as any)?.seq ?? (contador as any)?.value?.seq ?? null;
                    vagaAlemDoLote = typeof numeroDaVaga === 'number' && numeroDaVaga > slots;
                    if (vagaAlemDoLote) {
                      console.error(
                        '🚨 Visant Club: vaga de Visionário ALÉM DO LOTE. Acesso concedido, ' +
                          'decida entre honrar ou reembolsar:',
                        { numeroDaVaga, slots, sessionId: session.id, userId: clubUser._id }
                      );
                    }
                  } catch (contagemError: any) {
                    // Não derruba o grant por causa do contador: quem pagou entra.
                    console.error(
                      '❌ Visant Club: falha ao numerar a vaga (grant segue):',
                      contagemError?.message || contagemError
                    );
                  }
                }

                try {
                  await db.collection('users').updateOne(
                    { _id: clubUser._id },
                    {
                      $set: {
                        subscriptionStatus: 'active',
                        subscriptionTier: grantTier,
                        subscriptionEndDate: isLifetime ? farFuture : resetDate,
                        monthlyCredits: grantCredits,
                        creditsUsed: 0,
                        creditsResetDate: resetDate,
                        'metadata.clubFounder': isLifetime,
                        ...(numeroDaVaga !== null
                          ? {
                              'metadata.clubFounderNumber': numeroDaVaga,
                              'metadata.clubFounderOverflow': vagaAlemDoLote,
                            }
                          : {}),
                      },
                    }
                  );
                } catch (grantError) {
                  await releasePaymentEvent(db, 'stripe', session.id);
                  throw grantError;
                }
                await recordTransaction(db, {
                  userId: clubUser._id,
                  type: 'subscription',
                  status: session.payment_status || 'paid',
                  credits: grantCredits,
                  amount: session.amount_total ?? null,
                  currency: session.currency,
                  description: `Visant Club — ${grantTier}${isLifetime ? ' (vitalício)' : ''}`,
                  stripeSessionId: session.id,
                  stripeCustomerId: customerId || undefined,
                });
                console.log('✅ Visant Club grant aplicado:', {
                  userId: clubUser._id,
                  grantTier,
                  isLifetime,
                  numeroDaVaga,
                  vagaAlemDoLote,
                });
              } else {
                console.error('❌ Visant Club: usuário não encontrado para grant:', {
                  customerId,
                  customerEmail,
                });
              }
              break; // não segue pro fluxo de créditos
            }

            // Get line items to extract product information
            // Get line items to extract product information
            let lineItems = null;
            let product: Stripe.Product | null = null;
            let credits = 0;

            try {
              lineItems = await stripe.checkout.sessions.listLineItems(session.id);
            } catch (stripeError: any) {
              if (stripeError.statusCode === 404) {
                const isLiveSession = session.id.startsWith('cs_live_');
                // Check if current key is likely a test key (starts with sk_test)
                const isTestKey = STRIPE_SECRET_KEY.startsWith('sk_test_');

                console.warn(
                  '⚠️ Stripe Session not found (404) via API. Using fallback credit calculation from amount.',
                  {
                    sessionId: session.id,
                    isLiveSession,
                    usingTestKey: isTestKey,
                    amount: session.amount_total,
                  }
                );
                // We don't throw here, we'll try to use amount_total fallback
              } else {
                console.error('❌ Error fetching line items:', stripeError);
                // For other errors we might want to throw or also fallback
              }
            }

            if (lineItems && lineItems.data && lineItems.data.length > 0) {
              // Get the first line item (we expect one product per checkout)
              const lineItem = lineItems.data[0];
              const priceId =
                typeof lineItem.price === 'string' ? lineItem.price : lineItem.price?.id;

              if (priceId) {
                try {
                  // Get price details to access product
                  const price = await stripe.prices.retrieve(priceId);
                  const productId =
                    typeof price.product === 'string' ? price.product : price.product?.id;

                  if (productId) {
                    // Get product to extract credits from metadata
                    product = await stripe.products.retrieve(productId);
                    credits = parseInt(product.metadata?.credits || '0', 10);
                  }
                } catch (err: any) {
                  console.warn(
                    '⚠️ Failed to retrieve price/product details from Stripe:',
                    err.message
                  );
                }
              }
            }

            // Fallback: try to get credits from session metadata (for PIX payments with price_data)

            // Fallback: try to get credits from session metadata (for PIX payments with price_data)
            if (!credits || credits <= 0) {
              credits = parseInt(session.metadata?.credits || '0', 10);
            }

            // Final fallback: calculate credits from amount
            if (!credits || credits <= 0) {
              const amountTotal = session.amount_total ?? 0;
              credits = getCreditsByAmount(amountTotal, session.currency?.toUpperCase());
            }

            if (!credits || credits <= 0) {
              console.error('❌ Invalid or missing credits (Fallbacks failed):', {
                sessionMetadata: session.metadata,
                amountTotal: session.amount_total,
                currency: session.currency,
              });
              break;
            }

            console.log('📦 Credit purchase detected:', {
              productId: product?.id || 'unknown',
              credits,
              sessionId: session.id,
              source: product ? 'product_metadata' : 'amount_calculation',
            });

            // Find user with priority: stripeCustomerId -> client_reference_id -> metadata.userId -> email
            console.log('👤 Starting user lookup process...');
            let user = null;
            let userFoundBy = '';

            // Step 1: By stripeCustomerId (most reliable)
            if (customerId) {
              console.log('🔍 Step 1: Looking up user by stripeCustomerId:', customerId);
              user = await db.collection('users').findOne({ stripeCustomerId: customerId });
              console.log('🔍 User lookup by customerId:', { customerId, found: !!user });
              if (user) {
                console.log('✅ User found by customerId:', {
                  userId: user._id,
                  email: user.email,
                });
                userFoundBy = 'stripeCustomerId';
              }
            } else {
              console.log('⚠️ No customerId available, skipping customerId lookup');
            }

            // Step 2: By client_reference_id (priority high - comes from dynamic checkout)
            if (!user && session.client_reference_id) {
              console.log(
                '🔍 Step 2: Looking up user by client_reference_id:',
                session.client_reference_id
              );
              try {
                user = await db
                  .collection('users')
                  .findOne({ _id: new ObjectId(session.client_reference_id) });
                console.log('🔍 User lookup by client_reference_id:', {
                  client_reference_id: session.client_reference_id,
                  found: !!user,
                });

                if (user) {
                  console.log('✅ User found by client_reference_id:', {
                    userId: user._id,
                    email: user.email,
                  });
                  userFoundBy = 'client_reference_id';

                  // Check for email mismatch
                  if (customerEmail && user.email !== customerEmail) {
                    console.warn('⚠️ Email mismatch detected:', {
                      userId: user._id,
                      accountEmail: user.email,
                      paymentEmail: customerEmail,
                    });

                    // Create audit record for email mismatch
                    try {
                      await db.collection('email_mismatches').insertOne({
                        userId: user._id,
                        accountEmail: user.email,
                        paymentEmail: customerEmail,
                        sessionId: session.id,
                        timestamp: new Date(),
                      });
                      console.log('📝 Email mismatch logged for audit');
                    } catch (mismatchError: any) {
                      console.warn('⚠️ Failed to log email mismatch:', mismatchError.message);
                    }
                  }
                }
              } catch (refError: any) {
                console.warn('⚠️ Invalid client_reference_id format:', refError.message);
              }
            }

            // Step 3: By metadata.userId (priority high)
            if (!user && session.metadata?.userId) {
              console.log(
                '🔍 Step 3: Looking up user by metadata.userId:',
                session.metadata.userId
              );
              try {
                user = await db
                  .collection('users')
                  .findOne({ _id: new ObjectId(session.metadata.userId) });
                console.log('🔍 User lookup by metadata.userId:', {
                  metadataUserId: session.metadata.userId,
                  found: !!user,
                });

                if (user) {
                  console.log('✅ User found by metadata.userId:', {
                    userId: user._id,
                    email: user.email,
                  });
                  userFoundBy = 'metadata.userId';

                  // Check for email mismatch
                  if (customerEmail && user.email !== customerEmail) {
                    console.warn('⚠️ Email mismatch detected:', {
                      userId: user._id,
                      accountEmail: user.email,
                      paymentEmail: customerEmail,
                    });

                    // Create audit record for email mismatch
                    try {
                      await db.collection('email_mismatches').insertOne({
                        userId: user._id,
                        accountEmail: user.email,
                        paymentEmail: customerEmail,
                        sessionId: session.id,
                        timestamp: new Date(),
                      });
                      console.log('📝 Email mismatch logged for audit');
                    } catch (mismatchError: any) {
                      console.warn('⚠️ Failed to log email mismatch:', mismatchError.message);
                    }
                  }
                }
              } catch (metaError: any) {
                console.warn('⚠️ Invalid metadata.userId format:', metaError.message);
              }
            }

            // Step 4: By email (fallback - low priority)
            if (!user && customerEmail) {
              console.log('🔍 Step 4: Looking up user by email (fallback):', customerEmail);
              user = await db.collection('users').findOne({ email: emailMatch(customerEmail) });
              console.log('🔍 User lookup by email:', { customerEmail, found: !!user });

              if (user) {
                console.log('✅ User found by email:', { userId: user._id, email: user.email });
                console.log('⚠️ User found by email (no user ID in payment) - less reliable');
                userFoundBy = 'email';

                // If found by email and we have a customerId, associate it
                if (customerId) {
                  console.log('🔗 Associating Stripe customerId with user account...');
                  await db
                    .collection('users')
                    .updateOne({ _id: user._id }, { $set: { stripeCustomerId: customerId } });
                  console.log('✅ Associated Stripe customer with user:', user._id);
                }
              } else {
                console.log('❌ User not found by email');
              }
            } else if (!user && !customerEmail) {
              console.log('⚠️ No customerEmail available, skipping email lookup');
            }

            // If user not found, create pending payment
            if (!user) {
              console.error('❌ User not found for credit purchase - creating pending payment:', {
                customerId,
                customerEmail,
                sessionId: session.id,
                client_reference_id: session.client_reference_id,
                metadata: session.metadata,
              });

              try {
                // Upsert por sessionId: o Stripe entrega cada evento duas vezes (dois endpoints),
                // e o insert simples criava 2 linhas = 2 resgates do mesmo pagamento.
                await db.collection('pending_payments').updateOne(
                  { sessionId: session.id },
                  {
                    $setOnInsert: {
                      sessionId: session.id,
                      customerEmail: customerEmail ? customerEmail.toLowerCase() : null,
                      amount: session.amount_total || 0,
                      credits: credits,
                      currency: session.currency || null,
                      timestamp: new Date(),
                      resolved: false,
                    },
                  },
                  { upsert: true }
                );
                console.log('📝 Pending payment created - requires manual resolution');
              } catch (pendingError: any) {
                console.error('❌ Failed to create pending payment:', pendingError.message);
              }

              break; // Don't credit if user not found
            }

            if (user) {
              console.log('👤 User found:', {
                userId: user._id,
                email: user.email,
                foundBy: userFoundBy,
              });

              // Idempotency: Stripe redelivers webhooks on timeout/5xx
              const claimed = await claimPaymentEvent(db, 'stripe', session.id);
              if (!claimed) {
                console.log('⏭️ Stripe session already processed, skipping:', session.id);
                break;
              }

              // Atomically increment totalCreditsEarned
              let updateResult;
              try {
                updateResult = await db
                  .collection('users')
                  .updateOne({ _id: user._id }, { $inc: { totalCreditsEarned: credits } });
              } catch (grantError) {
                await releasePaymentEvent(db, 'stripe', session.id);
                throw grantError;
              }

              if (updateResult.modifiedCount > 0) {
                console.log('✅ Credits added to user account:', {
                  userId: user._id,
                  creditsAdded: credits,
                  sessionId: session.id,
                  timestamp: new Date().toISOString(),
                });

                // Get updated user to log current total
                const updatedUser = await db.collection('users').findOne({ _id: user._id });
                if (updatedUser) {
                  console.log('📊 Updated total credits earned:', updatedUser.totalCreditsEarned);
                }

                const paymentIntentId =
                  typeof session.payment_intent === 'string'
                    ? session.payment_intent
                    : session.payment_intent?.id;

                await recordTransaction(db, {
                  userId: user._id,
                  type: 'purchase',
                  status: session.payment_status,
                  credits,
                  amount: session.amount_total ?? null,
                  currency: session.currency,
                  description: product?.name || 'Credit package',
                  stripeSessionId: session.id,
                  stripePaymentIntentId: paymentIntentId || undefined,
                  stripeCustomerId: customerId,
                });

                // Send credits purchased email
                try {
                  const { sendCreditsPurchasedEmail, isEmailConfigured } =
                    await import('../services/emailService.js');

                  if (isEmailConfigured() && updatedUser) {
                    const totalCredits =
                      (updatedUser.totalCreditsEarned || 0) +
                      Math.max(
                        0,
                        (updatedUser.monthlyCredits || 0) - (updatedUser.creditsUsed || 0)
                      );

                    await sendCreditsPurchasedEmail({
                      email: user.email,
                      name: user.name || undefined,
                      credits,
                      totalCredits,
                      amount: session.amount_total ?? undefined,
                      currency: session.currency ?? undefined,
                    });
                  } else if (!isEmailConfigured()) {
                    console.warn('Email service not configured. Credits purchased email not sent.');
                  }
                } catch (emailError: any) {
                  console.error('Error sending credits purchased email:', emailError);
                  // Don't fail the request if email fails, but log it
                }
              } else {
                console.warn('⚠️ Credit update returned 0 modified documents:', {
                  userId: user._id,
                });
              }
            } else {
              console.error('❌ User not found for credit purchase:', {
                customerId,
                customerEmail,
                sessionId: session.id,
              });
            }
          } catch (error: any) {
            console.error('❌ Error processing credit purchase:', {
              error: error.message,
              stack: error.stack,
              sessionId: session.id,
            });
            throw error; // 500 → o Stripe reenvia; a trava foi liberada no ponto da falha
          }
        } else {
          console.log('ℹ️ Checkout session is not for subscription or payment, skipping:', {
            mode: session.mode,
          });
        }
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;
        const subscriptionId = subscription.id;

        console.log('📥 Processing customer.subscription.updated event:', {
          subscriptionId,
          customerId,
          status: subscription.status,
        });

        try {
          // Get current user to check if plan changed
          const user = await db.collection('users').findOne({ stripeCustomerId: customerId });

          if (!user) {
            console.error('❌ User not found for subscription update:', {
              customerId,
              subscriptionId,
            });
            break;
          }

          console.log('👤 User found for subscription update:', {
            userId: user._id,
            currentTier: user.subscriptionTier,
            currentStatus: user.subscriptionStatus,
          });

          const currentTier = user?.subscriptionTier || 'free';
          // Período cujos créditos já foram entregues. `creditsResetDate` avança mesmo com a
          // assinatura em past_due; sem este marco, a renovação paga depois (past_due → active)
          // não zerava o uso do mês.
          const grantedPeriodEnd = user?.creditsPeriodEnd
            ? new Date(user.creditsPeriodEnd).getTime()
            : null;
          const currentPeriodEnd =
            grantedPeriodEnd ??
            (user?.creditsResetDate ? new Date(user.creditsResetDate).getTime() : null);
          const newPeriodEnd = ((subscription as any).current_period_end as number) * 1000;

          // Get plan info from Stripe metadata
          const planInfo = await getStripePlanInfo(subscriptionId);
          const tier = planInfo?.tier || 'premium';
          const monthlyCredits = planInfo?.monthlyCredits || 100;
          const creditsResetDate = calculateCreditsResetDate(subscription);

          // Check if subscription period renewed or plan changed
          const planChanged = tier !== currentTier;
          const periodRenewed = currentPeriodEnd && newPeriodEnd > currentPeriodEnd;

          console.log('📊 Subscription update details:', {
            planChanged,
            periodRenewed,
            oldTier: currentTier,
            newTier: tier,
            oldPeriodEnd: currentPeriodEnd ? new Date(currentPeriodEnd).toISOString() : null,
            newPeriodEnd: new Date(newPeriodEnd).toISOString(),
          });

          const updateData: any = {
            subscriptionStatus: subscription.status === 'active' ? 'active' : subscription.status,
            subscriptionEndDate: creditsResetDate,
            subscriptionTier: tier,
            monthlyCredits: monthlyCredits,
            creditsResetDate: creditsResetDate,
          };

          // Reset credits if period renewed or plan changed
          if (subscription.status === 'active' && (planChanged || periodRenewed)) {
            updateData.creditsUsed = 0;
            updateData.creditsPeriodEnd = new Date(newPeriodEnd);
            // creditsUsed now tracks ALL credits used (both earned and monthly)
            // When resetting, we only reset creditsUsed to 0
            // totalCreditsEarned is not affected (it was already deducted when used)
            console.log('🔄 Credits reset due to renewal or plan change');
          }

          // Agency tier: Stripe quantity = contracted active brands (brand quota).
          // Keep it in sync on every update; clear it when the plan is no longer agency.
          const updateOps: Record<string, any> = { $set: updateData };
          if (tier === 'agency' && planInfo?.quantity && planInfo.quantity >= 1) {
            updateData['metadata.agencyBrandQuantity'] = planInfo.quantity;
          } else if (tier !== 'agency' && user.metadata?.agencyBrandQuantity !== undefined) {
            updateOps.$unset = { 'metadata.agencyBrandQuantity': '' };
          }

          const updateResult = await db
            .collection('users')
            .updateOne({ stripeCustomerId: customerId }, updateOps);

          // Downgrade handling (brand billing): if the new plan/quantity leaves the
          // user with more active brands than allowed, record a 7-day grace window
          // instead of archiving anything now. Never blocks the webhook.
          enforceBrandQuotaOnDowngrade(user._id.toString()).catch((err: any) =>
            console.error('⚠️ enforceBrandQuotaOnDowngrade failed:', err?.message)
          );

          if (updateResult.modifiedCount > 0) {
            console.log('✅ Subscription updated successfully:', {
              userId: user._id,
              newStatus: updateData.subscriptionStatus,
              newTier: tier,
            });

            // Grant Boxy bonus downloads for active subscriptions
            if (subscription.status === 'active' && user.email) {
              grantBoxyDownloads(user.email, tier, subscriptionId).catch(() => {});
            }
          } else {
            console.warn('⚠️ Subscription update returned 0 modified documents:', {
              userId: user._id,
            });
          }
        } catch (error: any) {
          console.error('❌ Error processing customer.subscription.updated:', {
            error: error.message,
            stack: error.stack,
            subscriptionId,
            customerId,
          });
        }
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId = subscription.customer as string;

        console.log('📥 Processing customer.subscription.deleted event:', {
          subscriptionId: subscription.id,
          customerId,
        });

        try {
          const user = await db.collection('users').findOne({ stripeCustomerId: customerId });

          if (!user) {
            console.error('❌ User not found for subscription deletion:', { customerId });
            break;
          }

          console.log('👤 User found, canceling subscription:', {
            userId: user._id,
            currentStatus: user.subscriptionStatus,
          });

          // Reset to free tier with 4 monthly credits
          const freeCreditsResetDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

          const updateResult = await db.collection('users').updateOne(
            { stripeCustomerId: customerId },
            {
              $set: {
                subscriptionStatus: 'canceled',
                subscriptionTier: 'free',
                stripeSubscriptionId: null,
                monthlyCredits: FREE_MONTHLY_CREDITS,
                creditsUsed: 0,
                creditsResetDate: freeCreditsResetDate,
              },
            }
          );

          if (updateResult.modifiedCount > 0) {
            console.log('✅ Subscription canceled successfully:', {
              userId: user._id,
              creditsResetDate: freeCreditsResetDate.toISOString(),
            });

            // Revoke Boxy bonus downloads on cancellation
            if (user.email) {
              revokeBoxyDownloads(user.email, subscription.id).catch(() => {});
            }

            // Downgrade handling (brand billing): back to free tier — record the
            // 7-day grace window for excess active brands (never archives now).
            enforceBrandQuotaOnDowngrade(user._id.toString()).catch((err: any) =>
              console.error('⚠️ enforceBrandQuotaOnDowngrade failed:', err?.message)
            );
          } else {
            console.warn('⚠️ Subscription cancellation returned 0 modified documents:', {
              userId: user._id,
            });
          }
        } catch (error: any) {
          console.error('❌ Error processing customer.subscription.deleted:', {
            error: error.message,
            stack: error.stack,
            customerId,
          });
        }
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = invoice.customer as string;

        console.log('📥 Processing invoice.payment_succeeded event:', {
          invoiceId: invoice.id,
          customerId,
        });

        try {
          const subscriptionId = (invoice as any).subscription
            ? typeof (invoice as any).subscription === 'string'
              ? (invoice as any).subscription
              : (invoice as any).subscription?.id
            : null;

          if (subscriptionId) {
            const user = await db.collection('users').findOne({ stripeCustomerId: customerId });

            if (!user) {
              console.error('❌ User not found for invoice payment succeeded:', { customerId });
              break;
            }

            console.log('✅ Updating user subscription status to active:', { userId: user._id });

            const updateResult = await db.collection('users').updateOne(
              { stripeCustomerId: customerId },
              {
                $set: {
                  subscriptionStatus: 'active',
                },
              }
            );

            if (updateResult.modifiedCount > 0) {
              console.log('✅ Subscription status updated to active:', { userId: user._id });
            }
          } else {
            console.log('ℹ️ Invoice is not for a subscription, skipping');
          }
        } catch (error: any) {
          console.error('❌ Error processing invoice.payment_succeeded:', {
            error: error.message,
            stack: error.stack,
            customerId,
          });
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const customerId = invoice.customer as string;

        console.log('📥 Processing invoice.payment_failed event:', {
          invoiceId: invoice.id,
          customerId,
        });

        try {
          const subscriptionId = (invoice as any).subscription
            ? typeof (invoice as any).subscription === 'string'
              ? (invoice as any).subscription
              : (invoice as any).subscription?.id
            : null;

          if (subscriptionId) {
            const user = await db.collection('users').findOne({ stripeCustomerId: customerId });

            if (!user) {
              console.error('❌ User not found for invoice payment failed:', { customerId });
              break;
            }

            console.log('⚠️ Updating user subscription status to past_due:', { userId: user._id });

            const updateResult = await db.collection('users').updateOne(
              { stripeCustomerId: customerId },
              {
                $set: {
                  subscriptionStatus: 'past_due',
                },
              }
            );

            if (updateResult.modifiedCount > 0) {
              console.log('✅ Subscription status updated to past_due:', { userId: user._id });
            }
          } else {
            console.log('ℹ️ Invoice is not for a subscription, skipping');
          }
        } catch (error: any) {
          console.error('❌ Error processing invoice.payment_failed:', {
            error: error.message,
            stack: error.stack,
            customerId,
          });
        }
        break;
      }

      // Reembolso e chargeback tiram o acesso ao produto avulso. Os dois eventos
      // precisam estar ASSINADOS no endpoint de webhook do Stripe.
      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge;
        // Reembolso parcial também dispara este evento; só o total revoga.
        if (!charge.refunded) {
          console.log('ℹ️ Partial refund, access kept:', { chargeId: charge.id });
          break;
        }
        // Crédito primeiro: só depende do banco, então uma falha na API do Stripe (revogação
        // de produto) não impede a retirada.
        await clawbackCreditsForPayment(db, charge.payment_intent, 'refund', event.id);
        await revokeProductForPayment(charge.payment_intent, 'refund', event.id);
        break;
      }

      case 'charge.dispute.created': {
        const dispute = event.data.object as Stripe.Dispute;
        await clawbackCreditsForPayment(db, dispute.payment_intent, 'dispute', event.id);
        await revokeProductForPayment(dispute.payment_intent, 'dispute', event.id);
        break;
      }
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Webhook handler error:', error);
    res.status(500).json({ error: 'Webhook handler failed' });
  }
});

/**
 * E-mail do checkout bate com o do cadastro mesmo com caixa diferente ("Joao@" x "joao@").
 * `$in` (e não regex) pra continuar usando o índice de email. Só aceita string: o e-mail vem
 * do corpo do webhook, e um objeto ali ({ $ne: null }) virava injeção de consulta no Mongo.
 */
function emailMatch(email: unknown) {
  const raw = typeof email === 'string' ? email.trim() : '';
  if (!raw) return { $in: [] as string[] }; // não bate em ninguém
  return { $in: [raw, raw.toLowerCase()] };
}

// ========== ABACATEPAY ENDPOINTS ==========

// Create PIX payment using AbacatePay (alternative to Stripe PIX)
router.post(
  '/create-abacate-pix',
  paymentRateLimiter,
  verifyBotId,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      // Check if AbacatePay is configured
      if (!abacatepayService.isConfigured()) {
        console.error('❌ AbacatePay is not configured. ABACATEPAY_API_KEY is missing.');
        return res.status(503).json({
          error: 'PIX payment service is not available. Please contact support.',
          code: 'SERVICE_NOT_CONFIGURED',
        });
      }

      const { credits, currency, taxId } = req.body || {};

      if (!credits || credits <= 0) {
        return res.status(400).json({ error: 'Invalid credits amount' });
      }

      if (currency !== 'BRL') {
        return res.status(400).json({ error: 'PIX is only available for BRL currency' });
      }

      // Get credit package info
      const creditPackage = getCreditPackage(credits);
      if (!creditPackage) {
        return res.status(400).json({ error: 'Credit package not found' });
      }

      const price = getCreditPackagePrice(credits, currency);
      if (!price || price <= 0) {
        return res.status(400).json({ error: 'Invalid price for credit package' });
      }

      const userId = req.userId!;

      // Get user info using Prisma
      let user = await prisma.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        console.error('❌ User not found:', userId);
        return res.status(404).json({ error: 'User not found' });
      }

      // Get or create abacateCustomerId
      // AbacatePay uses email as customer identifier, so we'll use email if no customer ID exists
      let abacateCustomerId = user.abacateCustomerId;

      // Save taxId to user profile if not already saved
      const taxIdNumbers = taxId ? taxId.replace(/\D/g, '') : '';
      const updateData: { taxId?: string; abacateCustomerId?: string } = {};

      if (!user.taxId && taxIdNumbers) {
        updateData.taxId = taxIdNumbers;
      }

      if (!abacateCustomerId && user.email) {
        // Use email as abacateCustomerId identifier (AbacatePay doesn't have separate customer API like Stripe)
        // The customer is created inline with the billing
        abacateCustomerId = user.email;
        updateData.abacateCustomerId = abacateCustomerId;
      }

      // Update user with abacateCustomerId and/or taxId if needed using Prisma
      if (Object.keys(updateData).length > 0) {
        await prisma.user.update({
          where: { id: userId },
          data: updateData,
        });
        console.log('✅ Updated user profile:', Object.keys(updateData));

        // Update local user object for use below
        if (updateData.taxId) {
          user = { ...user, taxId: updateData.taxId };
        }
        if (updateData.abacateCustomerId) {
          user = { ...user, abacateCustomerId: updateData.abacateCustomerId };
        }
      }

      // Convert price to cents (minor units)
      const amountInCents = Math.round(price * 100);

      console.log('🔗 Creating AbacatePay PIX payment:', {
        userId,
        credits,
        price,
        amountInCents,
        currency,
        userEmail: user.email,
        abacateCustomerId,
      });

      // Create payment with AbacatePay
      // Note: customerCellphone is optional and defaults to empty string if not provided
      // According to AbacatePay docs, if customer object is sent, all fields are required
      // But we use empty string as fallback which should work for PIX payments
      const payment = await abacatepayService.createPayment({
        credits,
        amount: amountInCents,
        customerEmail: user.email || '',
        customerName: user.name || user.email?.split('@')[0] || 'Cliente',
        customerCellphone: '', // Optional - using empty string as fallback
        customerTaxId: taxIdNumbers,
        userId: userId,
      });

      console.log('✅ AbacatePay payment created:', payment.id);

      // Store payment reference in database for tracking
      // Note: Still using MongoDB direct for payments collection (not migrated to Prisma yet)
      await connectToMongoDB();
      const db = getDb();
      await db.collection('payments').insertOne({
        userId: new ObjectId(userId),
        billId: payment.id,
        provider: 'abacatepay',
        type: 'credit_purchase',
        credits,
        amount: amountInCents,
        currency: 'BRL',
        status: payment.status,
        createdAt: new Date(),
      });

      res.json({
        billId: payment.id,
        sessionId: payment.id, // Use same ID for compatibility
        url: payment.url,
        qrCode: payment.qrCode,
        pixCode: payment.pixCode,
        status: payment.status,
        expiresAt: payment.expiresAt,
        provider: 'abacatepay',
      });
    } catch (error: any) {
      console.error('❌ AbacatePay payment creation error:', error);

      // Provide more specific error messages
      let statusCode = 500;
      let errorMessage = error.message || 'Failed to create AbacatePay payment';

      if (
        error.message?.includes('not configured') ||
        error.message?.includes('ABACATEPAY_API_KEY')
      ) {
        statusCode = 503;
        errorMessage = 'PIX payment service is not available. Please contact support.';
      }

      res.status(statusCode).json({
        error: errorMessage,
        code: statusCode === 503 ? 'SERVICE_NOT_CONFIGURED' : 'PAYMENT_CREATION_FAILED',
      });
    }
  }
);

// Get AbacatePay payment status and PIX details
router.get(
  '/abacate-pix-status/:billId',
  apiRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      const { billId } = req.params;
      const userId = req.userId!;

      if (!billId) {
        return res.status(400).json({ error: 'Bill ID is required' });
      }

      // Validate billId format to prevent NoSQL injection
      const billIdValidation = validateSafeId(billId);
      if (!billIdValidation.valid) {
        return res.status(400).json({ error: `Invalid bill ID format: ${billIdValidation.error}` });
      }

      // Verify user owns this payment
      await connectToMongoDB();
      const db = getDb();
      const payment = await db.collection('payments').findOne({
        billId,
        userId: new ObjectId(userId),
      });

      if (!payment) {
        return res.status(403).json({ error: 'Unauthorized access to this payment' });
      }

      // Get status from AbacatePay
      try {
        const status = await abacatepayService.getPaymentStatus(billId);

        res.json({
          billId: status.id,
          sessionId: status.id,
          status: status.status,
          pixCode: status.pixCode,
          qrCode: status.qrCode,
          expiresAt: status.expiresAt,
          paidAt: status.paidAt,
          amount: status.amount,
          provider: 'abacatepay',
        });
      } catch (error: any) {
        // If billing not found, return expired status instead of error
        if (error.message && error.message.includes('not found')) {
          // Use structured logging to avoid format string vulnerability
          console.warn('⚠️ Billing not found - returning expired status:', {
            billId: String(billId),
          });
          return res.json({
            billId,
            sessionId: billId,
            status: 'expired',
            pixCode: undefined,
            qrCode: undefined,
            expiresAt: undefined,
            paidAt: undefined,
            amount: 0,
            provider: 'abacatepay',
          });
        }
        throw error;
      }
    } catch (error: any) {
      console.error('❌ Error getting AbacatePay payment status:', error);
      res.status(500).json({
        error: error.message || 'Failed to get payment status',
      });
    }
  }
);

// AbacatePay webhook handler
router.post('/abacate-webhook', webhookRateLimiter, async (req, res) => {
  try {
    // Validate webhook secret if configured
    // AbacatePay sends the secret as a query parameter in the URL
    // Support multiple variable name variations for compatibility
    const abacateWebhookSecret =
      process.env.ABACATE_WEBHOOK_SECRET ||
      process.env.ABACATEPAY_WEBHOOK_SECRET ||
      process.env.ABACATEPAY_WEBHHOOK_SECRET; // Support typo variant
    const webhookSecret = req.query.secret as string | undefined;

    if (abacateWebhookSecret) {
      if (!webhookSecret || webhookSecret !== abacateWebhookSecret) {
        console.error('❌ AbacatePay webhook secret validation failed', {
          hasSecret: !!webhookSecret,
          secretMatch: webhookSecret === abacateWebhookSecret,
        });
        return res.status(401).json({ error: 'Invalid webhook secret' });
      }
      console.log('✅ AbacatePay webhook secret validated');
    } else {
      console.warn('⚠️ ABACATE_WEBHOOK_SECRET not configured - webhook validation disabled');
    }

    await connectToMongoDB();
    const db = getDb();

    // Use abacatepay service to process webhook
    const result = await abacatepayService.processWebhook(req.body, db);

    if (result.success) {
      console.log('✅ AbacatePay webhook processed successfully:', result.message);
      return res.status(200).json({ success: true, message: result.message });
    } else {
      console.error('❌ AbacatePay webhook processing failed:', result.message);
      // AbacatePay documentation says to return 200 even on some failures to avoid retries
      return res.status(200).json({ success: false, message: result.message });
    }
  } catch (error: any) {
    console.error('❌ AbacatePay webhook error:', error);
    res.status(500).json({ error: 'Webhook handler failed' });
  }
});

// Get pending payments (for authenticated users)
router.get('/pending-payments', authenticate, async (req: AuthRequest, res, next) => {
  try {
    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;

    // Get user to check email
    const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Find pending payments by email or allow admin to see all
    const query: any = { resolved: false };

    // Regular users can only see their own pending payments (by email)
    // Admins can see all (you can add admin check here if needed)
    if (user.email) {
      query.customerEmail = user.email;
    }

    const pendingPayments = await db
      .collection('pending_payments')
      .find(query)
      .sort({ timestamp: -1 })
      .toArray();

    res.json({ pendingPayments });
  } catch (error: any) {
    console.error('❌ Error fetching pending payments:', error);
    next(error);
  }
});

// Resolve pending payment (associate with user)
router.post(
  '/resolve-pending-payment',
  paymentRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;
      const { sessionId } = req.body;

      if (!sessionId || typeof sessionId !== 'string') {
        return res.status(400).json({ error: 'Session ID is required and must be a string' });
      }

      // Get user
      const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Peek first so we can enforce ownership before claiming
      const pendingPeek = await db.collection('pending_payments').findOne({
        sessionId,
        resolved: false,
      });

      if (!pendingPeek) {
        return res.status(404).json({ error: 'Pending payment not found or already resolved' });
      }

      // Ownership check: the payment's customer email must match the
      // requesting account — otherwise any authenticated user who learns a
      // sessionId could claim someone else's credits.
      // Sem e-mail no pagamento não há como provar o dono: só resolução manual (admin).
      // Antes, e-mail nulo pulava a checagem e qualquer logado com o sessionId resgatava.
      const paymentEmail = String(pendingPeek.customerEmail || '').toLowerCase();
      if (!paymentEmail || String(user.email || '').toLowerCase() !== paymentEmail) {
        console.warn('🚫 Email mismatch in pending payment resolution — denied:', {
          userId: user._id,
          userEmail: user.email,
          paymentEmail: pendingPeek.customerEmail,
        });
        return res.status(403).json({ error: 'This payment belongs to a different account' });
      }

      // Atomically claim the pending payment BEFORE crediting so concurrent
      // requests cannot double-credit
      const claimResult = await db.collection('pending_payments').findOneAndUpdate(
        { sessionId, resolved: false },
        {
          $set: {
            resolved: true,
            resolvedUserId: user._id,
            resolvedAt: new Date(),
          },
        }
      );
      const pendingPayment = claimResult?.value ?? claimResult;
      if (!pendingPayment || !pendingPayment.credits) {
        return res.status(404).json({ error: 'Pending payment not found or already resolved' });
      }

      // Credit the user
      let updateResult;
      try {
        updateResult = await db
          .collection('users')
          .updateOne({ _id: user._id }, { $inc: { totalCreditsEarned: pendingPayment.credits } });
      } catch (creditError) {
        // Roll back the claim so the user can retry
        await db
          .collection('pending_payments')
          .updateOne(
            { sessionId },
            { $set: { resolved: false }, $unset: { resolvedUserId: '', resolvedAt: '' } }
          );
        throw creditError;
      }

      if (updateResult.modifiedCount > 0) {
        console.log('✅ Pending payment resolved:', {
          sessionId,
          userId: user._id,
          credits: pendingPayment.credits,
        });

        res.json({
          success: true,
          credits: pendingPayment.credits,
          message: 'Payment resolved and credits added',
        });
      } else {
        // User document not modified — roll back the claim so it can be retried
        await db
          .collection('pending_payments')
          .updateOne(
            { sessionId },
            { $set: { resolved: false }, $unset: { resolvedUserId: '', resolvedAt: '' } }
          );
        return res.status(500).json({ error: 'Failed to credit user account' });
      }
    } catch (error: any) {
      console.error('❌ Error resolving pending payment:', error);
      next(error);
    }
  }
);

export default router;
