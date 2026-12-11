import { describe, it, expect, beforeAll } from 'vitest';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { request } from '../../helpers/app.js';
import { createUser } from '../../factories/user.js';
import { signTestToken, bearer } from '../../helpers/auth.js';
import { TEST_JWT_SECRET } from '../../helpers/env.js';
import { MCP_ENDPOINT, resolveRequestedScopes } from '../../../server/lib/mcp-constants.js';

/**
 * "Entrar com Visant": /oauth/userinfo, escopo identity e clientes da casa.
 * O token só de identidade diz QUEM é a pessoa; não abre a MCP nem a API.
 */

const BUILDER_WORLD = 'a33aec17-14f9-472a-8ec9-5393b7290272';
const BW_REDIRECT = 'https://builder-world-livid.vercel.app/api/auth/visant/volta';
const BOARD_REDIRECT = 'http://localhost:7777/api/visant/link/callback';

function accessToken(userId: string, scope: string, clientId = 'visant-board') {
  return jwt.sign(
    { sub: userId, aud: MCP_ENDPOINT, scope, client_id: clientId, jti: crypto.randomUUID() },
    TEST_JWT_SECRET,
    { expiresIn: '1h' }
  );
}

function pkce() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function hiddenValue(html: string, name: string): string | undefined {
  const m = html.match(new RegExp(`name="${name}" value="([^"]*)"`));
  return m?.[1];
}

/** Login no navegador → consentimento → code → token, como um app de verdade faz. */
async function fullFlow(opts: {
  clientId: string;
  redirectUri: string;
  scope?: string;
  sessionToken: string;
}) {
  const agent = await request();
  const { verifier, challenge } = pkce();
  const query: Record<string, string> = {
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'st',
    response_type: 'code',
    token: opts.sessionToken,
  };
  if (opts.scope !== undefined) query.scope = opts.scope;

  const page = await agent.get('/oauth/authorize').query(query).set('Accept-Language', 'pt-BR');
  expect(page.status).toBe(200);
  const scopes = hiddenValue(page.text, 'scopes');

  const post = await agent
    .post('/oauth/authorize')
    .type('form')
    .send({
      client_id: opts.clientId,
      redirect_uri: opts.redirectUri,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st',
      scopes: scopes ?? '',
      token: opts.sessionToken,
      action: 'approve',
    })
    .redirects(0);
  expect(post.status).toBe(302);
  const code = new URL(post.headers.location).searchParams.get('code');
  expect(code).toBeTruthy();

  const tok = await agent.post('/oauth/token').type('form').send({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
  });
  expect(tok.status).toBe(200);
  return { page, scopes, token: tok.body as { access_token: string; scope: string } };
}

describe('Entrar com Visant', () => {
  // A 1ª montagem do app é lenta no Windows: aquece fora do tempo do teste.
  beforeAll(async () => {
    await request();
  }, 120_000);

  it('maps openid/profile/email to identity and keeps the old default without scope', () => {
    expect(resolveRequestedScopes('openid profile email')).toEqual(['identity']);
    expect(resolveRequestedScopes('openid read')).toEqual(['identity', 'read']);
    expect(resolveRequestedScopes(undefined)).toEqual(['read', 'write', 'generate']);
    expect(resolveRequestedScopes('bogus')).toEqual(['read', 'write', 'generate']);
  });

  it('advertises userinfo and the identity scope', async () => {
    const agent = await request();
    const res = await agent.get('/.well-known/oauth-authorization-server');
    expect(res.status).toBe(200);
    expect(res.body.userinfo_endpoint).toMatch(/\/oauth\/userinfo$/);
    expect(res.body.scopes_supported).toEqual(
      expect.arrayContaining(['read', 'write', 'generate', 'identity'])
    );
  });

  it('userinfo returns the account for a valid OAuth token', async () => {
    const { user } = await createUser();
    const agent = await request();
    const res = await agent
      .get('/oauth/userinfo')
      .set('Authorization', bearer(accessToken(user.id, 'identity')));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      sub: user.id,
      name: user.name,
      preferred_username: null,
      email: user.email,
      email_verified: false,
      picture: null,
    });
  });

  it('userinfo refuses bad, session and orphan tokens with 401 + WWW-Authenticate', async () => {
    const { user } = await createUser();
    const agent = await request();

    const bad = await agent.get('/oauth/userinfo').set('Authorization', 'Bearer nope');
    expect(bad.status).toBe(401);
    expect(bad.headers['www-authenticate']).toContain('invalid_token');

    const missing = await agent.get('/oauth/userinfo');
    expect(missing.status).toBe(401);
    expect(missing.headers['www-authenticate']).toBeDefined();

    // Sessão do site não é token OAuth.
    const session = signTestToken({ userId: user.id, email: user.email });
    const sess = await agent.get('/oauth/userinfo').set('Authorization', bearer(session));
    expect(sess.status).toBe(401);

    // Conta que não existe mais.
    const ghost = accessToken('0123456789abcdef01234567', 'identity');
    const gone = await agent.get('/oauth/userinfo').set('Authorization', bearer(ghost));
    expect(gone.status).toBe(401);
  });

  it('identity-only token is refused by the MCP and by the REST API (403)', async () => {
    const { user } = await createUser();
    const agent = await request();
    const tok = accessToken(user.id, 'identity');

    const mcp = await agent
      .post('/api/mcp')
      .set('Authorization', bearer(tok))
      .set('Accept', 'application/json')
      .send({ jsonrpc: '2.0', method: 'tools/list', params: {}, id: 1 });
    expect(mcp.status).toBe(403);
    expect(mcp.headers['www-authenticate']).toContain('insufficient_scope');

    const rest = await agent
      .get('/api/payments/subscription-status')
      .set('Authorization', bearer(tok));
    expect(rest.status).toBe(403);
    expect(rest.body.error).toBe('insufficient_scope');

    // read ainda passa pela porta da API.
    const readTok = accessToken(user.id, 'read');
    const ok = await agent
      .get('/api/payments/subscription-status')
      .set('Authorization', bearer(readTok));
    expect([401, 403]).not.toContain(ok.status);
  });

  it('an OAuth access token does not count as a browser session on /oauth/authorize', async () => {
    const { user } = await createUser();
    const agent = await request();
    const { challenge } = pkce();
    const res = await agent.get('/oauth/authorize').query({
      client_id: 'visant-board',
      redirect_uri: BOARD_REDIRECT,
      code_challenge: challenge,
      state: 'st',
      scope: 'read write generate',
      token: accessToken(user.id, 'identity'),
    });
    expect(res.status).toBe(200);
    // Tela de login, não de consentimento.
    expect(res.text).not.toContain('name="action" value="approve"');
  });

  it('first-party client asking identity gets the sign-in screen, token works on userinfo only', async () => {
    const { user } = await createUser();
    const session = signTestToken({ userId: user.id, email: user.email });
    const { page, scopes, token } = await fullFlow({
      clientId: 'visant-board',
      redirectUri: BOARD_REDIRECT,
      scope: 'openid profile email',
      sessionToken: session,
    });

    expect(page.text).toContain('Entrar no Board com sua conta Visant');
    expect(page.text).toContain('class="app-by"');
    expect(page.text).toContain('Continuar');
    expect(page.text).not.toContain('value="deny"');
    expect(scopes).toBe('identity');
    expect(token.scope).toBe('identity');
    // NextAuth v4 recusa a resposta do /oauth/token se vier id_token.
    expect(token).not.toHaveProperty('id_token');

    const agent = await request();
    const info = await agent
      .get('/oauth/userinfo')
      .set('Authorization', bearer(token.access_token));
    expect(info.status).toBe(200);
    expect(info.body.email).toBe(user.email);

    const rest = await agent
      .get('/api/payments/subscription-status')
      .set('Authorization', bearer(token.access_token));
    expect(rest.status).toBe(403);
  });

  it('Builder World keeps working with scope read (regular consent, same client_id)', async () => {
    const { user } = await createUser();
    const session = signTestToken({ userId: user.id, email: user.email });
    const { page, scopes, token } = await fullFlow({
      clientId: BUILDER_WORLD,
      redirectUri: BW_REDIRECT,
      scope: 'read',
      sessionToken: session,
    });

    expect(page.text).toContain('Builder World quer acessar sua conta');
    expect(scopes).toBe('read');
    expect(token.scope).toBe('read');

    const agent = await request();
    const info = await agent
      .get('/oauth/userinfo')
      .set('Authorization', bearer(token.access_token));
    expect(info.status).toBe(200);
    expect(info.body.sub).toBe(user.id);
  });

  it('a client that sends no scope still gets read write generate', async () => {
    const { user } = await createUser();
    const session = signTestToken({ userId: user.id, email: user.email });
    const { scopes, token } = await fullFlow({
      clientId: BUILDER_WORLD,
      redirectUri: 'http://localhost:3000/api/auth/visant/volta',
      sessionToken: session,
    });
    expect(scopes).toBe('read write generate');
    expect(token.scope).toBe('read write generate');
  });
});
