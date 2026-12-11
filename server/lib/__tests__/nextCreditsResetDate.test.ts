import { describe, it, expect } from 'vitest';
import { nextCreditsResetDate } from '../../middleware/subscription.js';

describe('nextCreditsResetDate', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const day = 24 * 60 * 60 * 1000;

  it('usa o fim da assinatura quando ainda é futuro', () => {
    const end = new Date(now.getTime() + 10 * day);
    expect(nextCreditsResetDate({ subscriptionEndDate: end }, now)).toEqual(end);
  });

  it('fim vencido não vira a próxima data (senão zera a cada requisição)', () => {
    const end = new Date(now.getTime() - day);
    expect(nextCreditsResetDate({ subscriptionEndDate: end }, now).getTime()).toBe(
      now.getTime() + 30 * day
    );
  });

  it('sem assinatura: 30 dias', () => {
    expect(nextCreditsResetDate({}, now).getTime()).toBe(now.getTime() + 30 * day);
  });
});
