/**
 * Apps da própria Visant que usam "Entrar com Visant".
 *
 * Não passam pelo cadastro aberto (DCR): o client_id e os endereços de volta ficam
 * fixos aqui, e o servidor garante o cadastro deles ao subir (sem apagar nada que
 * já exista). Pra eles, pedindo só `identity`, a tela é de login ("Entrar no X com
 * sua conta Visant"), sem a lista de permissões de agente.
 *
 * localhost vale em qualquer porta (ver redirectUriMatches em routes/oauth.ts).
 */
import { prisma } from '../db/prisma.js';
import type { AppBrandKey } from './app-brands.js';
import { DEVICE_CODE_GRANT } from './mcp-constants.js';

export interface FirstPartyClient {
  clientId: string;
  name: string;
  redirectUris: string[];
  /** Padrão: authorization_code + refresh_token. */
  grantTypes?: string[];
  firstParty: true;
  /** Marca que a tela de login mostra (APP_BRANDS em app-brands.ts). */
  brand: AppBrandKey;
}

const DEFAULT_GRANT_TYPES = ['authorization_code', 'refresh_token'];

export const FIRST_PARTY_CLIENTS: readonly FirstPartyClient[] = [
  {
    clientId: 'visant-board',
    name: 'Visant Board',
    brand: 'board',
    // Login (NextAuth) e "Vincular com Visant" (Configurações). Board local roda na 7777.
    redirectUris: [
      'https://www.visant.co/api/auth/callback/visant',
      'https://www.visant.co/api/visant/link/callback',
      'https://visant.co/api/auth/callback/visant',
      'https://visant.co/api/visant/link/callback',
      'http://localhost/api/auth/callback/visant',
      'http://localhost/api/visant/link/callback',
    ],
    firstParty: true,
  },
  {
    clientId: 'visant-atlas',
    name: 'Visant Atlas',
    brand: 'atlas',
    redirectUris: [
      'https://atlas.visantlabs.com/api/auth/callback/visant',
      'http://localhost/api/auth/callback/visant',
    ],
    // O Atlas também entra pelo device flow.
    grantTypes: [...DEFAULT_GRANT_TYPES, DEVICE_CODE_GRANT],
    firstParty: true,
  },
  {
    // CLI `visantlabs` (cli/src/lib/oauth.ts). Volta num localhost de porta aleatória.
    // Pede read/write/generate: passa pela tela de permissões, com a marca da CLI.
    clientId: 'visant-cli',
    name: 'Visant CLI',
    brand: 'cli',
    redirectUris: ['http://localhost'],
    firstParty: true,
  },
  {
    // client_id que o Builder World já usa em produção: NÃO trocar.
    clientId: 'a33aec17-14f9-472a-8ec9-5393b7290272',
    name: 'Builder World',
    brand: 'builder-world',
    redirectUris: [
      'https://builder-world-livid.vercel.app/api/auth/visant/volta',
      'http://localhost/api/auth/visant/volta',
    ],
    firstParty: true,
  },
];

const byId = new Map(FIRST_PARTY_CLIENTS.map((c) => [c.clientId, c]));

export function firstPartyClient(clientId: string | undefined | null): FirstPartyClient | null {
  return (clientId && byId.get(clientId)) || null;
}

/**
 * Garante um cliente de primeira mão no banco. Idempotente: cria se faltar; se já
 * existe, só acrescenta endereços de volta e grant types que faltarem. Nome e endereços antigos
 * ficam como estão.
 */
export async function ensureFirstPartyClient(client: FirstPartyClient): Promise<void> {
  // select mínimo: clientes antigos têm updatedAt null e o documento inteiro não lê.
  const existing = await prisma.oAuthClient.findUnique({
    where: { clientId: client.clientId },
    select: { id: true, redirectUris: true, grantTypes: true },
  });
  const grantTypes = client.grantTypes ?? DEFAULT_GRANT_TYPES;
  if (!existing) {
    await prisma.oAuthClient.create({
      data: {
        clientId: client.clientId,
        clientName: client.name,
        redirectUris: [...client.redirectUris],
        grantTypes: [...grantTypes],
      },
      select: { id: true },
    });
    return;
  }
  const missing = client.redirectUris.filter((u) => !existing.redirectUris.includes(u));
  const haveGrants = existing.grantTypes ?? [];
  const missingGrants = grantTypes.filter((g) => !haveGrants.includes(g));
  if (missing.length === 0 && missingGrants.length === 0) return;
  await prisma.oAuthClient.update({
    where: { clientId: client.clientId },
    data: {
      redirectUris: [...existing.redirectUris, ...missing],
      grantTypes: [...haveGrants, ...missingGrants],
    },
    select: { id: true },
  });
}

export async function seedFirstPartyClients(): Promise<void> {
  for (const client of FIRST_PARTY_CLIENTS) {
    try {
      await ensureFirstPartyClient(client);
    } catch (err) {
      console.error(`[OAuth] seed do cliente ${client.clientId} falhou:`, (err as Error).message);
    }
  }
}
