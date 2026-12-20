import { describe, expect, it } from 'vitest';
import { cacheNameFor } from '../driveService.js';

const file = { id: 'abc', name: 'BOXY - Latas no Gelo.psd', size: 10, md5: 'a'.repeat(32) };

describe('cacheNameFor', () => {
  it('muda quando o conteúdo muda e o nome não', () => {
    expect(cacheNameFor(file)).not.toBe(cacheNameFor({ ...file, md5: 'b'.repeat(32) }));
  });

  it('é estável para o mesmo conteúdo e mantém a extensão', () => {
    expect(cacheNameFor(file)).toBe(cacheNameFor({ ...file }));
    expect(cacheNameFor(file)).toMatch(/\.psd$/);
  });

  it('sem md5, usa id e tamanho', () => {
    const semMd5 = { ...file, md5: undefined };
    expect(cacheNameFor(semMd5)).not.toBe(cacheNameFor({ ...semMd5, size: 11 }));
  });

  it('não deixa o nome sair da pasta do cache', () => {
    expect(cacheNameFor({ ...file, name: '../../etc/x.psd' })).not.toMatch(/[\\/]|\.\./);
  });
});
