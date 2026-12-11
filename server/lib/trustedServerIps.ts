import type { Request } from 'express';

/**
 * Servidores nossos que chamam a API em nome de muitos usuários (ex.: o jogo Builder World na
 * mesma VPS do Coolify) saem todos por UM IP, e um limite por IP derruba o login de todo mundo.
 * Lista explícita por env (`RATE_LIMIT_TRUSTED_IPS`, separada por vírgula), nunca curinga.
 * Fonte única: todo rate limiter que conta por IP usa isto no `skip`.
 */
let cached: { raw: string; set: Set<string> } | null = null;

function trustedSet(): Set<string> {
  const raw = process.env.RATE_LIMIT_TRUSTED_IPS || '';
  if (!cached || cached.raw !== raw) {
    cached = {
      raw,
      set: new Set(
        raw
          .split(',')
          .map((ip) => ip.trim())
          .filter(Boolean)
      ),
    };
  }
  return cached.set;
}

/** `::ffff:1.2.3.4` (IPv4 mapeado em IPv6) conta como `1.2.3.4`. */
export function isTrustedServerIp(req: Pick<Request, 'ip'>): boolean {
  const ip = req.ip ?? '';
  if (!ip) return false;
  const set = trustedSet();
  return set.has(ip) || (ip.startsWith('::ffff:') && set.has(ip.slice(7)));
}
