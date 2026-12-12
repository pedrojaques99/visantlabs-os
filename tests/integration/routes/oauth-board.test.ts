import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { request } from '../../helpers/app.js';
import { createUser } from '../../factories/user.js';
import { signTestToken, bearer } from '../../helpers/auth.js';
import { TEST_JWT_SECRET } from '../../helpers/env.js';
import {
  MCP_ENDPOINT,
  isIdentityOnly,
  resolveRequestedScopes,
} from '../../../server/lib/mcp-constants.js';
import { ATLAS_RESOURCE, BOARD_RESOURCE } from '../../../server/lib/oauth-resource-servers.js';

/**
 * Servidores de recurso (Board, Atlas): escopo `board`, token com audiência própria
 * (RFC 8707), introspecção (RFC 7662) e troca de token (RFC 8693).
 */

const ATLAS = 'visant-atlas';
const ATLAS_REDIRECT = 'http://localhost:4000/api/auth/callback/visant';
const BOARD_SECRET = 'board-secret-for-tests-only';
const ATLAS_SECRET = 'atlas-secret-for-tests-only';
const EXCHANGE = 'urn:ietf:params:oauth:grant-type:token-exchange';
const ACCESS_TYPE = 'urn:ietf:params:oauth:token-type:access_token';

function pkce() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function hiddenValue(html: string, name: string): string | undefined {
  const m = html.match(new RegExp(`name="${name}" value="([^"]*)"`));
  return m?.[1];
}

/** Login do Atlas no navegador → consentimento → code → tokens. */
async function atlasLogin(scope: string, resource?: string) {
  const { user } = await createUser();
  const session = signTestToken({ userId: user.id, email: user.email });
  const agent = await request();
  const { verifier, challenge } = pkce();

  const page = await agent
    .get('/oauth/authorize')
    .query({
      client_id: ATLAS,
      redirect_uri: ATLAS_REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st',
      response_type: 'code',
      scope,
      token: session,
      ...(resource ? { resource } : {}),
    })
    .set('Accept-Language', 'pt-BR');
  expect(page.status).toBe(200);

  const post = await agent
    .post('/oauth/authorize')
    .type('form')
    .send({
      client_id: ATLAS,
      redirect_uri: ATLAS_REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st',
      resource: hiddenValue(page.text, 'resource') ?? '',
      scopes: hiddenValue(page.text, 'scopes') ?? '',
      token: session,
      action: 'approve',
    })
    .redirects(0);
  expect(post.status).toBe(302);
  const code = new URL(post.headers.location).searchParams.get('code');

  const tok = await agent.post('/oauth/token').type('form').send({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: ATLAS,
    redirect_uri: ATLAS_REDIRECT,
  });
  expect(tok.status).toBe(200);
  return {
    user,
    page,
    tokens: tok.body as { access_token: string; refresh_token: string; scope: string },
  };
}

async function boardToken(refreshToken: string, extra: Record<string, string> = {}) {
  const agent = await request();
  return agent
    .post('/oauth/token')
    .type('form')
    .send({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: ATLAS,
      resource: BOARD_RESOURCE,
      ...extra,
    });
}

function basic(id: string, secret: string) {
  return `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`;
}

async function introspect(token: string, auth = basic('visant-board', BOARD_SECRET)) {
  const agent = await request();
  return agent.post('/oauth/introspect').set('Authorization', auth).type('form').send({ token });
}

describe('Atlas → Board (escopo board, audiência e introspecção)', () => {
  // A 1ª montagem do app é lenta no Windows: aquece fora do tempo do teste.
  beforeAll(async () => {
    process.env.VISANT_BOARD_CLIENT_SECRET = BOARD_SECRET;
    process.env.VISANT_ATLAS_CLIENT_SECRET = ATLAS_SECRET;
    await request();
  }, 120_000);

  afterEach(() => {
    process.env.VISANT_BOARD_CLIENT_SECRET = BOARD_SECRET;
    process.env.VISANT_ATLAS_CLIENT_SECRET = ATLAS_SECRET;
  });

  it('board is a known scope but alone does not open the Labs API', async () => {
    expect(resolveRequestedScopes('identity generate board')).toEqual([
      'identity',
      'generate',
      'board',
    ]);
    expect(isIdentityOnly('board')).toBe(true);
    expect(isIdentityOnly('identity board')).toBe(true);
    expect(isIdentityOnly('generate board')).toBe(false);

    const agent = await request();
    const meta = await agent.get('/.well-known/oauth-authorization-server');
    expect(meta.body.scopes_supported).toContain('board');
    expect(meta.body.introspection_endpoint).toMatch(/\/oauth\/introspect$/);
  });

  it('consent lists the board permission (pt and en)', async () => {
    const { page, tokens } = await atlasLogin('identity generate board');
    expect(page.text).toContain('Acessar e operar suas demandas no Visant Board');
    expect(tokens.scope).toBe('identity generate board');

    const { user } = await createUser();
    const agent = await request();
    const en = await agent
      .get('/oauth/authorize')
      .query({
        client_id: 'visant-board',
        redirect_uri: 'http://localhost:7777/api/visant/link/callback',
        code_challenge: pkce().challenge,
        state: 'st',
        scope: 'identity board',
        token: signTestToken({ userId: user.id, email: user.email }),
      })
      .set('Accept-Language', 'en-US');
    expect(en.status).toBe(200);
    // Com board junto não é a tela de "só entrar": a permissão aparece.
    expect(en.text).toContain('Access and operate your requests in Visant Board');
  });

  it('refresh with resource=board mints a board-only token and keeps the refresh untouched', async () => {
    const { user, tokens } = await atlasLogin('identity generate board');

    const res = await boardToken(tokens.refresh_token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      access_token: expect.any(String),
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'board',
    });
    expect(res.body).not.toHaveProperty('refresh_token');

    const claims = jwt.verify(res.body.access_token, TEST_JWT_SECRET) as jwt.JwtPayload;
    expect(claims.aud).toBe(BOARD_RESOURCE);
    expect(claims.scope).toBe('board');
    expect(claims.sub).toBe(user.id);
    expect(claims.client_id).toBe(ATLAS);

    // Alias sem www também vale; o refresh antigo segue vivo (não girou).
    const again = await boardToken(tokens.refresh_token, { resource: 'https://visant.co' });
    expect(again.status).toBe(200);

    // E o refresh normal (Labs) continua funcionando e girando.
    const agent = await request();
    const labs = await agent.post('/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: ATLAS,
    });
    expect(labs.status).toBe(200);
    expect(labs.body.refresh_token).toBeTruthy();
    expect((jwt.decode(labs.body.access_token) as jwt.JwtPayload).aud).toBe(MCP_ENDPOINT);
  });

  it('refresh with resource=board requires the board scope on the grant', async () => {
    const { tokens } = await atlasLogin('identity generate');
    const res = await boardToken(tokens.refresh_token);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_scope');
  });

  it('requested scope can only narrow to board', async () => {
    const { tokens } = await atlasLogin('identity generate board');
    const res = await boardToken(tokens.refresh_token, { scope: 'board generate' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_scope');
  });

  it('authorize with resource=atlas yields an atlas token; the refresh stays Labs', async () => {
    const { tokens } = await atlasLogin('identity generate board write', ATLAS_RESOURCE);
    const claims = jwt.decode(tokens.access_token) as jwt.JwtPayload;
    expect(claims.aud).toBe(ATLAS_RESOURCE);
    // write não é escopo do Atlas: cortado.
    expect(claims.scope).toBe('identity generate board');
    expect(tokens.refresh_token).toBeTruthy();

    const agent = await request();
    const rest = await agent
      .get('/api/payments/subscription-status')
      .set('Authorization', bearer(tokens.access_token));
    expect(rest.status).toBe(401);

    const labs = await agent.post('/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: ATLAS,
    });
    expect((jwt.decode(labs.body.access_token) as jwt.JwtPayload).aud).toBe(MCP_ENDPOINT);

    // Refresh com resource=atlas: token do Atlas, sem refresh novo.
    const again = await agent.post('/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: labs.body.refresh_token,
      client_id: ATLAS,
      resource: ATLAS_RESOURCE,
    });
    expect(again.status).toBe(200);
    expect(again.body).not.toHaveProperty('refresh_token');
    expect((jwt.decode(again.body.access_token) as jwt.JwtPayload).aud).toBe(ATLAS_RESOURCE);
  });

  it('device flow with resource=atlas issues an atlas-audience token', async () => {
    const { user } = await createUser();
    const agent = await request();
    const dc = await agent
      .post('/oauth/device/code')
      .send({ client_id: ATLAS, scope: 'identity generate', resource: ATLAS_RESOURCE });
    expect(dc.status).toBe(200);
    const { getDb } = await import('../../../server/db/mongodb.js');
    await getDb()
      .collection('oauth_device_codes')
      .updateOne(
        { deviceCode: dc.body.device_code },
        { $set: { status: 'approved', userId: user.id } }
      );
    const tok = await agent.post('/oauth/token').type('form').send({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: dc.body.device_code,
      client_id: ATLAS,
    });
    expect(tok.status).toBe(200);
    const claims = jwt.decode(tok.body.access_token) as jwt.JwtPayload;
    expect(claims.aud).toBe(ATLAS_RESOURCE);
    expect(claims.scope).toBe('identity generate');
  });

  it('a board token cannot read the profile on /oauth/userinfo', async () => {
    const { tokens } = await atlasLogin('identity generate board');
    const { body } = await boardToken(tokens.refresh_token);
    const agent = await request();
    const res = await agent.get('/oauth/userinfo').set('Authorization', bearer(body.access_token));
    expect(res.status).toBe(401);
  });

  it('refresh with a resource needs the client_id (that path does not rotate)', async () => {
    const { tokens } = await atlasLogin('identity generate board');
    const agent = await request();
    const res = await agent.post('/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      resource: BOARD_RESOURCE,
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_grant');
  });

  it('a board-audience token is refused by the Labs API and the MCP', async () => {
    const { tokens } = await atlasLogin('identity generate board');
    const { body } = await boardToken(tokens.refresh_token);
    const agent = await request();

    const rest = await agent
      .get('/api/payments/subscription-status')
      .set('Authorization', bearer(body.access_token));
    expect([401, 403]).toContain(rest.status);

    const mcp = await agent
      .post('/api/mcp')
      .set('Authorization', bearer(body.access_token))
      .set('Accept', 'application/json')
      .send({ jsonrpc: '2.0', method: 'tools/list', params: {}, id: 1 });
    expect([401, 403]).toContain(mcp.status);

    // Mesmo um token do Board forjado com read não passa: a audiência manda.
    const forged = jwt.sign(
      {
        sub: (jwt.decode(body.access_token) as jwt.JwtPayload).sub,
        aud: BOARD_RESOURCE,
        scope: 'read',
        client_id: ATLAS,
      },
      TEST_JWT_SECRET,
      { expiresIn: '1h' }
    );
    const forgedRes = await agent
      .get('/api/payments/subscription-status')
      .set('Authorization', bearer(forged));
    expect(forgedRes.status).toBe(401);

    const apps = await agent
      .get('/oauth/authorized-apps')
      .set('Authorization', bearer(body.access_token));
    expect(apps.status).toBe(401);
  });

  it('introspect refuses missing, wrong or unconfigured client auth with 401', async () => {
    const agent = await request();
    const none = await agent.post('/oauth/introspect').type('form').send({ token: 'x' });
    expect(none.status).toBe(401);
    expect(none.body.error).toBe('invalid_client');

    const wrong = await introspect('x', basic('visant-board', 'nope'));
    expect(wrong.status).toBe(401);

    const otherClient = await introspect('x', basic('visant-atlas', BOARD_SECRET));
    expect(otherClient.status).toBe(401);

    delete process.env.VISANT_BOARD_CLIENT_SECRET;
    const unset = await introspect('x');
    expect(unset.status).toBe(401);
  });

  it('introspect returns an active board token with the account email', async () => {
    const { user, tokens } = await atlasLogin('identity generate board');
    const { body } = await boardToken(tokens.refresh_token);

    const res = await introspect(body.access_token);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      active: true,
      sub: user.id,
      client_id: ATLAS,
      scope: 'board',
      aud: BOARD_RESOURCE,
      exp: expect.any(Number),
      iat: expect.any(Number),
      email: user.email,
      email_verified: false,
    });

    // client_secret_post (JSON) também vale.
    const agent = await request();
    const post = await agent
      .post('/oauth/introspect')
      .send({ token: body.access_token, client_id: 'visant-board', client_secret: BOARD_SECRET });
    expect(post.body.active).toBe(true);
  });

  it('introspect says inactive for Labs tokens, expired tokens and garbage', async () => {
    const { user, tokens } = await atlasLogin('identity generate board');

    const labs = await introspect(tokens.access_token);
    expect(labs.status).toBe(200);
    expect(labs.body).toEqual({ active: false });

    const expired = jwt.sign(
      {
        sub: user.id,
        aud: BOARD_RESOURCE,
        scope: 'board',
        client_id: ATLAS,
        exp: Math.floor(Date.now() / 1000) - 60,
      },
      TEST_JWT_SECRET
    );
    const exp = await introspect(expired);
    expect(exp.status).toBe(200);
    expect(exp.body).toEqual({ active: false });

    const garbage = await introspect('not-a-jwt');
    expect(garbage.body).toEqual({ active: false });

    // Conta apagada.
    const ghost = jwt.sign(
      { sub: '0123456789abcdef01234567', aud: BOARD_RESOURCE, scope: 'board', client_id: ATLAS },
      TEST_JWT_SECRET,
      { expiresIn: '1h' }
    );
    expect((await introspect(ghost)).body).toEqual({ active: false });
  });

  it('introspect says inactive once the person revokes the app, even before the JWT expires', async () => {
    const { user, tokens } = await atlasLogin('identity generate board');
    const { body } = await boardToken(tokens.refresh_token);
    expect((await introspect(body.access_token)).body.active).toBe(true);

    // Atlas girou o refresh do Labs: o token do Board continua valendo.
    const agent = await request();
    const rotated = await agent.post('/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: tokens.refresh_token,
      client_id: ATLAS,
    });
    expect(rotated.status).toBe(200);
    expect((await introspect(body.access_token)).body.active).toBe(true);

    // A pessoa revoga o Atlas em "apps conectados" (o mesmo que a tool oauth-revoke-app faz).
    const session = signTestToken({ userId: user.id, email: user.email });
    const list = await agent.get('/oauth/authorized-apps').set('Authorization', bearer(session));
    const grant = list.body.apps.find((a: { clientId: string }) => a.clientId === ATLAS);
    expect(grant).toBeTruthy();
    const del = await agent
      .delete(`/oauth/authorized-apps/${grant.id}`)
      .set('Authorization', bearer(session));
    expect(del.status).toBe(200);

    const after = await introspect(body.access_token);
    expect(after.status).toBe(200);
    expect(after.body).toEqual({ active: false });
  });

  it('seed adds the device grant to visant-atlas without dropping what is there', async () => {
    const { prisma } = await import('../../../server/db/prisma.js');
    const { ensureFirstPartyClient, firstPartyClient } =
      await import('../../../server/lib/oauth-first-party.js');
    await prisma.oAuthClient.deleteMany({ where: { clientId: ATLAS } });
    await prisma.oAuthClient.create({
      data: {
        clientId: ATLAS,
        clientName: 'Visant Atlas',
        redirectUris: ['https://custom.example.com/cb'],
        grantTypes: ['authorization_code', 'custom_grant'],
      },
    });
    await ensureFirstPartyClient(firstPartyClient(ATLAS)!);
    const row = await prisma.oAuthClient.findUnique({
      where: { clientId: ATLAS },
      select: { grantTypes: true, redirectUris: true },
    });
    expect(row?.grantTypes).toEqual([
      'authorization_code',
      'custom_grant',
      'refresh_token',
      'urn:ietf:params:oauth:grant-type:device_code',
    ]);
    expect(row?.redirectUris).toContain('https://custom.example.com/cb');
    expect(row?.redirectUris).toContain('https://atlas.visantlabs.com/api/auth/callback/visant');
  });

  describe('token exchange (RFC 8693)', () => {
    async function atlasAudToken(scope = 'identity generate board') {
      const { user, tokens } = await atlasLogin(scope);
      const agent = await request();
      const res = await agent.post('/oauth/token').type('form').send({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
        client_id: ATLAS,
        resource: ATLAS_RESOURCE,
      });
      expect(res.status).toBe(200);
      return { user, tokens, atlasToken: res.body.access_token as string };
    }

    async function exchange(
      subject: string,
      extra: Record<string, string> = {},
      auth = basic(ATLAS, ATLAS_SECRET)
    ) {
      const agent = await request();
      return agent
        .post('/oauth/token')
        .set('Authorization', auth)
        .type('form')
        .send({
          grant_type: EXCHANGE,
          subject_token: subject,
          subject_token_type: ACCESS_TYPE,
          ...extra,
        });
    }

    it('atlas trades its token for a short Labs token that passes /api/ai/json auth', async () => {
      const { user, atlasToken } = await atlasAudToken();
      const res = await exchange(atlasToken);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        access_token: expect.any(String),
        issued_token_type: ACCESS_TYPE,
        token_type: 'Bearer',
        expires_in: 600,
        scope: 'generate',
      });
      expect(res.body).not.toHaveProperty('refresh_token');
      const claims = jwt.verify(res.body.access_token, TEST_JWT_SECRET) as jwt.JwtPayload;
      expect(claims.aud).toBe(MCP_ENDPOINT);
      expect(claims.sub).toBe(user.id);
      expect(claims.client_id).toBe(ATLAS);
      expect(claims.act).toEqual({ client_id: ATLAS });
      expect(claims.exp! - claims.iat!).toBe(600);

      // Passa pela porta (authenticate + generate) e para na validação do corpo.
      const agent = await request();
      const ai = await agent
        .post('/api/ai/json')
        .set('Authorization', bearer(res.body.access_token))
        .send({});
      expect(ai.status).toBe(400);
      expect(ai.body.error).toBe('invalid_request');
    });

    it('atlas → board exchange yields a board token the board can introspect', async () => {
      const { user, atlasToken } = await atlasAudToken();
      const res = await exchange(atlasToken, { resource: BOARD_RESOURCE });
      expect(res.status).toBe(200);
      expect(res.body.scope).toBe('board');
      expect(res.body.expires_in).toBe(600);
      const claims = jwt.decode(res.body.access_token) as jwt.JwtPayload;
      expect(claims.aud).toBe(BOARD_RESOURCE);

      const info = await introspect(res.body.access_token);
      expect(info.body).toMatchObject({ active: true, sub: user.id, scope: 'board' });

      // Destino = o próprio chamador: recusado.
      const self = await exchange(atlasToken, { resource: ATLAS_RESOURCE });
      expect(self.status).toBe(400);
      expect(self.body.error).toBe('invalid_target');
    });

    it('wrong secret is 401', async () => {
      const { atlasToken } = await atlasAudToken();
      const res = await exchange(atlasToken, {}, basic(ATLAS, 'nope'));
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('invalid_client');
    });

    it('a subject with another audience is invalid_grant', async () => {
      const { tokens } = await atlasLogin('identity generate board');
      // Token do Labs (aud MCP) não é do Atlas.
      const res = await exchange(tokens.access_token);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
      // Nem token do Board apresentado pelo Atlas.
      const board = await boardToken(tokens.refresh_token);
      const res2 = await exchange(board.body.access_token);
      expect(res2.body.error).toBe('invalid_grant');
    });

    it('a subject without generate/read is invalid_scope for Labs', async () => {
      const { atlasToken } = await atlasAudToken('identity board');
      const res = await exchange(atlasToken);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_scope');
    });

    it('a revoked authorization is invalid_grant', async () => {
      const { user, atlasToken } = await atlasAudToken();
      const { prisma } = await import('../../../server/db/prisma.js');
      await prisma.oAuthRefreshToken.deleteMany({ where: { userId: user.id, clientId: ATLAS } });
      const res = await exchange(atlasToken);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('invalid_grant');
    });
  });
});
