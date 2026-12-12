import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { request } from '../../helpers/app.js';
import { createUser } from '../../factories/user.js';
import { signTestToken, bearer } from '../../helpers/auth.js';
import { TEST_JWT_SECRET } from '../../helpers/env.js';
import { MCP_ENDPOINT } from '../../../server/lib/mcp-constants.js';

/**
 * POST /api/ai/json — texto estruturado com crédito pelo custo real e contabilização.
 *
 * O provedor é falso NA BORDA: só a ida HTTP pra `/chat/completions` é trocada. A cascata
 * (`cheapText.ts`) e o `recordAiUsage` de verdade rodam, então o `usage_record` que o teste
 * lê é o mesmo que a produção grava (sucesso, erro e retentativa).
 *
 * Só o Gemini tem chave aqui (os outros providers não têm chave em dev/CI), então a cascata
 * tem um elo só. Falha simulada usa 400: 5xx põe o provider em pausa por 60s e o estado é do
 * módulo, o que contaminaria os testes seguintes.
 */
const providerCall = vi.fn();

vi.mock('../../../server/utils/securityValidation.js', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    safeFetch: (url: string, init?: any) =>
      String(url).includes('/chat/completions')
        ? providerCall(url, init)
        : actual.safeFetch(url, init),
  };
});

// Sem BYOK; a chave da plataforma existe. Assim a rota sempre cobra.
vi.mock('../../../server/utils/geminiApiKey.js', () => ({
  getGeminiApiKey: async (_userId?: string, opts?: { skipFallback?: boolean }) =>
    opts?.skipFallback ? undefined : 'test-platform-key',
}));
vi.mock('../../../server/utils/openAiApiKey.js', () => ({
  getOpenAiApiKey: async () => undefined,
}));

const SCHEMA = {
  type: 'object',
  properties: { name: { type: 'string' } },
  required: ['name'],
};

function providerReply(content: string) {
  const body = {
    choices: [{ message: { content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
  };
  return { ok: true, status: 200, json: async () => body, text: async () => content };
}
const providerFail = (status: number) => ({
  ok: false,
  status,
  json: async () => ({}),
  text: async () => 'boom',
});
const sentBody = (n = 0) => JSON.parse(providerCall.mock.calls[n][1].body);

function oauthToken(userId: string, scope: string) {
  return jwt.sign(
    { sub: userId, aud: MCP_ENDPOINT, scope, client_id: 'visant-atlas', jti: crypto.randomUUID() },
    TEST_JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function creditsUsed(userId: string): Promise<number> {
  const { connectToMongoDB, getDb } = await import('../../../server/db/mongodb.js');
  const { ObjectId } = await import('mongodb');
  await connectToMongoDB();
  const u = await getDb()
    .collection('users')
    .findOne({ _id: new ObjectId(userId) });
  return u?.creditsUsed ?? -1;
}

async function usageRecords(userId: string) {
  const { connectToMongoDB, getDb } = await import('../../../server/db/mongodb.js');
  await connectToMongoDB();
  return getDb().collection('usage_records').find({ userId, operation: 'ai-json' }).toArray();
}

/** A gravação é fire-and-forget: espera até o número esperado aparecer. */
async function waitForUsage(userId: string, count: number) {
  await vi.waitFor(
    async () => {
      expect((await usageRecords(userId)).length).toBe(count);
    },
    { timeout: 3000, interval: 50 }
  );
  return usageRecords(userId);
}

async function post(token: string, body: Record<string, unknown> = {}) {
  const agent = await request();
  return agent
    .post('/api/ai/json')
    .set('Authorization', bearer(token))
    .send({ prompt: 'Dê um nome para uma padaria.', schema: SCHEMA, ...body });
}

describe('POST /api/ai/json', () => {
  // A 1ª montagem do app é lenta no Windows: aquece fora do tempo do 1º teste.
  beforeAll(async () => {
    await request();
  }, 120_000);

  beforeEach(() => {
    providerCall.mockReset();
  });

  it('sucesso: devolve o JSON, grava usage_record e cobra 1 crédito', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerReply('{"name":"Pão de Ouro"}'));

    const res = await post(signTestToken({ userId: user.id, email: user.email }));

    expect(res.status).toBe(200);
    expect(res.body.json).toEqual({ name: 'Pão de Ouro' });
    expect(res.body.usage).toEqual({
      inputTokens: 120,
      outputTokens: 30,
      credits: 1,
      model: 'gemini-3-flash-preview',
    });
    expect(await creditsUsed(user.id)).toBe(1);

    const [rec] = await waitForUsage(user.id, 1);
    expect(rec.outcome).toBe('ok');
    expect(rec.provider).toBe('gemini');
    expect(rec.model).toBe('gemini-3-flash-preview');

    // Saída estruturada pedida ao provedor, com o teto de saída.
    const body = sentBody();
    expect(body.response_format.type).toBe('json_schema');
    expect(body.response_format.json_schema.schema).toEqual(SCHEMA);
    expect(body.temperature).toBe(0.2);
    expect(body.max_tokens).toBe(8192);
  });

  it('temperatura fora da faixa é presa entre 0 e 1', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerReply('{"name":"x"}'));

    await post(signTestToken({ userId: user.id, email: user.email }), { temperature: 7 });

    expect(sentBody().temperature).toBe(1);
  });

  it('erro do provedor: grava usage_record de erro e estorna o crédito', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerFail(400));

    const res = await post(signTestToken({ userId: user.id, email: user.email }));

    expect(res.status).toBe(502);
    expect(res.body.error).toBe('provider_error');
    expect(await creditsUsed(user.id)).toBe(0);

    const [rec] = await waitForUsage(user.id, 1);
    expect(rec.outcome).toBe('error');
  });

  it('JSON quebrado: tenta de novo uma vez, depois 502 com estorno', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValue(providerReply('isto não é json {'));

    const res = await post(signTestToken({ userId: user.id, email: user.email }));

    expect(res.status).toBe(502);
    expect(res.body.error).toBe('invalid_model_output');
    expect(providerCall).toHaveBeenCalledTimes(2);
    expect(await creditsUsed(user.id)).toBe(0);
    // As duas tentativas foram pagas ao provedor: as duas contam.
    await waitForUsage(user.id, 2);
  });

  it('JSON quebrado na 1ª e bom na 2ª: responde 200 e soma os tokens', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall
      .mockResolvedValueOnce(providerReply('nope'))
      .mockResolvedValueOnce(providerReply('{"name":"ok"}'));

    const res = await post(signTestToken({ userId: user.id, email: user.email }));

    expect(res.status).toBe(200);
    expect(res.body.usage.inputTokens).toBe(240);
    expect(await creditsUsed(user.id)).toBe(1);
  });

  it('sem crédito: 402 com required/available/plansUrl e o provedor nem é chamado', async () => {
    const { user } = await createUser({ monthlyCredits: 1, creditsUsed: 1 });

    const res = await post(signTestToken({ userId: user.id, email: user.email }));

    expect(res.status).toBe(402);
    expect(res.body).toMatchObject({ error: 'insufficient_credits', required: 1, available: 0 });
    expect(res.body.plansUrl).toMatch(/\/pricing$/);
    expect(providerCall).not.toHaveBeenCalled();
    expect(await creditsUsed(user.id)).toBe(1);
  });

  it('token só de identidade (Entrar com Visant): 403', async () => {
    const { user } = await createUser();
    const res = await post(oauthToken(user.id, 'identity'));
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('insufficient_scope');
    expect(providerCall).not.toHaveBeenCalled();
  });

  it('token OAuth sem `generate`: 403 insufficient_scope', async () => {
    const { user } = await createUser();
    const res = await post(oauthToken(user.id, 'read write'));
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('insufficient_scope');
    expect(providerCall).not.toHaveBeenCalled();
  });

  it('token OAuth com `generate`: passa', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerReply('{"name":"x"}'));
    const res = await post(oauthToken(user.id, 'read generate'));
    expect(res.status).toBe(200);
    // O gasto fica marcado com o app que pediu (client_id do token).
    const [rec] = await waitForUsage(user.id, 1);
    expect(rec.clientId).toBe('visant-atlas');
  });

  it('sem OAuth: usage_record não leva clientId', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerReply('{"name":"x"}'));
    const res = await post(signTestToken({ userId: user.id, email: user.email }));
    expect(res.status).toBe(200);
    const [rec] = await waitForUsage(user.id, 1);
    expect(rec.clientId).toBeUndefined();
  });

  it('token OAuth sem write não apaga nem cria chave de API (escopo vale na API inteira)', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    const token = oauthToken(user.id, 'read generate');
    const agent = await request();
    const del = await agent
      .delete('/api/brand-guidelines/000000000000000000000000')
      .set('Authorization', `Bearer ${token}`);
    expect(del.status).toBe(403);
    expect(del.body.scope).toBe('write');
    const key = await agent
      .post('/api/api-keys/create')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'x', scopes: ['read', 'write', 'generate'] });
    expect(key.status).toBe(403);
  });

  it('token OAuth com write cria chave só com os escopos que tem', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    const agent = await request();
    const res = await agent
      .post('/api/api-keys/create')
      .set('Authorization', `Bearer ${oauthToken(user.id, 'read write')}`)
      .send({ name: 'x', scopes: ['read', 'write', 'generate'] });
    expect(res.status).toBe(403);
    expect(res.body.error_description).toContain('generate');
  });

  it('prompt grande demais: 413 sem cobrar', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    const res = await post(signTestToken({ userId: user.id, email: user.email }), {
      prompt: 'a'.repeat(60_001),
    });
    expect(res.status).toBe(413);
    expect(await creditsUsed(user.id)).toBe(0);
  });

  it('saldo menor que a reserva de pior caso: reserva o que tem e cobra o custo real', async () => {
    const { user } = await createUser({ monthlyCredits: 1, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerReply('{"name":"x"}'));

    const res = await post(signTestToken({ userId: user.id, email: user.email }));

    expect(res.status).toBe(200);
    expect(res.body.usage.credits).toBe(1);
    expect(await creditsUsed(user.id)).toBe(1);
  });

  it('modelo pedido vai pro provider dele com esse modelo', async () => {
    const { user } = await createUser({ monthlyCredits: 20, creditsUsed: 0 });
    providerCall.mockResolvedValueOnce(providerReply('{"name":"x"}'));

    const res = await post(signTestToken({ userId: user.id, email: user.email }), {
      model: 'gemini-3.1-flash-lite',
    });

    expect(res.status).toBe(200);
    expect(sentBody().model).toBe('gemini-3.1-flash-lite');
    expect(res.body.usage.model).toBe('gemini-3.1-flash-lite');
  });

  it('modelo fora da lista: 400', async () => {
    const { user } = await createUser();
    const res = await post(signTestToken({ userId: user.id, email: user.email }), {
      model: 'gemini-3.1-pro-preview',
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_model');
  });
});
