import { describe, it, expect } from 'vitest';
import { CREDIT_PACKAGES, getCreditsByAmount } from '../../../src/utils/creditPackages.js';

const cents = (v: number) => Math.round(v * 100);

describe('getCreditsByAmount', () => {
  it('preço cheio na moeda certa → o pacote', () => {
    for (const p of CREDIT_PACKAGES) {
      expect(getCreditsByAmount(cents(p.price.BRL!), 'BRL')).toBe(p.credits);
    }
  });

  it('cupom: valor abaixo do preço → menor pacote que cobre', () => {
    const [p0, p1] = [...CREDIT_PACKAGES].sort((a, b) => a.price.BRL! - b.price.BRL!);
    expect(getCreditsByAmount(cents(p1.price.BRL!) - 100, 'BRL')).toBe(p1.credits);
    expect(getCreditsByAmount(cents(p0.price.BRL!) - 100, 'BRL')).toBe(p0.credits);
  });

  it('moeda sem pacote não cai em preço de outra moeda', () => {
    expect(getCreditsByAmount(cents(CREDIT_PACKAGES[0].price.BRL!), 'EUR')).toBe(0);
  });

  it('valor zero ou negativo → 0', () => {
    expect(getCreditsByAmount(0, 'BRL')).toBe(0);
    expect(getCreditsByAmount(-5, 'BRL')).toBe(0);
  });
});
