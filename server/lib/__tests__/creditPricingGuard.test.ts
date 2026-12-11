import { describe, it, expect } from 'vitest';
import {
  CREDIT_COSTS,
  CREDIT_PACKAGES,
  VISANT_INFRA_COSTS,
  CREDIT_USD,
  TEXT_COST_MARGIN,
} from '../pricing-data.js';
import { getImagePricing } from '../../../src/utils/pricing.js';
import { CREDIT_PACKAGES as SOLD_PACKAGES } from '../../../src/utils/creditPackages.js';
import { CREDIT_PACKAGES as DOCS_PACKAGES } from '../../../src/pages/docs/data/pricingData.js';
import {
  getVideoCreditsRequired as uiCredits,
  getCreditsRequired as uiImageCredits,
  getFeaturedCreditYields,
  creditsFromCostUsd,
} from '../../../src/utils/creditCalculator.js';
import { GEMINI_MODELS } from '../../../src/constants/geminiModels.js';
import {
  getVideoCreditsRequired as serverCredits,
  getCreditsRequired as serverImageCredits,
} from '../../utils/usageTracking.js';
import { videoProviderCostUsd, calculateTextGenerationCost, textPricingFor } from '../ai/cost.js';

/**
 * Guarda de margem: o preço em créditos tem que cobrir o custo do provedor.
 * Referência de receita = o crédito mais barato vendido (pacote de 500). Veja
 * `docs/CREDIT-PRICING-AUDIT.md` pra metodologia e as recomendações.
 */
const FLOOR_USD_PER_CREDIT = Math.min(...CREDIT_PACKAGES.map((p) => p.pricePerCreditUSD));

// Tiers vendidos abaixo do custo e ainda não corrigidos. Vazia desde o audit v2 (2026-10-27):
// tier novo que entre abaixo do custo reprova o teste.
const KNOWN_UNDERWATER = new Set<string>();

// Taxa de pagamento + câmbio/IOF descontada da receita (AbacatePay PIX R$ 0,80; cartão ~3,5% + R$ 0,60).
const PAYMENT_AND_FX_LOSS = 0.05;

describe('guarda de margem dos créditos', () => {
  it('nenhum tier vende abaixo do custo (fora da lista conhecida)', () => {
    const underwater: string[] = [];
    for (const t of CREDIT_COSTS) {
      if (t.category !== 'image' && t.category !== 'video') continue;
      const infra =
        t.category === 'video' ? VISANT_INFRA_COSTS.VIDEO_TOTAL : VISANT_INFRA_COSTS.IMAGE_TOTAL;
      const revenue = t.creditsRequired * FLOOR_USD_PER_CREDIT * (1 - PAYMENT_AND_FX_LOSS);
      if (revenue < t.googlePriceUSD + infra) underwater.push(`${t.modelId}:${t.resolution}`);
    }
    const unexpected = underwater.filter((k) => !KNOWN_UNDERWATER.has(k));
    expect(unexpected).toEqual([]);
  });

  it('créditos da tabela de vídeo = créditos que a UI mostra', () => {
    const modo = (label: string) =>
      label.includes('(4K)') ? '4k' : label.includes('(pro)') ? 'pro' : 'std';
    for (const t of CREDIT_COSTS) {
      if (t.category !== 'video') continue;
      expect(uiCredits(t.modelId, modo(t.model)), `${t.model} ${t.resolution}`).toBe(
        t.creditsRequired
      );
    }
  });

  it('créditos da tabela de imagem = créditos que a UI mostra (e o servidor cobra)', () => {
    // GPT Image 2 2K ficou 3 na tela e 4 na cobrança por dois meses: o guarda só olhava vídeo.
    for (const t of CREDIT_COSTS) {
      if (t.category !== 'image') continue;
      const res = t.resolution.replace(' (HD)', '') as any;
      const label = `${t.modelId} ${t.resolution}`;
      expect(uiImageCredits(t.modelId, res), label).toBe(t.creditsRequired);
      expect(serverImageCredits(t.modelId, res), label).toBe(t.creditsRequired);
    }
  });

  it('a vitrine do modal de créditos não tem custo zerado nem modelo sumido', () => {
    const itens = getFeaturedCreditYields();
    expect(itens.length).toBeGreaterThanOrEqual(4);
    for (const i of itens) expect(i.cost, i.id).toBeGreaterThan(0);
  });

  it('a tabela bate com o preço do código nos modelos de imagem com preço publicado', () => {
    const modelos = ['gemini', 'imagen', 'gpt-image-2'];
    for (const t of CREDIT_COSTS) {
      if (t.category !== 'image' || !modelos.some((m) => t.modelId.includes(m))) continue;
      const res = t.resolution.replace(' (HD)', '').replace('HD', '1K');
      expect(getImagePricing(t.modelId, res), `${t.modelId} ${t.resolution}`).toBeCloseTo(
        t.googlePriceUSD,
        3
      );
    }
  });
});

describe('créditos de vídeo: UI e servidor cobram o mesmo', () => {
  const casos: Array<[string, string | undefined, number | undefined]> = [
    ['kling-v3', 'std', 5],
    ['kling-v3', 'pro', 5],
    ['kling-v3', '4k', 5],
    ['kling-v3-omni', 'pro', 10],
    ['kling-v2-5-turbo', 'std', 5],
    ['seedance-2-0', undefined, 5],
    ['seedance-1-0-lite', undefined, 5],
    ['veo-3.1-fast-generate-preview', undefined, 8],
    ['veo-3.1-generate-preview', undefined, 8],
  ];
  it.each(casos)('%s %s %ss', (model, klingMode, durationSec) => {
    expect(serverCredits(model, { klingMode, durationSec })).toBe(
      uiCredits(model, klingMode, durationSec)
    );
  });

  it('Kling pro/4k deixam de ser cobrados como std (bug do servidor)', () => {
    expect(serverCredits('kling-v3', { klingMode: 'pro' })).toBe(30);
    expect(serverCredits('kling-v3', { klingMode: '4k' })).toBe(50);
    expect(serverCredits('kling-v3', { klingMode: 'std' })).toBe(20);
  });

  it('Kling escala com a duração acima de 5s e mantém o preço até 5s', () => {
    expect(uiCredits('kling-v3', 'std', 3)).toBe(20);
    expect(uiCredits('kling-v3', 'std', 5)).toBe(20);
    expect(uiCredits('kling-v3', 'std', 10)).toBe(40);
    expect(uiCredits('kling-v3', 'pro', 15)).toBe(90);
  });

  it('clipe Kling de qualquer duração cobre o custo do fal (US$ 0,14/s) no preço mínimo do crédito', () => {
    for (const sec of [5, 10, 15]) {
      const receita = uiCredits('kling-v3', 'std', sec) * FLOOR_USD_PER_CREDIT;
      expect(receita).toBeGreaterThan(sec * 0.14 + VISANT_INFRA_COSTS.VIDEO_TOTAL);
    }
  });
});

describe('videoProviderCostUsd', () => {
  it('não contabiliza mais Kling e Seedance como Veo standard de 8s (US$ 3,20)', () => {
    expect(videoProviderCostUsd('kling-v3', { klingMode: 'std', durationSec: 5 })).toBeCloseTo(
      0.7,
      4
    );
    expect(videoProviderCostUsd('kling-v3', { klingMode: 'pro', durationSec: 10 })).toBeCloseTo(
      1.4,
      4
    );
    expect(videoProviderCostUsd('seedance-2-0', { durationSec: 5 })).toBeCloseTo(0.92, 4);
  });

  it('Kling sem linha própria na tabela (omni, v2.6) usa a tarifa do v3 e nunca 0', () => {
    expect(
      videoProviderCostUsd('kling-v3-omni', { klingMode: 'pro', durationSec: 5 })
    ).toBeGreaterThan(0);
    expect(videoProviderCostUsd('kling-v2-6', { durationSec: 5 })).toBeGreaterThan(0);
  });

  it('Veo segue por segundo × duração', () => {
    expect(videoProviderCostUsd('veo-3.1-generate-preview', { durationSec: 8 })).toBeCloseTo(
      3.2,
      4
    );
    expect(videoProviderCostUsd('veo-3.1-fast-generate-preview', { durationSec: 8 })).toBeCloseTo(
      0.96,
      4
    );
    expect(videoProviderCostUsd('veo-3.1-generate-preview', { durationSec: 4 })).toBeCloseTo(
      1.6,
      4
    );
  });
});

describe('pacotes de crédito: o que as docs mostram = o que o modal vende', () => {
  // O pacote de 50 ficou meses nas docs sem link de compra no modal.
  const vendidos = SOLD_PACKAGES.map((p) => [p.credits, p.price.BRL]);
  it('servidor (pricing-data)', () => {
    expect(CREDIT_PACKAGES.map((p) => [p.credits, p.priceBRL])).toEqual(vendidos);
  });
  it('docs (pricingData)', () => {
    expect(DOCS_PACKAGES.map((p) => [p.credits, p.priceBRL])).toEqual(vendidos);
  });
});

describe('texto estruturado (POST /api/ai/json): crédito pelo custo real', () => {
  const tier = CREDIT_COSTS.find((t) => t.modelId === 'text-json');
  const credits = (custo: number) => creditsFromCostUsd(custo, TEXT_COST_MARGIN, CREDIT_USD);

  it('o valor do crédito sai do pacote mais barato vendido (não é número solto)', () => {
    expect(CREDIT_USD).toBe(FLOOR_USD_PER_CREDIT);
  });

  it('regra: max(1, ceil(custo × margem / crédito))', () => {
    expect(credits(0)).toBe(1);
    expect(credits(0.001)).toBe(1);
    expect(credits(CREDIT_USD / TEXT_COST_MARGIN)).toBe(1); // custo que fecha 1 crédito exato
    expect(credits((CREDIT_USD / TEXT_COST_MARGIN) * 1.01)).toBe(2);
    expect(creditsFromCostUsd(0.12, 2, 0.1)).toBe(3);
    expect(credits(Number.NaN)).toBe(1);
  });

  it('qualquer custo se paga no crédito mais barato, já descontada taxa e câmbio', () => {
    for (const custo of [0, 0.0005, 0.01, 0.024, 0.05, 0.12, 0.5, 2]) {
      const receita = credits(custo) * CREDIT_USD * (1 - PAYMENT_AND_FX_LOSS);
      expect(receita, `custo ${custo}`).toBeGreaterThanOrEqual(custo * 2);
    }
  });

  it('a linha da tabela bate com a regra (piso = CREDIT_USD / margem)', () => {
    expect(tier).toBeDefined();
    expect(tier!.googlePriceUSD).toBeCloseTo(CREDIT_USD / TEXT_COST_MARGIN, 6);
    expect(credits(tier!.googlePriceUSD)).toBe(tier!.creditsRequired);
    expect(tier!.resolution).toContain(`× ${TEXT_COST_MARGIN}`);
  });

  it('modelo fora da tabela de texto custa a linha do modelo padrão, sem número solto', () => {
    const padrao = textPricingFor(GEMINI_MODELS.TEXT);
    expect(textPricingFor('modelo-que-nao-existe')).toEqual(padrao);
    expect(calculateTextGenerationCost(1_000_000, 1_000_000, 'modelo-que-nao-existe')).toBeCloseTo(
      padrao.inputPricePer1M + padrao.outputPricePer1M,
      9
    );
  });
});
