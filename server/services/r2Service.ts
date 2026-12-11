import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { prisma } from '../db/prisma.js';
import { stripDataUriPrefix } from '../lib/dataUri.js';
import { getErrorMessage } from '../utils/securityValidation.js';

// R2 configuration using S3-compatible API
const getR2Client = () => {
  // Trim whitespace from credentials (common issue when copying from UI)
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey) {
    const missing = [];
    if (!accountId) missing.push('R2_ACCOUNT_ID');
    if (!accessKeyId) missing.push('R2_ACCESS_KEY_ID');
    if (!secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
    throw new Error(`R2 credentials not configured. Missing: ${missing.join(', ')}`);
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
    forcePathStyle: true,
  });
};

/**
 * Helper function to check storage limit with optimizations
 */
async function checkStorageLimitIfNeeded(
  userId: string,
  fileSizeBytes: number,
  subscriptionTier?: string,
  isAdmin?: boolean,
  customLimitBytes?: number | null
): Promise<void> {
  if (isAdmin === true) return;

  // Quem chama sem o plano (content studio, campanhas, creative, vários caminhos
  // do canvas) caía no limite do plano GRÁTIS (100 MB): qualquer pessoa acima
  // disso, pagante ou admin, não conseguia salvar a imagem gerada ("Storage
  // limit exceeded"). Sem o plano em mãos, lê do usuário — mesma fonte que a
  // tela de armazenamento usa.
  if (subscriptionTier === undefined && isAdmin === undefined && customLimitBytes === undefined) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { subscriptionTier: true, isAdmin: true, storageLimitBytes: true },
    });
    if (user?.isAdmin) return;
    subscriptionTier = user?.subscriptionTier || 'free';
    isAdmin = false;
    customLimitBytes = user?.storageLimitBytes ?? null;
  }

  const storageCheck = await checkStorageLimit(
    userId,
    fileSizeBytes,
    subscriptionTier,
    isAdmin,
    customLimitBytes
  );
  if (!storageCheck.allowed) {
    throw new StorageLimitExceededError(storageCheck.used, storageCheck.limit, fileSizeBytes);
  }
}

/**
 * Upload image to R2 storage
 */
/** Extensão de arquivo por content-type. Fora daqui, trata como png. */
const EXT_BY_CONTENT_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

export async function uploadImage(
  base64Image: string,
  userId: string,
  mockupId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean,
  /**
   * Content-type real do buffer. Antes isto não existia e todo objeto era
   * gravado como `.png`/`image/png` — um webp/jpeg/svg subia rotulado errado
   * (funcionava só porque o browser fareja o conteúdo). Opcional e no fim da
   * assinatura pra não mexer nos callers existentes, que seguem em png.
   */
  contentType?: string
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const resolvedType = contentType && EXT_BY_CONTENT_TYPE[contentType] ? contentType : 'image/png';
  const ext = EXT_BY_CONTENT_TYPE[resolvedType];

  const timestamp = Date.now();
  const key = `${userId}/${mockupId || timestamp}-${timestamp}.${ext}`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: resolvedType,
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload image to R2: ${getErrorMessage(error)}`);
  }
}

// Dedicated prefix for ephemeral ImageLab filter outputs (halftone / texture /
// riso / shader / chain). These are regenerable on demand and the user downloads
// them immediately, so they carry a server-side lifecycle rule (see
// IMAGELAB_EPHEMERAL_PREFIX below + server/scripts/setupR2Lifecycle.ts) that
// expires them after a few days. Paid AI outputs (generative-expand, inpaint,
// remove-background) deliberately stay under the permanent `${userId}/` prefix.
export const IMAGELAB_EPHEMERAL_PREFIX = 'imagelab/outputs';

/**
 * Upload an ephemeral ImageLab filter output to R2.
 *
 * Identical to {@link uploadImage} except the object lands under
 * `imagelab/outputs/${userId}/...`, a prefix covered by a bucket lifecycle rule
 * that auto-expires objects (default 7 days). Use ONLY for outputs the user can
 * regenerate (filters/shaders) — never for paid/persisted assets.
 */
export async function uploadEphemeralImage(
  base64Image: string,
  userId: string,
  label?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const safeLabel = (label || 'output').replace(/[^a-zA-Z0-9_-]/g, '');
  const key = `${IMAGELAB_EPHEMERAL_PREFIX}/${userId}/${safeLabel}-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload ephemeral image to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Delete image from R2 storage
 */
export async function deleteImage(imageUrl: string): Promise<void> {
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) throw new Error('R2_BUCKET_NAME not set.');

  const url = new URL(imageUrl);
  const key = url.pathname.startsWith('/') ? url.pathname.slice(1) : url.pathname;

  const client = getR2Client();

  try {
    let fileSize = 0;
    try {
      const headResponse = await client.send(
        new HeadObjectCommand({ Bucket: bucketName, Key: key })
      );
      fileSize = headResponse.ContentLength || 0;
    } catch (e) {}

    await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));

    if (fileSize > 0) {
      const keyParts = key.split('/');
      let userId = keyParts[0];
      const prefixes = ['canvas', 'profiles', 'budgets', 'brands', 'gifts', 'users', 'pdf-presets'];
      if (prefixes.includes(keyParts[0]) && keyParts.length > 1) {
        userId = keyParts[1];
      }
      // imagelab/outputs/<userId>/... — userId is the 3rd segment.
      if (keyParts[0] === 'imagelab' && keyParts[1] === 'outputs' && keyParts.length > 2) {
        userId = keyParts[2];
      }
      await decrementUserStorage(userId, fileSize);
    }
  } catch (error: unknown) {
    throw new Error(`Failed to delete image from R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload profile picture to R2 storage
 */
export async function uploadProfilePicture(
  base64Image: string,
  userId: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const key = `profiles/${userId}/profile-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload profile picture to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload app thumbnail to R2 storage
 */
export async function uploadAppThumbnail(
  base64Image: string,
  userId: string,
  appId: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const key = `apps/${appId}/thumbnail-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload app thumbnail to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload brand logo to R2 storage
 */
export async function uploadBrandLogo(
  base64Image: string,
  userId: string,
  budgetId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const key = budgetId
    ? `brands/${userId}/${budgetId}-logo-${timestamp}.png`
    : `brands/${userId}/logo-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload brand logo to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload gift image to R2 storage
 */
export async function uploadGiftImage(
  base64Image: string,
  userId: string,
  budgetId?: string,
  giftIndex?: number,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const giftIndexStr = giftIndex !== undefined ? `-gift${giftIndex}` : '';
  const key = budgetId
    ? `gifts/${userId}/${budgetId}${giftIndexStr}-${timestamp}.png`
    : `gifts/${userId}/gift${giftIndexStr}-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload gift image to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload PDF to R2 storage
 */
export async function uploadBudgetPdf(
  pdfBase64: string,
  userId: string,
  budgetId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(pdfBase64);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const key = budgetId
    ? `budgets/${userId}/${budgetId}-pdf-${timestamp}.pdf`
    : `budgets/${userId}/pdf-${timestamp}.pdf`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'application/pdf',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload PDF to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload custom PDF preset to R2 storage
 */
export async function uploadCustomPdfPreset(
  pdfBase64: string,
  userId: string,
  presetId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(pdfBase64);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const presetIdOrTimestamp = presetId || timestamp;
  const key = `pdf-presets/${userId}/${presetIdOrTimestamp}-${timestamp}.pdf`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'application/pdf',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload PDF preset to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload brand guideline media to R2 storage
 */
export async function uploadBrandMedia(
  base64Data: string,
  userId: string,
  guidelineId: string,
  mediaId: string,
  contentType: string = 'image/png',
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const cleanBase64 = stripDataUriPrefix(base64Data);
  let buffer = Buffer.from(cleanBase64, 'base64');
  let uploadContentType = contentType;

  let extension = 'png';
  if (contentType.includes('jpeg') || contentType.includes('jpg')) extension = 'jpg';
  else if (contentType.includes('webp')) extension = 'webp';
  else if (contentType.includes('gif')) extension = 'gif';
  else if (contentType.includes('pdf')) extension = 'pdf';
  else if (contentType.includes('svg')) extension = 'svg';

  // Optimize raster images to webp (smaller, faster). Vectors/PDF/GIF (possibly
  // animated) are left untouched. Only adopt webp when it actually saves bytes,
  // so already-small assets (e.g. flat logos) keep their original encoding.
  if (extension === 'png' || extension === 'jpg') {
    try {
      const { default: sharp } = await import('sharp');
      const webp = await sharp(buffer).webp({ quality: 90 }).toBuffer();
      if (webp.length > 0 && webp.length < buffer.length) {
        buffer = webp;
        extension = 'webp';
        uploadContentType = 'image/webp';
      }
    } catch (error: unknown) {
      console.warn(
        '[uploadBrandMedia] webp conversion failed, using original:',
        getErrorMessage(error)
      );
    }
  }

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const key = `brands/${userId}/${guidelineId}/${mediaId}.${extension}`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: uploadContentType,
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload brand media to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload canvas image to R2 storage
 */
export async function uploadCanvasImage(
  base64Image: string,
  userId: string,
  canvasId: string,
  nodeId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const nodeIdOrImage = nodeId ? `node-${nodeId}` : 'image';
  const key = `canvas/${userId}/${canvasId}/${nodeIdOrImage}-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload canvas image to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload canvas PDF to R2 storage
 */
export async function uploadCanvasPdf(
  pdfBase64: string,
  userId: string,
  canvasId: string,
  nodeId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  // Remove data URL prefix if present
  const base64Data = stripDataUriPrefix(pdfBase64);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const nodeIdOrPdf = nodeId ? `pdf-${nodeId}` : 'pdf';
  const key = `canvas/${userId}/${canvasId}/${nodeIdOrPdf}-${timestamp}.pdf`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'application/pdf',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload canvas PDF to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload cover image to R2 storage
 */
export async function uploadCoverImage(
  base64Image: string,
  userId: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(base64Image);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const key = `users/${userId}/cover-${timestamp}.png`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'image/png',
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload cover image to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Upload canvas video to R2 storage
 */
export async function uploadCanvasVideo(
  videoBase64: string,
  userId: string,
  canvasId: string,
  nodeId?: string,
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const base64Data = stripDataUriPrefix(videoBase64);
  const buffer = Buffer.from(base64Data, 'base64');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  let videoFormat = 'mp4';
  if (videoBase64.includes('data:video/')) {
    const match = videoBase64.match(/data:video\/(\w+);base64/);
    if (match && match[1]) {
      videoFormat = match[1];
    }
  }

  const timestamp = Date.now();
  const nodeIdOrVideo = nodeId ? `video-${nodeId}` : 'video';
  const key = `canvas/${userId}/${canvasId}/${nodeIdOrVideo}-${timestamp}.${videoFormat}`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: `video/${videoFormat}`,
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload canvas video to R2: ${getErrorMessage(error)}`);
  }
}

const SEQUENCE_CONTENT_TYPE: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  gif: 'image/gif',
};

/**
 * Upload a Photo Sequencer render to R2 storage.
 *
 * Deliberately not `uploadCanvasVideo`: this output has no canvas, and GIF is an
 * `image/*` type — that function infers the format from a `data:video/` prefix and
 * would label a GIF `video/mp4`. Takes the format explicitly instead of sniffing it.
 */
export async function uploadSequenceVideo(
  buffer: Buffer,
  userId: string,
  format: 'mp4' | 'webm' | 'gif',
  subscriptionTier?: string,
  isAdmin?: boolean
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  await checkStorageLimitIfNeeded(userId, buffer.length, subscriptionTier, isAdmin);

  const timestamp = Date.now();
  const key = `sequencer/${userId}/sequence-${timestamp}.${format}`;

  const client = getR2Client();

  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: buffer,
        ContentType: SEQUENCE_CONTENT_TYPE[format],
      })
    );

    await incrementUserStorage(userId, buffer.length);
    return `${publicUrl}/${key}`;
  } catch (error: unknown) {
    throw new Error(`Failed to upload sequence video to R2: ${getErrorMessage(error)}`);
  }
}

/**
 * Generate presigned URL for canvas image upload
 */
export async function generateCanvasImageUploadUrl(
  userId: string,
  canvasId: string,
  nodeId?: string,
  contentType: string = 'image/png',
  expiresIn: number = 3600
): Promise<{ presignedUrl: string; finalUrl: string; key: string }> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const ct = typeof contentType === 'string' ? contentType : 'image/png';
  const exp =
    typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0
      ? Math.min(Math.floor(expiresIn), 86400)
      : 3600;

  let extension = 'png';
  if (ct.includes('jpeg') || ct.includes('jpg')) {
    extension = 'jpg';
  } else if (ct.includes('webp')) {
    extension = 'webp';
  } else if (ct.includes('gif')) {
    extension = 'gif';
  }

  const timestamp = Date.now();
  const nodeIdOrImage = nodeId ? `node-${nodeId}` : 'image';
  const key = `canvas/${userId}/${canvasId}/${nodeIdOrImage}-${timestamp}.${extension}`;

  const client = getR2Client();

  try {
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: ct,
    });

    const presignedUrl = await getSignedUrl(client, command, { expiresIn: exp });

    return {
      presignedUrl,
      finalUrl: `${publicUrl}/${key}`,
      key,
    };
  } catch (error: unknown) {
    throw new Error(`Failed to generate presigned URL: ${getErrorMessage(error)}`);
  }
}

/**
 * Generate presigned URL for mockup image upload
 */
export async function generateMockupImageUploadUrl(
  userId: string,
  contentType: string = 'image/png',
  expiresIn: number = 3600
): Promise<{ presignedUrl: string; finalUrl: string; key: string }> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const ct = typeof contentType === 'string' ? contentType : 'image/png';
  const exp =
    typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0
      ? Math.min(Math.floor(expiresIn), 86400)
      : 3600;

  let extension = 'png';
  if (ct.includes('jpeg') || ct.includes('jpg')) {
    extension = 'jpg';
  } else if (ct.includes('webp')) {
    extension = 'webp';
  }

  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const key = `mockups/inputs/${userId}/input-${timestamp}-${randomSuffix}.${extension}`;

  const client = getR2Client();

  try {
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: ct,
    });

    const presignedUrl = await getSignedUrl(client, command, { expiresIn: exp });

    return {
      presignedUrl,
      finalUrl: `${publicUrl}/${key}`,
      key,
    };
  } catch (error: unknown) {
    throw new Error(`Failed to generate presigned URL: ${getErrorMessage(error)}`);
  }
}

/**
 * Presigned PUT for a brand media/logo asset.
 *
 * The base64 path (`uploadBrandMedia`) makes the caller carry the bytes. For an
 * MCP agent that means the file crosses the model context: fourteen 1 MB assets
 * is ~15 MB of base64 for something the model never needs to read. This mints a
 * URL the client PUTs to directly, so the bytes go disk → R2 and the agent only
 * handles ids.
 *
 * Same key convention as uploadBrandMedia (`brands/{userId}/{guidelineId}/{id}`)
 * so both paths land in the same prefix and storage accounting stays whole.
 * Unlike that path there is no webp re-encode — nothing here ever sees the bytes.
 */
export async function generateBrandMediaUploadUrl(
  userId: string,
  guidelineId: string,
  mediaId: string,
  contentType: string = 'image/png',
  expiresIn: number = 3600
): Promise<{ presignedUrl: string; finalUrl: string; key: string }> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const ct = typeof contentType === 'string' ? contentType : 'image/png';
  const exp =
    typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0
      ? Math.min(Math.floor(expiresIn), 86400)
      : 3600;

  let extension = 'png';
  if (ct.includes('jpeg') || ct.includes('jpg')) extension = 'jpg';
  else if (ct.includes('webp')) extension = 'webp';
  else if (ct.includes('gif')) extension = 'gif';
  else if (ct.includes('pdf')) extension = 'pdf';
  else if (ct.includes('svg')) extension = 'svg';

  const key = `brands/${userId}/${guidelineId}/${mediaId}.${extension}`;
  const client = getR2Client();

  try {
    const command = new PutObjectCommand({ Bucket: bucketName, Key: key, ContentType: ct });
    const presignedUrl = await getSignedUrl(client, command, { expiresIn: exp });
    return { presignedUrl, finalUrl: `${publicUrl}/${key}`, key };
  } catch (error: unknown) {
    throw new Error(`Failed to generate presigned URL: ${getErrorMessage(error)}`);
  }
}

/**
 * Generate presigned URL for canvas video upload
 */
export async function generateCanvasVideoUploadUrl(
  userId: string,
  canvasId: string,
  nodeId?: string,
  contentType: string = 'video/mp4',
  expiresIn: number = 3600
): Promise<{ presignedUrl: string; finalUrl: string; key: string }> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const ct = typeof contentType === 'string' ? contentType : 'video/mp4';
  const exp =
    typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0
      ? Math.min(Math.floor(expiresIn), 86400)
      : 3600;

  let extension = 'mp4';
  if (ct.includes('webm')) {
    extension = 'webm';
  } else if (ct.includes('mov')) {
    extension = 'mov';
  } else if (ct.includes('avi')) {
    extension = 'avi';
  } else if (ct.includes('quicktime')) {
    extension = 'mov';
  }

  const timestamp = Date.now();
  const nodeIdOrVideo = nodeId ? `video-${nodeId}` : 'video';
  const key = `canvas/${userId}/${canvasId}/${nodeIdOrVideo}-${timestamp}.${extension}`;

  const client = getR2Client();

  try {
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: ct,
    });

    const presignedUrl = await getSignedUrl(client, command, { expiresIn: exp });

    return {
      presignedUrl,
      finalUrl: `${publicUrl}/${key}`,
      key,
    };
  } catch (error: unknown) {
    throw new Error(`Failed to generate presigned URL: ${getErrorMessage(error)}`);
  }
}

// Storage limits constants (in bytes)
const STORAGE_LIMIT_FREE = 100 * 1024 * 1024; // 100 MB
const STORAGE_LIMIT_PREMIUM = 1024 * 1024 * 1024; // 1 GB
const STORAGE_LIMIT_ADMIN = Number.MAX_SAFE_INTEGER;

export class StorageLimitExceededError extends Error {
  constructor(
    public used: number,
    public limit: number,
    public fileSize: number
  ) {
    super(`Storage limit exceeded.`);
    this.name = 'StorageLimitExceededError';
  }
}

export function getUserStorageLimit(
  subscriptionTier?: string,
  isAdmin?: boolean,
  customLimitBytes?: number | null
): number {
  if (
    typeof customLimitBytes === 'number' &&
    Number.isFinite(customLimitBytes) &&
    customLimitBytes >= 0
  )
    return customLimitBytes;
  if (isAdmin === true) return STORAGE_LIMIT_ADMIN;
  const tier = typeof subscriptionTier === 'string' ? subscriptionTier.toLowerCase() : 'free';
  return tier === 'premium' || tier === 'active' ? STORAGE_LIMIT_PREMIUM : STORAGE_LIMIT_FREE;
}

export async function getUserStorageUsed(userId: string): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { storageUsedBytes: true },
  });
  return user?.storageUsedBytes || 0;
}

export async function incrementUserStorage(userId: string, bytes: number): Promise<void> {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0)
    throw new Error('Invalid bytes');
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { storageUsedBytes: { increment: bytes } },
    });
  } catch (e) {}
}

export async function decrementUserStorage(userId: string, bytes: number): Promise<void> {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0)
    throw new Error('Invalid bytes');
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { storageUsedBytes: { decrement: bytes } },
    });
  } catch (e) {}
}

export async function checkStorageLimit(
  userId: string,
  fileSizeBytes: number,
  subscriptionTier?: string,
  isAdmin?: boolean,
  customLimitBytes?: number | null
) {
  if (typeof fileSizeBytes !== 'number' || !Number.isFinite(fileSizeBytes) || fileSizeBytes < 0)
    throw new Error('Invalid file size');
  const limit = getUserStorageLimit(subscriptionTier, isAdmin, customLimitBytes);
  const used = await getUserStorageUsed(userId);
  const allowed = used + fileSizeBytes <= limit;
  return { allowed, used, limit, remaining: Math.max(0, limit - used) };
}

/**
 * Sync user storage counter with actual R2 usage
 */
export async function syncUserStorage(userId: string): Promise<number> {
  try {
    const actualStorage = await calculateUserStorage(userId);

    await prisma.user.update({
      where: { id: userId },
      data: {
        storageUsedBytes: actualStorage,
      },
    });

    console.log(`[Storage Sync] Synced storage for user ${userId}: ${actualStorage} bytes`);
    return actualStorage;
  } catch (error: unknown) {
    console.error('Error syncing user storage:', error);
    throw new Error(`Failed to sync user storage: ${getErrorMessage(error)}`);
  }
}

/**
 * Calculate total storage used by a user in R2
 */
export async function calculateUserStorage(userId: string): Promise<number> {
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) {
    throw new Error('R2_BUCKET_NAME environment variable is not set.');
  }

  const client = getR2Client();
  let totalSize = 0;

  // Prefixes where user files are stored
  const userPrefixes = [
    `${userId}/`, // Mockups
    `canvas/${userId}/`, // Canvas projects
    `profiles/${userId}/`, // Profile pictures
    `budgets/${userId}/`, // Budget PDFs
    `brands/${userId}/`, // Brand logos
    `gifts/${userId}/`, // Gift images
    `users/${userId}/`, // Cover images
    `pdf-presets/${userId}/`, // PDF presets
    `mockups/inputs/${userId}/`, // Mockup inputs
    `${IMAGELAB_EPHEMERAL_PREFIX}/${userId}/`, // Ephemeral ImageLab filter outputs (lifecycle-expired)
  ];

  try {
    // List objects for each prefix
    for (const prefix of userPrefixes) {
      let continuationToken: string | undefined;

      do {
        const command = new ListObjectsV2Command({
          Bucket: bucketName,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        });

        const response = await client.send(command);

        if (response.Contents) {
          for (const object of response.Contents) {
            const size = object.Size;
            if (typeof size === 'number' && Number.isFinite(size) && size >= 0) totalSize += size;
          }
        }

        continuationToken = response.NextContinuationToken;
      } while (continuationToken);
    }

    return totalSize;
  } catch (error: unknown) {
    console.error('Error calculating user storage:', error);
    throw new Error(`Failed to calculate user storage: ${getErrorMessage(error)}`);
  }
}

export function isR2Configured(): boolean {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME
  );
}

export async function uploadSharedAsset(
  buffer: Buffer,
  key: string,
  contentType: string = 'image/png'
): Promise<string> {
  const bucketName = process.env.R2_BUCKET_NAME;
  const publicUrl = process.env.R2_PUBLIC_URL;
  if (!bucketName || !publicUrl) throw new Error('R2 configuration missing.');

  const client = getR2Client();
  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    })
  );

  return `${publicUrl}/${key}`;
}

// ── Objetos privados (Scene Packages) ────────────────────────────────────────
// Camadas de Scene Package nunca são linkadas por URL pública: o app entrega por
// signed URL com TTL atrás do gate de tier/licença. Moravam no DO Spaces (bucket
// `boxy`), que saiu do ar — mesma migração que o #213 fez com o render.
// `R2_SCENES_BUCKET` permite um bucket sem domínio público; sem ela, usa o
// bucket principal (a key carrega um hash não-enumerável).

function privateBucket(): string {
  const bucket = (process.env.R2_SCENES_BUCKET || process.env.R2_BUCKET_NAME)?.trim();
  if (!bucket) throw new Error('R2 bucket não configurado (R2_SCENES_BUCKET ou R2_BUCKET_NAME)');
  return bucket;
}

/** Sobe um buffer como objeto privado e retorna a key. */
export async function uploadPrivateObject(
  buffer: Buffer,
  key: string,
  contentType = 'application/octet-stream'
): Promise<{ key: string }> {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: privateBucket(),
      Key: key,
      Body: buffer,
      ContentType: contentType,
      CacheControl: 'private, max-age=31536000, immutable',
    })
  );
  return { key };
}

/** Signed URL de leitura (GET) com TTL entre 60s e 24h. */
export async function getPrivateObjectUrl(key: string, expiresInSeconds = 600): Promise<string> {
  return getSignedUrl(getR2Client(), new GetObjectCommand({ Bucket: privateBucket(), Key: key }), {
    expiresIn: Math.min(Math.max(60, Math.floor(expiresInSeconds)), 86400),
  });
}

/** Baixa um objeto por key. */
export async function downloadPrivateObject(key: string): Promise<Buffer> {
  const resp = await getR2Client().send(
    new GetObjectCommand({ Bucket: privateBucket(), Key: key })
  );
  const chunks: Uint8Array[] = [];
  for await (const chunk of resp.Body as AsyncIterable<Uint8Array>) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** true se a key existe no bucket privado (HEAD). Erro que não seja 404 propaga. */
export async function privateObjectExists(key: string): Promise<boolean> {
  try {
    await getR2Client().send(new HeadObjectCommand({ Bucket: privateBucket(), Key: key }));
    return true;
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 404 || err?.name === 'NotFound' || err?.name === 'NoSuchKey') return false;
    throw err;
  }
}
