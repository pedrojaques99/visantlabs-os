/**
 * Custo de uma chamada de IA — fonte única.
 *
 * Mora aqui, e não em `utils/usageTracking.ts`, pra que o portão (`ai/metered.ts`) e o caminho
 * legado (`createUsageRecord`) calculem pelo MESMO código. Duas contas diferentes pro mesmo gasto
 * é como o Veo acabou gravando `cost: 0` por 8 meses.
 *
 * Só depende de `src/utils/pricing.ts` — nada importa daqui de volta, então não há ciclo.
 */

import {
  calculateImageCost,
  calculateVideoCost,
  isHighResolution,
} from '../../../src/utils/pricing.js';
import { GEMINI_MODELS } from '../../../src/constants/geminiModels.js';
import { CREDIT_COSTS } from '../pricing-data.js';

/** Quanto a chamada consumiu. O que o provedor devolver, a gente mede; o resto vem declarado. */
export interface MeteredUsage {
  images?: number;
  inputTokens?: number;
  outputTokens?: number;
  /** Segundos de vídeo gerados (Veo cobra por segundo). */
  videoSeconds?: number;
  videos?: number;
  resolution?: string | null;
}

// Preço de texto por 1M de tokens (USD), tier pago Standard. Saída inclui tokens de raciocínio.
// Conferido em 2026-12-11 contra https://ai.google.dev/gemini-api/docs/pricing (redireciona pra
// aistudio.google.com/docs/pricing) e https://developers.openai.com/api/docs/pricing:
//  - Gemini 3 Flash: 0,50 / 3,00 (antes 0,10 / 0,40 — subcontava ~7x);
//  - Gemini 3.1 Flash-Lite: 0,25 / 1,50 (não tinha linha; caía no preço do Gemini 3 Flash);
//  - Gemini 3.1 Pro (prompt ≤ 200k): 2,00 / 12,00 (antes 1,25 / 5,00);
//  - Gemini 2.5 Flash: 0,30 / 2,50 (antes 0,15 / 0,60). Não aparece mais na página de preços;
//    vale o último preço publicado;
//  - Gemini 3.5 Flash: NÃO está na página (só "3.5 Flash-Lite"); mantido sem conferência;
//  - gpt-4o e gpt-4o-mini: conferidos, sem mudança.
// Esta tabela é a ÚNICA fonte de preço de texto por modelo. Modelo fora dela é cobrado pela
// linha de `GEMINI_MODELS.TEXT` — nunca por um número solto (guarda: creditPricingGuard.test.ts).
const TEXT_GENERATION_PRICING: Record<
  string,
  { inputPricePer1M: number; outputPricePer1M: number }
> = {
  [GEMINI_MODELS.FLASH_3_5]: { inputPricePer1M: 1.5, outputPricePer1M: 9.0 },
  [GEMINI_MODELS.FLASH_3]: { inputPricePer1M: 0.5, outputPricePer1M: 3.0 },
  [GEMINI_MODELS.FLASH_3_LITE]: { inputPricePer1M: 0.25, outputPricePer1M: 1.5 },
  [GEMINI_MODELS.PRO_3_1]: { inputPricePer1M: 2.0, outputPricePer1M: 12.0 },
  [GEMINI_MODELS.FLASH_2_5]: { inputPricePer1M: 0.3, outputPricePer1M: 2.5 },
  // OpenAI — o fallback que EFETIVAMENTE roda quando o Gemini cai (cascata de
  // `ai-providers/cheapText.ts`). Sem estas duas linhas o custo do fallback
  // saía cobrado a tabela do Flash, ou seja: o dia em que o Gemini cai é
  // exatamente o dia em que o relatório de custo passa a mentir.
  'gpt-4o': { inputPricePer1M: 2.5, outputPricePer1M: 10.0 },
  'gpt-4o-mini': { inputPricePer1M: 0.15, outputPricePer1M: 0.6 },
};

/** Preço de texto de um modelo; fora da tabela vale a linha do modelo de texto padrão. */
export function textPricingFor(model: string): {
  inputPricePer1M: number;
  outputPricePer1M: number;
} {
  return TEXT_GENERATION_PRICING[model] ?? TEXT_GENERATION_PRICING[GEMINI_MODELS.TEXT];
}

/** Custo de geração de texto (por token, input e output com preços distintos). */
export function calculateTextGenerationCost(
  inputTokens: number,
  outputTokens: number,
  model: string = GEMINI_MODELS.TEXT
): number {
  const pricing = textPricingFor(model);
  return (
    (inputTokens / 1_000_000) * pricing.inputPricePer1M +
    (outputTokens / 1_000_000) * pricing.outputPricePer1M
  );
}

/**
 * Custo de provedor (US$) de um clipe de vídeo. Antes TODO vídeo era contabilizado como Veo
 * standard de 8s (US$ 3,20): 8 clipes Kling saíram a US$ 25,60 no relatório e o Seedance seguia
 * o mesmo caminho. Aqui cada família usa a própria tarifa:
 *  - Veo: US$/s × duração (lite 720p 0,05/s; fast e standard em pricing.ts);
 *  - Kling e Seedance: preço do clipe-base de 5s em CREDIT_COSTS ÷ 5 × duração.
 * Kling via fal tem custo exato em falVideoService (segundos × pricing do fal); este é o caminho
 * dos demais.
 */
export function videoProviderCostUsd(
  model: string,
  opts?: { klingMode?: string; durationSec?: number; resolution?: string | null }
): number {
  const seconds = opts?.durationSec && opts.durationSec > 0 ? opts.durationSec : undefined;
  if (model.startsWith('kling-') || model.startsWith('seedance-')) {
    const mode = model.startsWith('kling-') ? (opts?.klingMode ?? 'std') : null;
    // Modelo sem linha própria na tabela (omni, v2.6...) usa a tarifa do kling-v3: melhor um custo
    // plausível do que 0, que é o jeito de um gasto sumir do relatório.
    const own = CREDIT_COSTS.filter((t) => t.category === 'video' && t.modelId === model);
    const tiers = own.length
      ? own
      : CREDIT_COSTS.filter((t) => t.category === 'video' && t.modelId === 'kling-v3');
    const tier =
      (mode &&
        tiers.find((t) => t.model.toLowerCase().includes(`(${mode === 'std' ? 'std' : mode})`))) ||
      tiers[0];
    if (!tier) return 0;
    return Math.round((tier.googlePriceUSD / 5) * (seconds ?? 5) * 10000) / 10000;
  }
  if (model.includes('lite')) return Math.round(0.05 * (seconds ?? 8) * 10000) / 10000;
  const tier = model.includes('fast') ? 'fast' : 'standard';
  return calculateVideoCost(1, tier, seconds ?? 8, isHighResolution(opts?.resolution));
}

/** true quando o modelo não cobra — único caso em que `cost: 0` é uma resposta, não um buraco. */
export function isFreeModel(model: string): boolean {
  return /(?:^|[-/])(?:free|local)(?:$|[-/])/i.test(model);
}

/**
 * Custo total da chamada. Soma o que houver: vídeo por segundo, imagem por unidade, texto por token.
 * Vídeo vem PRIMEIRO de propósito — é a chamada mais cara do catálogo e era a que caía em 0.
 */
export function computeCost(model: string, usage: MeteredUsage): number {
  // Modelo grátis (`...:free`, local) custa 0 de verdade. Sem esta saída, ele
  // caía na tarifa-fallback de texto e o relatório inventava gasto que não houve.
  if (isFreeModel(model)) return 0;

  let cost = 0;

  if (usage.videoSeconds || usage.videos) {
    if (model.startsWith('kling-') || model.startsWith('seedance-')) {
      return (
        cost +
        (usage.videos ?? 1) *
          videoProviderCostUsd(model, {
            durationSec: usage.videoSeconds,
            resolution: usage.resolution,
          })
      );
    }
    const tier = model.includes('fast') || model.includes('lite') ? 'fast' : 'standard';
    const seconds = usage.videoSeconds ?? 8;
    cost += calculateVideoCost(
      usage.videos ?? 1,
      tier,
      seconds,
      isHighResolution(usage.resolution)
    );
  }

  if (usage.images) {
    cost += calculateImageCost(usage.images, model, usage.resolution ?? undefined);
  }

  if (usage.inputTokens || usage.outputTokens) {
    cost += calculateTextGenerationCost(usage.inputTokens || 0, usage.outputTokens || 0, model);
  }

  return cost;
}
