import express from 'express';
import { randomUUID } from 'crypto';
import { getDb, connectToMongoDB } from '../db/mongodb.js';
import { ObjectId } from 'mongodb';
import { GEMINI_MODELS } from '../../src/constants/geminiModels.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { prisma } from '../db/prisma.js';
import { checkSubscription, SubscriptionRequest } from '../middleware/subscription.js';
import {
  generateMockup,
  RateLimitError,
  ModelResponseTextError,
} from '../../src/services/geminiService.js';
import { enrichWithCuratedReferences } from '../lib/mockup/referenceEnricher.js';
import { withResilience } from '../lib/ai-resilience.js';
import {
  generateImageWithFallback,
  summarizeAttempts,
  type ImageCandidate,
} from '../lib/ai-providers/imageRouter.js';
import { notifyProviderDown } from '../lib/providerAlerts.js';
import { generateSeedreamImage } from '../services/seedreamService.js';
import { generateOpenAIImage } from '../services/openaiImageService.js';
import { generateImagenImage } from '../services/imagenService.js';
import { generateIdeogramImage, remixIdeogramImage } from '../services/ideogramService.js';
import { generateReveImage, editReveImage, remixReveImage } from '../services/reveService.js';
import { isSeedreamModel, SEEDREAM_MODELS } from '../../src/constants/seedreamModels.js';
import { isOpenAIImageModel, OPENAI_IMAGE_MODELS } from '../../src/constants/openaiModels.js';
import { isImagenModel } from '../../src/constants/imagenModels.js';
import { resolveModelAlias } from '../../src/constants/modelAliases.js';
import { isIdeogramModel, IDEOGRAM_MODELS } from '../../src/constants/ideogramModels.js';
import { isReveModel } from '../../src/constants/reveModels.js';
import { DEFAULT_IMAGE_MODEL_ID } from '../../src/constants/imageModelRegistry.js';
import { flattenAlphaIfNeeded } from '../lib/imageFlatten.js';
import { createUsageRecord, getCreditsRequired } from '../utils/usageTracking.js';
import { getUserPlanMetadata, isGenerationUnlimited } from '../utils/unlimitedChecker.js';
import { incrementUserGenerations } from '../utils/usageTrackingUtils.js';
import {
  deductCreditsAtomically,
  refundCredits,
  refundCreditsWithRetry,
  type DeductionSource,
} from '../lib/credits.js';
import { safeFetch, getErrorMessage } from '../utils/securityValidation.js';
import {
  ensureOptionalBoolean,
  ensureString,
  isValidObjectId,
  sanitizeLogValue,
} from '../utils/validation.js';
import { rateLimit } from 'express-rate-limit';
import { buildBrandContextForImageGen } from '../lib/brandContextBuilder.js';
import { redisClient } from '../lib/redis.js';
import { CACHE_TTL, CacheKey, hashQuery } from '../lib/cache-utils.js';
import { dispatchWebhookEvent } from '../utils/webhookDispatch.js';

// API rate limiter - general authenticated endpoints
// Using express-rate-limit for CodeQL recognition
const apiRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_API_WINDOW_MS || '60000', 10),
  max: parseInt(process.env.RATE_LIMIT_MAX_API || '60', 10),
  message: { error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Mockup generation rate limiter
// Using express-rate-limit for CodeQL recognition
const mockupRateLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_MOCKUP_WINDOW_MS || '60000', 10),
  max: parseInt(process.env.RATE_LIMIT_MAX_MOCKUP || '30', 10),
  message: { error: 'Too many mockup requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
import type { UploadedImage, AspectRatio, GeminiModel, Resolution } from '../../src/types/types.js';

const router = express.Router();

// Helper function to format mockup for JSON response
function formatMockup(mockup: any) {
  return {
    ...mockup,
    _id: mockup._id.toString(),
    createdAt: mockup.createdAt?.toISOString(),
    updatedAt: mockup.updatedAt?.toISOString(),
    isLiked: mockup.isLiked === true, // Ensure isLiked is always a boolean
  };
}

// Helper function to create or update MockupExample when mockup is liked
async function createOrUpdateMockupExample(
  mockupData: {
    prompt: string;
    imageUrl: string;
    designType: string;
    tags: string[];
    brandingTags: string[];
    aspectRatio: string;
  },
  mockupId: string
) {
  try {
    // Check if example already exists for this prompt + imageUrl combination
    const existing = await prisma.mockupExample.findFirst({
      where: {
        prompt: mockupData.prompt.trim(),
        imageUrl: mockupData.imageUrl,
      },
    });

    if (existing) {
      // Update existing example with higher rating
      await prisma.mockupExample.update({
        where: { id: existing.id },
        data: {
          rating: Math.max(existing.rating, 1),
          updatedAt: new Date(),
        },
      });
      console.log(`[MockupExample] Updated existing example for mockup ${mockupId}`);
    } else {
      // Create new example
      await prisma.mockupExample.create({
        data: {
          prompt: mockupData.prompt.trim(),
          imageUrl: mockupData.imageUrl,
          designType: mockupData.designType,
          tags: mockupData.tags,
          brandingTags: mockupData.brandingTags,
          aspectRatio: mockupData.aspectRatio,
          rating: 1,
        },
      });
      console.log(`[MockupExample] Created new example for mockup ${mockupId}`);
    }
  } catch (exampleError: any) {
    // Don't fail the main operation if example creation fails
    console.error('[MockupExample] Failed to create/update example:', {
      error: exampleError?.message,
      stack: exampleError?.stack,
      mockupId,
    });
  }
}

// Helper function to upload image to R2 storage
async function uploadImageToR2(
  imageBase64: string,
  userId: string,
  mockupId: string
): Promise<string> {
  const r2Service = await import('../../src/services/r2Service.js');

  // Check if R2 is configured - it's now required
  if (!r2Service.isR2Configured()) {
    console.error('R2 storage is required but not configured:', {
      hasAccountId: !!process.env.R2_ACCOUNT_ID,
      hasAccessKeyId: !!process.env.R2_ACCESS_KEY_ID,
      hasSecretAccessKey: !!process.env.R2_SECRET_ACCESS_KEY,
      hasBucketName: !!process.env.R2_BUCKET_NAME,
      hasPublicUrl: !!process.env.R2_PUBLIC_URL,
    });
    throw new Error(
      'R2 storage is required but not configured. Please configure R2 environment variables.'
    );
  }

  // Get user info for storage limit check
  await connectToMongoDB();
  const db = getDb();
  const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
  const subscriptionTier = user?.subscriptionTier || 'free';
  const isAdmin = user?.isAdmin || false;

  console.log(`Uploading image to R2 for user ${userId}, mockupId: ${mockupId}`);
  const imageUrl = await r2Service.uploadImage(
    imageBase64,
    userId,
    mockupId,
    subscriptionTier,
    isAdmin
  );
  console.log(`Successfully uploaded image to R2 for user ${userId}: ${imageUrl}`);

  return imageUrl;
}

interface MockupData {
  userId: string;
  imageBase64?: string; // Made optional for backward compatibility
  imageUrl?: string; // New field for R2 storage URLs
  prompt: string;
  designType: string;
  tags: string[];
  brandingTags: string[];
  brandGuidelineId?: string; // FK to the brand guideline — enables per-brand output gallery
  aspectRatio: string;
  isLiked?: boolean; // User's like status for this mockup
  createdAt: Date;
  updatedAt: Date;
}

// Get all mockups publicly (no authentication required)
router.get('/public', apiRateLimiter, async (req, res, next) => {
  try {
    // Set a timeout for the entire operation (connection + query)
    const operationTimeout = 15000; // 15 seconds total
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error('Operation timeout: MongoDB connection/query took too long')),
        operationTimeout
      );
    });

    const dbOperation = async () => {
      await connectToMongoDB();
      const db = getDb();

      // Ensure index exists for createdAt to optimize sort (with timeout)
      try {
        await Promise.race([
          db.collection('mockups').createIndex({ createdAt: -1 }, { background: true }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Index creation timeout')), 5000)
          ),
        ]);
      } catch (indexError: any) {
        // Index may already exist or timeout - ignore error
        if (!indexError.message?.includes('timeout')) {
          console.warn('Index creation warning:', indexError.message);
        }
      }

      // Use find() with sort instead of aggregation for better performance with index
      // Add timeout to the query itself
      // Only return blank mockups for public page
      const queryPromise = db
        .collection('mockups')
        .find({ designType: 'blank' })
        .sort({ createdAt: -1 })
        .limit(1000) // Limit results to prevent memory issues
        .maxTimeMS(10000) // 10 second timeout for the query
        .toArray();

      const mockups = (await Promise.race([
        queryPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Query timeout')), 10000)),
      ])) as any[];

      // Convert MongoDB _id to string for JSON serialization
      const formattedMockups = mockups.map(formatMockup);

      return formattedMockups;
    };

    // Race between operation and timeout
    const mockups = (await Promise.race([dbOperation(), timeoutPromise])) as any[];

    // Success - return mockups
    return res.status(200).json(mockups);
  } catch (error: any) {
    // Always return 200 with empty array for ANY error on public endpoint
    // This allows the page to load gracefully even if MongoDB is not available
    const errorMessage = error?.message || String(error);
    const isTimeout = errorMessage?.includes('timeout') || errorMessage?.includes('timed out');

    if (isTimeout) {
      console.error('⏱️  Timeout fetching public mockups:', errorMessage);
    } else {
      console.error('❌ Error fetching public mockups:', errorMessage);
    }

    // Always return 200 (not 500) with empty array to prevent frontend errors
    return res.status(200).json([]);
  }
});

// Get all mockups for authenticated user
router.get('/', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    // Ensure MongoDB connection is established
    await connectToMongoDB();
    const db = getDb();

    if (!req.userId) {
      return res.status(401).json({ error: 'User ID not found in request' });
    }

    // Ensure indexes exist for optimized queries
    try {
      await db
        .collection('mockups')
        .createIndex({ userId: 1, createdAt: -1 }, { background: true });
      await db.collection('mockups').createIndex({ createdAt: -1 }, { background: true });
      await db
        .collection('mockups')
        .createIndex({ brandGuidelineId: 1, createdAt: -1 }, { background: true });
    } catch (indexError) {
      // Indexes may already exist, ignore error
    }

    // Optional per-brand filter → powers the brand output gallery in the cockpit.
    const brandId =
      typeof req.query.brandId === 'string' && req.query.brandId ? req.query.brandId : undefined;

    // Use find() with sort instead of aggregation for better performance with indexes
    const mockups = await db
      .collection('mockups')
      .find({
        userId: { $in: [req.userId, new ObjectId(req.userId)] },
        ...(brandId ? { brandGuidelineId: brandId } : {}),
      })
      .sort({ createdAt: -1 })
      .toArray();

    // Convert MongoDB _id to string for JSON serialization
    const formattedMockups = mockups.map(formatMockup);

    res.json(formattedMockups);
  } catch (error: any) {
    // Handle MongoDB connection errors (timeouts, connection refused, etc.)
    const errorMessage = error?.message || String(error);
    const isMongoError =
      errorMessage?.includes('Database not initialized') ||
      errorMessage?.includes('MongoDB') ||
      errorMessage?.includes('timed out') ||
      errorMessage?.includes('timeout') ||
      errorMessage?.includes('ECONNREFUSED') ||
      errorMessage?.includes('connection') ||
      error?.code === 'ECONNREFUSED';

    if (isMongoError) {
      console.error('❌ Error fetching user mockups:', errorMessage);
      // Return empty array on database errors to allow UI to load gracefully
      // Frontend already handles this gracefully
      return res.status(500).json({
        error: 'Database connection failed. Please try again later.',
        details: errorMessage.includes('timed out')
          ? 'Connection timeout - database may be temporarily unavailable'
          : errorMessage,
      });
    }
    next(error);
  }
});

// Get a single mockup by ID
router.get('/:id', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    // Validate ObjectId to prevent NoSQL injection
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid mockup ID format' });
    }

    await connectToMongoDB();
    const db = getDb();
    const mockup = await db.collection('mockups').findOne({
      _id: new ObjectId(req.params.id),
      userId: new ObjectId(req.userId),
    });

    if (!mockup) {
      return res.status(404).json({ error: 'Mockup not found' });
    }

    // Format mockup
    const formattedMockup = formatMockup(mockup);

    res.json(formattedMockup);
  } catch (error) {
    next(error);
  }
});

// Get presigned URL for direct mockup image upload
router.post('/upload-url', apiRateLimiter, authenticate, async (req: AuthRequest, res) => {
  try {
    const { contentType } = req.body;
    const { generateMockupImageUploadUrl } = await import('../../src/services/r2Service.js');

    if (!req.userId) {
      return res.status(401).json({ error: 'User not authenticated' });
    }

    const result = await generateMockupImageUploadUrl(req.userId, contentType);
    res.json(result);
  } catch (error: any) {
    console.error('Error generating upload URL for mockup:', error);
    res.status(500).json({ error: 'Failed to generate upload URL' });
  }
});

// Generate temporary image upload URL (for direct client uploads)
router.post('/upload-temp-url', apiRateLimiter, authenticate, async (req: AuthRequest, res) => {
  try {
    const { contentType } = req.body;
    const r2Service = await import('../../src/services/r2Service.js');

    if (!req.userId) {
      return res.status(401).json({ error: 'User not authenticated' });
    }

    if (!r2Service.isR2Configured()) {
      return res.status(503).json({ error: 'R2 storage not configured' });
    }

    const result = await r2Service.generateTemporaryImageUploadUrl(req.userId, contentType);
    res.json(result);
  } catch (error: any) {
    console.error('Error generating temporary upload URL:', error);
    res.status(500).json({ error: 'Failed to generate upload URL', details: error.message });
  }
});

// Generate mockup image (NEW: validates and deducts credits BEFORE generation)
// CRITICAL: This endpoint validates and deducts credits atomically before calling Gemini API
router.post(
  '/generate',
  mockupRateLimiter,
  authenticate,
  checkSubscription,
  async (req: SubscriptionRequest, res, next) => {
    const logPrefix = '[CREDIT]';
    let creditsDeducted = false;
    let creditsToDeduct = 0;
    let lockKey: string | null = null;
    let requestId: string = 'no-request-id';
    let deductionSource: { fromEarned: number; fromMonthly: number } | undefined = undefined;
    // Credits the cost-cap already refunded after a cheaper fallback — subtracted
    // from the catch-block refund so a post-success error can't double-refund.
    let creditsRefundedByCap = 0;

    try {
      await connectToMongoDB();

      // Get or generate request ID for tracking
      requestId =
        (req.headers['x-request-id'] as string) ||
        `req-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const {
        promptText,
        baseImage,
        model: requestedModel = GEMINI_MODELS.IMAGE_FLASH,
        resolution,
        aspectRatio,
        referenceImages,
        feature, // Optional: 'mockupmachine' | 'canvas'
        provider: rawProvider = 'gemini', // 'gemini' | 'seedream' | 'openai'
        width, // Optional: custom width in pixels (for Figma plugin)
        height, // Optional: custom height in pixels (for Figma plugin)
        brandGuidelineId, // Optional: brand guideline ID for context injection
        seed: rawSeed, // Optional: seed for deterministic generation
        strategy: rawStrategy, // Optional: 'cost' | 'quality' — fallback ordering when the chosen model is unavailable
      } = req.body;

      // Modelo aposentado (Imagen 4, previews, 2.5 Flash Image) vira o substituto antes de rotear e cobrar.
      const model =
        typeof requestedModel === 'string' ? resolveModelAlias(requestedModel) : requestedModel;

      // Fallback strategy governs ONLY the order other providers are tried in if
      // the requested model fails; the requested model is always attempted first.
      const fallbackStrategy: 'cost' | 'quality' = rawStrategy === 'cost' ? 'cost' : 'quality';

      // Auto-infer provider from model when caller omits it
      let provider = rawProvider;
      if (provider === 'gemini' && isImagenModel(model)) {
        provider = 'imagen';
      } else if (provider === 'gemini' && isOpenAIImageModel(model)) {
        provider = 'openai';
      } else if (provider === 'gemini' && isSeedreamModel(model)) {
        provider = 'seedream';
      } else if (provider === 'gemini' && isIdeogramModel(model)) {
        provider = 'ideogram';
      } else if (provider === 'gemini' && isReveModel(model)) {
        provider = 'reve';
      }

      // Validate model ID
      if (!model || typeof model !== 'string' || model.length > 100) {
        return res.status(400).json({ error: 'Invalid model ID' });
      }

      // Validate seed: must be a non-negative integer within Int32 range
      const validSeed =
        typeof rawSeed === 'number' &&
        Number.isInteger(rawSeed) &&
        rawSeed >= 0 &&
        rawSeed <= 2_147_483_647
          ? rawSeed
          : undefined;

      // Flatten RGBA reference images to a white bg — providers (gpt-image, gemini,
      // seedream) reject/degrade transparency. Applied here at the generation choke
      // point so the original logo keeps its alpha everywhere else.
      const flattenForProvider = async (base64: string, mimeType: string) => {
        try {
          const out = await flattenAlphaIfNeeded(Buffer.from(base64, 'base64'), mimeType);
          return { base64: out.buffer.toString('base64'), mimeType: out.mimeType };
        } catch (error: unknown) {
          console.warn(`${logPrefix} [IMAGE PROCESSING] Alpha flatten skipped:`, error);
          return { base64, mimeType };
        }
      };

      // Helper to download image from URL if base64 is not provided
      const processImageInput = async (img: any) => {
        if (!img) return null;
        // Handle plain string inputs (URL or base64) from MCP tools
        if (typeof img === 'string') {
          if (img.startsWith('data:') || (!img.startsWith('http') && img.length > 200)) {
            const base64Data = img.startsWith('data:') ? img.split(',')[1] || img : img;
            return flattenForProvider(base64Data, 'image/png');
          }
          img = { url: img };
        }
        if (img.base64) return flattenForProvider(img.base64, img.mimeType || 'image/png');
        if (img.url) {
          try {
            console.log(
              `${logPrefix} [IMAGE PROCESSING] Downloading image from URL:`,
              img.url.substring(0, 100)
            );
            const response = await safeFetch(img.url);
            if (!response.ok) throw new Error(`Failed to fetch image: ${response.statusText}`);
            const arrayBuffer = await response.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            return flattenForProvider(
              buffer.toString('base64'),
              img.mimeType || response.headers.get('content-type') || 'image/png'
            );
          } catch (error: unknown) {
            console.error(`${logPrefix} [IMAGE PROCESSING] Error downloading image:`, error);
            throw new Error(`Failed to process image URL: ${getErrorMessage(error)}`);
          }
        }
        return null;
      };

      // Process base image and reference images to ensure we have base64 for Gemini
      console.log(`${logPrefix} [IMAGE PROCESSING] Processing image inputs`, {
        hasBaseImage: !!baseImage,
        hasBaseImageUrl: !!baseImage?.url,
        referenceImagesCount: referenceImages?.length || 0,
      });

      const processedBaseImage = await processImageInput(baseImage);
      const processedReferenceImages = referenceImages
        ? await Promise.all(referenceImages.map((img: any) => processImageInput(img)))
        : undefined;

      // Replace original images with processed ones (now containing base64)
      const finalBaseImage = processedBaseImage;
      let finalReferenceImages = processedReferenceImages?.filter((img) => img !== null);

      // Build final prompt with optional brand context injection
      let finalPromptText = promptText;
      if (brandGuidelineId) {
        try {
          const brandGuideline = await prisma.brandGuideline.findUnique({
            where: { id: brandGuidelineId },
          });
          if (brandGuideline) {
            // Reconstruct BrandGuideline object from Prisma model fields
            const guidelineData = {
              id: brandGuideline.id,
              identity: brandGuideline.identity as any,
              logos: brandGuideline.logos as any,
              colors: brandGuideline.colors as any,
              typography: brandGuideline.typography as any,
              tags: brandGuideline.tags as any,
              media: brandGuideline.media as any,
              tokens: brandGuideline.tokens as any,
              guidelines: brandGuideline.guidelines as any,
            };
            const brandContext = buildBrandContextForImageGen(guidelineData);
            // Prepend brand context to prompt
            finalPromptText = `${brandContext}\n\n--- USER PROMPT ---\n${promptText}`;

            // Inject brand logos as reference images (prepended, so logo comes first)
            const logos: Array<{
              url: string;
              variant: string;
              label?: string;
              thumbnailUrl?: string;
            }> = guidelineData.logos || [];
            if (logos.length > 0) {
              // Priority: primary > icon > light > dark > first available
              const priority = ['primary', 'icon', 'light', 'dark'];
              const sorted = [...logos].sort((a, b) => {
                const ai = priority.indexOf(a.variant);
                const bi = priority.indexOf(b.variant);
                return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
              });
              const logoReferenceImages: Array<{ base64: string; mimeType: string }> = [];
              const isSvgUrl = (u?: string) => !!u && (/\.svg(\?|$)/i.test(u) || /svg/i.test(u));
              for (const logo of sorted.slice(0, 2)) {
                // Brand logos are very commonly SVG, which image models can't ingest
                // as a reference — so the model hallucinates the wordmark instead of
                // using the real mark. Uploaded logos persist a rasterized PNG
                // `thumbnailUrl`; prefer a raster source (the url when it's not SVG,
                // else the PNG thumbnail) so the REAL logo reaches the model.
                const src = !isSvgUrl(logo.url) ? logo.url : logo.thumbnailUrl;
                if (!src) continue;
                try {
                  const processed = (await processImageInput({ url: src })) as any;
                  if (processed && processed.mimeType !== 'image/svg+xml') {
                    logoReferenceImages.push(processed);
                  }
                } catch {
                  // non-critical
                }
              }
              if (logoReferenceImages.length > 0) {
                finalReferenceImages = [...logoReferenceImages, ...(finalReferenceImages || [])];
                console.log(
                  `${logPrefix} [BRAND] Injected ${logoReferenceImages.length} brand logo(s) as reference images`
                );
              }
            }

            // Style references: semantically retrieve the brand's OWN assets most
            // relevant to THIS brief (Pinecone), bounded to a few — smarter and
            // cheaper than dumping arbitrary media. Falls back to the first images
            // when there's no vector index / no match. The agent only sends
            // {brandGuidelineId, prompt}; this retrieval happens server-side.
            const MAX_STYLE_REFS = 3;
            const isSvgUrl = (u: string) => /\.svg(\?|$)/i.test(u) || /svg/i.test(u);
            let styleMediaUrls: string[] = [];
            try {
              const { searchAssets } = await import('../lib/brand/assetVectors.js');
              const hits = await searchAssets(
                brandGuidelineId,
                promptText || '',
                MAX_STYLE_REFS * 2
              );
              styleMediaUrls = hits
                .filter((h) => h.assetKind === 'media' && h.imageUrl && !isSvgUrl(h.imageUrl))
                .map((h) => h.imageUrl as string)
                .slice(0, MAX_STYLE_REFS);
            } catch {
              /* vector search unavailable — fall back below */
            }
            if (styleMediaUrls.length === 0) {
              styleMediaUrls = ((guidelineData.media as any[]) || [])
                .filter((m) => m?.type === 'image' && m.url && !isSvgUrl(m.url))
                .slice(0, 2)
                .map((m) => m.url as string);
            }
            if (styleMediaUrls.length > 0) {
              const mediaReferenceImages: Array<{ base64: string; mimeType: string }> = [];
              for (const url of styleMediaUrls) {
                try {
                  const processed = (await processImageInput({ url })) as any;
                  if (processed && processed.mimeType !== 'image/svg+xml') {
                    mediaReferenceImages.push(processed);
                  }
                } catch {
                  // non-critical
                }
              }
              if (mediaReferenceImages.length > 0) {
                finalReferenceImages = [...(finalReferenceImages || []), ...mediaReferenceImages];
                console.log(
                  `${logPrefix} [BRAND] Injected ${mediaReferenceImages.length} retrieved style reference(s)`
                );
              }
            }

            console.log(`${logPrefix} [BRAND] Injected brand context from guideline:`, {
              guidelineId: brandGuidelineId,
              brandName: (guidelineData.identity as any)?.name || 'Unknown',
              contextLength: brandContext.length,
              logoCount: (guidelineData.logos as any[])?.length || 0,
            });
          } else {
            console.warn(`${logPrefix} [BRAND] Brand guideline not found:`, brandGuidelineId);
          }
        } catch (brandError: any) {
          // Non-critical - continue without brand context
          console.error(`${logPrefix} [BRAND] Error fetching brand guideline:`, brandError.message);
        }
      }

      // Enrich prompt with curated references (skip if already injected by generateSmartPrompt)
      if (!finalPromptText.includes('CURATED REFERENCES')) {
        const enriched = await enrichWithCuratedReferences(finalPromptText);
        finalPromptText = enriched.prompt;
        if (enriched.refsInjected > 0) {
          console.log(`${logPrefix} [RAG] Injected ${enriched.refsInjected} curated references`);
        }
      }

      // Early cache check — before lock acquisition and credit deduction
      // Key includes input image fingerprint so same prompt + different image = different result
      const inputImageFingerprint = finalBaseImage
        ? hashQuery(
            finalBaseImage.base64
              ? `${finalBaseImage.base64.slice(0, 500)}:${finalBaseImage.base64.length}`
              : '',
            finalBaseImage.mimeType || ''
          )
        : 'no-image';

      const mockupCacheKey = CacheKey.mockupGen(
        req.userId!,
        hashQuery(
          finalPromptText,
          model + (resolution || '') + (aspectRatio || '') + inputImageFingerprint
        )
      );

      if (!req.body.skipCache) {
        const earlyCached = await redisClient.get(mockupCacheKey).catch(() => null);
        if (earlyCached) {
          console.log(
            `[Cache] HIT — early return, no credits deducted: ${mockupCacheKey.slice(0, 30)}`
          );
          return res.json({ ...JSON.parse(earlyCached), fromCache: true });
        }
      }

      // CRITICAL: Check for duplicate recent requests to prevent multiple credit deductions
      // Use a distributed lock mechanism to prevent concurrent requests from deducting credits
      const db = getDb();

      // Ensure TTL index exists on credit_locks collection for automatic cleanup
      try {
        await db.collection('credit_locks').createIndex(
          { expiresAt: 1 },
          {
            expireAfterSeconds: 0, // Delete documents when expiresAt time is reached
            background: true,
            name: 'expiresAt_ttl_index',
          }
        );
      } catch (indexError: any) {
        // Index may already exist, ignore error (MongoDB error code 85 = IndexOptionsConflict)
        if (indexError.code !== 85 && !indexError.message?.includes('already exists')) {
          console.warn(
            `${logPrefix} [LOCK] Warning: Could not create TTL index on credit_locks:`,
            indexError.message
          );
        }
      }

      // Create a lock key to prevent duplicate credit deductions
      // Use uniqueId from request body (slot index for batch requests) to differentiate parallel batch requests
      // DO NOT use requestId - it changes per call and would defeat the purpose of the lock
      const promptHash = promptText
        ? promptText.substring(0, 50).replace(/[^a-zA-Z0-9]/g, '')
        : 'no-prompt';
      // Use uniqueId if provided (for batch requests), otherwise use 'single' for single-image requests
      const batchId = req.body.uniqueId !== undefined ? String(req.body.uniqueId) : 'single';
      lockKey = `credit-deduction-${req.userId}-${model}-${
        resolution || 'default'
      }-${promptHash}-${batchId}`;
      const lockExpiry = new Date(Date.now() + 30000); // 30 seconds lock

      console.log(`${logPrefix} [LOCK] Checking for existing locks`, {
        userId: req.userId,
        requestId,
        lockKey,
        timestamp: new Date().toISOString(),
      });

      // Clean up expired locks first (prevent accumulation of stale locks)
      // Note: TTL index will also auto-cleanup, but manual cleanup ensures immediate removal
      const cleanupResult = await db.collection('credit_locks').deleteMany({
        expiresAt: { $lt: new Date() },
      });
      if (cleanupResult.deletedCount > 0) {
        console.log(
          `${logPrefix} [LOCK] Cleaned up ${cleanupResult.deletedCount} expired lock(s)`,
          {
            timestamp: new Date().toISOString(),
          }
        );
      }

      // Check for existing lock with the same lock key (prevent duplicate processing of same request)
      // Since lock key includes request ID, parallel batch requests with different requestIds
      // will have different lock keys and won't conflict. Only exact same requestId will be blocked.
      const existingLock = await db.collection('credit_locks').findOne({
        lockKey,
        expiresAt: { $gt: new Date() },
      });

      if (existingLock) {
        console.warn(
          `${logPrefix} [DUPLICATE DETECTION] ⚠️ Active lock found, REJECTING duplicate request`,
          {
            userId: req.userId,
            requestId,
            existingLockRequestId: existingLock.requestId,
            existingLockCreatedAt: existingLock.createdAt,
            lockKey,
            expiresAt: existingLock.expiresAt,
            timeSinceLockCreated: Date.now() - new Date(existingLock.createdAt).getTime(),
            timestamp: new Date().toISOString(),
          }
        );

        // Return error to prevent duplicate credit deduction
        return res.status(409).json({
          error: 'Duplicate request detected',
          message:
            'A similar request is already being processed. Please wait a moment before trying again.',
          requestId,
        });
      }

      // Acquire lock before deducting credits
      const lockInsertResult = await db.collection('credit_locks').insertOne({
        lockKey,
        requestId,
        userId: req.userId!,
        model,
        resolution: resolution || null,
        createdAt: new Date(),
        expiresAt: lockExpiry,
      });

      console.log(`${logPrefix} [LOCK] ✅ Acquired lock for credit deduction`, {
        userId: req.userId,
        requestId,
        lockKey,
        lockId: lockInsertResult.insertedId,
        expiresAt: lockExpiry,
        timestamp: new Date().toISOString(),
      });

      // Validate prompt text
      if (!promptText || promptText.trim().length === 0) {
        // Release lock before returning
        if (lockKey) {
          await db.collection('credit_locks').deleteOne({ lockKey, requestId });
        }
        return res.status(400).json({ error: 'Prompt text is required' });
      }

      // Ensure imagesCount is always 1 for this endpoint (we only generate one image per request)
      // This prevents accidental multiple credit deductions
      const actualImagesCount = 1;

      // Calculate credits required
      // Always use 1 image per request to prevent multiple credit deductions
      const creditsPerImage = getCreditsRequired(model as GeminiModel, resolution);
      let baseCreditsToDeduct = actualImagesCount * creditsPerImage;

      // Check if generation is unlimited based on user's subscription plan
      const planMetadata = await getUserPlanMetadata(req.userId!);
      const isUnlimited = isGenerationUnlimited({ model, resolution, planMetadata });

      // If unlimited, set credits to 0
      creditsToDeduct = isUnlimited ? 0 : baseCreditsToDeduct;

      console.log(`${logPrefix} [Credit Calculation] Before deduction`, {
        userId: req.userId,
        requestId,
        model,
        resolution,
        imagesCount: actualImagesCount,
        creditsPerImage,
        baseCreditsToDeduct,
        isUnlimited,
        creditsToDeduct,
        planTier: planMetadata?.tier || 'none',
        timestamp: new Date().toISOString(),
      });

      // Check if user is admin before deducting credits
      const userBeforeDeduction = await db
        .collection('users')
        .findOne({ _id: new ObjectId(req.userId!) });
      const isAdmin = userBeforeDeduction?.isAdmin === true;

      let updatedUser: any;
      let actualCreditsDeducted = 0;

      // Check for user API key FIRST based on provider
      let userApiKey: string | undefined;
      let usingUserKey = false;
      let apiKeySource: 'user' | 'system' = 'system';

      try {
        if (provider === 'seedream') {
          // Check for Seedream API Key
          const user = await db.collection('users').findOne({ _id: new ObjectId(req.userId!) });
          if (user?.encryptedSeedreamApiKey) {
            const { decryptApiKey } = await import('../utils/encryption.js');
            try {
              userApiKey = decryptApiKey(user.encryptedSeedreamApiKey);
              if (userApiKey) {
                usingUserKey = true;
                apiKeySource = 'user';
                console.log(`${logPrefix} [API KEY] Using user Seedream API key`);
              }
            } catch (decryptError) {
              console.error(`${logPrefix} [API KEY] Failed to decrypt Seedream key:`, decryptError);
            }
          }
        } else if (provider === 'ideogram') {
          // Check for Ideogram API Key (user BYOK)
          const user = await db.collection('users').findOne({ _id: new ObjectId(req.userId!) });
          if (user?.encryptedIdeogramApiKey) {
            const { decryptApiKey } = await import('../utils/encryption.js');
            try {
              userApiKey = decryptApiKey(user.encryptedIdeogramApiKey);
              if (userApiKey) {
                usingUserKey = true;
                apiKeySource = 'user';
                console.log(`${logPrefix} [API KEY] Using user Ideogram API key`);
              }
            } catch (decryptError) {
              console.error(`${logPrefix} [API KEY] Failed to decrypt Ideogram key:`, decryptError);
            }
          }
        } else if (provider === 'reve') {
          // Check for REVE API Key (user BYOK)
          const user = await db.collection('users').findOne({ _id: new ObjectId(req.userId!) });
          if (user?.encryptedReveApiKey) {
            const { decryptApiKey } = await import('../utils/encryption.js');
            try {
              userApiKey = decryptApiKey(user.encryptedReveApiKey);
              if (userApiKey) {
                usingUserKey = true;
                apiKeySource = 'user';
                console.log(`${logPrefix} [API KEY] Using user REVE API key`);
              }
            } catch (decryptError) {
              console.error(`${logPrefix} [API KEY] Failed to decrypt REVE key:`, decryptError);
            }
          }
        } else if (provider === 'openai' || isOpenAIImageModel(model)) {
          // Check for OpenAI API Key (user BYOK) via helper — never access raw key field directly
          const { getOpenAiApiKey } = await import('../utils/openAiApiKey.js');
          userApiKey = await getOpenAiApiKey(req.userId!, { skipFallback: true });
          if (userApiKey) {
            usingUserKey = true;
            apiKeySource = 'user';
          }
        } else {
          // Check for Gemini API Key (Default)
          const { getGeminiApiKey } = await import('../utils/geminiApiKey.js');
          // Try to get ONLY user key first (skip fallback)
          userApiKey = await getGeminiApiKey(req.userId!, { skipFallback: true });

          if (userApiKey) {
            usingUserKey = true;
            apiKeySource = 'user';
            console.log(`${logPrefix} [API KEY] Using user Gemini API key`);
          }
        }
      } catch (apiKeyError: any) {
        console.warn(`${logPrefix} [API KEY] Error checking for user API key:`, apiKeyError);
      }

      // Seedream is BYOK-only: fail fast with an actionable error BEFORE deducting
      // credits when neither a user key nor the system BYTEPLUS_API_KEY is available,
      // otherwise the agent burns credits on a generation that can only fail deep
      // inside seedreamService.
      if (provider === 'seedream' && !usingUserKey && !process.env.BYTEPLUS_API_KEY) {
        if (lockKey) {
          await db.collection('credit_locks').deleteOne({ lockKey, requestId });
        }
        return res.status(400).json({
          error: 'byok_required',
          message:
            'Seedream requires your own BytePlus API key. Configure it in Settings → BYOK (or check status via the settings-byok-status tool).',
          alternatives: [DEFAULT_IMAGE_MODEL_ID],
        });
      }

      if (isAdmin) {
        // Admin users - skip credit deduction
        console.log(`${logPrefix} [CREDIT DEDUCTION] Admin user - skipping credit deduction`, {
          userId: req.userId,
          requestId,
          lockKey,
          creditsToDeduct,
          timestamp: new Date().toISOString(),
        });
        updatedUser = userBeforeDeduction;
        creditsDeducted = false; // Mark as not deducted since admin skipped it
        actualCreditsDeducted = 0;
        deductionSource = { fromEarned: 0, fromMonthly: 0 };
      } else if (usingUserKey) {
        // User API key - skip credit deduction
        console.log(
          `${logPrefix} [CREDIT DEDUCTION] User API key present - skipping credit deduction`,
          {
            userId: req.userId,
            requestId,
            lockKey,
            creditsToDeduct,
            timestamp: new Date().toISOString(),
          }
        );
        updatedUser = userBeforeDeduction;
        creditsDeducted = false;
        actualCreditsDeducted = 0;
        deductionSource = { fromEarned: 0, fromMonthly: 0 };
      } else if (creditsToDeduct === 0) {
        // Unlimited plan - skip credit deduction
        console.log(
          `${logPrefix} [CREDIT DEDUCTION] ∞ Unlimited generation - skipping credit deduction`,
          {
            userId: req.userId,
            requestId,
            lockKey,
            model,
            resolution,
            planTier: planMetadata?.tier || 'none',
            timestamp: new Date().toISOString(),
          }
        );
        updatedUser = userBeforeDeduction;
        creditsDeducted = false;
        actualCreditsDeducted = 0;
        deductionSource = { fromEarned: 0, fromMonthly: 0 };
      } else {
        // CRITICAL: Deduct credits BEFORE generation (atomic operation)
        // This function uses atomic MongoDB operations to prevent duplicate deductions
        console.log(`${logPrefix} [CREDIT DEDUCTION] About to deduct credits (lock is held)`, {
          userId: req.userId,
          requestId,
          lockKey,
          creditsToDeduct,
          timestamp: new Date().toISOString(),
        });

        const deductionResult = await deductCreditsAtomically(
          req.userId!,
          creditsToDeduct,
          requestId
        );
        updatedUser = deductionResult.updatedUser;
        deductionSource = deductionResult.deductionSource;
        creditsDeducted = true;
        actualCreditsDeducted = creditsToDeduct;

        if (!isAdmin) {
          console.log(`${logPrefix} [CREDIT DEDUCTION] ✅ Credits deducted successfully`, {
            userId: req.userId,
            requestId,
            lockKey,
            creditsToDeduct,
            fromEarned: deductionSource.fromEarned,
            fromMonthly: deductionSource.fromMonthly,
            totalCreditsEarned: updatedUser.totalCreditsEarned,
            creditsUsed: updatedUser.creditsUsed,
            monthlyCredits: updatedUser.monthlyCredits,
            model,
            resolution,
            imagesCount: actualImagesCount,
            creditsPerImage,
            timestamp: new Date().toISOString(),
          });
        }
      }

      // Generate mockup image with automatic provider fallback.
      //
      // The requested model is always tried first; if it fails for a
      // provider-side reason (auth/billing/rate/overload/5xx — e.g. gpt-image-2
      // on an unverified OpenAI org), the router cascades through the other
      // *configured* providers (ordered by the caller's cost|quality strategy)
      // instead of surfacing a raw 500. Payload/safety errors (400/422) stop
      // immediately — switching provider can't fix the prompt. See imageRouter.ts.

      // Providers usable right now = system env key present OR user BYOK present.
      const envHas = (k: string) => {
        const v = process.env[k];
        return !!v && v !== 'undefined' && v.trim().length > 0;
      };
      const u: any = userBeforeDeduction || {};
      const usableProviders = new Set<string>();
      if (
        envHas('GEMINI_API_KEY') ||
        envHas('VITE_GEMINI_API_KEY') ||
        envHas('VITE_API_KEY') ||
        u.encryptedGeminiApiKey
      ) {
        usableProviders.add('gemini');
        usableProviders.add('imagen');
      }
      if (
        envHas('OPENAI_KEY') ||
        envHas('OPENAI_API_KEY') ||
        (provider === 'openai' && usingUserKey)
      ) {
        usableProviders.add('openai');
      }
      if (envHas('BYTEPLUS_API_KEY') || u.encryptedSeedreamApiKey) usableProviders.add('seedream');
      if (envHas('IDEOGRAM_API_KEY') || u.encryptedIdeogramApiKey) usableProviders.add('ideogram');
      if (envHas('REVE_API_KEY') || u.encryptedReveApiKey) usableProviders.add('reve');

      // Resolve the user BYOK for a candidate provider. The requested provider's
      // key was already resolved above (userApiKey); others are decrypted on
      // demand. Returns undefined → the provider service uses the system env key.
      const resolveUserKey = async (candidateProvider: string): Promise<string | undefined> => {
        if (candidateProvider === provider) return userApiKey;
        try {
          if (candidateProvider === 'openai') {
            const { getOpenAiApiKey } = await import('../utils/openAiApiKey.js');
            return await getOpenAiApiKey(req.userId!, { skipFallback: true });
          }
          const fieldByProvider: Record<string, string> = {
            seedream: 'encryptedSeedreamApiKey',
            ideogram: 'encryptedIdeogramApiKey',
            reve: 'encryptedReveApiKey',
            gemini: '',
            imagen: '',
          };
          if (candidateProvider === 'gemini' || candidateProvider === 'imagen') {
            const { getGeminiApiKey } = await import('../utils/geminiApiKey.js');
            return await getGeminiApiKey(req.userId!, { skipFallback: true });
          }
          const field = fieldByProvider[candidateProvider];
          if (field && u[field]) {
            const { decryptApiKey } = await import('../utils/encryption.js');
            return decryptApiKey(u[field]);
          }
        } catch (e: any) {
          console.warn(
            `${logPrefix} [API KEY] resolveUserKey(${candidateProvider}) failed:`,
            e?.message
          );
        }
        return undefined;
      };

      // Dispatch ONE candidate to its provider service. Mirrors the previous
      // per-provider branches, parameterized by the candidate model/provider.
      const dispatchProvider = async (
        candidate: ImageCandidate,
        apiKey: string | undefined
      ): Promise<{ base64: string; seed?: number }> => {
        const cModel = candidate.model;
        const cProvider = candidate.provider;
        const hasBaseImage = !!finalBaseImage;
        const hasRefs = !!finalReferenceImages?.length;
        console.log(`${logPrefix} [GENERATION] Attempting ${cProvider} (${cModel})`, {
          resolution,
          aspectRatio,
          hasBaseImage,
          referenceImagesCount: finalReferenceImages?.length ?? 0,
        });

        if (cProvider === 'imagen') {
          const imagenResult = await generateImagenImage({
            prompt: finalPromptText,
            model: cModel as any,
            aspectRatio: aspectRatio as any,
            apiKey,
            referenceImages: finalReferenceImages?.length
              ? finalReferenceImages.map((img: any) => ({
                  base64: img.base64,
                  mimeType: img.mimeType || 'image/png',
                }))
              : undefined,
            subjectDescription: brandGuidelineId ? 'brand logo' : undefined,
          });
          return { base64: imagenResult.base64 };
        }

        if (cProvider === 'seedream') {
          const seedreamModel = isSeedreamModel(cModel) ? cModel : SEEDREAM_MODELS.SD_4_5;
          const seedreamResult = await generateSeedreamImage({
            prompt: finalPromptText,
            baseImage: finalBaseImage as any,
            referenceImages: finalReferenceImages as any,
            model: seedreamModel as any,
            resolution: resolution as any,
            aspectRatio: aspectRatio as any,
            apiKey,
            seed: validSeed,
          });
          return { base64: seedreamResult.base64, seed: seedreamResult.seed };
        }

        if (cProvider === 'reve') {
          if (hasBaseImage && hasRefs) {
            const r = await remixReveImage({
              prompt: finalPromptText,
              referenceImages: [finalBaseImage, ...finalReferenceImages!] as any,
              aspectRatio: aspectRatio as any,
              apiKey,
            });
            return { base64: r.base64 };
          } else if (hasBaseImage) {
            const r = await editReveImage({
              editInstruction: finalPromptText,
              baseImage: finalBaseImage as any,
              aspectRatio: aspectRatio as any,
              apiKey,
            });
            return { base64: r.base64 };
          } else if (hasRefs) {
            const r = await remixReveImage({
              prompt: finalPromptText,
              referenceImages: finalReferenceImages as any,
              aspectRatio: aspectRatio as any,
              apiKey,
            });
            return { base64: r.base64 };
          }
          const r = await generateReveImage({
            prompt: finalPromptText,
            model: cModel as any,
            aspectRatio: aspectRatio as any,
            apiKey,
            seed: validSeed,
          });
          return { base64: r.base64, seed: r.seed };
        }

        if (cProvider === 'ideogram') {
          const ideogramModel = isIdeogramModel(cModel) ? cModel : IDEOGRAM_MODELS.V4;
          if (hasBaseImage) {
            const r = await remixIdeogramImage({
              prompt: finalPromptText,
              baseImage: finalBaseImage as any,
              referenceImages: finalReferenceImages as any,
              aspectRatio: aspectRatio as any,
              apiKey,
              seed: validSeed,
            });
            return { base64: r.base64, seed: r.seed };
          }
          const r = await generateIdeogramImage({
            prompt: finalPromptText,
            model: ideogramModel as any,
            resolution: resolution as any,
            aspectRatio: aspectRatio as any,
            apiKey,
            seed: validSeed,
            referenceImages: hasRefs ? (finalReferenceImages as any) : undefined,
          });
          return { base64: r.base64, seed: r.seed };
        }

        if (cProvider === 'openai') {
          const openaiModel = isOpenAIImageModel(cModel) ? cModel : OPENAI_IMAGE_MODELS.GPT_IMAGE_2;
          const r = await generateOpenAIImage({
            prompt: finalPromptText,
            baseImage: finalBaseImage as any,
            referenceImages: finalReferenceImages as any,
            model: openaiModel,
            resolution: resolution as any,
            aspectRatio: aspectRatio as any,
            apiKey,
          });
          return { base64: r.base64 }; // OpenAI has no seed
        }

        // Gemini (default). generateMockup has its own inner withRetry; the
        // router wraps this call in withResilience('gemini', …) for the breaker.
        const base64 = await generateMockup(
          finalPromptText,
          finalBaseImage as any,
          cModel as any,
          resolution as any,
          aspectRatio as any,
          finalReferenceImages as any,
          undefined,
          apiKey
        );
        return { base64 };
      };

      const routed = await generateImageWithFallback({
        requestedModel: model,
        requestedProvider: provider,
        resolution: resolution as any,
        strategy: fallbackStrategy,
        usableProviders,
        refCount: finalReferenceImages?.length ?? 0,
        hasBaseImage: !!finalBaseImage,
        log: (msg, meta) => console.log(logPrefix, msg, meta || {}),
        run: async (candidate) => {
          const key = await resolveUserKey(candidate.provider);
          try {
            return await withResilience(candidate.provider, () => dispatchProvider(candidate, key));
          } catch (byokErr: any) {
            // A broken personal key (revoked, leaked, no access) must not take the
            // provider down: retry ONCE with the server key before cascading.
            const m = String(byokErr?.message || '').toLowerCase();
            const isKeyProblem =
              /\b(401|403)\b/.test(m) ||
              /api key|api_key|leaked|permission|unauthorized|forbidden/.test(m);
            if (!key || !isKeyProblem) throw byokErr;
            console.warn(
              `${logPrefix} [API KEY] BYOK ${candidate.provider} failed — retrying with system key`,
              byokErr?.message
            );
            void notifyProviderDown(candidate.provider, `BYOK key failed: ${byokErr?.message}`, {
              userId: req.userId,
              scope: 'byok',
            });
            return withResilience(candidate.provider, () => dispatchProvider(candidate, undefined));
          }
        },
      });

      let imageBase64: string = routed.base64;
      const usedSeed: number | undefined = routed.seed;
      const effectiveModel = routed.modelUsed;
      const effectiveProvider = routed.providerUsed;
      if (routed.fellBack) {
        console.log(
          '%s [GENERATION] Fell back to %s (%s)',
          logPrefix,
          effectiveProvider,
          effectiveModel,
          {
            requested: `${provider}/${model}`,
            failedAttempts: routed.failedAttempts,
          }
        );
      }

      // Cost-cap + reconciliation: the user is charged for the model they CHOSE.
      // If the automatic fallback landed on a cheaper model, refund the
      // difference; we never silently charge MORE than the requested model.
      // (Total-failure refund is handled by the catch block below — the router
      // throws image_generation_unavailable, which flows into the existing refund.)
      if (creditsDeducted && actualCreditsDeducted > 0 && routed.fellBack && deductionSource) {
        const winnerCost = getCreditsRequired(effectiveModel as GeminiModel, resolution);
        const cappedCost = Math.min(winnerCost, actualCreditsDeducted);
        const diff = actualCreditsDeducted - cappedCost;
        if (diff > 0) {
          const refundFromMonthly = Math.min(diff, deductionSource.fromMonthly);
          const refundFromEarned = diff - refundFromMonthly;
          try {
            await refundCredits(req.userId!, diff, {
              fromEarned: refundFromEarned,
              fromMonthly: refundFromMonthly,
            });
            creditsRefundedByCap = diff;
            actualCreditsDeducted = cappedCost;
            console.log(`${logPrefix} [Credit Cost-Cap] Refunded ${diff} after cheaper fallback`, {
              requestedCost: creditsToDeduct,
              winnerCost,
              cappedCost,
              effectiveModel,
            });
          } catch (capErr: any) {
            console.warn(
              `${logPrefix} [Credit Cost-Cap] Refund failed (non-fatal):`,
              capErr?.message
            );
          }
        }
      }

      // Try to upload to R2 if configured to avoid large payloads
      let imageUrl: string | undefined;

      try {
        const r2Service = await import('../../src/services/r2Service.js');
        if (r2Service.isR2Configured()) {
          console.log(`${logPrefix} [R2] Uploading generated image to R2...`);
          // Use a new ID for the file name, or reuse requestId if unique enough
          const fileId = new ObjectId().toString();
          imageUrl = await uploadImageToR2(imageBase64, req.userId!, fileId);
          console.log(`${logPrefix} [R2] Upload success: ${imageUrl}`);
        }
      } catch (r2Error: any) {
        // Log but continue with base64 only
        console.warn(
          `${logPrefix} [R2] Optional upload failed, falling back to base64 response:`,
          r2Error.message
        );
      }

      // Generation successful - create usage record for audit/logging
      // Credits were already deducted before generation
      // Use retry mechanism to ensure usage record is created for audit trail
      const createUsageRecordWithRetry = async (maxRetries: number = 3): Promise<void> => {
        const db = getDb();
        const { createUsageRecord, calculateImageGenerationCost } =
          await import('../utils/usageTracking.js');

        const usageRecord = createUsageRecord(
          req.userId!,
          actualImagesCount, // Always 1 for this endpoint
          // O modelo que RODOU, não o pedido. Quando o roteador de fallback
          // troca de provider, gravar o pedido registra o custo do modelo
          // errado — e o fallback costuma ser mais caro, então o erro sempre
          // caiu para menos. Ver `fellBack` na resposta.
          effectiveModel || model,
          !!baseImage,
          promptText.length,
          resolution as Resolution | undefined,
          (feature || 'mockupmachine') as 'mockupmachine' | 'canvas',
          apiKeySource,
          undefined,
          undefined,
          // §3.3: onBrand/surface enrichment — MCP reuses this route internally,
          // so a caller-provided surface marker is honored (defaults to 'ui').
          brandGuidelineId,
          req.body?.surface === 'mcp' || req.body?.surface === 'copilot'
            ? req.body.surface
            : undefined
        );

        const recordToInsert = {
          ...usageRecord,
          subscriptionStatus: updatedUser.subscriptionStatus || 'free',
          hasActiveSubscription: updatedUser.subscriptionStatus === 'active',
          resolution: resolution as Resolution | undefined,
          creditsPerImage: creditsPerImage,
          creditsDeducted: actualCreditsDeducted,
          creditsDeductedBeforeGeneration: !isAdmin, // Flag to indicate credits were deducted before generation (false for admins)
          isLocalDevelopment: false, // Always false for backend-generated requests
          requestId, // Track request ID for duplicate detection
          createdAt: new Date(),
          imageUrl: imageUrl, // Track R2 URL in usage record if available
        };

        let lastError: any = null;
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
          try {
            await db.collection('usage_records').insertOne(recordToInsert);

            if (attempt > 1) {
              console.log(
                `${logPrefix} [Usage Tracking] ✅ Usage record created on attempt ${attempt}`,
                {
                  userId: req.userId,
                  requestId,
                  attempt,
                }
              );
            }

            console.log(
              '%s [Usage Tracking] Recorded mockup usage for user %s:',
              logPrefix,
              req.userId,
              {
                userId: req.userId,
                requestId,
                imagesGenerated: actualImagesCount,
                model,
                resolution,
                creditsPerImage,
                creditsDeducted: actualCreditsDeducted,
                creditsDeductedBeforeGeneration: !isAdmin,
                hasImageUrl: !!imageUrl,
                timestamp: recordToInsert.createdAt, // corrected property name
              }
            );
            return; // Success - exit retry loop
          } catch (error: any) {
            lastError = error;
            const isLastAttempt = attempt === maxRetries;

            if (isLastAttempt) {
              // Final attempt failed - log critical warning
              console.error(
                `${logPrefix} [AUDIT WARNING] [Usage Tracking] ❌ All ${maxRetries} attempts failed to create usage record:`,
                {
                  severity: 'WARNING',
                  type: 'usage_record_creation_failure',
                  error: error.message,
                  errorStack: error.stack,
                  userId: req.userId,
                  requestId,
                  model,
                  resolution,
                  imagesCount: actualImagesCount,
                  creditsDeducted: creditsToDeduct,
                  timestamp: new Date().toISOString(),
                  // Note: Credits were already deducted, but audit record is missing
                }
              );
            } else {
              // Wait before retry (exponential backoff: 0.5s, 1s, 2s)
              const delayMs = Math.pow(2, attempt - 2) * 500;
              console.warn(
                `${logPrefix} [Usage Tracking] ⚠️ Usage record creation attempt ${attempt} failed, retrying in ${delayMs}ms...`,
                {
                  userId: req.userId,
                  requestId,
                  attempt,
                  maxRetries,
                  error: error.message,
                }
              );
              await new Promise((resolve) => setTimeout(resolve, delayMs));
            }
          }
        }

        // All retries failed - this is logged above but doesn't throw to avoid breaking the response
        // The generation succeeded, credits were deducted, but audit trail is incomplete
      };

      // Track total generations for user stats (regardless of credits)
      // This runs in the background to not delay the response
      (async () => {
        try {
          await incrementUserGenerations(req.userId!, actualImagesCount, 0);
        } catch (err) {
          console.error(`${logPrefix} [Stats Tracking] Error incrementing total generations:`, err);
        }
      })();

      try {
        await createUsageRecordWithRetry(3);
      } catch (usageError: any) {
        // This should not happen as createUsageRecordWithRetry doesn't throw, but handle just in case
        console.error(
          `${logPrefix} [AUDIT WARNING] [Usage Tracking] Unexpected error in usage record creation:`,
          {
            severity: 'WARNING',
            type: 'usage_record_creation_failure',
            error: usageError.message,
            errorStack: usageError.stack,
            userId: req.userId,
            requestId,
          }
        );
      }

      // Calculate total credits remaining after deduction
      // Use updatedUser from deduction result (no need to re-fetch - it already has the latest values)
      // For admins, calculate from userBeforeDeduction since no credits were deducted
      const userForCalculation = isAdmin ? userBeforeDeduction : updatedUser;
      const monthlyCreditsRemaining = Math.max(
        0,
        (userForCalculation.monthlyCredits ?? 20) - (userForCalculation.creditsUsed ?? 0)
      );
      const totalCreditsRemaining =
        (userForCalculation.totalCreditsEarned ?? 0) +
        monthlyCreditsRemaining +
        // updatedUser is the snapshot from the pre-cap deduction; add back any
        // credits the cost-cap refunded after a cheaper fallback.
        creditsRefundedByCap;

      console.log(`${logPrefix} [Credit Calculation] Final credits after deduction`, {
        userId: req.userId,
        requestId,
        creditsDeducted: actualCreditsDeducted,
        creditsPerImage,
        actualImagesCount,
        isAdmin,
        totalCreditsEarned: userForCalculation.totalCreditsEarned,
        monthlyCredits: userForCalculation.monthlyCredits,
        creditsUsed: userForCalculation.creditsUsed,
        monthlyCreditsRemaining,
        totalCreditsRemaining,
        calculation: `${userForCalculation.totalCreditsEarned} + ${monthlyCreditsRemaining} = ${totalCreditsRemaining}`,
      });

      // Release lock after successful generation. Wrapped so a transient lock
      // delete failure can't throw into the catch block and trigger a spurious
      // refund of an already-successful (and possibly cost-capped) generation —
      // the lock carries an expiresAt and self-heals regardless.
      if (lockKey) {
        try {
          await db.collection('credit_locks').deleteOne({ lockKey, requestId });
          console.log(`${logPrefix} [LOCK] Released lock after successful generation`, {
            userId: req.userId,
            requestId,
            lockKey,
          });
        } catch (lockReleaseErr: any) {
          console.warn(
            `${logPrefix} [LOCK] Failed to release lock after success (non-fatal):`,
            lockReleaseErr?.message
          );
        }
      }

      // Dimensão REAL do que saiu, medida nos bytes.
      //
      // `resolution` é um token nosso ('1K'|'2K'|'4K') e cada provider decide o
      // que fazer com ele. Na OpenAI, 1K/2K/3K/4K caem TODOS em 1024x1536 no
      // retrato — lá o token vira `quality`, não tamanho. Sem medir, quem chama
      // pede 4K, recebe 1024x1536 e não tem como distinguir limite do provider,
      // fallback de modelo, ou bug nosso. Essa dúvida já custou horas.
      let outWidth: number | undefined = width || undefined;
      let outHeight: number | undefined = height || undefined;
      try {
        const sharp = (await import('sharp')).default;
        const meta = await sharp(Buffer.from(imageBase64, 'base64')).metadata();
        if (meta.width && meta.height) {
          outWidth = meta.width;
          outHeight = meta.height;
        }
      } catch (err: any) {
        // Medir é diagnóstico, não entrega: nunca derrubar a geração por isso.
        console.warn(`${logPrefix} [GENERATION] não consegui medir a saída: ${err?.message}`);
      }

      // Cache the result before sending
      const responseData = {
        imageBase64: imageUrl ? undefined : imageBase64,
        imageUrl,
        seed: usedSeed,
        modelUsed: effectiveModel,
        providerUsed: effectiveProvider,
        fellBack: routed.fellBack,
        failedAttempts: summarizeAttempts(routed.failedAttempts),
        creditsDeducted: actualCreditsDeducted,
        creditsRemaining: totalCreditsRemaining,
        isAdmin,
        width: outWidth,
        height: outHeight,
        requestId,
        generationId: randomUUID(),
      };

      await redisClient
        .setex(mockupCacheKey, CACHE_TTL.MOCKUP_GEN, JSON.stringify(responseData))
        .catch((err: any) => {
          console.warn(`[Cache] SET mockup failed (graceful): ${err.message}`);
        });
      console.log(`[Cache] SET mockup:${mockupCacheKey.slice(0, 20)} (7d)`);

      // Return generated image
      res.json(responseData);
    } catch (error: any) {
      // Always release lock on error if it was acquired
      if (lockKey) {
        try {
          const db = getDb();
          await db.collection('credit_locks').deleteOne({ lockKey, requestId });
          console.log(`${logPrefix} [LOCK] Released lock after error`, {
            userId: req.userId,
            requestId,
            lockKey,
          });
        } catch (lockError: any) {
          console.error(`${logPrefix} [LOCK] Failed to release lock on error:`, lockError);
        }
      }

      console.error(`${logPrefix} [Error generating mockup]:`, {
        error: error.message,
        stack: error.stack,
        userId: req.userId,
        requestId,
        model: req.body.model,
        resolution: req.body.resolution,
      });

      // CRITICAL: Refund credits if generation failed and credits were deducted
      if (creditsDeducted && creditsToDeduct > 0) {
        try {
          // Use retry mechanism for refund to handle transient failures
          await refundCreditsWithRetry(req.userId!, creditsToDeduct, deductionSource, 3);
          console.log(
            `${logPrefix} [Credit Refund] ✅ Successfully refunded ${creditsToDeduct} credit(s) after failed mockup generation`,
            {
              userId: req.userId,
              requestId,
              model: req.body.model,
              resolution: req.body.resolution,
              error: error.message,
              timestamp: new Date().toISOString(),
            }
          );
        } catch (refundError: any) {
          // CRITICAL ALERT: All refund attempts failed - this is a critical audit issue
          // Log with high severity for monitoring/alerting systems
          console.error(
            `${logPrefix} [CRITICAL AUDIT] [Credit Refund] ❌ All refund attempts failed after generation failure:`,
            {
              severity: 'CRITICAL',
              type: 'credit_refund_failure',
              error: refundError.message,
              errorStack: refundError.stack,
              userId: req.userId,
              requestId,
              model: req.body.model,
              resolution: req.body.resolution,
              creditsToRefund: creditsToDeduct,
              deductionSource: deductionSource
                ? {
                    fromEarned: deductionSource.fromEarned,
                    fromMonthly: deductionSource.fromMonthly,
                  }
                : 'unknown',
              originalError: error.message,
              originalErrorStack: error.stack,
              timestamp: new Date().toISOString(),
              requiresManualIntervention: true, // Flag for monitoring systems
              actionRequired: `User ${req.userId} lost ${creditsToDeduct} credit(s) due to failed refund. Manual intervention required.`,
            }
          );

          // Sentry alert + failed_refunds record are written by
          // refundCreditsWithRetry (server/lib/credits.ts) before it throws.
        }
      }

      // Classify error and return user-friendly response
      const msg = error.message || '';
      let statusCode = 500;
      let errorResponse: any;

      if (msg.includes('Insufficient credits')) {
        statusCode = 403;
        errorResponse = {
          error: 'insufficient_credits',
          message: 'Not enough credits for this generation.',
          hint: 'Purchase more credits or switch to a cheaper model.',
        };
      } else if (
        error instanceof RateLimitError ||
        error.name === 'RateLimitError' ||
        msg.includes('Rate limit') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED')
      ) {
        statusCode = 429;
        errorResponse = {
          error: 'rate_limit',
          message: 'Too many requests. Please wait a moment and try again.',
          hint: 'Wait ~30 seconds, or switch to a different model (the rate limit is per provider).',
          alternatives: [DEFAULT_IMAGE_MODEL_ID],
        };
      } else if (
        error.name === 'ModelResponseTextError' ||
        msg.startsWith('MODEL_RESPONSE_TEXT:')
      ) {
        const modelResponse = error.modelResponse || msg.replace('MODEL_RESPONSE_TEXT:', '') || '';
        statusCode = 422;
        errorResponse = {
          error: 'model_response_text',
          message: modelResponse,
          isModelQuestion: true,
        };
      } else if (/No .+ API key available/i.test(msg)) {
        // Env/BYOK key is missing entirely — the service threw BEFORE any provider
        // call. This is NOT a rejected/expired key (no 401 happened); surfacing it
        // as provider_auth misleads debugging. Keep the raw message so the caller
        // sees exactly which env var (e.g. IDEOGRAM_API_KEY) to configure.
        statusCode = 503;
        errorResponse = {
          error: 'provider_not_configured',
          message: msg,
          hint: 'This provider has no API key configured on the server (or via BYOK). Set the env var named in the message, or switch to a different model.',
          alternatives: [DEFAULT_IMAGE_MODEL_ID],
        };
      } else if (
        msg.includes('API key') ||
        msg.includes('apiKey') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('401') ||
        msg.includes('Unauthorized')
      ) {
        statusCode = 502;
        errorResponse = {
          error: 'provider_auth',
          message: 'The AI provider rejected the request. The API key may be invalid or expired.',
          hint: 'Try a different model provider, or check your BYOK key.',
        };
      } else if (
        msg.includes('timeout') ||
        msg.includes('DEADLINE_EXCEEDED') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('ECONNREFUSED')
      ) {
        statusCode = 504;
        errorResponse = {
          error: 'provider_timeout',
          message: 'The AI provider took too long to respond.',
          hint: 'Try again or use a faster model.',
          suggestModel: GEMINI_MODELS.IMAGE_FLASH,
        };
      } else if (
        msg.includes('quota') ||
        msg.includes('billing') ||
        msg.includes('QUOTA_EXCEEDED')
      ) {
        statusCode = 502;
        errorResponse = {
          error: 'provider_quota',
          message: 'The AI provider quota has been exceeded.',
          hint: 'Try a different model or contact support.',
        };
      } else if (msg.includes('safety') || msg.includes('blocked') || msg.includes('SAFETY')) {
        statusCode = 422;
        errorResponse = {
          error: 'content_blocked',
          message: 'The content was blocked by the AI safety filter.',
          hint:
            'gpt-image has the most aggressive safety filter — besides rephrasing the ' +
            'prompt, try switching to a different model (e.g. the suggested alternative), ' +
            'which may not block the same content.',
          alternatives: [DEFAULT_IMAGE_MODEL_ID],
        };
      } else {
        errorResponse = {
          error: 'generation_failed',
          message: msg || 'Image generation failed. Please try again.',
          hint: 'If the issue persists, try a different model.',
        };
      }

      // Every provider's real reason, not just the last one — otherwise a
      // gpt-image-2 request reports Seedream's error and nobody knows why.
      if (Array.isArray(error?.failedAttempts) && error.failedAttempts.length) {
        errorResponse.failedAttempts = summarizeAttempts(error.failedAttempts);
      }
      if (error?.code === 'image_generation_unavailable') {
        void notifyProviderDown('all-image-providers', msg, {
          failedAttempts: summarizeAttempts(error.failedAttempts || []),
        });
      }

      console.error(
        '[mockup-generate] Error classified as',
        errorResponse.error,
        '— raw:',
        msg || error
      );

      res.status(statusCode).json(errorResponse);
    }
  }
);

// Track generation usage (called before/after generation)
// NOTE: This endpoint is deprecated in favor of /generate which handles credit deduction
// Keeping for backward compatibility with existing frontend code during migration
// Note: checkSubscription is NOT used here because generation already succeeded.
// We're just recording usage, not generating, so credits check should not block this.
//
// CRITICAL: This endpoint should NOT be called if /generate was already used, as that would
// cause duplicate credit deduction. The /generate endpoint already handles credit deduction
// and usage record creation atomically.
// Track prompt generation usage
router.post(
  '/track-prompt-generation',
  apiRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      await connectToMongoDB();
      const db = getDb();
      const userId = req.userId!;

      const { inputTokens, outputTokens, feature } = req.body;

      if (typeof inputTokens !== 'number' || typeof outputTokens !== 'number') {
        return res.status(400).json({ error: 'inputTokens and outputTokens are required' });
      }

      if (!feature || !['mockupmachine', 'canvas'].includes(feature)) {
        return res.status(400).json({ error: 'feature must be "mockupmachine" or "canvas"' });
      }

      // Get user info
      const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const isAdmin = user.role === 'admin';
      const subscriptionStatus = user.subscriptionStatus || 'free';
      const hasActiveSubscription = subscriptionStatus === 'active';

      // Calculate cost
      const { calculateTextGenerationCost } = await import('../utils/usageTracking.js');
      const cost = calculateTextGenerationCost(
        inputTokens,
        outputTokens,
        GEMINI_MODELS.IMAGE_FLASH
      );

      // Create usage record
      const usageRecord = {
        userId,
        type: 'prompt-generation',
        feature: feature as 'mockupmachine' | 'canvas',
        timestamp: new Date(),
        inputTokens,
        outputTokens,
        promptLength: inputTokens * 4, // Approximate
        model: GEMINI_MODELS.IMAGE_FLASH,
        cost,
        creditsDeducted: 0, // Prompt generation doesn't deduct credits
        subscriptionStatus,
        hasActiveSubscription,
        isAdmin,
        createdAt: new Date(),
      };

      await db.collection('usage_records').insertOne(usageRecord);

      res.json({ success: true });
    } catch (error: any) {
      console.error('Error tracking prompt generation:', error);
      res.status(500).json({ error: 'Failed to track prompt generation' });
    }
  }
);

router.post('/track-usage', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;
    const {
      success,
      imagesCount = 1, // Number of images generated (default 1)
      model = GEMINI_MODELS.IMAGE_FLASH,
      hasInputImage = false,
      promptLength,
      resolution,
      feature, // Optional: 'mockupmachine' | 'canvas'
    } = req.body;

    // SECURITY: Credit bypass for local development only
    // This allows developers to test without consuming credits.
    // CRITICAL: Never set ALLOW_LOCAL_CREDIT_BYPASS=true in production!
    // It requires BOTH conditions: NODE_ENV=development AND ALLOW_LOCAL_CREDIT_BYPASS=true
    const isLocalDevelopment =
      process.env.NODE_ENV === 'development' && process.env.ALLOW_LOCAL_CREDIT_BYPASS === 'true';

    // Extra safety: ensure we're not in production even if env vars are misconfigured
    if (isLocalDevelopment && process.env.VERCEL) {
      console.error(
        '❌ SECURITY: ALLOW_LOCAL_CREDIT_BYPASS detected in Vercel environment. Ignoring.'
      );
    }

    // CRITICAL: Check for recent usage records to prevent duplicate credit deduction
    // If a usage record was created in the last 10 seconds with the same parameters,
    // it's likely a duplicate call from /generate endpoint
    if (success) {
      const recentCutoff = new Date(Date.now() - 10000); // 10 seconds ago
      const recentRecord = await db.collection('usage_records').findOne({
        userId,
        model,
        resolution: resolution || null,
        createdAt: { $gte: recentCutoff },
        creditsDeductedBeforeGeneration: { $exists: true }, // Only check records from /generate
      });

      if (recentRecord) {
        console.warn(
          '[Usage Tracking] Duplicate track-usage call detected. Recent usage record found:',
          {
            userId,
            recentRecordId: recentRecord._id,
            recentRecordCreatedAt: recentRecord.createdAt,
            timestamp: new Date().toISOString(),
          }
        );

        // Return success but don't deduct credits again
        return res.json({
          message: 'Usage already tracked by /generate endpoint',
          creditsDeducted: 0,
          duplicate: true,
        });
      }
    }

    const user = await db.collection('users').findOne({ _id: new ObjectId(userId) });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const subscriptionStatus = user.subscriptionStatus || 'free';
    const hasActiveSubscription = subscriptionStatus === 'active';
    const creditsUsed = user.creditsUsed || 0;
    const monthlyCredits = user.monthlyCredits || 20;
    const totalCreditsEarned = user.totalCreditsEarned || 0;
    const monthlyCreditsRemaining = Math.max(0, monthlyCredits - creditsUsed);

    if (success) {
      // Import usage tracking utilities
      const { createUsageRecord, calculateImageGenerationCost, getCreditsRequired } =
        await import('../utils/usageTracking.js');

      // Calculate credits required based on model and resolution
      const creditsPerImage = getCreditsRequired(
        model as typeof GEMINI_MODELS.IMAGE_FLASH | typeof GEMINI_MODELS.IMAGE_PRO,
        resolution
      );
      // In local development, don't deduct credits but still track usage
      const creditsToDeduct = isLocalDevelopment ? 0 : imagesCount * creditsPerImage;

      // Create usage record for billing
      const usageRecord = createUsageRecord(
        userId,
        imagesCount,
        model,
        hasInputImage,
        promptLength,
        resolution,
        (feature || 'mockupmachine') as 'mockupmachine' | 'canvas',
        undefined,
        undefined,
        undefined,
        // §3.3: client-side recording path also carries onBrand when the
        // generation used a brand context.
        typeof req.body?.brandGuidelineId === 'string' ? req.body.brandGuidelineId : undefined
      );

      // Store usage record in database
      // Ensure imagesGenerated is always set (from usageRecord) for consistency
      const recordToInsert = {
        ...usageRecord,
        subscriptionStatus,
        hasActiveSubscription,
        createdAt: new Date(),
        resolution,
        creditsPerImage,
        creditsDeducted: creditsToDeduct,
        isLocalDevelopment: isLocalDevelopment || false, // Flag to track local development usage
        // Ensure imagesGenerated is explicitly set (it's already in usageRecord, but make it explicit)
        imagesGenerated: usageRecord.imagesGenerated,
      };

      await db.collection('usage_records').insertOne(recordToInsert);

      console.log(`[Usage Tracking] Recorded usage for user ${userId}:`, {
        imagesGenerated: usageRecord.imagesGenerated,
        model: usageRecord.model,
        resolution,
        creditsDeducted: creditsToDeduct,
        isLocalDevelopment,
        timestamp: usageRecord.timestamp,
      });

      // CRITICAL: This endpoint is deprecated and should NOT deduct credits
      // Credits are already deducted by /generate endpoint before generation
      // This endpoint only records usage for audit/logging purposes
      // If credits need to be deducted, use /generate endpoint instead

      // Calculate total cost for this request (for reporting only)
      const cost = calculateImageGenerationCost(imagesCount, model, hasInputImage, resolution);

      // Return current user credits (not modified) for reference
      const monthlyCreditsRemaining = Math.max(0, monthlyCredits - creditsUsed);
      const totalCreditsRemaining = totalCreditsEarned + monthlyCreditsRemaining;

      res.json({
        message:
          'Usage tracked (no credits deducted - use /generate endpoint for credit deduction)',
        imagesGenerated: imagesCount,
        cost,
        creditsDeducted: 0, // No credits deducted by this endpoint
        creditsUsed: creditsUsed, // Current value, not modified
        creditsRemaining: monthlyCreditsRemaining,
        totalCreditsEarned: totalCreditsEarned, // Current value, not modified
        totalCredits: totalCreditsRemaining,
        deprecated: true, // Flag to indicate this endpoint is deprecated
      });
    } else {
      // Generation failed - credits are not deducted
      // Credits are only deducted when success: true
      res.json({
        message: 'Generation failed - credits not deducted',
        creditsDeducted: 0,
      });
    }
  } catch (error: any) {
    console.error('[Usage Tracking] Error in track-usage endpoint:', {
      error: error.message,
      stack: error.stack,
      userId: req.userId,
      body: req.body,
    });
    next(error);
  }
});

// Save a mockup
router.post('/', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    console.log('Save mockup request received:', {
      userId: req.userId,
      hasImageBase64: !!req.body.imageBase64,
      hasImageUrl: !!req.body.imageUrl,
      imageBase64Length: req.body.imageBase64?.length || 0,
      prompt: req.body.prompt?.substring(0, 50) || 'N/A',
      designType: req.body.designType,
    });

    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;

    let imageUrl: string | undefined;

    // If imageBase64 is provided, upload to R2 (R2 is now required)
    if (req.body.imageBase64) {
      try {
        // Generate mockup ID before upload for consistent naming
        const tempId = new ObjectId().toString();
        imageUrl = await uploadImageToR2(req.body.imageBase64, userId, tempId);
      } catch (uploadError: any) {
        console.error('Failed to upload to R2:', {
          message: uploadError?.message,
          name: uploadError?.name,
          code: uploadError?.code,
          stack: uploadError?.stack,
          userId,
        });
        // R2 upload failed - return error instead of falling back to base64
        return res.status(500).json({
          error: 'Failed to upload image to R2',
          details: uploadError.message || 'R2 upload failed. Please try again or contact support.',
        });
      }
    }

    // If imageUrl is already provided (e.g., from external source), use it
    if (req.body.imageUrl && !imageUrl) {
      imageUrl = req.body.imageUrl;
      console.log(`Using provided imageUrl for user ${userId}: ${imageUrl}`);
    }

    // Validate that we have an imageUrl (either from R2 upload or provided directly)
    if (!imageUrl) {
      console.error('Image URL is required but not provided:', {
        userId,
        hasImageBase64: !!req.body.imageBase64,
        hasImageUrl: !!req.body.imageUrl,
      });
      return res.status(400).json({
        error: 'Image URL is required',
        details: 'Either imageBase64 or imageUrl must be provided.',
      });
    }

    // Ensure isLiked is always a boolean
    const isLiked = typeof req.body.isLiked === 'boolean' ? req.body.isLiked : false;

    // Save mockup with only imageUrl (no base64)
    const mockupData: MockupData = {
      userId,
      imageUrl,
      prompt: req.body.prompt,
      designType: req.body.designType || 'blank',
      tags: req.body.tags || [],
      brandingTags: req.body.brandingTags || [],
      ...(req.body.brandGuidelineId ? { brandGuidelineId: String(req.body.brandGuidelineId) } : {}),
      aspectRatio: req.body.aspectRatio || '16:9',
      isLiked: isLiked, // Always boolean
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    console.log('Saving mockup to database:', {
      userId,
      imageUrl: imageUrl.substring(0, 50) + '...',
      prompt: mockupData.prompt?.substring(0, 50) || 'N/A',
      designType: mockupData.designType,
      tagsCount: mockupData.tags.length,
      brandingTagsCount: mockupData.brandingTags.length,
      isLiked: mockupData.isLiked,
    });

    const result = await db.collection('mockups').insertOne(mockupData);
    const formattedMockup = {
      ...mockupData,
      _id: result.insertedId.toString(),
      createdAt: mockupData.createdAt.toISOString(),
      updatedAt: mockupData.updatedAt.toISOString(),
    };

    console.log(`Successfully saved mockup ${result.insertedId} for user ${userId}`);

    // If mockup is liked, automatically create/update MockupExample
    if (isLiked && imageUrl) {
      await createOrUpdateMockupExample(
        {
          prompt: mockupData.prompt,
          imageUrl: imageUrl,
          designType: mockupData.designType,
          tags: mockupData.tags,
          brandingTags: mockupData.brandingTags,
          aspectRatio: mockupData.aspectRatio,
        },
        result.insertedId.toString()
      );
    }

    dispatchWebhookEvent(userId, 'generation.complete', {
      type: 'mockup',
      id: result.insertedId.toString(),
    });

    res.status(201).json(formattedMockup);
  } catch (error: any) {
    console.error('Error saving mockup:', {
      message: error?.message,
      name: error?.name,
      stack: error?.stack,
      userId: req.userId,
    });
    next(error);
  }
});

// Update a mockup
router.put('/:id', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    // Validate ObjectId to prevent NoSQL injection
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid mockup ID format' });
    }

    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;

    let imageUrl: string | undefined;

    // If imageBase64 is provided in update, upload to R2 (R2 is now required)
    if (req.body.imageBase64) {
      try {
        // Use existing mockup ID for consistent naming
        const mockupId = req.params.id;
        imageUrl = await uploadImageToR2(req.body.imageBase64, userId, mockupId);
      } catch (uploadError: any) {
        console.error('Failed to upload to R2:', uploadError);
        // R2 upload failed - return error instead of falling back to base64
        return res.status(500).json({
          error: 'Failed to upload image to R2',
          details: uploadError.message || 'R2 upload failed. Please try again or contact support.',
        });
      }
    }

    // Whitelist of allowed fields; validate types to prevent $set value injection
    const updateData: any = { updatedAt: new Date() };

    const p = req.body.prompt !== undefined ? ensureString(req.body.prompt, 50000) : null;
    if (p != null) updateData.prompt = p;
    const dt = req.body.designType !== undefined ? ensureString(req.body.designType, 100) : null;
    if (dt != null) updateData.designType = dt;
    const ar = req.body.aspectRatio !== undefined ? ensureString(req.body.aspectRatio, 20) : null;
    if (ar != null) updateData.aspectRatio = ar;
    const iu = req.body.imageUrl !== undefined ? ensureString(req.body.imageUrl, 2000) : null;
    if (iu != null) updateData.imageUrl = iu;

    if (Array.isArray(req.body.tags)) {
      updateData.tags = req.body.tags
        .filter((t: unknown) => typeof t === 'string')
        .map((t: string) => String(t).trim().substring(0, 200))
        .filter(Boolean);
    }
    if (Array.isArray(req.body.brandingTags)) {
      updateData.brandingTags = req.body.brandingTags
        .filter((t: unknown) => typeof t === 'string')
        .map((t: string) => String(t).trim().substring(0, 200))
        .filter(Boolean);
    }

    const isLikedVal = ensureOptionalBoolean(req.body.isLiked);
    if (isLikedVal !== undefined) {
      updateData.isLiked = isLikedVal;
      // Use structured logging to avoid format string vulnerability
      console.log('[Update] Updating like status for mockup:', {
        mockupId: String(req.params.id),
        isLiked: updateData.isLiked,
      });
    }

    if (imageUrl) {
      updateData.imageUrl = imageUrl;
    }

    // Log what we're updating
    // Use structured logging to avoid format string vulnerability
    console.log('[Update] Updating mockup with data:', {
      mockupId: String(req.params.id),
      userId,
      updateData,
      isLikedInUpdate: 'isLiked' in updateData,
      isLikedValue: updateData.isLiked,
    });

    const result = await db
      .collection('mockups')
      .updateOne(
        { _id: new ObjectId(req.params.id), userId: new ObjectId(req.userId) },
        { $set: updateData }
      );

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: 'Mockup not found' });
    }

    if (result.modifiedCount === 0) {
      // Use structured logging to avoid format string vulnerability
      console.warn(
        '[Update] Mockup was matched but not modified. This might indicate the data is the same:',
        {
          mockupId: String(req.params.id),
        }
      );
    }

    // Verify the update by fetching the updated mockup (only once)
    // Fixed: convert req.userId to ObjectId since mockups are stored with ObjectId by Prisma
    const updatedMockup = await db.collection('mockups').findOne({
      _id: new ObjectId(req.params.id),
      userId: new ObjectId(req.userId),
    });

    // Use structured logging to avoid format string vulnerability
    console.log('[Update] Successfully updated mockup:', {
      mockupId: String(req.params.id),
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      isLikedInUpdate: 'isLiked' in updateData,
      isLikedValue: updateData.isLiked,
      isLikedInDB: updatedMockup?.isLiked,
      isLikedType: typeof updatedMockup?.isLiked,
    });

    // If isLiked is being set to true, automatically create/update MockupExample
    if ('isLiked' in updateData && updateData.isLiked === true) {
      // Use the already fetched updatedMockup (no need to fetch again)
      if (updatedMockup && updatedMockup.imageUrl) {
        await createOrUpdateMockupExample(
          {
            prompt: updatedMockup.prompt || '',
            imageUrl: updatedMockup.imageUrl,
            designType: updatedMockup.designType || 'blank',
            tags: updatedMockup.tags || [],
            brandingTags: updatedMockup.brandingTags || [],
            aspectRatio: updatedMockup.aspectRatio || '16:9',
          },
          req.params.id
        );
      }
    }

    res.json({ message: 'Mockup updated successfully' });
  } catch (error) {
    next(error);
  }
});

// Delete a mockup
router.delete('/:id', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    // Validate ObjectId to prevent NoSQL injection
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid mockup ID format' });
    }

    await connectToMongoDB();
    const db = getDb();

    // Get mockup before deletion to check for R2 image
    const mockup = await db.collection('mockups').findOne({
      _id: new ObjectId(req.params.id),
      userId: req.userId,
    });

    if (!mockup) {
      return res.status(404).json({ error: 'Mockup not found' });
    }

    // Delete image from R2 if it exists
    if (mockup.imageUrl) {
      try {
        const r2Service = await import('../../src/services/r2Service.js');
        if (r2Service.isR2Configured()) {
          await r2Service.deleteImage(mockup.imageUrl);
        }
      } catch (deleteError: any) {
        console.error('Failed to delete image from R2:', deleteError);
        // Continue with mockup deletion even if R2 deletion fails
      }
    }

    const result = await db.collection('mockups').deleteOne({
      _id: new ObjectId(req.params.id),
      userId: req.userId,
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Mockup not found' });
    }

    res.json({ message: 'Mockup deleted successfully' });
  } catch (error) {
    next(error);
  }
});

// Get usage statistics for billing
router.get('/usage/stats', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;
    const { startDate, endDate } = req.query;

    const query: any = { userId };

    if (startDate || endDate) {
      query.timestamp = {};
      if (startDate) {
        query.timestamp.$gte = new Date(startDate as string);
      }
      if (endDate) {
        query.timestamp.$lte = new Date(endDate as string);
      }
    }

    const usageRecords = await db
      .collection('usage_records')
      .find(query)
      .sort({ timestamp: -1 })
      .toArray();

    // Calculate totals
    const totalImages = usageRecords.reduce(
      (sum, record) => sum + (record.imagesGenerated || 1),
      0
    );
    const totalCost = usageRecords.reduce((sum, record) => sum + (record.cost || 0), 0);
    const totalRequests = usageRecords.length;

    // Group by date for time series data
    const dailyUsage = usageRecords.reduce((acc: any, record: any) => {
      const date = new Date(record.timestamp).toISOString().split('T')[0];
      if (!acc[date]) {
        acc[date] = { images: 0, cost: 0, requests: 0 };
      }
      acc[date].images += record.imagesGenerated || 1;
      acc[date].cost += record.cost || 0;
      acc[date].requests += 1;
      return acc;
    }, {});

    res.json({
      totalImages,
      totalCost,
      totalRequests,
      dailyUsage,
      records: usageRecords.slice(0, 100), // Last 100 records
    });
  } catch (error) {
    next(error);
  }
});

// Get current billing period usage
router.get('/usage/current', apiRateLimiter, authenticate, async (req: AuthRequest, res, next) => {
  try {
    await connectToMongoDB();
    const db = getDb();
    const userId = req.userId!;

    // Get current month usage
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const usageRecords = await db
      .collection('usage_records')
      .find({
        userId,
        timestamp: { $gte: startOfMonth },
      })
      .toArray();

    const totalImages = usageRecords.reduce(
      (sum, record) => sum + (record.imagesGenerated || 1),
      0
    );
    const totalCost = usageRecords.reduce((sum, record) => sum + (record.cost || 0), 0);

    res.json({
      period: {
        start: startOfMonth,
        end: now,
      },
      totalImages,
      totalCost,
      requests: usageRecords.length,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /mockups/batch-generate
 * Generates multiple mockups in parallel from an array of prompts.
 * Delegates each item to the existing /generate logic via internal fetch.
 * Returns array of results in the same order as the input prompts.
 */
router.post(
  '/batch-generate',
  mockupRateLimiter,
  authenticate,
  async (req: AuthRequest, res, next) => {
    try {
      const { prompts, model, provider, aspectRatio, resolution, brandGuidelineId, baseImage } =
        req.body;

      if (!Array.isArray(prompts) || prompts.length === 0) {
        return res.status(400).json({ error: 'prompts must be a non-empty array' });
      }
      if (prompts.length > 20) {
        return res.status(400).json({ error: 'Maximum 20 prompts per batch' });
      }

      const apiBase =
        process.env.INTERNAL_API_URL || `http://localhost:${process.env.PORT || 3000}/api`;
      const authHeader = req.headers['authorization'];

      const results = await Promise.allSettled(
        prompts.map(
          (
            item: string | { promptText: string; referenceImages?: unknown[]; baseImage?: unknown },
            idx: number
          ) => {
            const isObj = typeof item === 'object' && item !== null;
            const promptText = isObj ? item.promptText : item;
            const itemReferenceImages = isObj ? item.referenceImages : undefined;
            const itemBaseImage = isObj ? item.baseImage : baseImage;
            return fetch(`${apiBase}/mockups/generate`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(authHeader ? { Authorization: authHeader } : {}),
              },
              body: JSON.stringify({
                promptText,
                model,
                provider,
                aspectRatio,
                resolution,
                brandGuidelineId,
                baseImage: itemBaseImage,
                referenceImages: itemReferenceImages,
                uniqueId: idx,
              }),
            }).then((r) => r.json());
          }
        )
      );

      res.json({
        total: prompts.length,
        results: results.map((r, idx) =>
          r.status === 'fulfilled'
            ? { index: idx, success: true, data: r.value }
            : { index: idx, success: false, error: r.reason?.message ?? 'unknown' }
        ),
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
