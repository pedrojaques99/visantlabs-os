import { describe, it, expect } from 'vitest';
import { APP_BRANDS, accentTokens, appBrandFor } from '../../../../server/lib/app-brands';
import { FIRST_PARTY_CLIENTS } from '../../../../server/lib/oauth-first-party';
import {
  buildConsentPage,
  buildLoginPage,
  buildPopupResultPage,
  buildSignInConsentPage,
} from '../../../../server/routes/oauth-pages';
import {
  renderPopupErrorPage,
  renderPopupSuccessPage,
} from '../../../../server/lib/oauthPopupPage';

const AUTHORIZE = 'https://api.visantlabs.com/oauth/authorize?client_id=x&redirect_uri=y';

const login = (clientId: string, clientName = 'Some App') =>
  buildLoginPage({
    lang: 'pt',
    apiBase: 'https://api.visantlabs.com',
    clientName,
    authorizeUrl: AUTHORIZE,
    brand: appBrandFor({ clientId }),
  });

describe('appBrandFor', () => {
  it('maps every first-party client to a registry brand', () => {
    for (const c of FIRST_PARTY_CLIENTS) {
      expect(appBrandFor({ clientId: c.clientId })?.key).toBe(c.brand);
    }
  });

  it('maps popup sources (plugin, club, cli) and leaves the main app unbranded', () => {
    expect(appBrandFor({ source: 'plugin' })?.key).toBe('plugin');
    expect(appBrandFor({ source: 'club' })?.key).toBe('club');
    expect(appBrandFor({ source: 'cli' })?.key).toBe('cli');
    expect(appBrandFor({ source: 'app' })).toBeNull();
  });

  it('returns null for unknown clients and prototype keys', () => {
    expect(appBrandFor({ clientId: 'dcr-random-id' })).toBeNull();
    expect(appBrandFor({ source: 'constructor' })).toBeNull();
    expect(appBrandFor({ source: '__proto__' })).toBeNull();
    expect(appBrandFor({})).toBeNull();
  });

  it('has the right tier per app', () => {
    expect(appBrandFor({ clientId: 'visant-atlas' })?.tier).toBe('visant');
    expect(appBrandFor({ clientId: 'visant-board' })?.tier).toBe('visant');
    expect(appBrandFor({ clientId: 'a33aec17-14f9-472a-8ec9-5393b7290272' })?.tier).toBe('partner');
  });
});

describe('accentTokens', () => {
  it('every registry accent gives AA text on the button', () => {
    for (const b of Object.values(APP_BRANDS)) expect(accentTokens(b.accent)).not.toBeNull();
  });

  it('dark text on the Atlas lime; no light-mode focus ring (lime on near-white fails 3:1)', () => {
    const a = accentTokens('#e8ff3a')!;
    expect(a.on).toBe('#0a0a0a');
    expect(a.ringLight).toBeNull();
    expect(a.ringDark).toBe('#e8ff3a');
  });

  it('falls back (null) on invalid colors or when contrast misses the bar', () => {
    expect(accentTokens('red')).toBeNull();
    expect(accentTokens('#abc')).toBeNull();
    expect(accentTokens('#ff0000;background:url(x)')).toBeNull();
    // cinza médio: nem preto nem branco passam 7:1
    expect(accentTokens('#777777', 7)).toBeNull();
  });
});

describe('page builders by tier', () => {
  it('Visant app: app name, tagline, "by" endorsement and accent vars', () => {
    const html = login('visant-atlas');
    expect(html).toContain('Entrar no Atlas com sua conta Visant');
    expect(html).toContain('O mapa das decisões de cada marca.');
    expect(html).toContain('class="app-by"');
    expect(html).toContain('--app-accent:#e8ff3a');
    expect(html).toContain('https://visantlabs.com/atlas/og.png');
    expect(html).not.toContain('class="authority"');
    expect(html).not.toContain('não verificado');
  });

  it('Board consent (non-identity scopes) is branded too', () => {
    const html = buildConsentPage({
      lang: 'en',
      action: '/oauth/authorize',
      clientName: 'Visant Board',
      accountEmail: 'a@b.co',
      returnHost: 'www.visant.co',
      switchAccountUrl: AUTHORIZE,
      scopes: 'read write',
      hidden: {},
      brand: appBrandFor({ clientId: 'visant-board' }),
    });
    expect(html).toContain('Board wants to access your account');
    expect(html).toContain('Visant&#39;s operating system');
    expect(html).toContain('class="app-by"');
  });

  it('partner: own name and accent, "Entrar com Visant" authority line, no "by"', () => {
    const html = buildSignInConsentPage({
      lang: 'pt',
      action: '/oauth/authorize',
      appName: 'Builder World',
      accountEmail: 'a@b.co',
      switchAccountUrl: AUTHORIZE,
      hidden: { redirect_uri: 'https://builder-world-livid.vercel.app/api/auth/visant/volta' },
      brand: appBrandFor({ clientId: 'a33aec17-14f9-472a-8ec9-5393b7290272' }),
    });
    expect(html).toContain('Builder World');
    expect(html).toContain('Seu trabalho vira a cidade.');
    expect(html).toContain('class="authority"');
    expect(html).not.toContain('class="app-by"');
    expect(html).toContain('app-name-mono');
  });

  it('unknown client: neutral Visant screen, name as escaped text, unverified note', () => {
    const html = login('dcr-xyz', '<img src=x onerror=alert(1)>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('App externo, não verificado pela Visant.');
    expect(html).not.toContain('class="app"');
    expect(html).not.toContain('style="--app-accent');
    expect(html).toContain('class="mark"');
  });

  it('popup pages carry the brand of the source', () => {
    expect(renderPopupSuccessPage('plugin')).toContain('Copilot');
    expect(renderPopupErrorPage('club')).toContain(
      'O estúdio que constrói as próprias ferramentas.'
    );
    expect(renderPopupSuccessPage('app')).not.toContain('class="app"');
    expect(renderPopupSuccessPage(undefined)).not.toContain('class="app"');
    expect(buildPopupResultPage({ ok: true, title: 't', lead: 'l', hint: 'h' })).toContain(
      'class="mark"'
    );
  });
});
