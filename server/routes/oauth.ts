import express from 'express';
import { isTrustedServerIp } from '../lib/trustedServerIps.js';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { prisma } from '../db/prisma.js';
import { connectToMongoDB, getDb } from '../db/mongodb.js';
import { JWT_SECRET } from '../utils/jwtSecret.js';
import {
  API_BASE_URL,
  MCP_ENDPOINT,
  MCP_SCOPES,
  OAUTH_SCOPES,
  MCP_SPEC_VERSION,
  IDENTITY_SCOPE,
  resolveRequestedScopes,
  MCP_HINTS,
  DEVICE_CODE_GRANT,
  OOB_REDIRECT_URI,
} from '../lib/mcp-constants.js';
import {
  langFrom,
  buildLoginPage,
  buildConsentPage,
  buildSignInConsentPage,
  buildDeviceLoginPage,
  buildDeviceCodeEntryPage,
  buildDeviceConsentPage,
  buildDonePage,
  buildOobCodePage,
  buildErrorPage,
} from './oauth-pages.js';
import { firstPartyClient, ensureFirstPartyClient } from '../lib/oauth-first-party.js';
import { appBrandFor, knownAppFor } from '../lib/app-brands.js';
import {
  type ResourceServer,
  resourceServerFor,
  isResourceServerAudience,
  audienceIs,
  scopesForResource,
  authenticateResourceServer,
} from '../lib/oauth-resource-servers.js';

const router = express.Router();

/**
 * O CSP global (helmet, server/app.ts) tem `form-action` com uma lista fixa de destinos. No Chrome o
 * `form-action` também vale pro redirecionamento que vem depois do POST de consentimento, então um
 * cliente cujo redirect_uri não está na lista (ex.: agentes.visant.co) via o "Permitir" bloqueado.
 * Aqui a página de consentimento libera, só nesta resposta, a origem do redirect_uri JÁ validado
 * contra o cadastro do cliente. Esquemas próprios (cursor://, vscode://) entram como scheme-source.
 */
export function cspComFormAction(csp: string, redirectUri: string): string {
  let fonte: string;
  try {
    const u = new URL(redirectUri);
    fonte = u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : u.protocol;
  } catch {
    return csp;
  }
  const partes = csp
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean);
  const i = partes.findIndex((d) => d.toLowerCase().startsWith('form-action'));
  if (i === -1) return csp; // sem form-action, o navegador não restringe: nada a liberar
  if (partes[i].split(/\s+/).includes(fonte)) return csp;
  partes[i] = `${partes[i]} ${fonte}`;
  return partes.join(';');
}

const BASE_URL = API_BASE_URL;
const MCP_RESOURCE = MCP_ENDPOINT;
const REFRESH_TOKEN_TTL_DAYS = 30;
const DEVICE_CODE_TTL_SECONDS = 600;
const DEVICE_POLL_INTERVAL = 5;

// ── Helpers ───────────────────────────────────────────────────────────────────

/** E-mail da conta pra tela de consentimento. Só informativo: falhou, a tela segue sem ele. */
async function emailOf(userId: string): Promise<string | null> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    return user?.email ?? null;
  } catch {
    return null;
  }
}

/**
 * Sessão de quem está no navegador (JWT de login do Visant). Token de acesso OAuth
 * (tem `client_id`) NÃO vale como sessão: senão um token que um app recebeu (até um
 * só de identidade) aprovaria sozinho um consentimento com read/write/generate.
 */
function sessionUserIdFrom(rawToken: string | undefined | null): string | null {
  if (!rawToken) return null;
  try {
    const decoded = jwt.verify(rawToken, JWT_SECRET) as {
      userId?: string;
      sub?: string;
      client_id?: string;
    };
    if (decoded.client_id) return null;
    return decoded.userId || decoded.sub || null;
  } catch {
    return null;
  }
}

function isLocalhostUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/** Normalize a redirect URI for storage: strip the port from localhost URIs */
function normalizeRedirectUri(uri: string): string {
  if (isLocalhostUri(uri)) {
    try {
      const u = new URL(uri);
      return `${u.protocol}//${u.hostname}${u.pathname}`;
    } catch {
      return uri;
    }
  }
  return uri;
}

/** Check if a presented redirect_uri matches a stored one (localhost port-agnostic) */
function redirectUriMatches(presented: string, stored: string): boolean {
  if (presented === stored) return true;
  if (isLocalhostUri(presented) && isLocalhostUri(stored)) {
    return normalizeRedirectUri(presented) === normalizeRedirectUri(stored);
  }
  return false;
}

/**
 * client_id em forma de URL (Client ID Metadata Document): só https e host público por nome.
 * Sem isso, o servidor buscaria qualquer endereço, inclusive a rede interna (SSRF).
 */
/**
 * `board` abre as demandas da Visant: só app da casa pode pedir. App de fora que pede
 * só isso fica com `identity` (login), nunca com acesso ao board.
 */
function scopesForClient(scopes: string[], clientId: string | undefined): string[] {
  if (firstPartyClient(clientId)) return scopes;
  const out = scopes.filter((s) => s !== 'board');
  return out.length ? out : ['identity'];
}

function isClientIdUrl(clientId: string): boolean {
  try {
    const u = new URL(clientId);
    if (u.protocol !== 'https:' || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (!host.includes('.') || host === 'localhost' || host.endsWith('.localhost')) return false;
    if (/^[\d.]+$/.test(host) || host.startsWith('[')) return false; // IP literal
    if (/\.(internal|local|lan|home|corp)$/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function resolveOrRegisterClient(clientId: string) {
  // Apps da casa: garante o cadastro mesmo se o seed do boot não rodou.
  const fp = firstPartyClient(clientId);
  if (fp) await ensureFirstPartyClient(fp).catch(() => {});

  const existing = await prisma.oAuthClient.findUnique({ where: { clientId } });
  if (existing) return existing;

  if (!isClientIdUrl(clientId)) return null;

  try {
    const res = await fetch(clientId, {
      headers: { Accept: 'application/json' },
      redirect: 'error', // redirect poderia levar pra rede interna
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;

    const meta = (await res.json()) as {
      client_name?: string;
      redirect_uris?: string[];
      grant_types?: string[];
      token_endpoint_auth_method?: string;
    };

    if (!meta.redirect_uris?.length) return null;

    const normalizedUris = meta.redirect_uris.map((uri: string) => normalizeRedirectUri(uri));
    const grantTypes = Array.isArray(meta.grant_types) ? meta.grant_types : ['authorization_code'];

    const client = await prisma.oAuthClient.create({
      data: {
        clientId,
        clientName: meta.client_name || new URL(clientId).hostname,
        redirectUris: normalizedUris,
        grantTypes: grantTypes,
      },
    });

    console.log('[OAuth] Auto-registered client from metadata URL: %s', clientId);
    return client;
  } catch (err) {
    console.error('[OAuth] Failed to fetch client metadata from %s:', clientId, err);
    return null;
  }
}

function generateUserCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1 to avoid confusion
  let code = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return code.slice(0, 4) + '-' + code.slice(4);
}

async function getDeviceCodesCollection() {
  await connectToMongoDB();
  const db = getDb();
  const col = db.collection('oauth_device_codes');
  await col.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {});
  await col.createIndex({ deviceCode: 1 }, { unique: true }).catch(() => {});
  await col.createIndex({ userCode: 1 }).catch(() => {});
  return col;
}

function verifyPkce(codeVerifier: string, storedChallenge: string): boolean {
  const hash = crypto.createHash('sha256').update(codeVerifier).digest();
  const computed = Buffer.from(hash).toString('base64url');
  return computed === storedChallenge;
}

function issueAccessToken(
  userId: string,
  clientId: string,
  scopes: string,
  resource: string
): string {
  return jwt.sign(
    {
      sub: userId,
      aud: resource || MCP_RESOURCE,
      scope: scopes,
      client_id: clientId,
      jti: crypto.randomUUID(),
    },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

/**
 * aud + escopo do token de acesso que um grant (code / device) emite. `resource` de um
 * servidor de recurso registrado (Board, Atlas): aud dele e escopo cortado pro que ele
 * aceita (vazio = null → invalid_scope). Qualquer outro: o de sempre (Labs/MCP).
 */
function accessTokenTarget(
  resource: string | null | undefined,
  granted: string[]
): { aud: string; scopes: string[] } | null {
  const rs = resourceServerFor(resource);
  if (!rs) return { aud: resource || MCP_RESOURCE, scopes: granted };
  const scopes = scopesForResource(granted, rs);
  return scopes.length > 0 ? { aud: rs.resource, scopes } : null;
}

/**
 * O refresh guarda o grant do Labs: token de servidor de recurso sai por pedido
 * (resource=...) e nunca vira o padrão do refresh.
 */
function grantResource(resource: string | null | undefined): string {
  return resource && !resourceServerFor(resource) ? resource : MCP_RESOURCE;
}

function splitScopes(raw: unknown): string[] {
  return String(raw || '')
    .split(/[\s+]+/)
    .filter(Boolean);
}

/** Grant vivo (não revogado, não vencido) da pessoa com aquele app. */
async function hasLiveGrant(userId: string, clientId: string): Promise<boolean> {
  const grant = await prisma.oAuthRefreshToken.findFirst({
    where: { userId, clientId, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return !!grant;
}

const TOKEN_EXCHANGE_GRANT = 'urn:ietf:params:oauth:grant-type:token-exchange';
const ACCESS_TOKEN_TYPE = 'urn:ietf:params:oauth:token-type:access_token';
/** Troca pro Labs nunca dá write: só ler e gerar (crédito da pessoa). */
const LABS_EXCHANGE_SCOPES = ['read', 'generate'];
const EXCHANGED_TOKEN_TTL_SECONDS = 600;

// ── Well-known: OAuth Authorization Server metadata ───────────────────────────

router.get('/.well-known/oauth-authorization-server', (_req, res) => {
  res.json({
    issuer: BASE_URL,
    authorization_endpoint: `${BASE_URL}/oauth/authorize`,
    token_endpoint: `${BASE_URL}/oauth/token`,
    registration_endpoint: `${BASE_URL}/oauth/register`,
    revocation_endpoint: `${BASE_URL}/oauth/revoke`,
    userinfo_endpoint: `${BASE_URL}/oauth/userinfo`,
    introspection_endpoint: `${BASE_URL}/oauth/introspect`,
    introspection_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
    code_challenge_methods_supported: ['S256'],
    device_authorization_endpoint: `${BASE_URL}/oauth/device/code`,
    grant_types_supported: [
      'authorization_code',
      'refresh_token',
      DEVICE_CODE_GRANT,
      TOKEN_EXCHANGE_GRANT,
    ],
    response_types_supported: ['code'],
    // none = apps com PKCE; segredo só pros servidores de recurso (introspecção / troca).
    token_endpoint_auth_methods_supported: ['none', 'client_secret_basic', 'client_secret_post'],
    scopes_supported: [...OAUTH_SCOPES],
    client_id_metadata_document_supported: true,
    _agent_hint:
      'Register via POST ' +
      BASE_URL +
      '/oauth/register, then open ' +
      BASE_URL +
      "/oauth/authorize in the user's browser for consent. " +
      'Full step-by-step: ' +
      BASE_URL +
      '/llms-full.txt',
  });
});

// ── Well-known: OAuth Protected Resource metadata ─────────────────────────────

router.get('/.well-known/oauth-protected-resource', (_req, res) => {
  res.json({
    resource: MCP_RESOURCE,
    authorization_servers: [BASE_URL],
    scopes_supported: [...MCP_SCOPES],
    bearer_methods_supported: ['header'],
    resource_documentation: `${BASE_URL}/llms-full.txt`,
    _agent_hint: {
      message: 'To connect, use OAuth 2.1 (PKCE), Device Flow, or an API key (visant_sk_xxx).',
      oauth_discovery: `${BASE_URL}/.well-known/oauth-authorization-server`,
      quick_start: MCP_HINTS.oauthSteps(BASE_URL),
      device_flow: MCP_HINTS.deviceFlowSteps(BASE_URL),
      json_rpc_protocol: MCP_HINTS.protocolHintCompact(MCP_RESOURCE, MCP_SPEC_VERSION),
      full_reference: `${BASE_URL}/llms-full.txt`,
    },
  });
});

// ── Dynamic Client Registration (RFC 7591) ────────────────────────────────────

router.post('/oauth/register', async (req, res) => {
  try {
    const { client_name, redirect_uris, grant_types, token_endpoint_auth_method } = req.body;

    if (!client_name || !Array.isArray(redirect_uris) || redirect_uris.length === 0) {
      return res.status(400).json({
        error: 'invalid_client_metadata',
        error_description: 'client_name and redirect_uris are required',
      });
    }

    const clientId = crypto.randomUUID();
    const normalizedUris = redirect_uris.map((uri: string) => normalizeRedirectUri(uri));
    const grantTypesResolved: string[] = Array.isArray(grant_types)
      ? grant_types
      : ['authorization_code'];

    await prisma.oAuthClient.create({
      data: {
        clientId,
        clientName: client_name,
        redirectUris: normalizedUris,
        grantTypes: grantTypesResolved,
      },
    });

    return res.status(201).json({
      client_id: clientId,
      client_name,
      redirect_uris: normalizedUris,
      grant_types: grantTypesResolved,
      token_endpoint_auth_method: token_endpoint_auth_method || 'none',
      client_id_issued_at: Math.floor(Date.now() / 1000),
    });
  } catch (err) {
    console.error('[OAuth] /oauth/register error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ── Authorization endpoint — GET (show consent or redirect to login) ──────────

router.get('/oauth/authorize', async (req, res) => {
  const {
    client_id,
    redirect_uri,
    code_challenge,
    code_challenge_method,
    state,
    resource,
    response_type,
    scope,
  } = req.query as Record<string, string>;
  const lang = langFrom(req.headers['accept-language']);

  // Validate required params — state is optional for OOB (no redirect to CSRF-protect)
  const isOobRequest = redirect_uri === OOB_REDIRECT_URI;
  const missingParams = [
    !client_id && 'client_id',
    !redirect_uri && 'redirect_uri',
    !code_challenge && 'code_challenge',
    !state && !isOobRequest && 'state',
  ].filter(Boolean);
  if (missingParams.length > 0) {
    return res.status(400).send(buildErrorPage({ lang, error: 'missing' }));
  }

  if (code_challenge_method && code_challenge_method !== 'S256') {
    return res.status(400).send('Only code_challenge_method=S256 is supported');
  }

  if (response_type && response_type !== 'code') {
    return res.status(400).send('Only response_type=code is supported');
  }

  try {
    // Lookup client — auto-register if client_id is a metadata URL (RFC 7591 §2)
    const oauthClient = await resolveOrRegisterClient(client_id);
    if (!oauthClient) {
      return res.status(400).send(buildErrorPage({ lang, error: 'unknownClient' }));
    }

    // Validate redirect_uri — OOB is always allowed for agents without a local server
    const isOob = redirect_uri === OOB_REDIRECT_URI;
    if (!isOob) {
      const uriMatch = oauthClient.redirectUris.some((stored) =>
        redirectUriMatches(redirect_uri, stored)
      );
      if (!uriMatch) {
        return res.status(400).send(buildErrorPage({ lang, error: 'badRedirect' }));
      }
    }

    // Check if user is logged in.
    // The Visant frontend stores JWTs in localStorage (no httpOnly cookies), so we
    // accept the token via:
    //   1. ?token=<jwt> query param  — set by the frontend login page after auth
    //   2. Authorization: Bearer <jwt> header — for programmatic / API callers
    const tokenParam = req.query.token as string | undefined;
    const bearerHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const rawToken = tokenParam || bearerHeader;

    const userId = sessionUserIdFrom(rawToken);

    // Escopos pedidos (openid/profile/email viram identity). Sem scope: read write generate.
    const resolvedScopes = scopesForClient(resolveRequestedScopes(scope), client_id);

    // Os mesmos parâmetros servem pro login voltar aqui e pro "trocar de conta".
    const authorizeUrl = `${BASE_URL}/oauth/authorize?${new URLSearchParams({
      client_id,
      redirect_uri,
      code_challenge,
      code_challenge_method: code_challenge_method || 'S256',
      state: state || '',
      response_type: response_type || 'code',
      resource: resource || MCP_RESOURCE,
      scope: resolvedScopes.join(' '),
    }).toString()}`;

    if (!userId) {
      // Serve standalone login page (no SPA dependency) so browser-based OAuth flows
      // and agents that open a browser window can complete authentication.
      return res.send(
        buildLoginPage({
          lang,
          apiBase: API_BASE_URL,
          clientName: oauthClient.clientName,
          authorizeUrl,
          googleFailed: req.query.login_error === 'google',
          brand: appBrandFor({ clientId: client_id }),
          known: knownAppFor(redirect_uri),
        })
      );
    }

    // User is logged in — show consent page
    const accountEmail = await emailOf(userId);

    if (!isOob) {
      const csp = res.getHeader('Content-Security-Policy');
      if (typeof csp === 'string')
        res.setHeader('Content-Security-Policy', cspComFormAction(csp, redirect_uri));
    }

    const hiddenFields = {
      client_id,
      redirect_uri,
      code_challenge,
      code_challenge_method: code_challenge_method || 'S256',
      state: state || '',
      resource: resource || MCP_RESOURCE,
      scopes: resolvedScopes.join(' '),
      token: rawToken || '',
    };

    // App da casa pedindo só identidade: é um login, não uma autorização de agente.
    // Com `board` (ou qualquer outro) junto, a pessoa vê a lista de permissões.
    const fp = firstPartyClient(client_id);
    if (fp && resolvedScopes.every((s) => s === IDENTITY_SCOPE)) {
      return res.send(
        buildSignInConsentPage({
          lang,
          action: `${BASE_URL}/oauth/authorize`,
          appName: fp.name,
          accountEmail,
          switchAccountUrl: authorizeUrl,
          hidden: hiddenFields,
          brand: appBrandFor({ clientId: client_id }),
        })
      );
    }

    return res.send(
      buildConsentPage({
        lang,
        action: `${BASE_URL}/oauth/authorize`,
        clientName: oauthClient.clientName,
        accountEmail,
        returnHost: isOob ? null : new URL(redirect_uri).host,
        switchAccountUrl: authorizeUrl,
        scopes: resolvedScopes.join(' '),
        hidden: hiddenFields,
        brand: appBrandFor({ clientId: client_id }),
        known: knownAppFor(redirect_uri),
      })
    );
  } catch (err) {
    console.error('[OAuth] GET /oauth/authorize error', err);
    return res.status(500).send(buildErrorPage({ lang, error: 'server' }));
  }
});

// ── Authorization endpoint — POST (user approved/denied consent) ──────────────

router.post('/oauth/authorize', express.urlencoded({ extended: false }), async (req, res) => {
  const {
    client_id,
    redirect_uri,
    code_challenge,
    code_challenge_method,
    resource,
    scopes,
    state,
    action,
  } = req.body as Record<string, string>;
  const lang = langFrom(req.headers['accept-language']);

  const isOob = redirect_uri === OOB_REDIRECT_URI;

  if (!client_id || !redirect_uri || !code_challenge || (!state && !isOob) || !action) {
    return res.status(400).send(buildErrorPage({ lang, error: 'missing' }));
  }

  try {
    // Verify client exists and redirect_uri is valid — ANTES de qualquer
    // redirect, inclusive o de negar.
    //
    // O ramo `deny` mandava o browser pro `redirect_uri` cru: o GET valida,
    // mas o POST é um form comum e qualquer página podia postar aqui com um
    // host arbitrário. Resultado: open redirect saindo de api.visantlabs.com,
    // domínio confiável, logo depois de uma tela de consentimento legítima.
    // RFC 6749 §3.1.2.4 é explícito: redirect_uri inválido NÃO redireciona.
    const oauthClient = await resolveOrRegisterClient(client_id);
    if (!oauthClient) {
      return res.status(400).send(buildErrorPage({ lang, error: 'unknownClient' }));
    }

    if (!isOob) {
      const uriMatch = oauthClient.redirectUris.some((stored) =>
        redirectUriMatches(redirect_uri, stored)
      );
      if (!uriMatch) {
        return res.status(400).send(buildErrorPage({ lang, error: 'badRedirect' }));
      }
    }

    if (action === 'deny') {
      if (isOob) {
        return res.send(buildDonePage({ lang, approved: false }));
      }
      const url = new URL(redirect_uri);
      url.searchParams.set('error', 'access_denied');
      if (state) url.searchParams.set('state', state);
      return res.redirect(url.toString());
    }

    // Re-verify user session: accept token from form body or Authorization header
    const tokenInBody = (req.body as Record<string, string>).token;
    const bearerInHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const rawToken = tokenInBody || bearerInHeader;
    const userId = sessionUserIdFrom(rawToken);

    if (!userId) {
      return res.status(401).send(buildErrorPage({ lang, error: 'session' }));
    }

    // Generate auth code
    const code = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await prisma.oAuthAuthCode.create({
      data: {
        code,
        clientId: client_id,
        userId,
        codeChallenge: code_challenge,
        resource: resource || MCP_RESOURCE,
        scopes: resolveRequestedScopes(scopes),
        expiresAt,
        used: false,
      },
    });

    if (isOob) {
      return res.send(buildOobCodePage({ lang, code }));
    }

    const url = new URL(redirect_uri);
    url.searchParams.set('code', code);
    if (state) url.searchParams.set('state', state);
    return res.redirect(url.toString());
  } catch (err) {
    console.error('[OAuth] POST /oauth/authorize error', err);
    return res.status(500).send(buildErrorPage({ lang, error: 'server' }));
  }
});

// ── Token endpoint ────────────────────────────────────────────────────────────

// Conta só a troca de token (cliente com segredo); os outros grants seguem sem limite aqui.
const tokenExchangeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    (req.body as Record<string, unknown> | undefined)?.grant_type !== TOKEN_EXCHANGE_GRANT,
  message: { error: 'rate_limited', error_description: 'Too many requests. Try again later.' },
});

router.post('/oauth/token', tokenExchangeLimiter, async (req, res) => {
  const { grant_type } = req.body as Record<string, string>;

  if (grant_type === TOKEN_EXCHANGE_GRANT) {
    return handleTokenExchange(req, res);
  }

  if (grant_type === 'authorization_code') {
    return handleAuthCodeExchange(req, res);
  }

  if (grant_type === 'refresh_token') {
    return handleRefreshToken(req, res);
  }

  if (grant_type === DEVICE_CODE_GRANT) {
    return handleDeviceCodeExchange(req, res);
  }

  return res.status(400).json({ error: 'unsupported_grant_type' });
});

async function handleAuthCodeExchange(req: express.Request, res: express.Response) {
  const { code, code_verifier, client_id, redirect_uri } = req.body as Record<string, string>;

  if (!code || !code_verifier || !client_id) {
    return res.status(400).json({
      error: 'invalid_request',
      error_description: 'code, code_verifier, client_id are required',
    });
  }

  try {
    const authCode = await prisma.oAuthAuthCode.findUnique({ where: { code } });

    if (!authCode) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'Unknown authorization code' });
    }

    if (authCode.used) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'Authorization code already used' });
    }

    if (new Date() > authCode.expiresAt) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'Authorization code expired' });
    }

    if (authCode.clientId !== client_id) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'client_id mismatch' });
    }

    // Validate redirect_uri if provided (OOB is always accepted)
    if (redirect_uri && redirect_uri !== OOB_REDIRECT_URI) {
      const oauthClient = await prisma.oAuthClient.findUnique({ where: { clientId: client_id } });
      if (!oauthClient) {
        return res.status(400).json({ error: 'invalid_client' });
      }
      const uriMatch = oauthClient.redirectUris.some((stored) =>
        redirectUriMatches(redirect_uri, stored)
      );
      if (!uriMatch) {
        return res
          .status(400)
          .json({ error: 'invalid_grant', error_description: 'redirect_uri mismatch' });
      }
    }

    // Verify PKCE
    if (!verifyPkce(code_verifier, authCode.codeChallenge)) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'PKCE verification failed' });
    }

    const target = accessTokenTarget(authCode.resource, authCode.scopes);
    if (!target) {
      return res.status(400).json({
        error: 'invalid_scope',
        error_description: 'None of the granted scopes is accepted by the requested resource.',
      });
    }

    // Mark code as used
    await prisma.oAuthAuthCode.update({ where: { code }, data: { used: true } });

    const scopes = target.scopes.join(' ');
    const accessToken = issueAccessToken(authCode.userId, client_id, scopes, target.aud);

    // Issue persistent refresh token
    const refreshToken = crypto.randomBytes(32).toString('hex');
    await prisma.oAuthRefreshToken.create({
      data: {
        token: refreshToken,
        userId: authCode.userId,
        clientId: client_id,
        scopes: authCode.scopes,
        resource: grantResource(authCode.resource),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });

    return res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: refreshToken,
      scope: scopes,
    });
  } catch (err) {
    console.error('[OAuth] token exchange error', err);
    return res.status(500).json({ error: 'server_error' });
  }
}

async function handleRefreshToken(req: express.Request, res: express.Response) {
  const { refresh_token, client_id, resource, scope } = req.body as Record<string, string>;

  if (!refresh_token) {
    return res
      .status(400)
      .json({ error: 'invalid_request', error_description: 'refresh_token is required' });
  }

  try {
    const stored = await prisma.oAuthRefreshToken.findUnique({ where: { token: refresh_token } });
    if (!stored || stored.expiresAt < new Date()) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'Unknown or expired refresh token' });
    }

    if (client_id && stored.clientId !== client_id) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'client_id mismatch' });
    }

    // resource = servidor de recurso (Board, Atlas): token só pra ele, sem girar o refresh.
    const rs = resourceServerFor(resource);
    if (rs) {
      // Esse caminho não gira o refresh, então exige o client_id certo (não é opcional aqui).
      if (client_id !== stored.clientId) {
        return res.status(400).json({
          error: 'invalid_grant',
          error_description: 'client_id is required and must match the refresh token',
        });
      }
      return handleResourceServerToken(res, stored, rs, scope);
    }

    // Rotate: delete old, create new
    await prisma.oAuthRefreshToken.delete({ where: { id: stored.id } });
    const newRefreshToken = crypto.randomBytes(32).toString('hex');
    await prisma.oAuthRefreshToken.create({
      data: {
        token: newRefreshToken,
        userId: stored.userId,
        clientId: stored.clientId,
        scopes: stored.scopes,
        resource: stored.resource,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });

    const scopes = stored.scopes.join(' ');
    const accessToken = issueAccessToken(stored.userId, stored.clientId, scopes, stored.resource);

    return res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: newRefreshToken,
      scope: scopes,
    });
  } catch (err) {
    console.error('[OAuth] refresh token error', err);
    return res.status(500).json({ error: 'server_error' });
  }
}

/**
 * Token pra um servidor de recurso (RFC 8707): o app troca o refresh dele por um token
 * de acesso com aud = o servidor (ex.: Board, www.visant.co) e manda pra ele como Bearer.
 *
 * - Escopo = concedido ∩ o que o servidor aceita; o `scope` pedido só estreita.
 *   Nada sobrou (ex.: Board sem `board` no consentimento) → invalid_scope.
 * - O refresh NÃO gira nem ganha vida nova: continua valendo pro Labs como antes.
 * - Não devolve refresh_token: o servidor de recurso nunca recebe nada que renove acesso.
 */
function handleResourceServerToken(
  res: express.Response,
  stored: { userId: string; clientId: string; scopes: string[] },
  rs: ResourceServer,
  requestedScope: string | undefined
) {
  const available = scopesForResource(stored.scopes, rs);
  const requested = splitScopes(requestedScope);
  if (available.length === 0 || requested.some((s) => !available.includes(s))) {
    return res.status(400).json({
      error: 'invalid_scope',
      error_description: `This grant does not cover the requested scope for ${rs.resource}.`,
    });
  }
  const scopes = (
    requested.length > 0 ? available.filter((s) => requested.includes(s)) : available
  ).join(' ');
  const accessToken = issueAccessToken(stored.userId, stored.clientId, scopes, rs.resource);
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    scope: scopes,
  });
}

/**
 * Troca de token (RFC 8693). Um servidor de recurso (Atlas, Board) que recebeu um token
 * com a audiência DELE troca por um token curto pro Labs (ex.: Atlas → /api/ai/json) ou
 * pra outro servidor de recurso (ex.: Atlas → Board).
 *
 * - Cliente com segredo obrigatório (registro em oauth-resource-servers.ts).
 * - subject_token válido, com aud = o próprio servidor, e o grant do app ainda vivo.
 * - Escopo = pedido ∩ do subject ∩ teto do destino (Labs: read/generate; nunca write).
 * - 10 min, sem refresh_token. client_id = quem trocou (os usos contam pra ele);
 *   `act` diz quem agiu e `grant_client_id` guarda o app que a pessoa autorizou.
 */
async function handleTokenExchange(req: express.Request, res: express.Response) {
  res.setHeader('Cache-Control', 'no-store');
  const caller = authenticateResourceServer(req.headers.authorization, req.body);
  if (!caller) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Visant Labs"');
    return res
      .status(401)
      .json({ error: 'invalid_client', error_description: 'Client authentication failed' });
  }

  const { subject_token, subject_token_type, resource, scope } = (req.body || {}) as Record<
    string,
    unknown
  >;
  if (typeof subject_token !== 'string' || !subject_token) {
    return res
      .status(400)
      .json({ error: 'invalid_request', error_description: 'subject_token is required' });
  }
  if (subject_token_type !== ACCESS_TOKEN_TYPE) {
    return res.status(400).json({
      error: 'invalid_request',
      error_description: `subject_token_type must be ${ACCESS_TOKEN_TYPE}`,
    });
  }

  // Destino: Labs (sem resource ou o da MCP) ou outro servidor de recurso registrado.
  let aud: string;
  let cap: readonly string[];
  if (resource === undefined || resource === '' || resource === MCP_RESOURCE) {
    aud = MCP_RESOURCE;
    cap = LABS_EXCHANGE_SCOPES;
  } else {
    const target = resourceServerFor(resource);
    if (!target || target === caller) {
      return res
        .status(400)
        .json({ error: 'invalid_target', error_description: 'Unknown or disallowed resource' });
    }
    aud = target.resource;
    cap = target.scopes;
  }

  let subject: {
    sub?: string;
    aud?: string | string[];
    scope?: string;
    client_id?: string;
    grant_client_id?: string;
  };
  try {
    subject = jwt.verify(subject_token, JWT_SECRET) as typeof subject;
  } catch {
    return res
      .status(400)
      .json({ error: 'invalid_grant', error_description: 'Invalid or expired subject_token' });
  }
  const grantClientId = subject.grant_client_id || subject.client_id;
  if (
    !subject.sub ||
    !/^[a-f\d]{24}$/i.test(subject.sub) ||
    !grantClientId ||
    !audienceIs(subject.aud, caller)
  ) {
    return res.status(400).json({
      error: 'invalid_grant',
      error_description: 'subject_token was not issued for this client',
    });
  }

  try {
    if (!(await hasLiveGrant(subject.sub, grantClientId))) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'The authorization was revoked' });
    }
  } catch (err) {
    console.error('[OAuth] token exchange grant check error', err);
    return res.status(500).json({ error: 'server_error' });
  }

  const requested = splitScopes(scope);
  const scopes = splitScopes(subject.scope).filter(
    (s, i, all) =>
      cap.includes(s) && (requested.length === 0 || requested.includes(s)) && all.indexOf(s) === i
  );
  const usable =
    aud === MCP_RESOURCE
      ? scopes.some((s) => (MCP_SCOPES as readonly string[]).includes(s))
      : scopes.length > 0;
  if (!usable) {
    return res.status(400).json({
      error: 'invalid_scope',
      error_description: 'No usable scope left for the requested resource.',
    });
  }

  const accessToken = jwt.sign(
    {
      sub: subject.sub,
      aud,
      scope: scopes.join(' '),
      client_id: caller.clientId,
      grant_client_id: grantClientId,
      act: { client_id: caller.clientId },
      jti: crypto.randomUUID(),
    },
    JWT_SECRET,
    { expiresIn: EXCHANGED_TOKEN_TTL_SECONDS }
  );
  return res.json({
    access_token: accessToken,
    issued_token_type: ACCESS_TOKEN_TYPE,
    token_type: 'Bearer',
    expires_in: EXCHANGED_TOKEN_TTL_SECONDS,
    scope: scopes.join(' '),
  });
}

// ── Device Authorization Grant (RFC 8628) ─────────────────────────────────

router.post('/oauth/device/code', async (req, res) => {
  try {
    const { client_id, scope, resource } = req.body as Record<string, string>;

    if (!client_id) {
      return res
        .status(400)
        .json({ error: 'invalid_request', error_description: 'client_id is required' });
    }

    const oauthClient = await resolveOrRegisterClient(client_id);
    if (!oauthClient) {
      return res.status(400).json({ error: 'invalid_client' });
    }

    const resolvedScopes = scopesForClient(resolveRequestedScopes(scope), client_id);

    const deviceCode = crypto.randomBytes(32).toString('hex');
    const userCode = generateUserCode();
    const expiresAt = new Date(Date.now() + DEVICE_CODE_TTL_SECONDS * 1000);

    const col = await getDeviceCodesCollection();
    await col.insertOne({
      deviceCode,
      userCode,
      clientId: client_id,
      clientName: oauthClient.clientName,
      scopes: resolvedScopes,
      // Só Labs ou um servidor de recurso registrado (Atlas, Board); o resto vira Labs.
      resource: resourceServerFor(resource)?.resource ?? MCP_RESOURCE,
      status: 'pending',
      userId: null,
      expiresAt,
      lastPolled: null,
      createdAt: new Date(),
    });

    return res.json({
      device_code: deviceCode,
      user_code: userCode,
      verification_uri: `${BASE_URL}/oauth/device`,
      verification_uri_complete: `${BASE_URL}/oauth/device?code=${userCode}`,
      expires_in: DEVICE_CODE_TTL_SECONDS,
      interval: DEVICE_POLL_INTERVAL,
    });
  } catch (err) {
    console.error('[OAuth] device/code error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

router.get('/oauth/device', async (req, res) => {
  const lang = langFrom(req.headers['accept-language']);
  const prefillCode = (req.query.code as string) || '';
  const tokenParam = req.query.token as string | undefined;
  const bearerHeader = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  const rawToken = tokenParam || bearerHeader;
  const userId = sessionUserIdFrom(rawToken);

  if (!userId) {
    return res.send(
      buildDeviceLoginPage({
        lang,
        apiBase: API_BASE_URL,
        prefillCode,
        googleFailed: req.query.login_error === 'google',
      })
    );
  }

  if (!prefillCode) {
    return res.send(
      buildDeviceCodeEntryPage({ lang, apiBase: API_BASE_URL, token: rawToken || '' })
    );
  }

  // User is logged in and has a code — verify and show consent
  try {
    const col = await getDeviceCodesCollection();
    const record = await col.findOne({ userCode: prefillCode.toUpperCase(), status: 'pending' });

    if (!record) {
      return res.send(
        buildErrorPage({
          lang,
          error: 'deviceInvalid',
          retryUrl: `${BASE_URL}/oauth/device?token=${encodeURIComponent(rawToken || '')}`,
        })
      );
    }

    if (new Date() > record.expiresAt) {
      return res.send(buildErrorPage({ lang, error: 'deviceExpired' }));
    }

    const accountEmail = await emailOf(userId);

    return res.send(
      buildDeviceConsentPage({
        lang,
        action: `${BASE_URL}/oauth/device`,
        accountEmail,
        clientName: record.clientName,
        userCode: record.userCode,
        scopes: record.scopes.join(' '),
        token: rawToken || '',
      })
    );
  } catch (err) {
    console.error('[OAuth] device page error', err);
    return res.status(500).send(buildErrorPage({ lang, error: 'server' }));
  }
});

router.post('/oauth/device', express.urlencoded({ extended: false }), async (req, res) => {
  const { user_code, action, token } = req.body as Record<string, string>;
  const lang = langFrom(req.headers['accept-language']);

  if (!user_code || !action) {
    return res.status(400).send(buildErrorPage({ lang, error: 'missing' }));
  }

  const userId = sessionUserIdFrom(token);

  if (!userId) {
    return res.status(401).send(
      buildErrorPage({
        lang,
        error: 'session',
        retryUrl: `${BASE_URL}/oauth/device?code=${encodeURIComponent(user_code)}`,
      })
    );
  }

  try {
    const col = await getDeviceCodesCollection();
    const record = await col.findOne({ userCode: user_code.toUpperCase(), status: 'pending' });

    if (!record || new Date() > record.expiresAt) {
      return res.send(buildErrorPage({ lang, error: 'deviceInvalid' }));
    }

    if (action === 'deny') {
      await col.updateOne({ userCode: user_code.toUpperCase() }, { $set: { status: 'denied' } });
      return res.send(buildDonePage({ lang, approved: false }));
    }

    await col.updateOne(
      { userCode: user_code.toUpperCase() },
      { $set: { status: 'approved', userId } }
    );

    return res.send(buildDonePage({ lang, approved: true }));
  } catch (err) {
    console.error('[OAuth] device approval error', err);
    return res.status(500).send(buildErrorPage({ lang, error: 'server' }));
  }
});

async function handleDeviceCodeExchange(req: express.Request, res: express.Response) {
  const { device_code, client_id } = req.body as Record<string, string>;

  // Só string: objeto no corpo viraria operador na query do Mongo.
  if (
    typeof device_code !== 'string' ||
    typeof client_id !== 'string' ||
    !device_code ||
    !client_id
  ) {
    return res.status(400).json({
      error: 'invalid_request',
      error_description: 'device_code and client_id are required',
    });
  }

  try {
    const col = await getDeviceCodesCollection();
    const record = await col.findOne({ deviceCode: device_code });

    if (!record) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'Unknown device code' });
    }

    if (new Date() > record.expiresAt) {
      return res.status(400).json({ error: 'expired_token' });
    }

    if (record.clientId !== client_id) {
      return res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'client_id mismatch' });
    }

    // Enforce polling interval (slow_down)
    if (record.lastPolled) {
      const elapsed = (Date.now() - new Date(record.lastPolled).getTime()) / 1000;
      if (elapsed < DEVICE_POLL_INTERVAL) {
        return res.status(400).json({ error: 'slow_down' });
      }
    }

    await col.updateOne({ deviceCode: device_code }, { $set: { lastPolled: new Date() } });

    if (record.status === 'pending') {
      return res.status(400).json({ error: 'authorization_pending' });
    }

    if (record.status === 'denied') {
      await col.deleteOne({ deviceCode: device_code });
      return res.status(400).json({ error: 'access_denied' });
    }

    // status === 'approved' — issue tokens
    const target = accessTokenTarget(record.resource, record.scopes);
    if (!target) {
      await col.deleteOne({ deviceCode: device_code });
      return res.status(400).json({
        error: 'invalid_scope',
        error_description: 'None of the granted scopes is accepted by the requested resource.',
      });
    }
    const scopes = target.scopes.join(' ');
    const accessToken = issueAccessToken(record.userId, client_id, scopes, target.aud);

    const refreshToken = crypto.randomBytes(32).toString('hex');
    await prisma.oAuthRefreshToken.create({
      data: {
        token: refreshToken,
        userId: record.userId,
        clientId: client_id,
        scopes: record.scopes,
        resource: grantResource(record.resource),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
      },
    });

    // Clean up used device code
    await col.deleteOne({ deviceCode: device_code });

    return res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: refreshToken,
      scope: scopes,
    });
  } catch (err) {
    console.error('[OAuth] device code exchange error', err);
    return res.status(500).json({ error: 'server_error' });
  }
}

// ── UserInfo — "Entrar com Visant" ────────────────────────────────────────────
//
// Devolve quem é a pessoa dona do token de acesso OAuth. Vale pra qualquer token OAuth
// (identity, read, write, generate). Sessão de login do site e chave de API não valem.

const userinfoLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  // Servidor parceiro (Builder World) faz o userinfo de TODO login a partir de um IP só.
  skip: (req) => isTrustedServerIp(req),
  message: { error: 'rate_limited', error_description: 'Too many requests. Try again later.' },
});

function invalidToken(res: express.Response, description: string) {
  res.setHeader(
    'WWW-Authenticate',
    `Bearer realm="Visant Labs", error="invalid_token", error_description="${description}"`
  );
  return res.status(401).json({ error: 'invalid_token', error_description: description });
}

router.get('/oauth/userinfo', userinfoLimiter, async (req, res) => {
  const auth = req.headers.authorization || '';
  const token = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').trim() : '';
  if (!token) {
    res.setHeader('WWW-Authenticate', 'Bearer realm="Visant Labs"');
    return res.status(401).json({ error: 'invalid_token', error_description: 'Missing token' });
  }

  let sub: string | undefined;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      sub?: string;
      client_id?: string;
      aud?: string | string[];
      scope?: string;
    };
    // Só token de acesso OAuth (emitido por /oauth/token) tem sub + client_id. Token de outro
    // servidor (Board, Atlas) e token só de `board` não leem o perfil: precisa identity ou API.
    const scopes = (decoded.scope || '').split(/\s+/).filter(Boolean);
    const canReadProfile = scopes.some((sc) => sc !== 'board');
    if (
      decoded.sub &&
      decoded.client_id &&
      !isResourceServerAudience(decoded.aud) &&
      canReadProfile
    ) {
      sub = decoded.sub;
    }
  } catch {
    // inválido ou vencido
  }
  if (!sub || !/^[a-f\d]{24}$/i.test(sub)) return invalidToken(res, 'Invalid or expired token');

  try {
    const user = await prisma.user.findUnique({
      where: { id: sub },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        emailVerified: true,
        picture: true,
      },
    });
    if (!user) return invalidToken(res, 'User no longer exists');

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      sub: user.id,
      name: user.name ?? null,
      preferred_username: user.username ?? null,
      email: user.email,
      email_verified: !!user.emailVerified,
      picture: user.picture ?? null,
    });
  } catch (err) {
    console.error('[OAuth] /oauth/userinfo error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ── Introspection (RFC 7662) — o servidor de recurso confere o token que recebeu ──
//
// Só servidor de recurso com segredo configurado pode perguntar (registro em
// oauth-resource-servers.ts), e cada um só enxerga tokens da PRÓPRIA audiência.
// Sem o segredo no env, ninguém passa (401).

const introspectLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'rate_limited', error_description: 'Too many requests. Try again later.' },
});

router.post('/oauth/introspect', introspectLimiter, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');

  const client = authenticateResourceServer(req.headers.authorization, req.body);
  if (!client) {
    res.setHeader('WWW-Authenticate', 'Basic realm="Visant Labs"');
    return res
      .status(401)
      .json({ error: 'invalid_client', error_description: 'Client authentication failed' });
  }

  const token = (req.body as Record<string, unknown> | undefined)?.token;
  if (typeof token !== 'string' || !token) {
    return res
      .status(400)
      .json({ error: 'invalid_request', error_description: 'token is required' });
  }

  const inactive = () => res.json({ active: false });

  let decoded: {
    sub?: string;
    aud?: string | string[];
    scope?: string;
    client_id?: string;
    grant_client_id?: string;
    exp?: number;
    iat?: number;
  };
  try {
    decoded = jwt.verify(token, JWT_SECRET) as typeof decoded;
  } catch {
    return inactive();
  }

  // Só token de acesso OAuth da audiência deste cliente. Sessão do site, token do Labs etc.: inativo.
  if (
    !audienceIs(decoded.aud, client) ||
    !decoded.client_id ||
    !decoded.sub ||
    !/^[a-f\d]{24}$/i.test(decoded.sub)
  ) {
    return inactive();
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, email: true, emailVerified: true },
    });
    if (!user) return inactive();

    // Token de acesso é JWT sem estado: quem diz se a autorização ainda existe é o grant
    // (refresh) do app. A pessoa revogou o app (oauth-revoke-app / apps conectados) ou o
    // grant venceu: inativo, mesmo com o JWT dentro da hora. Não amarra no id do refresh
    // porque o refresh normal do Labs gira e troca o id.
    const grantClientId = decoded.grant_client_id || decoded.client_id;
    if (!(await hasLiveGrant(user.id, grantClientId))) return inactive();

    return res.json({
      active: true,
      sub: user.id,
      client_id: decoded.client_id,
      scope: decoded.scope || '',
      aud: client.resource,
      exp: decoded.exp,
      iat: decoded.iat,
      email: user.email,
      email_verified: !!user.emailVerified,
    });
  } catch (err) {
    console.error('[OAuth] /oauth/introspect error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ── Token Revocation (RFC 7009) ───────────────────────────────────────────

router.post('/oauth/revoke', async (req, res) => {
  const { token, token_type_hint } = req.body as Record<string, string>;

  if (!token) {
    return res
      .status(400)
      .json({ error: 'invalid_request', error_description: 'token is required' });
  }

  try {
    // Try refresh token first (most common revocation target)
    if (!token_type_hint || token_type_hint === 'refresh_token') {
      const deleted = await prisma.oAuthRefreshToken.deleteMany({ where: { token } });
      if (deleted.count > 0) return res.sendStatus(200);
    }

    // Access tokens are stateless JWTs — cannot revoke directly.
    // Per RFC 7009: server MUST respond 200 even if token is unknown/already invalid.
    return res.sendStatus(200);
  } catch (err) {
    console.error('[OAuth] /oauth/revoke error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

// ── Cleanup expired tokens (called periodically or on-demand) ─────────────

async function cleanupExpiredOAuthData() {
  const now = new Date();
  const [codes, tokens] = await Promise.all([
    prisma.oAuthAuthCode.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { used: true, createdAt: { lt: new Date(Date.now() - 60 * 60 * 1000) } },
        ],
      },
    }),
    prisma.oAuthRefreshToken.deleteMany({ where: { expiresAt: { lt: now } } }),
  ]);
  if (codes.count || tokens.count) {
    console.log(
      `[OAuth] Cleanup: ${codes.count} auth codes, ${tokens.count} refresh tokens removed`
    );
  }
}

// Run cleanup every 6 hours
setInterval(cleanupExpiredOAuthData, 6 * 60 * 60 * 1000);
cleanupExpiredOAuthData().catch((err) =>
  console.error('[OAuth] initial cleanup error:', err.message)
);

// ── Connected Apps (authorized OAuth grants) ─────────────────────────────────

router.get('/oauth/authorized-apps', async (req, res) => {
  let userId: string | null = null;

  // Internal MCP calls pass user ID directly
  const mcpUserId = req.headers['x-mcp-user-id'] as string | undefined;
  if (mcpUserId) {
    userId = mcpUserId;
  } else {
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!bearer) return res.status(401).json({ error: 'unauthorized' });
    try {
      const decoded = jwt.verify(bearer, JWT_SECRET) as {
        userId?: string;
        sub?: string;
        aud?: string | string[];
      };
      // Token de servidor de recurso (Board, Atlas) não mexe nos apps conectados da conta.
      if (isResourceServerAudience(decoded.aud)) {
        return res.status(401).json({ error: 'invalid_token' });
      }
      userId = decoded.userId || decoded.sub || null;
    } catch {
      return res.status(401).json({ error: 'invalid_token' });
    }
  }
  if (!userId) return res.status(401).json({ error: 'unauthorized' });

  try {
    const tokens = await prisma.oAuthRefreshToken.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    const clientIds = [...new Set(tokens.map((t) => t.clientId))];
    // select só do que a lista usa: clientes antigos têm updatedAt null na base,
    // e ler o documento inteiro estourava 500 na tela de apps conectados.
    const clients = await prisma.oAuthClient.findMany({
      where: { clientId: { in: clientIds } },
      select: { clientId: true, clientName: true },
    });
    const clientMap = new Map(clients.map((c) => [c.clientId, c]));

    const apps = tokens.map((t) => ({
      id: t.id,
      clientId: t.clientId,
      clientName: clientMap.get(t.clientId)?.clientName || t.clientId,
      scopes: t.scopes,
      createdAt: t.createdAt,
      expiresAt: t.expiresAt,
    }));

    return res.json({ apps });
  } catch (err) {
    console.error('[OAuth] GET /oauth/authorized-apps error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

router.delete('/oauth/authorized-apps/:id', async (req, res) => {
  let userId: string | null = null;

  const mcpUserId = req.headers['x-mcp-user-id'] as string | undefined;
  if (mcpUserId) {
    userId = mcpUserId;
  } else {
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!bearer) return res.status(401).json({ error: 'unauthorized' });
    try {
      const decoded = jwt.verify(bearer, JWT_SECRET) as {
        userId?: string;
        sub?: string;
        aud?: string | string[];
      };
      // Token de servidor de recurso (Board, Atlas) não mexe nos apps conectados da conta.
      if (isResourceServerAudience(decoded.aud)) {
        return res.status(401).json({ error: 'invalid_token' });
      }
      userId = decoded.userId || decoded.sub || null;
    } catch {
      return res.status(401).json({ error: 'invalid_token' });
    }
  }
  if (!userId) return res.status(401).json({ error: 'unauthorized' });

  const tokenId = req.params.id;
  if (!tokenId || !/^[a-f\d]{24}$/i.test(tokenId)) {
    return res.status(400).json({ error: 'invalid_id' });
  }

  try {
    const deleted = await prisma.oAuthRefreshToken.deleteMany({
      where: { id: tokenId, userId },
    });
    if (deleted.count === 0) return res.status(404).json({ error: 'not_found' });
    return res.json({ message: 'Access revoked' });
  } catch (err) {
    console.error('[OAuth] DELETE /oauth/authorized-apps error', err);
    return res.status(500).json({ error: 'server_error' });
  }
});

export default router;
