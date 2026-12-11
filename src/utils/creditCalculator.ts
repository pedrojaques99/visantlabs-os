import type { GeminiModel, Resolution, SeedreamModel, ImageProvider } from '../types/types';
import { GEMINI_MODELS, MODEL_CONFIG } from '../constants/geminiModels';
import {
  isSeedreamModel,
  SEEDREAM_MODELS,
  SEEDREAM_MODEL_CONFIG,
} from '../constants/seedreamModels';
import {
  isOpenAIImageModel,
  OPENAI_IMAGE_MODELS,
  OPENAI_IMAGE_MODEL_CONFIG,
} from '../constants/openaiModels';
import { VIDEO_MODEL_CONFIG, VIDEO_MODEL_IDS } from '../constants/videoModels';
import { isImagenModel } from '../constants/imagenModels';
import { resolveModelAlias } from '../constants/modelAliases';
import { isIdeogramModel } from '../constants/ideogramModels';
import { isReveModel } from '../constants/reveModels';

/**
 * Get credits required for image generation based on model, resolution, and provider
 * This function matches the backend implementation in server/utils/usageTracking.ts
 */
export function getCreditsRequired(
  model: GeminiModel | SeedreamModel | string,
  resolution?: Resolution,
  provider?: ImageProvider
): number {
  // Guard against undefined model
  if (!model) {
    return 2; // Default fallback
  }
  model = resolveModelAlias(model);

  // Imagen 4 (Google, fixed price per image)
  if (provider === 'imagen' || isImagenModel(model)) {
    const m = String(model);
    if (m.includes('fast')) return 1;
    if (m.includes('ultra')) return 2;
    return resolution === '2K' ? 2 : 1;
  }

  // OpenAI GPT Image 2 (~$0.05-$0.21/image, token-based)
  if (provider === 'openai' || isOpenAIImageModel(model)) {
    switch (resolution) {
      case '512px':
      case 'HD':
      case '1K':
        return 2;
      case '2K':
        return 4; // 2K sai como quality=high (US$ 0,211); 3 dava prejuízo
      case '4K':
        return 4;
      default:
        return 2;
    }
  }

  // REVE models (~$0.10-0.15/image, 1 Reve credit = 2 Visant credits base)
  if (provider === 'reve' || isReveModel(model)) {
    switch (resolution) {
      case '512px':
      case 'HD':
      case '1K':
        return 2;
      case '2K':
        return 3;
      default:
        return 2;
    }
  }

  // Ideogram models (~$0.03-$0.09/image depending on speed)
  if (provider === 'ideogram' || isIdeogramModel(model)) {
    switch (resolution) {
      case '512px':
      case 'HD':
      case '1K':
        return 2;
      case '2K':
        return 3;
      case '4K':
        return 4;
      default:
        return 2;
    }
  }

  // Seedream / Seededit models (BytePlus API, ~$0.025-$0.055/image)
  if (provider === 'seedream' || isSeedreamModel(model)) {
    switch (resolution) {
      case '2K':
        return 2;
      case '3K':
        return 3;
      case '4K':
        return 4;
      default:
        return 2;
    }
  }

  // Gemini image models (FLASH/IMAGE_FLASH, NB2/IMAGE_NB2, PRO/IMAGE_PRO are aliases)
  if (model === GEMINI_MODELS.FLASH || model === GEMINI_MODELS.IMAGE_FLASH) {
    return 1;
  }

  if (model === GEMINI_MODELS.NB2 || model === GEMINI_MODELS.IMAGE_NB2) {
    switch (resolution) {
      case '512px':
        return 1;
      case '1K':
      case 'HD':
        return 2;
      case '2K':
        return 3;
      case '4K':
        return 4; // Official: $0.151 / $0.039 = 3.87 → 4 credits
      default:
        return 2;
    }
  }

  if (model === GEMINI_MODELS.PRO || model === GEMINI_MODELS.IMAGE_PRO) {
    switch (resolution) {
      case '1K':
      case 'HD':
        return 3;
      case '2K':
        return 5;
      case '4K':
        return 7;
      default:
        return 3;
    }
  }

  // Veo video models - pricing based on official docs ($0.05-$0.40/sec)
  if (String(model).startsWith('veo-')) {
    const m = String(model);
    if (m.includes('lite')) return 8;
    if (m.includes('fast')) return 15;
    return 40;
  }

  // Fallback
  return 1;
}

/** Um modelo na vitrine "quanto rende" do modal de créditos. */
export interface CreditYieldItem {
  id: string;
  label: string;
  /** Resolução padrão do modelo (a que o seletor usa ao escolhê-lo). */
  resolution?: Resolution;
  cost: number;
  kind: 'image' | 'video';
  badge?: string;
  providerDomain?: string;
}

/**
 * Vitrine do modal: só os modelos de selo `latest`/`popular` (a mesma régua do ModelSelector),
 * um por família, na resolução padrão. Label, selo, logo e custo vêm das configs e da conta
 * acima; nada de número fixo aqui (o "Veo 3 = 15" fixo no modal já tinha ficado velho).
 */
export function getFeaturedCreditYields(): CreditYieldItem[] {
  const nb2 = MODEL_CONFIG[GEMINI_MODELS.IMAGE_NB2];
  const pro = MODEL_CONFIG[GEMINI_MODELS.IMAGE_PRO];
  const gpt = OPENAI_IMAGE_MODEL_CONFIG[OPENAI_IMAGE_MODELS.GPT_IMAGE_2];
  const sd = SEEDREAM_MODEL_CONFIG[SEEDREAM_MODELS.SD_5_LITE];
  const veo = VIDEO_MODEL_CONFIG[VIDEO_MODEL_IDS.VEO_3_1_FAST];

  const image = (
    id: string,
    cfg: { label: string; badge?: string; providerDomain?: string; defaultResolution?: Resolution }
  ): CreditYieldItem => ({
    id,
    label: cfg.label,
    resolution: cfg.defaultResolution,
    cost: getCreditsRequired(id, cfg.defaultResolution),
    kind: 'image',
    badge: cfg.badge,
    providerDomain: cfg.providerDomain,
  });

  const items: CreditYieldItem[] = [
    image(GEMINI_MODELS.IMAGE_NB2, nb2),
    image(GEMINI_MODELS.IMAGE_PRO, pro),
    image(OPENAI_IMAGE_MODELS.GPT_IMAGE_2, gpt),
    image(SEEDREAM_MODELS.SD_5_LITE, sd),
  ];
  if (veo) {
    items.push({
      id: VIDEO_MODEL_IDS.VEO_3_1_FAST,
      label: veo.label,
      cost: getVideoCreditsRequired(VIDEO_MODEL_IDS.VEO_3_1_FAST),
      kind: 'video',
      badge: veo.badge,
      providerDomain: veo.providerDomain,
    });
  }
  return items.filter((i) => i.cost > 0);
}

/**
 * Get credits required for branding step generation
 * Each step uses gemini-2.5-flash for text generation
 */
export function getBrandingStepCredits(stepNumber: number): number {
  // Each branding step costs 1 credit (using gemini-2.5-flash)
  return 1;
}

/**
 * Get total credits required for complete branding analysis
 */
export function getTotalBrandingCredits(): number {
  // 10 steps total (1-9 analysis steps + moodboard)
  return 10;
}

/**
 * Get credits required for video generation
 * Based on official Veo 3.1 pricing ($0.15-$0.40/sec for 8 second videos)
 * @param model - Veo model identifier
 * @returns Credits required (15 for fast, 40 for standard)
 */
export function getVideoCreditsRequired(
  model?: string,
  mode?: string,
  durationSec?: number
): number {
  model = resolveModelAlias(model);
  const base = baseVideoCredits(model, mode);
  // Kling cobra do provedor POR SEGUNDO (fal: US$ 0,14/s); a tabela de créditos é por clipe de 5s.
  // Sem escalar, um clipe de 15s custava o mesmo que um de 5s e dava prejuízo (US$ 2,10 de
  // custo contra ~US$ 1,44 de receita). Até 5s o preço não muda.
  if (model?.startsWith('kling-') && durationSec && durationSec > 5) {
    return Math.ceil((base * durationSec) / 5);
  }
  return base;
}

/** Créditos de um clipe na duração-base (5s para Kling/Seedance, 8s para Veo). */
function baseVideoCredits(model?: string, mode?: string): number {
  if (!model) return 20;

  // Seedance — v2 costs more than v1
  if (model.startsWith('seedance-')) {
    if (model.includes('lite')) return 10;
    if (model.includes('fast')) return 20;
    if (model.startsWith('seedance-2')) return 35;
    return 25;
  }

  // Kling — mode-aware pricing
  if (model.startsWith('kling-')) {
    if (model === 'kling-video-o1') return mode === 'pro' ? 35 : 25;
    if (model.includes('v3-omni') || model.includes('v3')) {
      if (mode === '4k') return 50;
      if (mode === 'pro') return 30;
      return 20;
    }
    if (model.includes('master')) return 30;
    if (model.includes('turbo')) return 15;
    const isPro = mode === 'pro';
    return isPro ? 25 : 20;
  }

  // Veo — Fast/Standard bumped (15→20, 40→50) to match the corrected
  // server-side cost in server/utils/usageTracking.ts (both were sold below
  // Google's per-second cost).
  if (model.includes('lite')) return 12;
  if (model.includes('fast')) return 24;
  return 72;
}

/**
 * Get credits required for chat message
 * Rule: 1 credit every 4 messages sent by the user
 *
 * @param userMessageCount - Total number of messages sent by the user (before adding the new one)
 * @returns Number of credits to deduct (0 or 1)
 *
 * @example
 * getChatMessageCreditsRequired(1) // 0 - first message
 * getChatMessageCreditsRequired(2) // 0 - second message
 * getChatMessageCreditsRequired(3) // 0 - third message
 * getChatMessageCreditsRequired(4) // 1 - fourth message (charge 1 credit)
 */
export function getChatMessageCreditsRequired(userMessageCount: number): number {
  if (userMessageCount < 0) {
    console.warn('userMessageCount cannot be negative, using 0');
    return 0;
  }

  // Every 4 messages, charge 1 credit
  // If messageCount is a multiple of 4, charge 1 credit
  return userMessageCount % 4 === 0 && userMessageCount > 0 ? 1 : 0;
}

/**
 * Get remaining messages until next credit charge
 * Useful for showing visual indicator in UI
 */
export function getMessagesUntilNextCredit(userMessageCount: number): number {
  const remainder = userMessageCount % 4;
  return remainder === 0 ? 4 : 4 - remainder;
}

// ── Texto estruturado (POST /api/ai/json) ──────────────────────────────────
//
// Preço dinâmico: créditos = max(1, ceil(custoUSD × margem / valor do crédito)). O custo é o
// que o portão de contabilização calcula (`computeCost`, server/lib/ai/cost.ts). Margem e valor
// do crédito NÃO moram aqui: vêm de `TEXT_COST_MARGIN` e `CREDIT_USD` em
// server/lib/pricing-data.ts (o valor do crédito sai do pacote mais barato vendido).

/** Teto de tokens de saída por tentativa em `/api/ai/json` (inclui raciocínio). */
export const TEXT_JSON_MAX_OUTPUT_TOKENS = 8_192;

/** Estimativa de tokens a partir do nº de caracteres (~4 caracteres por token). */
export function estimateTextTokens(chars: number): number {
  return Math.ceil(Math.max(0, chars) / 4);
}

/** Créditos para um custo de provedor em US$ (mínimo 1). */
export function creditsFromCostUsd(costUsd: number, margin: number, creditUsd: number): number {
  const cost = Number.isFinite(costUsd) ? Math.max(0, costUsd) : 0;
  // Arredonda em 1e-9 antes do ceil: 0.024 × 3 / 0.072 dá 1.0000000000000002 em float.
  const raw = Math.round(((cost * margin) / creditUsd) * 1e9) / 1e9;
  return Math.max(1, Math.ceil(raw));
}
