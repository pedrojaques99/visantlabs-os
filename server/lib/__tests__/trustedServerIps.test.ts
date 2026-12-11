import { afterEach, describe, expect, it } from 'vitest';
import { isTrustedServerIp } from '../trustedServerIps.js';

describe('isTrustedServerIp', () => {
  afterEach(() => {
    delete process.env.RATE_LIMIT_TRUSTED_IPS;
  });

  it('sem env, ninguém é confiável', () => {
    expect(isTrustedServerIp({ ip: '2.24.204.197' })).toBe(false);
  });

  it('casa IP exato da lista, com espaços e vírgulas', () => {
    process.env.RATE_LIMIT_TRUSTED_IPS = ' 2.24.204.197 , 172.16.1.18';
    expect(isTrustedServerIp({ ip: '2.24.204.197' })).toBe(true);
    expect(isTrustedServerIp({ ip: '172.16.1.18' })).toBe(true);
    expect(isTrustedServerIp({ ip: '2.24.204.19' })).toBe(false);
  });

  it('aceita IPv4 mapeado em IPv6', () => {
    process.env.RATE_LIMIT_TRUSTED_IPS = '2.24.204.197';
    expect(isTrustedServerIp({ ip: '::ffff:2.24.204.197' })).toBe(true);
  });

  it('relê a env quando ela muda', () => {
    process.env.RATE_LIMIT_TRUSTED_IPS = '1.1.1.1';
    expect(isTrustedServerIp({ ip: '1.1.1.1' })).toBe(true);
    process.env.RATE_LIMIT_TRUSTED_IPS = '2.2.2.2';
    expect(isTrustedServerIp({ ip: '1.1.1.1' })).toBe(false);
  });

  it('ip ausente nunca é confiável', () => {
    process.env.RATE_LIMIT_TRUSTED_IPS = '1.1.1.1';
    expect(isTrustedServerIp({ ip: undefined })).toBe(false);
  });
});
