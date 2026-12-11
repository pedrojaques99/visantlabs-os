import { describe, it, expect, vi, beforeEach } from 'vitest';

// Estorno sem `deductionSource` pagava em dobro: somava N no comprado E abatia N do mensal.
const updateOne = vi.fn();
const findOne = vi.fn();
vi.mock('../../db/mongodb.js', () => ({
  connectToMongoDB: vi.fn(),
  getDb: () => ({ collection: () => ({ updateOne, findOne }) }),
}));

const { refundCredits } = await import('../credits.js');
const USER = '507f1f77bcf86cd799439011';
const incOf = () => updateOne.mock.calls[0][1].$inc as Record<string, number>;
const total = (inc: Record<string, number>) =>
  (inc.totalCreditsEarned ?? 0) - (inc.creditsUsed ?? 0);

describe('refundCredits sem fonte devolve exatamente N', () => {
  beforeEach(() => {
    updateOne.mockReset();
    findOne.mockReset();
  });

  it('cobrado do mensal: repõe só o mensal', async () => {
    findOne.mockResolvedValue({ creditsUsed: 5, totalCreditsEarned: 0 });
    await refundCredits(USER, 1);
    expect(incOf()).toEqual({ creditsUsed: -1 });
    expect(total(incOf())).toBe(1);
  });

  it('mensal intacto: tudo volta pro comprado', async () => {
    findOne.mockResolvedValue({ creditsUsed: 0, totalCreditsEarned: 10 });
    await refundCredits(USER, 3);
    expect(incOf()).toEqual({ totalCreditsEarned: 3 });
  });

  it('parte de cada balde: soma N, nunca 2N', async () => {
    findOne.mockResolvedValue({ creditsUsed: 2, totalCreditsEarned: 0 });
    await refundCredits(USER, 5);
    expect(incOf()).toEqual({ creditsUsed: -2, totalCreditsEarned: 3 });
    expect(total(incOf())).toBe(5);
  });

  it('com fonte: repõe os baldes exatos', async () => {
    await refundCredits(USER, 4, { fromEarned: 1, fromMonthly: 3 });
    expect(incOf()).toEqual({ totalCreditsEarned: 1, creditsUsed: -3 });
  });
});
