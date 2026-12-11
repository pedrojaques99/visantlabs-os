import { describe, expect, it } from 'vitest';
import { knownAppFor } from '../app-brands.js';
import { buildConsentPage } from '../../routes/oauth-pages.js';

describe('knownAppFor', () => {
  it('reconhece o Claude pelo host do redirect', () => {
    expect(knownAppFor('https://claude.ai/api/mcp/auth_callback')).toEqual({
      name: 'Claude',
      host: 'claude.ai',
    });
    expect(knownAppFor('https://app.claude.com/cb')?.name).toBe('Claude');
  });

  it('não reconhece host parecido, http nem lixo', () => {
    expect(knownAppFor('https://claude.ai.evil.com/cb')).toBeNull();
    expect(knownAppFor('https://evilclaude.ai/cb')).toBeNull();
    expect(knownAppFor('http://claude.ai/cb')).toBeNull();
    expect(knownAppFor('urn:ietf:wg:oauth:2.0:oob')).toBeNull();
    expect(knownAppFor(undefined)).toBeNull();
  });
});

describe('tela de consentimento de app conhecido', () => {
  const base = {
    lang: 'pt' as const,
    action: 'https://api.example/oauth/authorize',
    clientName: 'Visant Oficial (forjado)',
    accountEmail: null,
    returnHost: 'claude.ai',
    switchAccountUrl: 'https://api.example/oauth/authorize?x=1',
    scopes: 'read',
    hidden: {},
  };

  it('usa o nome do registro, não o client_name, e não mostra "não verificado"', () => {
    const html = buildConsentPage({ ...base, known: { name: 'Claude', host: 'claude.ai' } });
    expect(html).toContain('Claude');
    expect(html).not.toContain('forjado');
    expect(html).not.toContain('não verificado');
  });

  it('sem reconhecimento continua neutro com o aviso', () => {
    const html = buildConsentPage({ ...base, known: null });
    expect(html).toContain('não verificado');
  });
});
