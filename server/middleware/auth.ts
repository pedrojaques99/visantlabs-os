import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../db/prisma.js';
import { JWT_SECRET } from '../utils/jwtSecret.js';
import { authenticateApiKey } from './apiKeyAuth.js';
import { MCP_ENDPOINT, isIdentityOnly } from '../lib/mcp-constants.js';
import { isResourceServerAudience } from '../lib/oauth-resource-servers.js';

const isDev = process.env.NODE_ENV !== 'production';

export type AuthMethod = 'apikey' | 'oauth' | 'jwt' | 'mcp';

export interface AuthRequest extends Request {
  userId?: string;
  userEmail?: string;
  isAdmin?: boolean;
  /** How this request was authenticated. */
  authMethod?: AuthMethod;
  /** Scopes carried by a scoped credential (API key / OAuth token). */
  authScopes?: string[];
  /** App OAuth que emitiu o token (client_id). Vai pro usage_record: de onde veio o gasto. */
  oauthClientId?: string;
}

/**
 * True when the request originates from localhost / an internal network (or when
 * TRUST_INTERNAL_CALLS is explicitly set). Only then do we trust the
 * `x-mcp-user-id` header — it identifies the user for internal MCP → API hops.
 * Shared by `authenticate` and `optionalAuthenticate` so the trust boundary is
 * defined in exactly one place.
 */
const isTrustedInternalRequest = (req: Request): boolean => {
  const ip = req.ip || '';
  const host = req.hostname || '';
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip.startsWith('10.') ||
    ip.startsWith('172.') ||
    ip.startsWith('192.168.') ||
    process.env.TRUST_INTERNAL_CALLS === 'true'
  );
};

/**
 * Escopo do token OAuth vale pra API inteira, não só pras rotas com `requireScope`.
 * - Chave de API é permanente e dá acesso fora do token: mexer nelas pede `write`, mesmo no GET.
 * - Apagar/alterar (DELETE/PUT/PATCH) pede `write`.
 * - POST pede `write` ou `generate` (gerar é POST).
 * - Leitura (GET) passa com qualquer escopo de API.
 */
export function oauthScopeDenial(
  req: Pick<Request, 'method' | 'originalUrl'>,
  scopes: string[]
): { scope: string; message: string } | null {
  const path = (req.originalUrl || '').split('?')[0];
  const has = (s: string) => scopes.includes(s);
  if (/^(\/api)?\/api-keys(\/|$)/.test(path) && !has('write')) {
    return { scope: 'write', message: 'Managing API keys needs the write scope.' };
  }
  const method = (req.method || 'GET').toUpperCase();
  if ((method === 'DELETE' || method === 'PUT' || method === 'PATCH') && !has('write')) {
    return { scope: 'write', message: 'This token cannot change or delete data (needs write).' };
  }
  if (method === 'POST' && !has('write') && !has('generate')) {
    return { scope: 'write', message: 'This token is read-only (needs write or generate).' };
  }
  return null;
}

/**
 * Aplica `oauthScopeDenial` em toda a API, montado logo depois do limitador global
 * (app.ts). Só age em token OAuth de acesso (aud = Labs) que abre a API; o resto passa
 * e cai no `authenticate` de cada rota. O MCP tem escopo por ferramenta, fica de fora.
 */
export const enforceOAuthTokenScope = (req: Request, res: Response, next: NextFunction) => {
  const auth = req.headers.authorization || '';
  if (!/^Bearer\s+/i.test(auth)) return next();
  const path = (req.originalUrl || '').split('?')[0];
  if (/^(\/api)?\/mcp(\/|$)/.test(path)) return next();
  let decoded: { sub?: string; aud?: string | string[]; scope?: string };
  try {
    decoded = jwt.verify(auth.replace(/^Bearer\s+/i, '').trim(), JWT_SECRET) as typeof decoded;
  } catch {
    return next();
  }
  const aud = decoded.aud;
  const isLabsOAuth =
    !!decoded.sub && (aud === MCP_ENDPOINT || (Array.isArray(aud) && aud.includes(MCP_ENDPOINT)));
  if (!isLabsOAuth || isIdentityOnly(decoded.scope)) return next();
  const scopes = decoded.scope ? decoded.scope.split(/\s+/).filter(Boolean) : [];
  const denied = oauthScopeDenial(req, scopes);
  if (!denied) return next();
  res.setHeader(
    'WWW-Authenticate',
    `Bearer realm="Visant Labs", error="insufficient_scope", scope="${denied.scope}"`
  );
  return res.status(403).json({
    error: 'insufficient_scope',
    error_description: denied.message,
    scope: denied.scope,
  });
};

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    // Internal MCP calls: trust x-mcp-user-id header from localhost or internal network
    const mcpUserId = req.headers['x-mcp-user-id'] as string | undefined;
    if (mcpUserId) {
      const isLocal = isTrustedInternalRequest(req);
      if (isLocal) {
        req.userId = mcpUserId;
        req.authMethod = 'mcp';
        return next();
      }
    }

    // Try API key auth first
    const isApiKey = await authenticateApiKey(req);
    if (isApiKey) return next();

    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId?: string;
      email?: string;
      sub?: string;
      aud?: string | string[];
      scope?: string;
      client_id?: string;
    };

    // Token emitido pra outro servidor de recurso (Board, Atlas…) só vale lá, nunca na API do Labs.
    if (decoded.sub && isResourceServerAudience(decoded.aud)) {
      res.setHeader(
        'WWW-Authenticate',
        'Bearer realm="Visant Labs", error="invalid_token", error_description="Token audience is another resource server"'
      );
      return res.status(401).json({
        error: 'invalid_token',
        error_description:
          'This token was issued for another resource server. It cannot call the Visant Labs API.',
      });
    }

    // OAuth 2.1 access token path — has `sub` + `aud` (MCP resource)
    const mcpResource = MCP_ENDPOINT;
    const aud = decoded.aud;
    const isOAuthToken =
      decoded.sub && (aud === mcpResource || (Array.isArray(aud) && aud.includes(mcpResource)));

    if (isOAuthToken && decoded.sub) {
      // Token de "Entrar com Visant" (só identity e/ou board) serve pra /oauth/userinfo, não pra API.
      if (isIdentityOnly(decoded.scope)) {
        res.setHeader(
          'WWW-Authenticate',
          'Bearer realm="Visant Labs", error="insufficient_scope", scope="read"'
        );
        return res.status(403).json({
          error: 'insufficient_scope',
          error_description: 'This token only grants sign-in (identity). It cannot call the API.',
        });
      }
      const scopes = decoded.scope ? decoded.scope.split(/\s+/).filter(Boolean) : [];
      req.userId = decoded.sub;
      req.authMethod = 'oauth';
      req.authScopes = scopes;
      if (typeof decoded.client_id === 'string') req.oauthClientId = decoded.client_id;
      return next();
    }

    // Legacy JWT path — has `userId`
    const userId = decoded.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Invalid token payload' });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      if (isDev) {
        console.error('[authenticate] ❌ User not found in Prisma', {
          userId,
          path: req.path,
        });
      }
      return res.status(401).json({ error: 'User not found' });
    }

    req.userId = userId;
    req.userEmail = decoded.email;
    req.isAdmin = !!user.isAdmin;
    req.authMethod = 'jwt';

    next();
  } catch (error: any) {
    if (isDev) {
      console.error('[authenticate] ❌ Authentication error', {
        error: error?.message,
        name: error?.name,
        path: req.path,
        method: req.method,
      });
    }
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

/**
 * Best-effort authentication. Resolves the caller with the SAME credential rules
 * as `authenticate` (trusted `x-mcp-user-id` when the request is local/internal,
 * else API key, else Bearer JWT / OAuth token), but NEVER rejects: on missing or
 * invalid credentials it simply leaves `req.userId` undefined and calls `next()`.
 *
 * Use on public-ish routes that stay functional for anonymous callers yet want to
 * light up per-user behavior when a trusted identity is present (e.g. resolving a
 * user-owned brand by id for MCP-driven creative planning).
 */
export const optionalAuthenticate = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  try {
    // Internal MCP calls: trust x-mcp-user-id header from localhost or internal network
    const mcpUserId = req.headers['x-mcp-user-id'] as string | undefined;
    if (mcpUserId && isTrustedInternalRequest(req)) {
      req.userId = mcpUserId;
      req.authMethod = 'mcp';
      return next();
    }

    // API key auth (never responds on failure — just returns false)
    const isApiKey = await authenticateApiKey(req);
    if (isApiKey) return next();

    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return next(); // anonymous — no credentials supplied

    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId?: string;
      email?: string;
      sub?: string;
      aud?: string | string[];
      scope?: string;
      client_id?: string;
    };

    // Token de outro servidor de recurso (Board, Atlas…) segue como anônimo aqui.
    if (decoded.sub && isResourceServerAudience(decoded.aud)) return next();

    // OAuth 2.1 access token path — has `sub` + `aud` (MCP resource)
    const aud = decoded.aud;
    const isOAuthToken =
      decoded.sub && (aud === MCP_ENDPOINT || (Array.isArray(aud) && aud.includes(MCP_ENDPOINT)));

    if (isOAuthToken && decoded.sub) {
      // Token só de identity (Entrar com Visant) segue como anônimo.
      if (isIdentityOnly(decoded.scope)) return next();
      req.userId = decoded.sub;
      req.authMethod = 'oauth';
      req.authScopes = decoded.scope ? decoded.scope.split(/\s+/).filter(Boolean) : [];
      if (typeof decoded.client_id === 'string') req.oauthClientId = decoded.client_id;
      return next();
    }

    // Legacy JWT path — has `userId`
    const userId = decoded.userId;
    if (!userId) return next();

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return next();

    req.userId = userId;
    req.userEmail = decoded.email;
    req.isAdmin = !!user.isAdmin;
    req.authMethod = 'jwt';
    return next();
  } catch {
    // Invalid / expired credentials: fall through as anonymous, never 401.
    return next();
  }
};

/**
 * Middleware to require admin access
 * Must be used after authenticate middleware
 */
export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

/**
 * Require a specific scope on the credential. Must run after `authenticate`.
 *
 * Full interactive sessions (legacy JWT) and trusted internal MCP calls are
 * full-access by design and bypass the check. Scoped credentials — API keys and
 * OAuth access tokens — must carry the required scope explicitly. This mirrors
 * the per-tool scope enforcement in the MCP server (read | write | generate).
 */
export const requireScope =
  (required: 'read' | 'write' | 'generate') =>
  (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.authMethod === 'jwt' || req.authMethod === 'mcp') return next();
    if (req.authScopes?.includes(required)) return next();
    // Mesmo formato do token só-identity em `authenticate` (RFC 6750): app de fora lê
    // `error` como código e `error_description` como frase.
    res.setHeader(
      'WWW-Authenticate',
      `Bearer realm="Visant Labs", error="insufficient_scope", scope="${required}"`
    );
    return res.status(403).json({
      error: 'insufficient_scope',
      error_description: `This credential requires the "${required}" scope.`,
      scope: required,
    });
  };
