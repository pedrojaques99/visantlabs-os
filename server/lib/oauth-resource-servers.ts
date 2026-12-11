/**
 * Servidores de recurso que RECEBEM token da Visant (RFC 8707) — fonte única.
 *
 * Cada um tem sua audiência (`aud`), o segredo dele (só pra introspecção e troca de
 * token, nunca pro login) e os escopos que um token com essa audiência pode levar.
 * Token com `aud` de qualquer um daqui NÃO abre a API do Labs nem a MCP: só vale no
 * servidor dono da audiência, que confere em POST /oauth/introspect.
 *
 * Servidor novo = uma linha aqui + o segredo no env (.env.example).
 */
import crypto from 'crypto';

export interface ResourceServer {
  /** client_id que se autentica com o segredo (introspecção / troca de token). */
  clientId: string;
  /** Audiência canônica. É o `aud` dos tokens emitidos pra ele. */
  resource: string;
  /** Outras formas aceitas no `resource` pedido. */
  aliases: readonly string[];
  /** Variável de ambiente com o segredo. Vazia = o servidor não se autentica (401). */
  secretEnv: string;
  /** Escopos que um token com esta audiência pode carregar (o resto é cortado). */
  scopes: readonly string[];
}

export const RESOURCE_SERVERS: readonly ResourceServer[] = [
  {
    clientId: 'visant-board',
    resource: 'https://www.visant.co',
    aliases: ['https://visant.co'],
    secretEnv: 'VISANT_BOARD_CLIENT_SECRET',
    scopes: ['board'],
  },
  {
    clientId: 'visant-atlas',
    resource: 'https://atlas.visantlabs.com',
    aliases: [],
    secretEnv: 'VISANT_ATLAS_CLIENT_SECRET',
    scopes: ['identity', 'generate', 'board'],
  },
];

export const BOARD_RESOURCE = RESOURCE_SERVERS[0].resource;
export const ATLAS_RESOURCE = RESOURCE_SERVERS[1].resource;

function normalize(value: string): string {
  const r = value.trim();
  return r.endsWith('/') ? r.slice(0, -1) : r;
}

/** Servidor de recurso apontado por um `resource` pedido (aceita apelido e uma barra no fim). */
export function resourceServerFor(resource: unknown): ResourceServer | null {
  if (typeof resource !== 'string' || !resource) return null;
  const r = normalize(resource);
  return RESOURCE_SERVERS.find((s) => s.resource === r || s.aliases.includes(r)) ?? null;
}

/** `aud` de um token decodificado pertence a algum servidor de recurso registrado. */
export function isResourceServerAudience(aud: string | string[] | undefined | null): boolean {
  if (!aud) return false;
  return Array.isArray(aud) ? aud.some((a) => !!resourceServerFor(a)) : !!resourceServerFor(aud);
}

/** O token tem exatamente a audiência deste servidor. */
export function audienceIs(aud: string | string[] | undefined | null, rs: ResourceServer): boolean {
  if (!aud) return false;
  const list = Array.isArray(aud) ? aud : [aud];
  return list.some((a) => resourceServerFor(a) === rs);
}

/** Escopos concedidos ∩ escopos que a audiência aceita, na ordem do grant. */
export function scopesForResource(granted: readonly string[], rs: ResourceServer): string[] {
  return granted.filter((s) => rs.scopes.includes(s));
}

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

/**
 * Autentica um servidor de recurso pelo segredo dele (client_secret_basic, preferido,
 * ou client_secret_post). Comparação em tempo constante sobre os sha256. Sem segredo
 * configurado no env, ninguém passa.
 */
export function authenticateResourceServer(
  authorization: string | undefined,
  body: unknown
): ResourceServer | null {
  let clientId = '';
  let clientSecret = '';
  const auth = authorization || '';
  if (/^Basic\s/i.test(auth)) {
    const raw = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
    const i = raw.indexOf(':');
    if (i < 0) return null;
    try {
      // RFC 6749 §2.3.1: id e segredo vêm form-urlencoded dentro do Basic.
      clientId = decodeURIComponent(raw.slice(0, i).replace(/\+/g, ' '));
      clientSecret = decodeURIComponent(raw.slice(i + 1).replace(/\+/g, ' '));
    } catch {
      return null;
    }
  } else if (body && typeof body === 'object') {
    const b = body as Record<string, unknown>;
    if (typeof b.client_id === 'string') clientId = b.client_id;
    if (typeof b.client_secret === 'string') clientSecret = b.client_secret;
  }
  if (!clientId || !clientSecret) return null;
  const rs = RESOURCE_SERVERS.find((s) => s.clientId === clientId);
  if (!rs) return null;
  const expected = process.env[rs.secretEnv];
  if (!expected) return null;
  if (!crypto.timingSafeEqual(sha256(clientSecret), sha256(expected))) return null;
  return rs;
}
