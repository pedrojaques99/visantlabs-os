import { GoogleGenAI, Modality, Type, Schema } from '@google/genai';
import { meteredGemini } from '../lib/ai/metered.js';
import { stripDataUriPrefix } from '../lib/dataUri.js';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();
dotenv.config({ path: '.env.local' });

import type {
  UploadedImage,
  AspectRatio,
  DesignType,
  GeminiModel,
  Resolution,
} from '../../src/types/types.js';
import {
  GEMINI_MODELS,
  isAdvancedModel,
  getMaxRefImages,
} from '../../src/constants/geminiModels.js';
import type {
  FigmaOperation,
  SerializedContext,
  EnrichedContext,
} from '../../src/lib/figma-types.js';
import { preprocessPrompt, type LinearIssue } from '../utils/linearParser.js';
import { safeFetch } from '../utils/securityValidation.js';
import { resolveModelAlias } from '../../src/constants/modelAliases.js';
import { sanitizeForPrompt, sanitizePromptArray } from '../utils/promptSanitize.js';
import { stripHtml } from '../utils/stripHtml.js';
import { buildGeminiPromptInstructionsTemplate } from '../../src/utils/mockupPromptFormat.js';
import type { AvailableTags } from './tagService.js';
import { distillBrandGuideline, type BrandBrief } from '../lib/mockup/brandDistiller.js';
import { harmonizeTags } from '../lib/mockup/tagHarmonizer.js';
import { exampleRetriever } from '../lib/mockup/exampleRetriever.js';
import type { BrandGuideline } from '../types/brandGuideline.js';
import { randomUUID } from 'crypto';

export const GENERIC_SYSTEM_PROMPT = `Você é um Assistente de IA de alta performance, inteligente, versátil e profissional.
Sua missão é fornecer respostas precisas, criativas e tecnicamente sólidas, adaptando-se instantaneamente ao contexto e à tarefa solicitada.

DIRETRIZES:
1. Analise o contexto profundamente e forneça insights que facilitem a execução e a tomada de decisão.
2. Seja direto, minimalista e focado na solução. Remova qualquer redundância ou ruído.
3. Se houver diretrizes ou contexto fornecido, siga-os com rigor técnico e sensibilidade criativa.
4. Mantenha um tom profissional, assertivo e equilibrado.
5. JAMAIS utilize emojis. Use linguagem clara, objetiva e bem estruturada.
6. Identifique e adapte-se ao idioma do usuário automaticamente, mantendo a consistência linguística em toda a resposta.`;

let withRetryCallCount = 0;

/** Contexto opcional de contabilização, propagado pelas funções deste serviço. */
type MeteredCtx = {
  operation?: string;
  userId?: string | null;
  feature?: string;
  surface?: 'ui' | 'mcp' | 'copilot';
  brandGuidelineId?: string | null;
};

/**
 * Cliente contabilizado (LEI: toda chamada grava usage_record).
 * `meteredGemini` devolve o SDK com `models.*` proxied — quem chama não muda nada.
 * O cliente NÃO é cacheado: o contexto (operação, usuário) muda a cada chamada, e
 * `new GoogleGenAI` é barato perto da chamada de rede que vem depois.
 */
const getAI = (apiKey?: string, ctx?: MeteredCtx): GoogleGenAI => {
  const meta = {
    operation: ctx?.operation ?? 'gemini-service',
    userId: ctx?.userId,
    feature: ctx?.feature,
    surface: ctx?.surface,
    brandGuidelineId: ctx?.brandGuidelineId,
  };

  if (apiKey && apiKey.trim().length > 0) {
    return meteredGemini({ apiKey: apiKey.trim(), apiKeySource: 'user', ...meta });
  }

  const currentKey = (
    process.env.VITE_GEMINI_API_KEY ||
    process.env.VITE_API_KEY ||
    process.env.GEMINI_API_KEY ||
    ''
  ).trim();

  if (!currentKey || currentKey === 'undefined' || currentKey.length === 0) {
    throw new Error(
      'GEMINI_API_KEY não encontrada. ' +
        'Configure GEMINI_API_KEY no arquivo .env para usar funcionalidades de IA.'
    );
  }

  return meteredGemini({ apiKey: currentKey, apiKeySource: 'system', ...meta });
};

/**
 * Lightweight text completion for pre-pass classification.
 * Uses Flash Lite for minimal cost (~0.01 credits).
 */
export const quickTextCall = async (
  systemPrompt: string,
  userPrompt: string,
  apiKey?: string
): Promise<string> => {
  const response = await getAI(apiKey, { operation: 'quick-text-call' }).models.generateContent({
    model: GEMINI_MODELS.FLASH_3_LITE,
    contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
    config: {
      responseMimeType: 'application/json',
      maxOutputTokens: 256,
    },
  });
  return (response.text || '').trim();
};

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

export class ModelOverloadedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelOverloadedError';
  }
}

interface RetryOptions {
  maxRetries?: number;
  timeout?: number;
  onRetry?: (attempt: number, maxRetries: number, delay: number) => void;
  model?: GeminiModel | string;
}

const DEFAULT_TIMEOUTS: Record<string, number> = {
  [GEMINI_MODELS.IMAGE_NB2]: 180000,
  [GEMINI_MODELS.IMAGE_PRO]: 300000,
  [GEMINI_MODELS.IMAGE_FLASH]: 120000,
  [GEMINI_MODELS.FLASH_2_5]: 120000,
  [GEMINI_MODELS.PRO_2_0]: 300000,
};

const DEFAULT_RETRIES: Record<string, number> = {
  [GEMINI_MODELS.IMAGE_NB2]: 7,
  [GEMINI_MODELS.IMAGE_PRO]: 10,
  [GEMINI_MODELS.IMAGE_FLASH]: 5,
  [GEMINI_MODELS.FLASH_2_5]: 5,
  [GEMINI_MODELS.PRO_2_0]: 10,
};

// Resolves to base64 only for this request (URL→base64 when needed); no persistent cache.
export const resolveImageBase64 = async (image: UploadedImage): Promise<string> => {
  if (image.base64 && image.base64.length > 0) {
    if (process.env.NODE_ENV === 'development')
      console.log('[dev] resolveImageBase64: using base64, len=', image.base64.length);
    return image.base64;
  }

  if (image.url) {
    if (typeof image.url !== 'string' || !image.url.trim()) throw new Error('Invalid image URL');
    try {
      const t0 = Date.now();
      if (process.env.NODE_ENV === 'development')
        console.log('[dev] resolveImageBase64: fetch start', image.url);
      const response = await safeFetch(image.url);
      if (!response.ok) throw new Error(`Failed to fetch image: ${response.statusText}`);
      const arrayBuffer = await response.arrayBuffer();
      const b64 = Buffer.from(arrayBuffer).toString('base64');
      if (process.env.NODE_ENV === 'development')
        console.log(
          '[dev] resolveImageBase64: fetch done',
          ((Date.now() - t0) / 1000).toFixed(2) + 's'
        );
      return b64;
    } catch (error) {
      console.error('Error resolving image from URL:', error);
      throw new Error('Failed to download image content for AI processing');
    }
  }

  throw new Error('Image has no base64 data or URL');
};

const withRetry = async <T>(apiCall: () => Promise<T>, options: RetryOptions = {}): Promise<T> => {
  const { maxRetries, timeout, onRetry, model = GEMINI_MODELS.IMAGE_FLASH } = options;

  const effectiveMaxRetries = maxRetries ?? DEFAULT_RETRIES[model] ?? 5;
  const effectiveTimeout = timeout ?? DEFAULT_TIMEOUTS[model] ?? 120000;

  let attempt = 0;
  const startTime = Date.now();

  withRetryCallCount++;
  const currentRetryCallCount = withRetryCallCount;

  const createTimeoutPromise = (): Promise<never> => {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Request timeout after ${effectiveTimeout}ms`));
      }, effectiveTimeout);
    });
  };

  while (attempt < effectiveMaxRetries) {
    try {
      // Race between API call and timeout
      const result = await Promise.race([apiCall(), createTimeoutPromise()]);
      return result;
    } catch (error: any) {
      // Check if timeout occurred
      if (error?.message?.includes('timeout')) {
        throw new Error(
          `Request timed out after ${Math.round(
            (Date.now() - startTime) / 1000
          )}s. The model may be experiencing high load. Please try again later.`
        );
      }

      // Check for rate limit errors (429) - don't retry these
      const statusCode =
        error?.status ||
        error?.statusCode ||
        error?.response?.status ||
        error?.response?.statusCode ||
        error?.code;

      const errorMessage = error?.message || error?.toString() || '';
      const errorDetails = error?.error?.message || '';
      const errorResponse = error?.response?.data || error?.response || {};
      const errorString = JSON.stringify(errorResponse).toLowerCase();

      // Check for 429 in multiple places
      const isRateLimit =
        statusCode === 429 ||
        errorMessage.includes('429') ||
        errorMessage.toLowerCase().includes('too many requests') ||
        errorDetails.includes('429') ||
        errorDetails.toLowerCase().includes('too many requests') ||
        errorString.includes('429') ||
        errorString.includes('too many requests');

      if (isRateLimit) {
        throw new RateLimitError('Rate limit exceeded. Please wait before making more requests.');
      }

      // Check for 503 (Service Unavailable) or "model overloaded" errors
      const is503 =
        statusCode === 503 ||
        errorMessage.includes('503') ||
        errorMessage.toLowerCase().includes('service unavailable') ||
        errorMessage.toLowerCase().includes('model is overloaded') ||
        errorDetails.toLowerCase().includes('model is overloaded') ||
        errorString.includes('503') ||
        errorString.includes('model is overloaded');

      if (is503) {
        attempt++;

        if (attempt >= effectiveMaxRetries) {
          // After all retries failed, throw ModelOverloadedError with helpful message
          throw new ModelOverloadedError(
            `The model is currently overloaded and unable to process your request after ${effectiveMaxRetries} attempts. ` +
              `This is a temporary issue with the AI service. Please try again in a few minutes. ` +
              `Your credits have not been deducted.`
          );
        }

        // Exponential backoff with jitter: max 120s, min based on attempt
        const baseDelay = Math.min(Math.pow(2, attempt) * 1000, 120000); // Cap at 120s
        const jitter = Math.random() * 0.3 * baseDelay; // Add up to 30% jitter
        const delay = Math.floor(baseDelay + jitter);

        const timeElapsed = Math.round((Date.now() - startTime) / 1000);
        console.warn(
          `API call failed with 503 (Model overloaded), retrying... ` +
            `(Attempt ${attempt}/${effectiveMaxRetries}, waited ${timeElapsed}s so far, next retry in ${Math.round(
              delay / 1000
            )}s)`
        );

        // Notify callback if provided (for UI feedback)
        if (onRetry) {
          onRetry(attempt, effectiveMaxRetries, delay);
        }

        await new Promise((res) => setTimeout(res, delay));
        continue;
      }

      // For all other errors, throw immediately
      throw error;
    }
  }
  throw new Error('API call failed after multiple retries.');
};

export const generateMockup = async (
  promptText: string,
  baseImage?: UploadedImage,
  model: GeminiModel = GEMINI_MODELS.IMAGE_FLASH,
  resolution?: Resolution,
  aspectRatio?: AspectRatio,
  referenceImages?: UploadedImage[],
  onRetry?: (attempt: number, maxRetries: number, delay: number) => void,
  apiKey?: string
): Promise<string> => {
  // id aposentado (2.5 Flash Image, previews) vira o substituto antes de chamar o Google
  model = resolveModelAlias(model) as GeminiModel;
  return withRetry(
    async () => {
      const parts: any[] = [];

      // Add main base image if provided
      if (baseImage) {
        // Validate mimeType
        if (!baseImage.mimeType || baseImage.mimeType.trim().length === 0) {
          throw new Error('Base image MIME type is missing');
        }

        const base64Data = await resolveImageBase64(baseImage);

        parts.push({
          inlineData: {
            data: base64Data,
            mimeType: baseImage.mimeType,
          },
        });
      }

      // Add reference images
      // Nano Banana (Flash): up to 1 reference image (total 2 images)
      // Nano Banana 2 (3.1 Flash): up to 10 object images + 4 character images (total 14)
      // Nano Banana Pro (3 Pro): up to 6 object images + 5 character images (total 11)
      if (referenceImages && referenceImages.length > 0) {
        const maxReferenceImages = getMaxRefImages(model);
        const imagesToAdd = referenceImages.slice(0, maxReferenceImages);

        for (const img of imagesToAdd) {
          const refBase64 = await resolveImageBase64(img);
          parts.push({
            inlineData: {
              data: refBase64,
              mimeType: img.mimeType,
            },
          });
        }
      }

      // Validate prompt is not empty
      if (!promptText || promptText.trim().length === 0) {
        throw new Error('Prompt text is required');
      }

      parts.push({ text: promptText });

      const config: any = {
        responseModalities: [Modality.TEXT, Modality.IMAGE],
      };

      // Configure resolution / aspect ratio for image models
      // - Nano Banana 2 (3.1 Flash): uses imageConfig with aspectRatio + imageSize
      // - Nano Banana Pro (3 Pro): uses imageConfig with aspectRatio + imageSize
      // - Nano Banana 2 Lite (3.1 Flash Lite): imageConfig só com aspectRatio (1K fixo)
      if (isAdvancedModel(model)) {
        // Nano Banana 2 / Pro: use imageConfig API
        config.imageConfig = {} as any;
        if (aspectRatio) {
          config.imageConfig.aspectRatio = aspectRatio;
        }
        if (resolution) {
          config.imageConfig.imageSize = resolution;
        }
      } else if (model === GEMINI_MODELS.IMAGE_FLASH && aspectRatio) {
        // Nano Banana 2 Lite: aceita imageConfig.aspectRatio (testado na API em 2026-10-27), só 1K
        config.imageConfig = { aspectRatio } as any;
      }

      const response = await getAI(apiKey, { operation: 'mockup-generate' }).models.generateContent(
        {
          model: model,
          contents: [
            {
              parts: parts,
            },
          ],
          config: config,
        }
      );

      let textResponse = '';
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          return part.inlineData.data as string;
        }
        if (part.text) {
          textResponse += part.text + ' ';
        }
      }

      // Check if the model refused due to safety ratings
      const safetyRatings = response.candidates?.[0]?.safetyRatings;
      const blockedRating = safetyRatings?.find(
        (r) => r.probability === 'HIGH' || r.probability === 'MEDIUM'
      );

      if (blockedRating) {
        throw new Error(
          `Generation blocked by safety filters (${blockedRating.category}: ${
            blockedRating.probability
          }). Text: ${textResponse.trim()}`
        );
      }

      throw new Error(
        `No image was generated in the response. Model response: ${
          textResponse.trim() || 'Empty response'
        }`
      );
    },
    {
      model,
      onRetry,
    }
  );
};

export interface SuggestedCategoriesResult {
  categories: string[];
  inputTokens?: number;
  outputTokens?: number;
}

export const suggestCategories = async (
  baseImage: UploadedImage,
  brandingTags: string[],
  apiKey?: string
): Promise<SuggestedCategoriesResult> => {
  return withRetry(
    async () => {
      const prompt = `Analyze the provided image and the branding style: ${brandingTags.join(
        ', '
      )}. 
    Based on this, suggest a list of 5 to 10 highly relevant professional mockup categories where this design would look best.
    Return ONLY a comma-separated list of suggested categories (e.g., T-Shirt, Mug, Poster, Business Card). Do not include any other text or explanation.`;

      const base64Data = await resolveImageBase64(baseImage);

      const response = await getAI(apiKey, {
        operation: 'suggest-categories',
      }).models.generateContent({
        model: GEMINI_MODELS.TEXT,
        contents: [
          {
            parts: [
              {
                inlineData: {
                  data: base64Data,
                  mimeType: baseImage.mimeType,
                },
              },
              {
                text: prompt,
              },
            ],
          },
        ],
      });

      const suggestionsText = response.text || '';

      // Extract usage metadata
      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;
      const outputTokens = usageMetadata?.candidatesTokenCount;

      if (!suggestionsText) {
        return { categories: [], inputTokens, outputTokens };
      }

      // Clean up response: remove potential markdown/quotes and split
      const categories = suggestionsText
        .replace(/['"`]/g, '')
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);

      return { categories, inputTokens, outputTokens };
    },
    {
      model: GEMINI_MODELS.TEXT,
    }
  );
};

export interface AnalyzeMockupSetupResult {
  branding: string[];
  categories: string[];
  locations: string[];
  angles: string[];
  lighting: string[];
  effects: string[];
  materials: string[];
  detectedLanguage?: string | null;
  detectedText?: string | null;
  inputTokens?: number;
  outputTokens?: number;
}

export const analyzeMockupSetup = async (
  baseImage: UploadedImage,
  userApiKey?: string,
  availableTags?: {
    branding: string[];
    categories: string[];
    locations: string[];
    angles: string[];
    lighting: string[];
    effects: string[];
    materials: string[];
  },
  instructions?: string,
  userContext?: {
    selectedBrandingTags?: string[];
  }
): Promise<AnalyzeMockupSetupResult> => {
  return withRetry(
    async () => {
      const t0 = Date.now();
      if (process.env.NODE_ENV === 'development') console.log('[dev] analyzeMockupSetup: start');
      // Import prompt builder and tag service
      const { buildAnalysisPrompt } = await import('../utils/analysisPromptBuilder.js');
      const { validateTags } = await import('../services/tagService.js');

      // Build prompt using reusable template
      const promptToGemini = buildAnalysisPrompt({
        availableTags: availableTags as AvailableTags | undefined,
        instructions,
        userContext,
      });
      if (process.env.NODE_ENV === 'development')
        console.log(
          '[dev] analyzeMockupSetup: buildAnalysisPrompt done',
          ((Date.now() - t0) / 1000).toFixed(2) + 's'
        );

      const base64Data = await resolveImageBase64(baseImage);
      if (process.env.NODE_ENV === 'development')
        console.log(
          '[dev] analyzeMockupSetup: resolveImageBase64 done',
          ((Date.now() - t0) / 1000).toFixed(2) + 's'
        );

      if (process.env.NODE_ENV === 'development')
        console.log('[dev] analyzeMockupSetup: Gemini generateContent start');
      const response = await getAI(userApiKey, {
        operation: 'analyze-mockup-setup',
      }).models.generateContent({
        model: GEMINI_MODELS.TEXT,
        contents: [
          {
            parts: [
              {
                inlineData: {
                  data: base64Data,
                  mimeType: baseImage.mimeType,
                },
              },
              { text: promptToGemini },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              branding: { type: Type.ARRAY, items: { type: Type.STRING } },
              categories: { type: Type.ARRAY, items: { type: Type.STRING } },
              locations: { type: Type.ARRAY, items: { type: Type.STRING } },
              angles: { type: Type.ARRAY, items: { type: Type.STRING } },
              lighting: { type: Type.ARRAY, items: { type: Type.STRING } },
              effects: { type: Type.ARRAY, items: { type: Type.STRING } },
              materials: { type: Type.ARRAY, items: { type: Type.STRING } },
              detectedLanguage: { type: Type.STRING },
              detectedText: { type: Type.STRING },
            },
          },
        },
      });
      if (process.env.NODE_ENV === 'development')
        console.log(
          '[dev] analyzeMockupSetup: Gemini generateContent done',
          ((Date.now() - t0) / 1000).toFixed(2) + 's'
        );

      // Extract usage metadata
      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;
      const outputTokens = usageMetadata?.candidatesTokenCount;

      const jsonString = (response.text || '').trim();
      if (!jsonString) {
        return {
          branding: [],
          categories: [],
          locations: [],
          angles: [],
          lighting: [],
          effects: [],
          materials: [],
          inputTokens,
          outputTokens,
        };
      }

      try {
        const result = JSON.parse(jsonString);
        const suggestedTags: Partial<AvailableTags> = {
          branding: result.branding || [],
          categories: result.categories || [],
          locations: result.locations || [],
          angles: result.angles || [],
          lighting: result.lighting || [],
          effects: result.effects || [],
          materials: result.materials || [],
        };

        // Validate tags against available tags (if provided)
        const validatedTags = availableTags
          ? validateTags(suggestedTags, availableTags as AvailableTags, {
              fuzzyMatching: true,
              logInvalid: true,
            })
          : suggestedTags;
        if (process.env.NODE_ENV === 'development')
          console.log(
            '[dev] analyzeMockupSetup: validate/parse done',
            ((Date.now() - t0) / 1000).toFixed(2) + 's'
          );

        return {
          branding: validatedTags.branding || [],
          categories: validatedTags.categories || [],
          locations: validatedTags.locations || [],
          angles: validatedTags.angles || [],
          lighting: validatedTags.lighting || [],
          effects: validatedTags.effects || [],
          materials: validatedTags.materials || [],
          detectedLanguage: result.detectedLanguage || null,
          detectedText: result.detectedText || null,
          inputTokens,
          outputTokens,
        };
      } catch (e) {
        console.error('Failed to parse mockup setup analysis JSON:', e);
        return {
          branding: [],
          categories: [],
          locations: [],
          angles: [],
          lighting: [],
          effects: [],
          materials: [],
          inputTokens,
          outputTokens,
        };
      }
    },
    {
      model: GEMINI_MODELS.TEXT,
    }
  );
};

interface SmartPromptParams {
  baseImage: UploadedImage | null;
  designType: DesignType;
  brandingTags: string[];
  categoryTags: string[];
  locationTags: string[];
  angleTags: string[];
  lightingTags: string[];
  effectTags: string[];
  materialTags?: string[];
  selectedColors: string[];
  aspectRatio: AspectRatio;
  generateText: boolean;
  withHuman: boolean;
  enhanceTexture: boolean;
  removeText: boolean;
  negativePrompt: string;
  additionalPrompt: string;
  instructions: string;
  /** Brand guideline completo (opcional) — se presente, vira o contexto de mais alta prioridade. */
  brandGuideline?: BrandGuideline | null;
  /** User id — necessário pra filtrar exemplos personalizados no RAG. */
  userId?: string;
  /** Vibe preset selecionada (id) — informativo, mantém coesão. */
  vibeId?: string;
  /** Se true, consulta Pinecone por exemplos similares e injeta como few-shot. Default: true. */
  learnFromHistory?: boolean;
  /** Idioma detectado na análise da imagem (opcional). */
  detectedLanguage?: string | null;
}

export interface SmartPromptResult {
  prompt: string;
  inputTokens?: number;
  outputTokens?: number;
  /** Decisões do harmonizer de tags — exposto pra debug/telemetria. */
  rationale?: string[];
  /** Brief de marca usado, se houver — útil pro front mostrar "usando brand X". */
  brandBrief?: BrandBrief | null;
  /** ID único dessa geração — front usa pra atrelar feedback 👍/👎 depois. */
  generationId: string;
  /** Quantos exemplos o RAG injetou (0 se Pinecone vazio/offline). */
  learnedExamplesCount: number;
  /** Metadados do Reflection Loop (se ativado). */
  reflection?: {
    originalPrompt: string;
    critique: string;
    isRefined: boolean;
  };
}

export const generateSmartPrompt = async (
  params: SmartPromptParams,
  apiKey?: string
): Promise<SmartPromptResult> => {
  return withRetry(
    async () => {
      const isBlankMockup = params.designType === 'blank';

      // 1. Destila brand guideline → brief curto e acionável
      const brandBrief = distillBrandGuideline(params.brandGuideline ?? null);

      // 2. Harmoniza tags: dedup, normaliza, resolve conflitos, preenche gaps por arquétipo
      const harmonized = harmonizeTags({
        brandingTags: params.brandingTags || [],
        locationTags: params.locationTags || [],
        angleTags: params.angleTags || [],
        lightingTags: params.lightingTags || [],
        effectTags: params.effectTags || [],
        materialTags: params.materialTags || [],
      });

      if (harmonized.rationale.length > 0 && process.env.NODE_ENV !== 'production') {
        console.log('[generateSmartPrompt] tag harmonization:', harmonized.rationale);
      }

      // 3. Mescla cores do brand brief com selectedColors do usuário (user wins, brand complementa)
      const mergedColors = [
        ...params.selectedColors,
        ...(brandBrief?.palette ?? []).filter((c) => !params.selectedColors.includes(c)),
      ];

      // 4. RAG loop: consulta Pinecone por exemplos similares aprovados antes
      let learnedExamplesBlock: string | null = null;
      let learnedExamplesCount = 0;
      if (params.learnFromHistory !== false) {
        const queryText = [
          brandBrief?.promptText ?? '',
          `TYPE: ${params.designType}`,
          `VIBE: ${params.vibeId ?? 'none'}`,
          `TAGS: branding=[${harmonized.brandingTags.join(
            ', '
          )}] location=[${harmonized.locationTags.join(
            ', '
          )}] lighting=[${harmonized.lightingTags.join(', ')}]`,
        ]
          .filter(Boolean)
          .join('\n');

        const filter: Record<string, any> = {};
        if (params.userId) filter.userId = params.userId;
        if (params.brandGuideline?.id) filter.brandGuidelineId = params.brandGuideline.id;

        const similar = await exampleRetriever.findSimilar({
          feature: 'mockup',
          queryText,
          filter: Object.keys(filter).length > 0 ? filter : undefined,
          topK: 3,
        });
        learnedExamplesCount = similar.length;
        if (similar.length > 0) {
          learnedExamplesBlock = exampleRetriever.formatAsFewShot(similar);
          if (process.env.NODE_ENV !== 'production') {
            console.log(`[generateSmartPrompt] RAG injected ${similar.length} learned examples`);
          }
        }

        // Curated references — world-class mockup techniques from admin library
        const curatedRefs = await exampleRetriever.findSimilar({
          feature: 'reference',
          queryText,
          topK: 2,
        });
        if (curatedRefs.length > 0) {
          const curatedBlock = exampleRetriever.formatAsFewShot(curatedRefs);
          learnedExamplesBlock = learnedExamplesBlock
            ? `${learnedExamplesBlock}\n\n--- CURATED REFERENCES (world-class techniques) ---\n${curatedBlock}`
            : curatedBlock;
          learnedExamplesCount += curatedRefs.length;
          if (process.env.NODE_ENV !== 'production') {
            console.log(
              `[generateSmartPrompt] RAG injected ${curatedRefs.length} curated references`
            );
          }
        }
      }

      // 5. Monta o template com brand context + design analysis + few-shot
      const instructionsTemplate = buildGeminiPromptInstructionsTemplate({
        designType: params.designType,
        isBlankMockup,
        withHuman: params.withHuman,
        enhanceTexture: params.enhanceTexture,
        removeText: params.removeText,
        locationTags: harmonized.locationTags,
        brandBrief: brandBrief?.promptText ?? null,
        analyzeDesignImage: !isBlankMockup && !!params.baseImage,
        learnedExamples: learnedExamplesBlock,
        vibeId: params.vibeId ?? null,
      });

      // 5. Substitui placeholders usando as tags JÁ HARMONIZADAS
      const promptToGemini = instructionsTemplate
        .replace('[BRANDING_TAGS]', harmonized.brandingTags.join(', ') || 'Not specified')
        .replace('[CATEGORY_TAGS]', params.categoryTags.join(', '))
        .replace('[COLORS]', mergedColors.join(', ') || 'Not specified')
        .replace('[LOCATION_TAGS]', harmonized.locationTags.join(', ') || 'Not specified')
        .replace('[ANGLE_TAGS]', harmonized.angleTags.join(', ') || 'Not specified')
        .replace('[LIGHTING_TAGS]', harmonized.lightingTags.join(', ') || 'Not specified')
        .replace('[EFFECT_TAGS]', harmonized.effectTags.join(', ') || 'Not specified')
        .replace(
          '[GENERATE_TEXT]',
          isBlankMockup ? 'No (Blank Mockup)' : params.generateText ? 'Yes' : 'No'
        )
        .replace('[REMOVE_TEXT]', isBlankMockup ? 'No' : params.removeText ? 'Yes' : 'No')
        .replace('[WITH_HUMAN]', params.withHuman ? 'Yes' : 'No')
        .replace('[ADDITIONAL_PROMPT]', params.additionalPrompt || 'Not specified')
        .replace(
          '[INSTRUCTIONS]',
          (params.instructions || '') +
            (params.detectedLanguage?.toLowerCase().includes('pt')
              ? ' CRITICAL: The text in the design is in Portuguese (Brazil). Ensure the environment, background elements, and overall composition feel authentic to a Brazilian context and culture. Avoid generic global styles.'
              : '')
        )
        .replace('[ASPECT_RATIO]', params.aspectRatio)
        .replace('[NEGATIVE_PROMPT]', params.negativePrompt || 'Not specified');

      const parts = [];
      if (!isBlankMockup && params.baseImage) {
        const base64Data = await resolveImageBase64(params.baseImage);
        parts.push({
          inlineData: {
            data: base64Data,
            mimeType: params.baseImage.mimeType,
          },
        });
      }
      parts.push({ text: promptToGemini });

      const response = await getAI(apiKey, {
        operation: 'generate-smart-prompt',
      }).models.generateContent({
        model: GEMINI_MODELS.TEXT,
        contents: [{ parts }],
      });

      // Extract usage metadata if available
      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;
      const outputTokens = usageMetadata?.candidatesTokenCount;

      let prompt = response.text || '';
      const generationId = randomUUID();
      let reflectionData: SmartPromptResult['reflection'] = undefined;

      // 6. Reflection Loop (opcional via feature flag)
      // Só faz sentido se houver um brandBrief pra comparar contra.
      if (process.env.FEATURE_REFLECTION_LOOP === 'true' && brandBrief && prompt.length > 0) {
        try {
          if (process.env.NODE_ENV !== 'production')
            console.log('[generateSmartPrompt] Launching Reflection Loop...');

          const reflection = await reflectAndRefinePrompt(prompt, brandBrief, params, apiKey);

          if (reflection.refinedPrompt !== prompt) {
            reflectionData = {
              originalPrompt: prompt,
              critique: reflection.rationale,
              isRefined: true,
            };
            prompt = reflection.refinedPrompt;
          } else {
            reflectionData = {
              originalPrompt: prompt,
              critique: reflection.rationale || 'Prompt already looks optimal.',
              isRefined: false,
            };
          }
        } catch (reflectErr) {
          console.warn('[generateSmartPrompt] Reflection Loop failed (graceful skip):', reflectErr);
        }
      }

      // Return object with prompt, tokens, harmonization metadata + generation id
      return {
        prompt,
        inputTokens,
        outputTokens,
        rationale: harmonized.rationale,
        brandBrief,
        generationId,
        learnedExamplesCount,
        reflection: reflectionData,
      };
    },
    {
      model: GEMINI_MODELS.TEXT,
    }
  );
};

/**
 * Reflection Loop: Uma segunda chamada ao Gemini que atua como um "Brand Critic".
 * Compara o prompt gerado contra a Brand Guideline e refina para máxima fidelidade.
 */
export const reflectAndRefinePrompt = async (
  candidatePrompt: string,
  brandBrief: BrandBrief,
  params: SmartPromptParams,
  apiKey?: string
): Promise<{ refinedPrompt: string; rationale: string }> => {
  return withRetry(
    async () => {
      const critiquePrompt = `Você é um Crítico de Design e Especialista em Branding da Visant Labs.
Sua missão é auditar rigorosamente um PROMPT DE GERAÇÃO DE IMAGEM contra os valores e estética desta Marca.

**CONTEXTO DA MARCA:**
${brandBrief.promptText}

**INTENÇÃO ORIGINAL DO USUÁRIO:**
Design Type: ${params.designType}
Mood/Vibe: ${params.vibeId || 'Normal'}
Additional Instructions: ${params.instructions || 'Nenhuma'}

**PROMPT CANDIDATO (Para Audrey/Midjourney/Gemini):**
"${candidatePrompt}"

**TAREFA:**
1. Verifique se o prompt candidato captura os tons específicos, a iluminação, os materiais e a "vibe" da marca descritos no contexto.
2. Se o prompt estiver genérico demais (ex: não citando as cores da paleta ou materiais da marca), refine-o.
3. Garanta que o prompt seja focado na IMAGEM, mantendo fidelidade absoluta ao branding.
4. Se o prompt atual já for excelente e fiel, não mude nada.

**REGRAS DE RESPOSTA:**
- Retorne apenas um objeto JSON com duas chaves: "refinedPrompt" e "rationale" (breve explicação da mudança ou porque não mudou).
- Se não houver mudanças necessárias, "refinedPrompt" deve ser idêntico ao original.
- Não use emojis.`;

      const response = await getAI(apiKey, {
        operation: 'reflect-and-refine-prompt',
      }).models.generateContent({
        model: GEMINI_MODELS.TEXT,
        contents: [{ parts: [{ text: critiquePrompt }] }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              refinedPrompt: { type: Type.STRING },
              rationale: { type: Type.STRING },
            },
            required: ['refinedPrompt', 'rationale'],
          },
        },
      });

      try {
        const result = JSON.parse(response.text || '{}');
        return {
          refinedPrompt: result.refinedPrompt || candidatePrompt,
          rationale: result.rationale || 'No changes suggested.',
        };
      } catch (e) {
        return { refinedPrompt: candidatePrompt, rationale: 'Critique failed to parse.' };
      }
    },
    { model: GEMINI_MODELS.TEXT }
  );
};

export interface GenerateMergePromptResult {
  prompt: string;
  inputTokens?: number;
  outputTokens?: number;
}

export const generateMergePrompt = async (
  images: UploadedImage[]
): Promise<GenerateMergePromptResult> => {
  return withRetry(
    async () => {
      if (images.length < 2) {
        throw new Error('At least 2 images are required to generate a merge prompt');
      }

      const promptToGemini = `You are an expert AI prompt engineer. Your task is to analyze the provided images and generate a clear, effective prompt for merging/combining them into a single cohesive image.

**INSTRUCTIONS:**
1. Analyze each image provided (there are ${images.length} images total).
2. Identify the key subjects, elements, colors, styles, and themes in each image.
3. Generate a concise, descriptive prompt that explains how to combine these images into one cohesive composition.
4. The prompt should describe:
   - What elements from each image should be included
   - How they should be arranged or combined
   - The overall style, mood, or atmosphere of the merged result
   - Any important details about the composition
5. Keep the prompt clear, direct, and focused on the visual combination.
6. Write in a way that would guide an AI image generator to create the merged result.

**Your output must be ONLY the generated prompt text, without any additional explanation or formatting.**`;

      const parts: any[] = [];

      // Add all images
      for (const img of images) {
        const base64Data = await resolveImageBase64(img);
        parts.push({
          inlineData: {
            data: base64Data,
            mimeType: img.mimeType,
          },
        });
      }

      parts.push({ text: promptToGemini });

      const response = await getAI(undefined, {
        operation: 'generate-merge-prompt',
      }).models.generateContent({
        model: GEMINI_MODELS.TEXT,
        contents: [{ parts }],
      });

      // Extract usage metadata
      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;
      const outputTokens = usageMetadata?.candidatesTokenCount;

      return {
        prompt: response.text || '',
        inputTokens,
        outputTokens,
      };
    },
    {
      model: GEMINI_MODELS.TEXT,
    }
  );
};

export interface ImprovedPromptResult {
  improvedPrompt: string;
  inputTokens?: number;
  outputTokens?: number;
}

export const improvePrompt = async (
  basePrompt: string,
  apiKey?: string
): Promise<ImprovedPromptResult> => {
  // SEM `withRetry`: a cascata multi-provider abaixo JÁ é a resiliência.
  // Aninhar viraria 6 providers × 3 tentativas por chamada.
  if (!basePrompt || basePrompt.trim().length === 0) {
    throw new Error('O prompt não pode estar vazio');
  }

  const promptToGemini = `Melhore este prompt de texto de forma objetiva e concisa. Enriqueça apenas onde necessário, sem redundância ou decoração desnecessária. Mantenha o tom e estilo original.

Original: "${basePrompt}"

Regras:
- Adicione apenas detalhes essenciais que clarifiquem ou melhorem o significado
- Remova redundância e palavras desnecessárias
- Mantenha a voz e intenção originais
- Seja direto e preciso
- Sem linguagem decorativa ou firula

Retorne APENAS o texto melhorado, sem explicações.`;

  // Cascata multi-provider: utilitário de texto puro. Com o Gemini fora do
  // ar isto morria por completo — degradar para outro provider entrega uma
  // melhoria talvez diferente, mas entrega.
  // `apiKeyOverride` preserva o BYOK: a chave que o caller passa é tentada
  // PRIMEIRO e marcada como do usuário; se ela falhar, a cascata segue nas
  // chaves de plataforma. Sem isso, quem tem chave própria gastaria a da
  // plataforma e a cobrança (`isUserApiKey`) sairia errada.
  const { completeText } = await import('../lib/ai-providers/cheapText.js');
  const response = await completeText({
    // "sem aspas" é explícito porque o user prompt cita o original entre aspas
    // e o modelo espelha o aspeamento — saía `"texto"` com aspas literais.
    system:
      'You improve prompts. Return ONLY the improved text itself: no explanation, no preamble, no surrounding quotation marks.',
    user: promptToGemini,
    maxTokens: 2000,
    ...(apiKey ? { apiKeyOverride: { provider: 'gemini' as const, key: apiKey } } : {}),
  });

  // A cascata só reporta o total; input/output separados não existem no shape
  // OpenAI-compat de todos os providers.
  // Tira aspas que envolvam o texto inteiro. O user prompt cita o original
  // entre aspas e o modelo espelha isso — pedir "sem aspas" no system prompt
  // NÃO resolveu (testado). Instrução a LLM não é garantia; isto é.
  const improvedPrompt = (response.text || '')
    .trim()
    .replace(/^["'“”](.*)["'“”]$/s, '$1')
    .trim();
  if (!improvedPrompt) {
    throw new Error('Nenhum prompt melhorado foi gerado na resposta.');
  }

  return {
    improvedPrompt,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
  };
};

export interface PromptVariationsResult {
  variations: string[];
  inputTokens?: number;
  outputTokens?: number;
}

export const suggestPromptVariations = async (
  basePrompt: string,
  apiKey?: string
): Promise<PromptVariationsResult> => {
  // SEM `withRetry`: a cascata abaixo já é a resiliência (ver improvePrompt).
  const promptToGemini = `Você é um engenheiro de prompts especializado. Sua tarefa é criar três variações diversas, criativas e eficazes de um prompt para gerador de imagens IA.

    **Prompt Base:**
    "${basePrompt}"

    **Instruções:**
    1. Analise o assunto principal e a intenção do prompt base.
    2. Gere três variações distintas. Cada uma deve explorar uma direção criativa diferente (ex: mudar o humor, cenário, ângulo da câmera, estilo, ou adicionar detalhes evocativos específicos).
    3. Mantenha o assunto principal intacto.
    4. As variações devem ser concisas e prontas para uso direto como prompts.
    5. Retorne as variações como um objeto JSON com uma única chave "suggestions" que é um array de strings. Exemplo: {"suggestions": ["variação 1", "variação 2", "variação 3"]}.

    Sua saída deve ser APENAS o objeto JSON.`;

  // `jsonSchema` substitui o `responseSchema` do Gemini: onde o provider
  // suporta, o shape é garantido; nos demais o schema entra no prompt.
  // `apiKeyOverride` preserva o BYOK do caller (ver improvePrompt).
  const { completeText, parseJsonLoose } = await import('../lib/ai-providers/cheapText.js');
  const response = await completeText({
    system: 'You are a prompt engineer. Respond ONLY with the JSON object.',
    user: promptToGemini,
    maxTokens: 2000,
    jsonSchema: {
      name: 'prompt_variations',
      schema: {
        type: 'object',
        properties: { suggestions: { type: 'array', items: { type: 'string' } } },
        required: ['suggestions'],
      },
    },
    ...(apiKey ? { apiKeyOverride: { provider: 'gemini' as const, key: apiKey } } : {}),
  });

  const inputTokens = response.inputTokens;
  const outputTokens = response.outputTokens;

  const result = parseJsonLoose<{ suggestions?: string[] }>(response.text);
  if (!result) {
    console.error('Failed to parse prompt suggestions JSON:', response.text.slice(0, 200));
    return { variations: [], inputTokens, outputTokens };
  }
  return {
    variations: result.suggestions || [],
    inputTokens,
    outputTokens,
  };
};

export const changeObjectInMockup = async (
  baseImage: UploadedImage,
  newObject: string,
  model: GeminiModel = GEMINI_MODELS.IMAGE_FLASH,
  resolution?: Resolution,
  onRetry?: (attempt: number, maxRetries: number, delay: number) => void,
  apiKey?: string
): Promise<string> => {
  return withRetry(
    async () => {
      const prompt = `Keep the same background, environment, lighting, and camera angle, but replace the main object in the image with ${sanitizeForPrompt(
        newObject,
        500
      )}. The new object should be placed in the same position and orientation as the original object, maintaining the same perspective and composition. The environment, background, and all other elements should remain exactly the same.`;

      const base64Data = await resolveImageBase64(baseImage);

      const parts: any[] = [
        {
          inlineData: {
            data: base64Data,
            mimeType: baseImage.mimeType,
          },
        },
        { text: prompt },
      ];

      const config: any = {
        responseModalities: [Modality.TEXT, Modality.IMAGE],
      };

      // Configure resolution for advanced models
      if (isAdvancedModel(model) && resolution) {
        config.imageConfig = { imageSize: resolution };
      }

      const response = await getAI(undefined, {
        operation: 'change-object-in-mockup',
      }).models.generateContent({
        model: model,
        contents: [
          {
            parts: parts,
          },
        ],
        config: config,
      });

      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          return part.inlineData.data as string;
        }
      }

      throw new Error('No image was generated in the response.');
    },
    {
      model,
      onRetry,
    }
  );
};

export const applyThemeToMockup = async (
  baseImage: UploadedImage,
  themes: string[],
  model: GeminiModel = GEMINI_MODELS.IMAGE_FLASH,
  resolution?: Resolution,
  onRetry?: (attempt: number, maxRetries: number, delay: number) => void,
  apiKey?: string
): Promise<string> => {
  return withRetry(
    async () => {
      const themesText = sanitizePromptArray(themes, 200).join(', ');
      const prompt = `Apply ${themesText} theme to the scene while keeping the same composition, camera angle, and main object. Transform the background, lighting, colors, and environmental elements to reflect the ${themesText} theme, but maintain the exact same perspective, object placement, and overall structure of the original image.`;

      const base64Data = await resolveImageBase64(baseImage);

      const parts: any[] = [
        {
          inlineData: {
            data: base64Data,
            mimeType: baseImage.mimeType,
          },
        },
        { text: prompt },
      ];

      const config: any = {
        responseModalities: [Modality.TEXT, Modality.IMAGE],
      };

      // Configure resolution for advanced models
      if (isAdvancedModel(model) && resolution) {
        config.imageConfig = { imageSize: resolution };
      }

      const response = await getAI(undefined, {
        operation: 'apply-theme-to-mockup',
      }).models.generateContent({
        model: model,
        contents: [
          {
            parts: parts,
          },
        ],
        config: config,
      });

      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          return part.inlineData.data as string;
        }
      }

      throw new Error('No image was generated in the response.');
    },
    {
      model,
      onRetry,
    }
  );
};

export interface DescribeImageResult {
  description: string;
  title?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export const describeImage = async (
  image: UploadedImage | string,
  apiKey?: string,
  /** O que o app já sabe da imagem (ex.: o Atlas manda o título e o projeto). Orienta a leitura, sem virar fato. */
  context?: string
): Promise<DescribeImageResult> => {
  return withRetry(
    async () => {
      // Normalize image input
      let imageBase64: string;
      let mimeType: string;

      if (typeof image === 'string') {
        // If it's a base64 string, try to extract mimeType from data URL or default to png
        if (image.startsWith('data:')) {
          const match = image.match(/data:([^;]+);base64,(.+)/);
          if (match) {
            mimeType = match[1];
            imageBase64 = match[2];
          } else {
            imageBase64 = image;
            mimeType = 'image/png';
          }
        } else {
          imageBase64 = image;
          mimeType = 'image/png';
        }
      } else {
        imageBase64 = await resolveImageBase64(image);
        mimeType = image.mimeType;
      }

      const prompt = `Analise esta imagem em detalhes.
Forneça:
1. Uma descrição visual clara e objetiva adequada para uso em prompts de geração de imagens IA (em inglês).
2. Um título curto e descritivo para a imagem (em português).

Retorne em formato JSON:
{
  "description": "A detailed visual description...",
  "title": "Um título descritivo"
}${
        context
          ? `

Contexto informado pelo app (use para reconhecer o que a imagem é; confie no que você vê se não bater):
${context}
Na descrição, diga que tipo de peça é (ex.: livro, embalagem, cartaz, mockup, fotografia, ilustração), os materiais e as técnicas visíveis.`
          : ''
      }`;

      const parts: any[] = [
        {
          inlineData: {
            data: imageBase64,
            mimeType: mimeType,
          },
        },
        { text: prompt },
      ];

      const response = await getAI(apiKey, { operation: 'describe-image' }).models.generateContent({
        model: GEMINI_MODELS.TEXT,
        contents: [{ parts }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              description: { type: Type.STRING },
              title: { type: Type.STRING },
            },
          },
        },
      });

      // Extract usage metadata
      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;
      const outputTokens = usageMetadata?.candidatesTokenCount;

      const jsonString = (response.text || '').trim();
      if (!jsonString) {
        throw new Error('No description was generated in the response.');
      }

      try {
        const result = JSON.parse(jsonString);
        return {
          description: result.description || '',
          title: result.title || '',
          inputTokens,
          outputTokens,
        };
      } catch (e) {
        console.error('Failed to parse image description JSON:', e);
        return {
          description: (response.text || '').trim(),
          inputTokens,
          outputTokens,
        };
      }
    },
    {
      model: GEMINI_MODELS.TEXT,
    }
  );
};

export interface FigmaOperationsResult {
  operations: FigmaOperation[];
  inputTokens?: number;
  outputTokens?: number;
}

// ── Intent Detection ──

type OperationIntent = 'clone_adapt' | 'create_fresh' | 'edit_existing' | 'linear_issue';

function detectIntent(
  prompt: string,
  context: SerializedContext | EnrichedContext,
  isLinearIssue: boolean
): OperationIntent {
  if (isLinearIssue) return 'linear_issue';

  const hasSelection = (context.nodes?.length ?? 0) > 0;
  const lower = prompt.toLowerCase();

  const cloneSignals = [
    'clon',
    'varia',
    'adapt',
    'mesma pegada',
    'mesmo estilo',
    'parecid',
    'similar',
    'duplica',
    'replic',
    'mais layout',
    'nessa linha',
    'nesse estilo',
    'like this',
    'based on',
    'more like',
  ];
  const editSignals = [
    'muda',
    'troca',
    'altera',
    'edit',
    'change',
    'update',
    'fix',
    'ajust',
    'corrij',
  ];

  if (hasSelection && cloneSignals.some((s) => lower.includes(s))) return 'clone_adapt';
  if (hasSelection && editSignals.some((s) => lower.includes(s))) return 'edit_existing';
  return 'create_fresh';
}

// ── Prompt Sections (static, cacheable) ──

const CORE_IDENTITY = `You are a Figma design operations generator. Return ONLY valid JSON: { "operations": [ ... ] }`;

const RULES_ORGANIZATION = `## RULES
- Use "ref" to name nodes, "parentRef" to nest children
- autoPosition: "right"|"below"|"grid" for auto-positioning (no manual x/y)
- Include dimensions in frame names (e.g., "Feed 1080x1080")
- TOP-LEVEL FRAMES: FIXED width/height, NO layoutMode (causes "Hug" sizing)
- layoutMode: ONLY inside content containers
- RGB: 0-1 floats (red = {r:1,g:0,b:0})`;

const OPS_CREATE = `## CREATE OPERATIONS
- CREATE_PAGE: { type, ref, props: { name } }
- CREATE_FRAME: { type, ref?, parentRef?, props: { name, width, height, autoPosition?, positionGap?, fills?, cornerRadius?, layoutMode?, itemSpacing?, padding*, primaryAxisSizingMode?, counterAxisSizingMode?, primaryAxisAlignItems?, counterAxisAlignItems?, layoutWrap?, layoutSizingHorizontal?, layoutSizingVertical?, min/maxWidth?, min/maxHeight?, strokes?, strokeWeight?, clipsContent?, opacity? } }
- CREATE_TEXT: { type, ref?, parentRef?, props: { name?, content, fontSize?, fontFamily?, fontStyle?, fills?, textAlignHorizontal?, textAlignVertical?, textAutoResize?, layoutSizingHorizontal?, layoutSizingVertical?, lineHeight?, letterSpacing?, textDecoration?, textCase?, paragraphSpacing?, opacity? } }
- CREATE_RECTANGLE: { type, ref?, parentRef?, props: { name, width, height, x?, y?, fills?, cornerRadius?, strokes?, strokeWeight?, opacity?, effects?, rotation?, constraints?, layoutSizingHorizontal?, layoutSizingVertical? } }
- CREATE_ELLIPSE: { type, ref?, parentRef?, props: { name, width, height, x?, y?, fills?, strokes?, strokeWeight?, opacity?, effects?, rotation?, constraints?, layoutSizingHorizontal?, layoutSizingVertical? } }
- CREATE_LINE: { type, ref?, parentRef?, props: { name, width, strokes?, strokeWeight? } }
- CREATE_POLYGON: { type, ref?, parentRef?, props: { name, width, height, pointCount, fills? } }
- CREATE_STAR: { type, ref?, parentRef?, props: { name, width, height, pointCount, fills?, innerRadius? } }
- CREATE_SVG: { type, ref?, parentRef?, svgString, name?, width?, height?, x?, y?, opacity? }
- CREATE_ICON: { type, ref?, parentRef?, props: { icon (e.g. "lucide:check"), size?, color?, x?, y?, name?, opacity? } }
- CREATE_COMPONENT: { type, ref?, parentRef?, props: { name, width, height, description?, fills?, cornerRadius?, layoutMode?, primaryAxisSizingMode?, counterAxisSizingMode?, primaryAxisAlignItems?, counterAxisAlignItems?, itemSpacing?, padding*, layoutSizingHorizontal?, layoutSizingVertical? } }
- CREATE_COMPONENT_INSTANCE: { type, ref?, parentRef?, componentKey, name?, width?, height?, x?, y? }
- COMBINE_AS_VARIANTS: { type, ref?, componentRefs[], name }`;

const OPS_CLONE = `## CLONE OPERATIONS (preserves logos, images, components, all children)
- CLONE_NODE by name: { type: "CLONE_NODE", ref?, sourceName: "Frame Name", sourceScope?: "page"|"file", parentRef?, props?: { name?, fills?, width?, height?, opacity?, layoutSizing* }, textOverrides?: [{ name: "LayerName", content: "New text" }] }
- CLONE_NODE by ID: { type: "CLONE_NODE", ref?, sourceNodeId: "123:456", parentRef?, props?, textOverrides? }
- DUPLICATE_NODE: { type: "DUPLICATE_NODE", ref?, sourceNodeId, parentRef?, props?, textOverrides? }`;

const OPS_MODIFY = `## MODIFY OPERATIONS
- SET_FILL: { type, nodeId, fills[] }
- SET_STROKE: { type, nodeId, strokes[], strokeWeight?, strokeAlign? }
- SET_IMAGE_FILL: { type, nodeId?, ref?, imageUrl, scaleMode? }
- SET_CORNER_RADIUS: { type, nodeId, cornerRadius, cornerSmoothing? }
- SET_INDIVIDUAL_CORNERS: { type, nodeId, topLeftRadius?, topRightRadius?, bottomLeftRadius?, bottomRightRadius?, cornerSmoothing? }
- SET_EFFECTS: { type, nodeId, effects[] }
- SET_AUTO_LAYOUT: { type, nodeId, layoutMode, primaryAxisSizingMode?, counterAxisSizingMode?, primaryAxisAlignItems?, counterAxisAlignItems?, layoutWrap?, itemSpacing?, counterAxisSpacing?, padding*, strokesIncludedInLayout?, layoutSizingHorizontal?, layoutSizingVertical? }
- SET_TEXT_CONTENT: { type, nodeId, content, fontFamily?, fontStyle?, fontSize?, fills? }
- SET_TEXT_STYLE: { type, nodeId, fontSize?, fontFamily?, fontStyle?, textAutoResize?, textAlignHorizontal?, textAlignVertical?, lineHeight?, letterSpacing?, fills? }
- SET_TEXT_RANGES: { type, nodeId, ranges[]: { start, end, fontFamily?, fontStyle?, fontSize?, fills?, textDecoration?, textCase?, letterSpacing?, lineHeight? } }
- SET_OPACITY: { type, nodeId, opacity }
- SET_BLEND_MODE: { type, nodeId, blendMode }
- SET_CONSTRAINTS: { type, nodeId, horizontal, vertical }
- SET_LAYOUT_GRID: { type, nodeId, grids[]: { pattern, alignment?, count?, gutterSize?, sectionSize?, offset?, color?, visible? } }
- RESIZE: { type, nodeId, width, height }
- MOVE: { type, nodeId?, ref?, x, y }
- RENAME: { type, nodeId, name }
- REORDER_CHILD: { type, nodeId, parentNodeId, index }
- RECOLOR_NODE: { type, ref?, nodeId?, props: { fills[] } }
- BOOLEAN_OPERATION: { type, ref?, operation: "UNION"|"SUBTRACT"|"INTERSECT"|"EXCLUDE", nodeIds?, nodeRefs?, name? }
- GROUP_NODES: { type, nodeIds[], name }
- UNGROUP: { type, nodeId }
- DETACH_INSTANCE: { type, nodeId }`;

const OPS_VARIABLES = `## VARIABLE OPERATIONS
- APPLY_VARIABLE: { type, nodeId, variableId, field }
- APPLY_STYLE: { type, nodeId, styleId, styleType: "FILL"|"TEXT"|"EFFECT"|"GRID" }
- CREATE_VARIABLE: { type, ref?, collectionName, name, resolvedType: "COLOR"|"FLOAT"|"STRING"|"BOOLEAN", value }
- CREATE_COLOR_VARIABLES_FROM_SELECTION: { type, ref?, collectionName? }
- BIND_NEAREST_COLOR_VARIABLES: { type, ref?, threshold?, scope?: "selection"|"page", collectionName? }`;

const OPS_PRESET = `## PRESET FILL (deterministic — PREFER this when a [Template] exists)
A [Template] frame self-describes its fillable #slots (text/image) + Brand variables.
Fill it with ONE op — NEVER rebuild the layout:
- FILL_TEMPLATE: { type, templateName | templateNodeId, clone?: true, slots: { "<slotId>": "text" | ["line","line"] | { imageUrl } | null }, brandMode?: { collectionName, modeName, values: [{ name, type:"COLOR"|"STRING"|"FLOAT", value }] } }
Rules: only use slot ids that exist in the template; null/omit an OPTIONAL slot to hide it; brandMode values come from the brand's compiled figma-variables. Describe NO geometry — the template owns layout.`;

// ── Few-shot Examples by Intent ──

const EXAMPLE_CREATE = `## EXAMPLE
\`\`\`json
{"operations":[
  {"type":"CREATE_PAGE","ref":"p1","props":{"name":"[VSN-511] Campaign"}},
  {"type":"CREATE_FRAME","ref":"feed","parentRef":"p1","props":{"name":"Feed 1080x1080","width":1080,"height":1080,"autoPosition":"right","fills":[{"type":"SOLID","color":{"r":0.1,"g":0.1,"b":0.1}}]}},
  {"type":"CREATE_FRAME","ref":"content","parentRef":"feed","props":{"name":"Content","layoutMode":"VERTICAL","itemSpacing":24,"paddingTop":40,"paddingBottom":40,"paddingLeft":40,"paddingRight":40,"primaryAxisSizingMode":"AUTO","counterAxisSizingMode":"FIXED","width":1000}},
  {"type":"CREATE_TEXT","parentRef":"content","props":{"content":"Título","fontSize":48}}
]}
\`\`\``;

const EXAMPLE_CLONE = `## EXAMPLE: Clone & adapt from selected frame
\`\`\`json
{"operations":[
  {"type":"CLONE_NODE","ref":"v1","sourceName":"Frame 4639","props":{"name":"Layout/Dark 1080x1350"},"textOverrides":[{"name":"Heading","content":"NEW HEADLINE"}]},
  {"type":"CLONE_NODE","ref":"v2","sourceName":"Frame 4639","props":{"name":"Layout/Light 1080x1350"},"textOverrides":[{"name":"Heading","content":"ALTERNATE COPY"}]},
  {"type":"SET_FILL","nodeId":"{{v2}}","fills":[{"type":"SOLID","color":{"r":0.95,"g":0.94,"b":0.91}}]}
]}
\`\`\``;

const EXAMPLE_EDIT = `## EXAMPLE: Modify existing nodes
\`\`\`json
{"operations":[
  {"type":"SET_TEXT_CONTENT","nodeId":"123:456","content":"Updated text","fontSize":32},
  {"type":"SET_FILL","nodeId":"123:789","fills":[{"type":"SOLID","color":{"r":0.2,"g":0.2,"b":0.8}}]},
  {"type":"RESIZE","nodeId":"123:456","width":1080,"height":1920}
]}
\`\`\``;

// ── Dynamic Context Builders ──

function buildAssetsSection(enriched: EnrichedContext): string {
  if (!enriched.reusableAssets?.length) return '';
  return `\n## AVAILABLE ASSETS (use sourceName in CLONE_NODE)
${enriched.reusableAssets
  .map((a) => `- "${a.name}" (${a.type}, ${a.width}x${a.height})`)
  .join('\n')}`;
}

function buildTemplatesSection(enriched: EnrichedContext): string {
  if (!enriched.templates?.length) return '';
  // Render the typed #slot manifest when present (preferred — drives FILL_TEMPLATE);
  // fall back to the legacy textSlots list for older context payloads.
  const describe = (t: any): string => {
    const slots = Array.isArray(t.slots) ? t.slots : null;
    if (slots?.length) {
      const s = slots
        .map((sl: any) => `${sl.id}:${sl.type}${sl.optional ? '?' : ''}${sl.list ? '[]' : ''}`)
        .join(', ');
      return `- "${t.name}" (${t.width}x${t.height}${t.aspect ? `, ${t.aspect}` : ''}) — #slots: ${s}`;
    }
    return `- "${t.name}" (${t.width}x${t.height}) - slots: ${t.textSlots?.join(', ') || 'none'}`;
  };
  return `\n## TEMPLATES (PREFER FILL_TEMPLATE — fill #slots, don't rebuild)
${enriched.templates.map(describe).join('\n')}`;
}

function buildPagesSection(enriched: EnrichedContext): string {
  if (!enriched.pages?.length) return '';
  return `\n## EXISTING PAGES
${enriched.pages.map((p) => `- "${p.name}" (${p.frameCount} frames)`).join('\n')}`;
}

function buildLinearSection(linearIssue: any): string {
  if (!linearIssue) return '';
  const dims =
    linearIssue.formato?.dimensoes?.map((d: any) => `${d.width}x${d.height}`).join(', ') ||
    'não especificado';
  const textos = Object.entries(linearIssue.textos || {})
    .map(([k, v]) => `  - ${k}: "${(v as string).slice(0, 50)}..."`)
    .join('\n');

  return `
## LINEAR ISSUE
- ID: ${linearIssue.identifier} | Title: ${linearIssue.title}
- Cliente: ${linearIssue.cliente || '-'} | Formatos: ${dims}
${textos ? `- Textos:\n${textos}` : ''}
- Estilo: ${linearIssue.observacoes?.join(', ') || '-'}

INSTRUCTIONS: Create page "[${linearIssue.identifier}] ${linearIssue.title.slice(
    0,
    50
  )}", one frame per format with dimensions in name, autoPosition: "right", clone assets by sourceName if available, include all specified texts.`;
}

// ── Prompt Assembler (intent-driven, minimal tokens) ──

function buildSystemPrompt(
  intent: OperationIntent,
  enriched: EnrichedContext,
  linearIssue: any
): string {
  const sections: string[] = [CORE_IDENTITY, RULES_ORGANIZATION];

  switch (intent) {
    case 'clone_adapt':
      sections.push(OPS_CLONE, OPS_MODIFY, EXAMPLE_CLONE);
      break;
    case 'edit_existing':
      sections.push(OPS_MODIFY, OPS_CLONE, EXAMPLE_EDIT);
      break;
    case 'linear_issue':
      sections.push(OPS_CREATE, OPS_CLONE, OPS_MODIFY, EXAMPLE_CREATE);
      sections.push(buildLinearSection(linearIssue));
      break;
    case 'create_fresh':
    default:
      sections.push(OPS_CREATE, OPS_CLONE, OPS_MODIFY, EXAMPLE_CREATE);
      break;
  }

  if (enriched.reusableAssets?.length || enriched.templates?.length) {
    if (!sections.includes(OPS_CLONE)) sections.push(OPS_CLONE);
    sections.push(OPS_VARIABLES);
    // When presets exist, teach the deterministic fill op (preferred over rebuilding).
    if (enriched.templates?.length) sections.push(OPS_PRESET);
  }

  sections.push(buildAssetsSection(enriched));
  sections.push(buildTemplatesSection(enriched));
  sections.push(buildPagesSection(enriched));

  return sections.filter(Boolean).join('\n\n');
}

export const generateFigmaOperations = async (
  prompt: string,
  context: SerializedContext | EnrichedContext,
  userApiKey?: string
): Promise<FigmaOperationsResult> => {
  // SEM `withRetry`: a cascata abaixo já é a resiliência (ver improvePrompt).
  const { processedPrompt, linearIssue, isLinearIssue } = preprocessPrompt(prompt);
  const enriched = context as EnrichedContext;
  const intent = detectIntent(prompt, context, isLinearIssue);
  const nodesStr = JSON.stringify(context.nodes?.slice(0, 10) || [], null, 2);

  const systemPrompt = buildSystemPrompt(intent, enriched, linearIssue);

  const userPrompt = `Selection context:
${nodesStr}

User: ${isLinearIssue ? processedPrompt : prompt}
${isLinearIssue ? '\nLinear issue data in system prompt above.' : ''}
Intent detected: ${intent}

Return JSON with "operations" array.`;

  // Cascata multi-provider. `jsonSchema` no lugar do `responseSchema`;
  // `apiKeyOverride` preserva o BYOK do caller.
  const { completeText, parseJsonLoose } = await import('../lib/ai-providers/cheapText.js');
  const response = await completeText({
    system: systemPrompt,
    user: userPrompt,
    maxTokens: 8000,
    jsonSchema: {
      name: 'figma_operations',
      schema: {
        type: 'object',
        properties: { operations: { type: 'array', items: { type: 'object' } } },
        required: ['operations'],
      },
    },
    ...(userApiKey ? { apiKeyOverride: { provider: 'gemini' as const, key: userApiKey } } : {}),
  });

  const inputTokens = response.inputTokens;
  const outputTokens = response.outputTokens;

  if (!response.text.trim()) {
    throw new Error('No operations were generated in the response.');
  }

  const parsed = parseJsonLoose<{ operations?: FigmaOperation[] }>(response.text);
  if (!parsed) {
    console.error('Failed to parse Figma operations JSON:', response.text.slice(0, 200));
    throw new Error('Invalid JSON in AI response.');
  }
  const operations: FigmaOperation[] = Array.isArray(parsed.operations) ? parsed.operations : [];
  return { operations, inputTokens, outputTokens };
};

/**
 * Lightweight refinement of suggestions based on selected tags.
 * Uses text-only model (no image) for efficiency.
 */
export interface RefineSuggestionsParams {
  imageDescription?: string;
  selectedTags: {
    categories: string[];
    location: string[];
    angle: string[];
    lighting: string[];
    effects: string[];
    material: string[];
  };
  changedCategory: string;
  availableTags?: {
    categories: string[];
    locations: string[];
    angles: string[];
    lighting: string[];
    effects: string[];
    materials: string[];
  };
}

export interface RefineSuggestionsResult {
  categories?: string[];
  locations?: string[];
  angles?: string[];
  lighting?: string[];
  effects?: string[];
  materials?: string[];
  inputTokens?: number;
  outputTokens?: number;
}

export interface RefineSuggestionsParams {
  imageDescription?: string;
  selectedTags: {
    categories: string[];
    location: string[];
    angle: string[];
    lighting: string[];
    effects: string[];
    material: string[];
  };
  changedCategory: string;
  availableTags?: {
    categories: string[];
    locations: string[];
    angles: string[];
    lighting: string[];
    effects: string[];
    materials: string[];
  };
}

export const refineSuggestions = async (
  params: RefineSuggestionsParams,
  userApiKey?: string
): Promise<RefineSuggestionsResult> => {
  return withRetry(
    async () => {
      const { imageDescription, selectedTags, changedCategory, availableTags } = params;

      // Build context from selected tags
      const selectedContext = Object.entries(selectedTags)
        .filter(([_, tags]) => tags.length > 0)
        .map(([cat, tags]) => `${cat}: ${tags.join(', ')}`)
        .join('\n');

      // Determine which categories to suggest (exclude the one that changed)
      const categoriesToSuggest = [
        'categories',
        'location',
        'angle',
        'lighting',
        'effects',
        'material',
      ].filter((cat) => cat !== changedCategory);

      const prompt = `You are a mockup photography expert. Based on the user's current tag selections, suggest complementary tags for a cohesive mockup scene.

${imageDescription ? `Image context: ${imageDescription}\n` : ''}
Current selections:
${selectedContext || 'None yet'}

${
  availableTags
    ? `Available tags to choose from:
- categories: ${availableTags.categories.slice(0, 20).join(', ')}...
- locations: ${availableTags.locations.slice(0, 15).join(', ')}...
- angles: ${availableTags.angles.join(', ')}
- lighting: ${availableTags.lighting.join(', ')}
- effects: ${availableTags.effects.slice(0, 15).join(', ')}...
- materials: ${availableTags.materials.slice(0, 15).join(', ')}...`
    : ''
}

Suggest 2-3 complementary tags for each of these categories: ${categoriesToSuggest.join(', ')}.
Consider visual harmony, common photography/mockup patterns, and practical combinations.
Return ONLY tags that work well together with the current selections.`;

      // Build response schema dynamically based on categories to suggest
      const properties: Record<string, any> = {};
      const categoryMap: Record<string, string> = {
        categories: 'categories',
        location: 'locations',
        angle: 'angles',
        lighting: 'lighting',
        effects: 'effects',
        material: 'materials',
      };

      for (const cat of categoriesToSuggest) {
        properties[categoryMap[cat] || cat] = { type: Type.ARRAY, items: { type: Type.STRING } };
      }

      const response = await getAI(userApiKey, {
        operation: 'refine-suggestions',
      }).models.generateContent({
        model: GEMINI_MODELS.TEXT, // Faster model for text-only
        contents: [{ parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties,
          },
        },
      });

      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;
      const outputTokens = usageMetadata?.candidatesTokenCount;

      const jsonString = (response.text || '').trim();
      if (!jsonString) {
        return { inputTokens, outputTokens };
      }

      try {
        const result = JSON.parse(jsonString);
        return {
          categories: result.categories,
          locations: result.locations,
          angles: result.angles,
          lighting: result.lighting,
          effects: result.effects,
          materials: result.materials,
          inputTokens,
          outputTokens,
        };
      } catch (e) {
        console.error('Failed to parse refineSuggestions JSON:', e);
        return { inputTokens, outputTokens };
      }
    },
    { model: GEMINI_MODELS.TEXT }
  );
};

export interface EmbeddingResult {
  embedding: number[];
  inputTokens?: number;
}

/**
 * Generate a multimodal embedding for a set of parts (text, image, video, pdf).
 * Uses the new gemini-embedding-2-preview model.
 */
export const getMultimodalEmbedding = async (
  parts: any[],
  userApiKey?: string,
  outputDimensionality: number = 3072
): Promise<EmbeddingResult> => {
  return withRetry(
    async () => {
      const ai = getAI(userApiKey, { operation: 'multimodal-embedding' });

      // The new @google/genai SDK uses a slightly different structure for embeddings
      const response = await ai.models.embedContent({
        model: 'models/gemini-embedding-2-preview',
        contents: [
          {
            parts: parts,
          },
        ],
        config: {
          outputDimensionality,
        },
      });

      const embedding = response.embeddings?.[0]?.values;

      if (!embedding) {
        throw new Error('Failed to generate embedding');
      }

      // Extract usage metadata
      const usageMetadata = (response as any).usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount;

      return {
        embedding: Array.from(embedding),
        inputTokens,
      };
    },
    {
      model: 'models/gemini-embedding-2-preview',
    }
  );
};

/**
 * Generic chat with context helper.
 * Can be used by any route with an optional system instruction and tools.
 */
export const chatWithAIContext = async (
  query: string,
  context: string,
  history: any[] = [],
  options: { apiKey?: string; model?: string; systemInstruction?: string; tools?: any } = {}
): Promise<any> => {
  const {
    apiKey,
    model: requestedModel,
    systemInstruction: requestedSystemInstruction,
    tools,
  } = options;
  return withRetry(
    async () => {
      const ai = getAI(apiKey, { operation: 'chat-with-ai-context' });

      // Use the provided niche instruction or fallback to the generic intelligent one.
      //
      // `context` is ALWAYS appended, never traded away for the caller's
      // systemInstruction. Choosing between the two (the old `A || B` shape,
      // 12d320a5, 2026-04) made every caller that passed both silently prompt
      // the model with no context at all: the brand health check returned
      // confident findings about a brand it had never seen from 6e45ad83
      // (2026-04-29) until 2026-08-05, at a telltale ~348 input tokens.
      // knowledgeService.expertChat threw away every RAG retrieval over the same
      // window, and the plugin pre-pass threw away the conversation history.
      const baseInstruction = requestedSystemInstruction || GENERIC_SYSTEM_PROMPT;
      const systemInstruction = context?.trim()
        ? `${baseInstruction}\n\nUTILIZE O CONTEXTO ABAIXO:\n${context}`
        : baseInstruction;

      const sanitizedQuery = stripHtml(query.substring(0, 4000));

      const config: any = {
        systemInstruction,
      };

      // Add tools config if provided
      if (tools) {
        config.tools = tools;
        config.toolConfig = {
          functionCallingConfig: {
            mode: 'AUTO',
          },
        };
      }

      const response = await ai.models.generateContent({
        model: requestedModel || GEMINI_MODELS.TEXT,
        contents: [...history, { parts: [{ text: sanitizedQuery }] }],
        config,
      });

      // Check for function calls in the response
      const toolCalls: any[] = [];
      let responseText = response.text;

      const candidate = (response as any).candidates?.[0];
      if (candidate?.content?.parts) {
        for (const part of candidate.content.parts) {
          if (part.functionCall) {
            toolCalls.push({
              name: part.functionCall.name,
              args: part.functionCall.args,
            });
          }
        }
      }

      return {
        text: responseText,
        toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
        inputTokens: (response as any).usageMetadata?.promptTokenCount,
        outputTokens: (response as any).usageMetadata?.candidatesTokenCount,
      };
    },
    {
      model: GEMINI_MODELS.TEXT,
    }
  );
};

// ─── Moodboard Studio ───────────────────────────────────────────────────────

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AnimationSuggestion {
  id: string;
  preset: string;
  prompt: string;
}

export const detectGridItems = async (base64Image: string): Promise<BoundingBox[]> => {
  const geminiAI = getAI(undefined, { operation: 'detect-grid-items' });

  const response = await withRetry(
    async () => {
      return geminiAI.models.generateContent({
        model: 'gemini-2.0-flash-lite',
        contents: [
          {
            parts: [
              {
                text: `Identify all individual images within this grid or moodboard.
Return a JSON array of objects, each containing 'x', 'y', 'width', and 'height' as percentages (0-100) relative to the total image dimensions.
Be extremely precise with the coordinates to avoid including borders or adjacent images.
Only return the JSON array.`,
              },
              {
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: stripDataUriPrefix(base64Image),
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                x: { type: Type.NUMBER },
                y: { type: Type.NUMBER },
                width: { type: Type.NUMBER },
                height: { type: Type.NUMBER },
              },
              required: ['x', 'y', 'width', 'height'],
            },
          },
        },
      });
    },
    { model: 'gemini-2.0-flash-lite' }
  );

  try {
    return JSON.parse(response.text || '[]');
  } catch {
    return [];
  }
};

export const upscaleImageMoodboard = async (
  base64Image: string,
  size: '1K' | '2K' | '4K' = '4K'
): Promise<string> => {
  const geminiAI = getAI(undefined, { operation: 'upscale-moodboard' });

  const response = await withRetry(
    async () => {
      return geminiAI.models.generateContent({
        model: 'gemini-2.0-flash-preview-image-generation',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: stripDataUriPrefix(base64Image),
              },
            },
            {
              text: `Upscale this image to ${size} resolution. Enhance clarity, details, and sharpness while preserving the original content perfectly. Output only the upscaled image.`,
            },
          ],
        },
        config: {
          responseModalities: [Modality.IMAGE, Modality.TEXT],
        },
      } as any);
    },
    { model: 'gemini-2.0-flash-preview-image-generation' }
  );

  for (const part of (response as any).candidates?.[0]?.content?.parts || []) {
    if (part.inlineData) {
      return `data:image/png;base64,${part.inlineData.data}`;
    }
  }

  throw new Error('No image returned from upscale');
};

export const suggestAnimationPresets = async (
  images: { id: string; base64: string }[]
): Promise<AnimationSuggestion[]> => {
  const geminiAI = getAI(undefined, { operation: 'suggest-animation-presets' });

  const response = await withRetry(
    async () => {
      return geminiAI.models.generateContent({
        model: 'gemini-2.0-flash-lite',
        contents: [
          {
            parts: [
              {
                text: `Analyze these images and suggest the best animation preset and a cinematic video prompt for each.
Available presets: "zoom-in", "zoom-out", "pan-lr", "pan-rl", "fade-in".
Return a JSON array of objects, each with 'id', 'preset', and 'prompt'.
The 'id' must match the provided image IDs.
The 'prompt' should be a detailed cinematic description optimized for Veo 3 video generation.
Only return the JSON array.`,
              },
              ...images.slice(0, 10).map((img) => ({
                inlineData: {
                  mimeType: 'image/jpeg',
                  data: stripDataUriPrefix(img.base64),
                },
              })),
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                preset: { type: Type.STRING },
                prompt: { type: Type.STRING },
              },
              required: ['id', 'preset', 'prompt'],
            },
          },
        },
      });
    },
    { model: 'gemini-2.0-flash-lite' }
  );

  try {
    return JSON.parse(response.text || '[]');
  } catch {
    return [];
  }
};
