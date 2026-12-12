import { describe, expect, it } from 'vitest';
import { oauthScopeDenial } from '../../middleware/auth.js';

const req = (method: string, originalUrl: string) => ({ method, originalUrl });

describe('oauthScopeDenial', () => {
  it('leitura passa com qualquer escopo de API', () => {
    expect(oauthScopeDenial(req('GET', '/api/brand-guidelines'), ['read'])).toBeNull();
    expect(oauthScopeDenial(req('GET', '/api/brand-guidelines'), ['generate'])).toBeNull();
  });

  it('apagar e alterar pedem write', () => {
    expect(
      oauthScopeDenial(req('DELETE', '/api/brand-guidelines/1'), ['read', 'generate'])?.scope
    ).toBe('write');
    expect(oauthScopeDenial(req('PUT', '/api/brand-guidelines/1'), ['read'])?.scope).toBe('write');
    expect(oauthScopeDenial(req('PATCH', '/api/x'), ['generate'])?.scope).toBe('write');
    expect(oauthScopeDenial(req('DELETE', '/api/brand-guidelines/1'), ['write'])).toBeNull();
  });

  it('POST pede write ou generate', () => {
    expect(oauthScopeDenial(req('POST', '/api/mockups/generate'), ['read'])?.scope).toBe('write');
    expect(oauthScopeDenial(req('POST', '/api/mockups/generate'), ['generate'])).toBeNull();
    expect(oauthScopeDenial(req('POST', '/api/brand-guidelines'), ['write'])).toBeNull();
  });

  it('chave de API pede write até pra listar', () => {
    expect(oauthScopeDenial(req('POST', '/api/api-keys/create'), ['generate'])?.scope).toBe(
      'write'
    );
    expect(oauthScopeDenial(req('GET', '/api/api-keys?x=1'), ['read'])?.scope).toBe('write');
    expect(oauthScopeDenial(req('POST', '/api/api-keys/create'), ['write'])).toBeNull();
  });
});
