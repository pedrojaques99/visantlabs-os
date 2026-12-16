/**
 * POST /api/ai/json — texto estruturado para apps (Atlas e parceiros).
 *
 * Recebe um prompt e um JSON Schema, devolve um JSON que segue o schema. Roda na cascata
 * de texto (`ai-providers/cheapText.ts`, tier `quality`), na ordem de
 * `AI_JSON_PROVIDER_ORDER` (padrão `quality`: Gemini → OpenAI → Llama). A cascata grava
 * `usage_record` em cada tentativa, dê certo ou não.
 *
 * Crédito: custo real × margem (`creditsFromCostUsd`, src/utils/creditCalculator.ts).
 * Antes da chamada reserva o pior caso (limitado ao saldo); depois acerta pelo custo real,
 * estornando a diferença uma vez só. Falhou: estorna tudo, uma vez só.
 * Contrato completo: docs/AI-JSON.md.
 */
import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate, requireScope, type AuthRequest } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { computeCost } from '../lib/ai/cost.js';
import {
  candidateModels,
  completeText,
  type CheapTextOptions,
  type CheapTextProviderId,
} from '../lib/ai-providers/cheapText.js';
import { TEXT_JSON_MODELS, textProviderForModel } from '../../src/constants/geminiModels.js';
import {
  creditsFromCostUsd,
  estimateTextTokens,
  TEXT_JSON_MAX_OUTPUT_TOKENS,
} from '../../src/utils/creditCalculator.js';
import {
  availableCredits,
  chargeCredits,
  deductCreditsAtomically,
  isUserAdmin,
  partialDeductionSource,
  refundCreditsWithRetry,
  type CreditChargeResult,
} from '../lib/credits.js';
import { FRONTEND_BASE_URL } from '../lib/mcp-constants.js';
import { CREDIT_USD, TEXT_COST_MARGIN } from '../lib/pricing-data.js';

const router = Router();

export const AI_JSON_MAX_PROMPT_CHARS = 60_000;
export const AI_JSON_MAX_SCHEMA_CHARS = 20_000;
/** Imagens opcionais: a cascata só usa provider que enxerga (`supportsVision`). */
export const AI_JSON_MAX_IMAGES = 4;
/** Por imagem, em caracteres de base64 (~7,5 MB de arquivo). */
export const AI_JSON_MAX_IMAGE_CHARS = 10_000_000;
/** Teto de tokens por imagem na reserva de crédito (Gemini cobra 258 a ~1.300; folga pro gpt-4o). */
const IMAGE_TOKENS_ESTIMATE = 1_600;
const DEFAULT_TEMPERATURE = 0.2;
/** Tentativas quando o modelo devolve algo que não é JSON (1 + 1 retentativa). */
const MAX_ATTEMPTS = 2;
const SYSTEM_PROMPT =
  'You produce structured data. Reply with a single JSON value that follows the given JSON Schema. No prose, no markdown.';
const PLANS_URL = () => `${FRONTEND_BASE_URL.replace(/\/+$/, '')}/pricing`;

// Por usuário (roda depois do `authenticate`). express-rate-limit pra o CodeQL reconhecer.
const aiJsonRateLimiter = rateLimit({
  windowMs: 60_000,
  max: parseInt(process.env.RATE_LIMIT_AI_JSON_MAX || '30', 10),
  keyGenerator: (req) => (req as AuthRequest).userId || req.ip || 'anon',
  validate: { keyGeneratorIpFallback: false },
  message: { error: 'rate_limited', message: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Por IP, ANTES do authenticate: barra força bruta de token e é o que o CodeQL reconhece.
const aiJsonIpLimiter = rateLimit({
  windowMs: 60_000,
  max: parseInt(process.env.RATE_LIMIT_AI_JSON_IP_MAX || '120', 10),
  message: { error: 'rate_limited', message: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

function clampTemperature(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_TEMPERATURE;
  return Math.min(1, Math.max(0, value));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string | undefined): { ok: true; value: unknown } | { ok: false } {
  const trimmed = text?.trim();
  if (!trimmed) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false };
  }
}

/** Créditos pelo custo. Margem e valor do crédito: fonte única em pricing-data. */
const toCredits = (costUsd: number) => creditsFromCostUsd(costUsd, TEXT_COST_MARGIN, CREDIT_USD);

router.post(
  '/json',
  aiJsonIpLimiter,
  authenticate,
  requireScope('generate'),
  aiJsonRateLimiter,
  async (req: AuthRequest, res: Response) => {
    const { prompt, schema, model: requestedModel, temperature, images } = req.body ?? {};

    // ── Validação ──────────────────────────────────────────────────────────
    if (typeof prompt !== 'string' || !prompt.trim()) {
      return res
        .status(400)
        .json({ error: 'invalid_request', message: 'prompt must be a non-empty string' });
    }
    if (prompt.length > AI_JSON_MAX_PROMPT_CHARS) {
      return res.status(413).json({
        error: 'prompt_too_large',
        message: `prompt exceeds ${AI_JSON_MAX_PROMPT_CHARS} characters`,
        maxChars: AI_JSON_MAX_PROMPT_CHARS,
      });
    }
    if (!isPlainObject(schema)) {
      return res
        .status(400)
        .json({ error: 'invalid_request', message: 'schema must be a JSON Schema object' });
    }
    const schemaText = JSON.stringify(schema);
    if (schemaText.length > AI_JSON_MAX_SCHEMA_CHARS) {
      return res.status(413).json({
        error: 'schema_too_large',
        message: `schema exceeds ${AI_JSON_MAX_SCHEMA_CHARS} characters`,
        maxChars: AI_JSON_MAX_SCHEMA_CHARS,
      });
    }
    if (
      images !== undefined &&
      (!Array.isArray(images) ||
        images.length > AI_JSON_MAX_IMAGES ||
        images.some((i) => typeof i !== 'string' || !i.trim()))
    ) {
      return res.status(400).json({
        error: 'invalid_request',
        message: `images must be an array of up to ${AI_JSON_MAX_IMAGES} base64 strings or data URIs`,
      });
    }
    if (Array.isArray(images) && images.some((i: string) => i.length > AI_JSON_MAX_IMAGE_CHARS)) {
      return res.status(413).json({
        error: 'image_too_large',
        message: `each image must be under ${AI_JSON_MAX_IMAGE_CHARS} base64 characters`,
        maxChars: AI_JSON_MAX_IMAGE_CHARS,
      });
    }
    const imageList: string[] = Array.isArray(images) ? images : [];
    if (requestedModel !== undefined && !TEXT_JSON_MODELS.includes(requestedModel)) {
      return res.status(400).json({
        error: 'invalid_model',
        message: 'model is not allowed on this endpoint',
        allowedModels: TEXT_JSON_MODELS,
      });
    }
    const userId = req.userId!;

    // Modelo pedido = o provider dele vai primeiro com esse modelo; o resto da cascata
    // segue de reserva se ele cair.
    const pinned = requestedModel
      ? (textProviderForModel(requestedModel) as CheapTextProviderId)
      : undefined;
    const textOpts: CheapTextOptions = {
      system: SYSTEM_PROMPT,
      user: prompt,
      userId,
      json: true,
      jsonSchema: { name: 'response', schema },
      tier: 'quality',
      order: env.AI_JSON_PROVIDER_ORDER,
      maxTokens: TEXT_JSON_MAX_OUTPUT_TOKENS,
      temperature: clampTemperature(temperature),
      operation: 'ai-json',
      feature: 'ai-json',
      ...(imageList.length ? { images: imageList } : {}),
      ...(req.oauthClientId ? { clientId: req.oauthClientId } : {}),
      ...(pinned ? { preferProvider: pinned, modelOverride: { [pinned]: requestedModel } } : {}),
    };

    // ── Reserva: pior caso estimado, limitado ao saldo; exige saldo >= 1 ──
    const estInput =
      estimateTextTokens(prompt.length + schemaText.length + SYSTEM_PROMPT.length) +
      imageList.length * IMAGE_TOKENS_ESTIMATE;
    const worstCostPerAttempt = Math.max(
      0,
      ...candidateModels(textOpts).map((m) =>
        computeCost(m, { inputTokens: estInput, outputTokens: TEXT_JSON_MAX_OUTPUT_TOKENS })
      )
    );
    const worstCredits = toCredits(worstCostPerAttempt * MAX_ATTEMPTS);

    let charge: CreditChargeResult;
    try {
      const { isAdmin, user } = await isUserAdmin(userId);
      const available = availableCredits(user);
      if (!isAdmin && available < 1) {
        return res.status(402).json({
          error: 'insufficient_credits',
          required: 1,
          available,
          plansUrl: PLANS_URL(),
        });
      }
      charge = await chargeCredits(userId, Math.max(1, Math.min(worstCredits, available)));
    } catch (err: any) {
      if (String(err?.message).includes('Insufficient credits')) {
        const { user } = await isUserAdmin(userId).catch(() => ({ user: null }));
        return res.status(402).json({
          error: 'insufficient_credits',
          required: 1,
          available: availableCredits(user),
          plansUrl: PLANS_URL(),
        });
      }
      console.error('[ai/json] falha ao cobrar créditos:', err?.message);
      return res.status(500).json({ error: 'internal_error' });
    }

    // Estorno no máximo uma vez, por qualquer caminho.
    let refunded = false;
    const refund = async (credits: number) => {
      if (refunded) return;
      refunded = true;
      if (!charge.charged || credits <= 0) return;
      await refundCreditsWithRetry(
        userId,
        credits,
        partialDeductionSource(charge.deductionSource, credits)
      ).catch(() => {});
    };

    // ── Geração ────────────────────────────────────────────────────────────
    let inputTokens = 0;
    let outputTokens = 0;
    let costUsd = 0;
    let usedUserKey = false;
    try {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const r = await completeText(textOpts);
        inputTokens += r.inputTokens ?? 0;
        outputTokens += r.outputTokens ?? 0;
        // Mesma conta do usage_record que a cascata acabou de gravar.
        costUsd += computeCost(r.model, {
          inputTokens: r.inputTokens,
          outputTokens: r.outputTokens,
        });
        usedUserKey = usedUserKey || r.usedUserKey;

        const parsed = parseJson(r.text);
        if (!parsed.ok) {
          console.warn(`[ai/json] resposta não é JSON (tentativa ${attempt}/${MAX_ATTEMPTS})`);
          continue;
        }

        // ── Acerto pelo custo real ─────────────────────────────────────────
        // Chave do próprio usuário (BYOK): o provedor cobra dele, não da Visant.
        const owed = usedUserKey || !charge.charged ? 0 : toCredits(costUsd);
        let kept = charge.creditsDeducted;
        if (owed < kept) {
          await refund(kept - owed);
          kept = owed;
        } else if (owed > kept) {
          // A reserva foi limitada pelo saldo: cobra o resto se houver, senão absorve.
          try {
            await deductCreditsAtomically(userId, owed - kept);
            kept = owed;
          } catch (e: any) {
            console.warn(
              '[ai/json] saldo não cobre o custo real; diferença absorvida:',
              e?.message
            );
          }
        }

        return res.json({
          json: parsed.value,
          usage: { inputTokens, outputTokens, credits: kept, model: r.model },
        });
      }

      await refund(charge.creditsDeducted);
      return res.status(502).json({
        error: 'invalid_model_output',
        message: 'The model did not return valid JSON. Credits were refunded.',
      });
    } catch (err: any) {
      await refund(charge.creditsDeducted);
      console.error('[ai/json] provedor falhou:', err?.message);
      return res.status(502).json({
        error: 'provider_error',
        message: 'No model provider could answer. Credits were refunded.',
      });
    }
  }
);

export default router;
