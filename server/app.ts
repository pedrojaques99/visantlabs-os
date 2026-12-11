import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Sentry } from './lib/sentry.js';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import mockupRoutes from './routes/mockups.js';
import mockupTagRoutes from './routes/mockupTags.js';
import authRoutes from './routes/auth.js';
import magicLinkRoutes from './routes/magicLink.js';
import healthRoutes from './routes/health.js';
import paymentRoutes from './routes/payments.js';
import adminRoutes from './routes/admin.js';
import adminAnalyticsRoutes from './routes/adminAnalytics.js';
import adminClubRoutes from './routes/adminClub.js';
import adminSuporteRoutes from './routes/adminSuporte.js';
import clubVincularRoutes from './routes/clubVincular.js';
import brandingRoutes from './routes/branding.js';
import feedbackRoutes from './routes/feedback.js';
import canvasRoutes from './routes/canvas.js';
import imagesRoutes from './routes/images.js';
import waitlistRoutes from './routes/waitlist.js';
import usageRoutes from './routes/usage.js';
import videoRoutes from './routes/video.js';
import renderRoutes from './routes/render.js';
import sequencerRoutes from './routes/sequencer.js';
import moodboardRoutes from './routes/moodboard.js';
import communityRoutes from './routes/community.js';
import toolPresetsRoutes from './routes/toolPresets.js';
import storageRoutes from './routes/storage.js';
import usersRoutes from './routes/users.js';
import expertRoutes from './routes/expert.js';
import telemetryRoutes from './routes/telemetry.js';
import analyticsRoutes from './routes/analytics.js';
import llmsRoutes from './routes/llms.js';
import appRoutes from './routes/apps.js';
import referralRoutes from './routes/referral.js';
import { installProviderAlerts } from './lib/providerAlerts.js';
import budgetRoutes from './routes/budget.js';
import visantTemplatesRoutes from './routes/visant-templates.js';
import workflowRoutes from './routes/workflows.js';
import nodeBuilderRoutes from './routes/node-builder.js';
import playgroundRoutes from './routes/playground.js';
import aiRoutes from './routes/ai.js';
import aiJsonRoutes from './routes/aiJson.js';
import figmaRoutes from './routes/figma.js';
import pluginRoutes from './routes/plugin.js';
import imagelabRoutes from './routes/imagelab.js';
import brandGuidelinesRoutes from './routes/brand-guidelines.js';
import pdfExtractRoutes from './routes/pdf-extract.js';
import pdfRoutes from './routes/pdf.js';
import creativeRoutes from './routes/creative.js';
import creativeProjectsRoutes from './routes/creative-projects.js';
import docsRoutes from './routes/docs.js';
import surpriseMeRoutes from './routes/surprise-me.js';
import brandIntelligenceRoutes from './routes/brandIntelligence.js';
import rpcRoutes from './routes/rpc.js';
import adminChatRoutes from './routes/adminChat.js';
import copilotRoutes from './routes/copilot.js';
import chatRoutes from './routes/chat.js';
import apiKeysRoutes from './routes/apiKeys.js';
import pipelineRoutes from './routes/pipeline.js';
import campaignRoutes from './routes/campaign.js';
import campaignsCrudRoutes from './routes/campaigns-crud.js';
import namingSessionsRoutes from './routes/naming-sessions.js';
import contentStudioRoutes from './routes/contentStudio.js';
import oauthRoutes from './routes/oauth.js';
import liveblocksRoutes from './routes/liveblocks.js';
import studio3dRoutes from './routes/studio3d.js';
import traceRoutes from './routes/trace.js';
import openapiRoutes from './routes/openapi.js';
import billingRoutes from './routes/billing.js';
import webhookRoutes from './routes/webhooks.js';
import cronRoutes from './routes/cron.js';
import sessionsRoutes from './routes/sessions.js';
import totpRoutes from './routes/totp.js';
import internalRoutes from './routes/internal.js';
import visualSearchRoutes from './routes/visual-search.js';
import referencesRoutes from './routes/references.js';
import devIconsRoutes from './routes/devIcons.js';
import psdRenderRoutes from './routes/psdRender.js';
import benchmarkRoutes from './routes/benchmark.js';

import { errorHandler } from './middleware/errorHandler.js';
import { detectAgent } from './middleware/agentContent.js';
import { requestContext } from './middleware/requestContext.js';

import {
  createPlatformMcpServer,
  setMcpUserId,
  setMcpScopes,
  getMcpToolNames,
  getMcpToolCount,
  scopeForTool,
} from './mcp/platform-mcp.js';
import { trackMcpValidationFailures } from './mcp/mcp-tracking.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { authenticateApiKey } from './middleware/apiKeyAuth.js';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from './utils/jwtSecret.js';
import { flagEnabled } from './lib/featureFlags.js';
import {
  API_BASE_URL,
  FRONTEND_BASE_URL,
  MCP_ENDPOINT,
  MCP_SCOPES,
  MCP_SPEC_VERSION,
  MCP_HINTS,
  DEVICE_CODE_GRANT,
  isIdentityOnly,
} from './lib/mcp-constants.js';

export function createApp() {
  // Provider outage → e-mail the admins (circuit breaker hook, idempotent).
  installProviderAlerts();
  const app = express();
  app.set('trust proxy', 1);

  // ── Security Headers & Performance ───────────────────────────────────────
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            'https://www.googletagmanager.com',
            'https://www.google-analytics.com',
            'https://*.himetrica.com',
            'https://*.hcaptcha.com',
            'https://js.stripe.com',
          ],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: [
            "'self'",
            'https://fonts.googleapis.com',
            'https://fonts.gstatic.com',
            'https://api.visantlabs.com',
            'https://www.visantlabs.com',
            'https://www.google-analytics.com',
            'https://www.googletagmanager.com',
            'https://*.google.com',
            'https://*.r2.cloudflarestorage.com',
            'https://*.r2.dev',
            'https://raw.githack.com',
            'https://raw.githubusercontent.com',
            'https://*.himetrica.com',
            'wss://api.visantlabs.com',
            'https://api.hcaptcha.com',
            'https://api.stripe.com',
            'https://api.figma.com',
            'https://api.dicebear.com',
            'https://api.abacatepay.com',
            'https://api-singapore.klingai.com',
            'https://ark.ap-southeast-1.byteplusapi.com',
            'https://google.serper.dev',
            'https://storage.googleapis.com',
            'https://api.qrserver.com',
            'https://*.sentry.io',
            ...(process.env.NODE_ENV !== 'production'
              ? ['http://localhost:*', 'ws://localhost:*']
              : []),
          ],
          frameSrc: [
            'https://accounts.google.com',
            'https://www.visantlabs.com',
            'https://*.hcaptcha.com',
            'https://js.stripe.com',
            'https://www.abacatepay.com',
            'data:',
            'blob:',
          ],
          mediaSrc: ["'self'", 'blob:', 'data:'],
          formAction: [
            "'self'",
            'https://api.visantlabs.com',
            'https://www.visantlabs.com',
            'https://claude.ai',
            // ChatGPT connector OAuth redirects the consent form to chatgpt.com.
            'https://chatgpt.com',
            'https://chat.openai.com',
            // Vitrine @visant/ui (Brand Connect) receives the code at /callback.
            'https://ui.visantlabs.com',
            'http://localhost:*',
            // Desktop MCP clients (OpenBot, etc.) use a loopback IP redirect (RFC 8252).
            'http://127.0.0.1:*',
          ],
          objectSrc: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(compression());

  // ── CORS ─────────────────────────────────────────────────────────────────
  const envFrontendOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((u) => u.trim())
    : ['http://localhost:3000', 'http://localhost:3002'];

  // Production web origins — always allowed regardless of FRONTEND_URL, so users on
  // the www subdomain aren't CORS-blocked when auth calls hit api.visantlabs.com.
  // Kept in sync with validateMcpOrigin() and the helmet/vercel.json CSP allowlists.
  const productionWebOrigins = [
    'https://visantlabs.com',
    'https://www.visantlabs.com',
    'https://app.visantlabs.com',
    // Vitrine @visant/ui: troca o código PKCE em /oauth/token e lê /api/brand-guidelines do browser.
    'https://ui.visantlabs.com',
  ];

  const claudeOrigins = [
    'https://claude.ai',
    'https://www.claude.ai',
    'https://console.anthropic.com',
    'https://api.anthropic.com',
  ];

  // ChatGPT connector (MCP) — OAuth consent + MCP calls come from these origins.
  const openaiOrigins = [
    'https://chatgpt.com',
    'https://chat.openai.com',
    'https://platform.openai.com',
  ];

  const devOrigins = [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:3002',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001',
    'http://127.0.0.1:3002',
    'http://127.0.0.1:5173',
  ];

  const selfOrigin = API_BASE_URL; // OAuth login page is served from the API domain
  const allAllowedOrigins = [
    ...new Set([
      ...envFrontendOrigins,
      ...productionWebOrigins,
      ...claudeOrigins,
      ...openaiOrigins,
      ...devOrigins,
      selfOrigin,
    ]),
  ];

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || origin === 'null') return callback(null, true);
        if (allAllowedOrigins.includes(origin)) return callback(null, origin);
        if (process.env.NODE_ENV !== 'production') {
          if (
            origin.startsWith('http://localhost:') ||
            origin.startsWith('http://127.0.0.1:') ||
            origin.includes('ngrok')
          ) {
            return callback(null, origin);
          }
        }
        console.warn(`⚠️  CORS blocked origin: ${origin}`);
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Accept',
        'MCP-Session-Id',
        'MCP-Protocol-Version',
        // Studio 3D video export streams frames with a chunk-offset header.
        'X-Frame-Start',
      ],
      exposedHeaders: ['MCP-Session-Id'],
    })
  );

  // ── Body parsers & Rate Limiting ─────────────────────────────────────────
  const routePrefix = process.env.VERCEL ? '' : '/api';

  // Servidores nossos que chamam a API em nome de muitos usuários (ex.: o jogo Builder World
  // na mesma VPS do Coolify) saem todos por UM IP: o limite por IP derrubava o login de todo
  // mundo depois de ~250 entradas em 15 min. Lista explícita por env, nunca curinga.
  const trustedServerIps = new Set(
    (process.env.RATE_LIMIT_TRUSTED_IPS || '')
      .split(',')
      .map((ip) => ip.trim())
      .filter(Boolean)
  );

  // Global API Rate Limiter
  const globalApiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // 1000 requests per average user IP
    message: { error: 'Too many requests from this IP. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => {
      // Skip rate limit for internal health checks if needed
      if (req.path.includes('/health')) return true;
      if (trustedServerIps.has(req.ip ?? '')) return true;
      // Local dev from the same machine (screen sweeps, Playwright): one run opens 150 screens and
      // used to lock the dev server out for 15 min. Never applies in production.
      return (
        process.env.NODE_ENV !== 'production' &&
        ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip ?? '')
      );
    },
  });

  app.use(`${routePrefix}/`, globalApiLimiter);

  // Webhooks need raw body — register BEFORE json parser
  app.use(`${routePrefix}/payments/webhook`, express.raw({ type: 'application/json' }));
  app.use(`${routePrefix}/liveblocks/webhook`, express.raw({ type: 'application/json' }));

  app.use(express.json({ limit: '300mb' }));
  app.use(express.urlencoded({ extended: true, limit: '300mb' }));

  // Correlation ID + request-scoped Pino logger (X-Request-Id in/out)
  app.use(requestContext);

  // Agent detection
  app.use(detectAgent);

  // Request logging (dev/debug only; silent in tests) — superseded by requestContext,
  // kept behind DEBUG for raw-url visibility during local troubleshooting.
  if (process.env.DEBUG && process.env.NODE_ENV !== 'test') {
    app.use((req, _res, next) => {
      console.log('Request:', {
        method: String(req.method),
        url: String(req.url),
        originalUrl: String(req.originalUrl),
      });
      next();
    });
  }

  // Vercel path normalization
  if (process.env.VERCEL) {
    app.use((req, _res, next) => {
      if (req.url?.startsWith('/api/')) {
        req.url = req.url.replace(/^\/api/, '');
      } else if (req.url?.startsWith('/api')) {
        req.url = req.url.replace(/^\/api/, '') || '/';
      }
      next();
    });
  }

  // ── Routes ───────────────────────────────────────────────────────────────
  // Root-level (no /api prefix)
  app.use('/', llmsRoutes);

  // Feature routes — keep this list sorted and flat for grep-ability
  const mounts: Array<[string, express.Router]> = [
    ['/auth', authRoutes],
    ['/auth/magic-link', magicLinkRoutes],
    ['/mockups', mockupRoutes],
    ['/mockup-tags', mockupTagRoutes],
    ['/payments', paymentRoutes],
    ['/health', healthRoutes],
    ['/admin', adminRoutes],
    ['/admin', adminAnalyticsRoutes],
    ['/admin/club', adminClubRoutes],
    ['/admin/suporte', adminSuporteRoutes],
    ['/club/vincular', clubVincularRoutes],
    ['/branding', brandingRoutes],
    ['/feedback', feedbackRoutes],
    ['/canvas', canvasRoutes],
    ['/images', imagesRoutes],
    ['/waitlist', waitlistRoutes],
    ['/usage', usageRoutes],
    ['/video', videoRoutes],
    ['/render', renderRoutes],
    ['/sequencer', sequencerRoutes],
    ['/moodboard', moodboardRoutes],
    ['/community', communityRoutes],
    ['/tool-presets', toolPresetsRoutes],
    ['/storage', storageRoutes],
    ['/users', usersRoutes],
    ['/apps', appRoutes],
    ['/referral', referralRoutes],
    ['/budget', budgetRoutes],
    ['/visant-templates', visantTemplatesRoutes],
    ['/workflows', workflowRoutes],
    ['/node-builder', nodeBuilderRoutes],
    // Playground desligado (2026-12): tela fraca e o estorno dele gerava crédito do nada
    // (docs/PAYMENTS-AUDIT-2026-12.md). Sem a rota, as tools MCP playground-* também param,
    // porque fazem proxy pra cá. Religar: FEATURE_PLAYGROUND=true.
    ...(flagEnabled('FEATURE_PLAYGROUND')
      ? [['/playground', playgroundRoutes] as [string, typeof playgroundRoutes]]
      : []),
    // POST /api/ai/json (texto estruturado para apps) — arquivo próprio, ai.ts já é grande.
    ['/ai', aiJsonRoutes],
    ['/ai', aiRoutes],
    ['/figma', figmaRoutes],
    ['/plugin', pluginRoutes],
    ['/brand-guidelines', brandGuidelinesRoutes],
    ['/pdf-extract', pdfExtractRoutes],
    ['/pdf', pdfRoutes],
    ['/creative', creativeRoutes],
    ['/creative-projects', creativeProjectsRoutes],
    ['/campaigns', campaignsCrudRoutes],
    ['/naming-sessions', namingSessionsRoutes],
    ['/docs', docsRoutes],
    ['/surprise-me', surpriseMeRoutes],
    ['/brand-intelligence', brandIntelligenceRoutes],
    ['/expert', expertRoutes],
    ['/admin-chat', adminChatRoutes],
    ['/chat', chatRoutes],
    ['/telemetry', telemetryRoutes],
    ['/analytics', analyticsRoutes],
    ['/rpc', rpcRoutes],
    ['/api-keys', apiKeysRoutes],
    ['/pipeline', pipelineRoutes],
    ['/canvas/generate-campaign', campaignRoutes],
    ['/content-studio', contentStudioRoutes],
    ['/liveblocks', liveblocksRoutes],
    ['/imagelab', imagelabRoutes],
    ['/studio3d', studio3dRoutes],
    ['/trace', traceRoutes],
    ['/billing', billingRoutes],
    ['/webhooks', webhookRoutes],
    ['/cron', cronRoutes],
    ['/sessions', sessionsRoutes],
    ['/totp', totpRoutes],
    ['/internal', internalRoutes],
    ['/visual-search', visualSearchRoutes],
    ['/references', referencesRoutes],
    ['/psd-render', psdRenderRoutes],
    ['/benchmark', benchmarkRoutes],
    // Dev-only: picker de ícones grava no barrel. O router se auto-bloqueia
    // fora de dev, mas só montamos quando não é produção por garantia.
    ...(process.env.NODE_ENV !== 'production'
      ? [['/dev-icons', devIconsRoutes] as [string, typeof devIconsRoutes]]
      : []),
  ];

  // OpenAPI spec — public, no auth required
  app.use(`${routePrefix}`, openapiRoutes);

  for (const [path, router] of mounts) {
    app.use(`${routePrefix}${path}`, router);
  }

  // Brand Copilot — Fase 1 do revenue realignment, atrás de flag (default OFF).
  // Kill-switch: desligar FEATURE_COPILOT e o comportamento antigo volta.
  if (flagEnabled('FEATURE_COPILOT')) {
    app.use(`${routePrefix}/copilot`, copilotRoutes);
    app.use(`${routePrefix}/v1/copilot`, copilotRoutes);
  }

  // ── API v1 alias — /api/v1/* mirrors /api/* for versioned access ────────
  app.use(`${routePrefix}/v1`, openapiRoutes);
  for (const [path, router] of mounts) {
    app.use(`${routePrefix}/v1${path}`, router);
  }

  app.use('/', oauthRoutes);

  // ── MCP Discovery ────────────────────────────────────────────────────────
  app.get('/.well-known/mcp.json', (_req, res) => {
    res.json({
      mcpVersion: MCP_SPEC_VERSION,
      name: 'Visant Labs',
      description:
        'AI-powered design platform for mockups, branding, creative studio, and image generation.',
      endpoint: MCP_ENDPOINT,
      transport: ['streamable-http'],
      authentication: {
        type: 'oauth2',
        authorization_url: `${API_BASE_URL}/.well-known/oauth-authorization-server`,
        token_url: `${API_BASE_URL}/oauth/token`,
        registration_url: `${API_BASE_URL}/oauth/register`,
        revocation_url: `${API_BASE_URL}/oauth/revoke`,
        device_authorization_endpoint: `${API_BASE_URL}/oauth/device/code`,
        grant_types_supported: ['authorization_code', 'refresh_token', DEVICE_CODE_GRANT],
        scopes: [...MCP_SCOPES],
      },
      protocol_hint: MCP_HINTS.protocolHintCompact(MCP_ENDPOINT, MCP_SPEC_VERSION),
      capabilities: ['tools', 'prompts', 'resources'],
      toolCount: getMcpToolCount(),
      docsUrl: `${API_BASE_URL}/llms-full.txt`,
    });
  });

  // ── Platform MCP (Streamable HTTP + legacy SSE) ──────────────────────────
  const legacySseTransports = new Map<string, SSEServerTransport>();
  const legacyMcpServer = createPlatformMcpServer();

  const validateMcpOrigin = (req: express.Request): boolean => {
    const origin = req.headers.origin;
    if (!origin) return true;
    const claudeDomains = [
      'https://claude.ai',
      'https://www.claude.ai',
      'https://console.anthropic.com',
      'https://api.anthropic.com',
    ];
    const visantDomains = [
      'https://visantlabs.com',
      'https://www.visantlabs.com',
      'https://vsn-mockup-machine.vercel.app',
      'https://app.visantlabs.com',
    ];
    const envOrigins = [
      process.env.FRONTEND_URL,
      process.env.VITE_API_URL,
      process.env.VITE_FRONTEND_URL,
    ]
      .filter(Boolean)
      .flatMap((url) => (url as string).split(',').map((u) => u.trim()))
      .filter(Boolean);
    const allowed = [...claudeDomains, ...openaiOrigins, ...visantDomains, ...envOrigins];
    if (process.env.NODE_ENV !== 'production') {
      if (origin.includes('localhost') || origin.includes('127.0.0.1') || origin.includes('ngrok'))
        return true;
    }
    return allowed.some((a) => origin.startsWith(a));
  };

  const authenticateMcpRequest = async (req: express.Request): Promise<boolean> => {
    const authReq = req as any;
    authReq.userId = undefined;
    authReq.userEmail = undefined;
    authReq.insufficientScope = false;
    authReq.mcpScopes = ['read', 'write', 'generate']; // default: full access

    // 1. Try API key auth (visant_sk_ Bearer tokens) — API keys get full scope
    const isApiKey = await authenticateApiKey(authReq);
    if (isApiKey) {
      setMcpUserId(authReq.userId);
      setMcpScopes(authReq.mcpScopes);
      return true;
    }

    // 2. Try OAuth 2.1 JWT Bearer token — scopes from JWT claim
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      try {
        const mcpResource = MCP_ENDPOINT;
        const decoded = jwt.verify(token, JWT_SECRET) as {
          sub?: string;
          aud?: string | string[];
          scope?: string;
        };
        const aud = decoded.aud;
        const audValid = aud === mcpResource || (Array.isArray(aud) && aud.includes(mcpResource));
        if (decoded.sub && audValid) {
          // Token só de identidade ("Entrar com Visant") não abre a MCP.
          if (isIdentityOnly(decoded.scope)) {
            authReq.insufficientScope = true;
            setMcpUserId(null);
            setMcpScopes([]);
            return false;
          }
          authReq.userId = decoded.sub;
          authReq.mcpScopes = decoded.scope
            ? decoded.scope.split(' ')
            : ['read', 'write', 'generate'];
          setMcpUserId(decoded.sub);
          setMcpScopes(authReq.mcpScopes);
          return true;
        }
      } catch {
        // invalid JWT — fall through to return false
      }
    }

    setMcpUserId(null);
    setMcpScopes([]);
    return false;
  };

  // Bootstrap tool registry on startup (createPlatformMcpServer populates _registeredToolNames)
  createPlatformMcpServer();

  // GET /api/mcp/meta — live tool metadata, used by llms.txt and frontend
  app.get(`${routePrefix}/mcp/meta`, (_req, res) => {
    res.json({
      toolCount: getMcpToolCount(),
      tools: getMcpToolNames(),
      endpoint: `${routePrefix}/mcp`,
      protocol: `MCP ${MCP_SPEC_VERSION}`,
      transport: 'Streamable HTTP',
    });
  });

  app.post(`${routePrefix}/mcp`, async (req, res) => {
    if (!validateMcpOrigin(req)) {
      return res.status(403).json({
        jsonrpc: '2.0',
        error: { code: -32600, message: 'Invalid origin' },
        id: null,
      });
    }
    const mcpApiBase = API_BASE_URL;
    const isAuthenticated = await authenticateMcpRequest(req);
    if (!isAuthenticated && (req as any).insufficientScope) {
      res.setHeader(
        'WWW-Authenticate',
        `Bearer realm="Visant Labs", error="insufficient_scope", scope="read write generate", resource_metadata="${mcpApiBase}/.well-known/oauth-protected-resource"`
      );
      return res.status(403).json({
        jsonrpc: '2.0',
        error: {
          code: -32600,
          message:
            'insufficient_scope: this token only grants sign-in (identity). Request read, write or generate to use the MCP.',
        },
        id: null,
      });
    }
    if (!isAuthenticated) {
      res.setHeader(
        'WWW-Authenticate',
        `Bearer realm="Visant Labs", resource_metadata="${mcpApiBase}/.well-known/oauth-protected-resource"`
      );
      return res.status(401).json({
        jsonrpc: '2.0',
        error: {
          code: -32600,
          message: MCP_HINTS.unauthorizedMessage(mcpApiBase, `${mcpApiBase}/llms-full.txt`),
        },
        id: null,
      });
    }
    try {
      const server = createPlatformMcpServer();
      const rawAccept = req.headers.accept || '';
      const hasJson = rawAccept.includes('application/json');
      const hasSse = rawAccept.includes('text/event-stream');
      const wantsJson = hasJson && !hasSse;
      const normalizedAccept =
        !hasJson || !hasSse ? 'application/json, text/event-stream' : rawAccept;
      if (normalizedAccept !== rawAccept) {
        req.headers.accept = normalizedAccept;
        const idx = req.rawHeaders.findIndex((v, i) => i % 2 === 0 && v.toLowerCase() === 'accept');
        if (idx >= 0) {
          req.rawHeaders[idx + 1] = normalizedAccept;
        } else {
          req.rawHeaders.push('Accept', normalizedAccept);
        }
      }
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: wantsJson,
      });
      trackMcpValidationFailures(
        transport,
        req.body,
        ((req as any).userId as string | null) ?? null,
        scopeForTool
      );
      res.on('close', () => {
        transport.close().catch((e) => console.error('[MCP] transport close error:', e.message));
        server.close().catch((e) => console.error('[MCP] server close error:', e.message));
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error('[MCP] Request error:', err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  });

  app.get(`${routePrefix}/mcp`, (_req, res) => {
    res.setHeader('Allow', 'POST, DELETE');
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32600,
        message: 'Use POST to send requests. GET not supported in stateless mode.',
      },
      id: null,
    });
  });

  app.delete(`${routePrefix}/mcp`, (_req, res) => {
    res.status(200).json({ jsonrpc: '2.0', result: null, id: null });
  });

  app.get(`${routePrefix}/mcp/sse`, async (req: any, res) => {
    await authenticateMcpRequest(req);
    const transport = new SSEServerTransport(`${routePrefix}/mcp/sse/message`, res);
    legacySseTransports.set(transport.sessionId, transport);
    res.on('close', () => {
      legacySseTransports.delete(transport.sessionId);
    });
    await legacyMcpServer.connect(transport);
  });

  app.post(`${routePrefix}/mcp/sse/message`, async (req, res) => {
    const sessionId = req.query.sessionId as string;
    const transport = legacySseTransports.get(sessionId);
    if (!transport) return res.status(404).json({ error: 'Session not found' });
    await transport.handlePostMessage(req, res);
  });

  // ── Error handler (must be last) ─────────────────────────────────────────
  app.use(errorHandler);

  return app;
}
