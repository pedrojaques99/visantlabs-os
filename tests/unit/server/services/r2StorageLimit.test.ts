import { describe, it, expect, vi, beforeEach } from 'vitest';

// Produção 2026-12-09: content studio gerou a imagem e falhou ao salvar com
// "Storage limit exceeded" numa conta admin com 4,3 GB usados. Quem chama
// uploadCanvasImage sem o plano caía no limite do plano grátis (100 MB).
const user = vi.fn();
vi.mock('../../../../server/db/prisma.js', () => ({
  prisma: { user: { findUnique: (...a: unknown[]) => user(...a) } },
}));
const send = vi.fn().mockResolvedValue({});
vi.mock('@aws-sdk/client-s3', async (orig) => {
  const actual: any = await orig();
  return {
    ...actual,
    S3Client: class {
      send = send;
    },
  };
});

const GB = 1024 ** 3;
const png = Buffer.from('x'.repeat(1000)).toString('base64');

async function load() {
  vi.resetModules();
  process.env.R2_BUCKET_NAME = 'b';
  process.env.R2_PUBLIC_URL = 'https://cdn.example.com';
  process.env.R2_ACCOUNT_ID = 'a';
  process.env.R2_ACCESS_KEY_ID = 'k';
  process.env.R2_SECRET_ACCESS_KEY = 's';
  return import('../../../../server/services/r2Service.js');
}

beforeEach(() => {
  user.mockReset();
  send.mockClear();
});

describe('uploadCanvasImage — limite de armazenamento sem o plano em mãos', () => {
  it('lê o plano do usuário: admin com 4 GB usados salva', async () => {
    user.mockResolvedValue({
      isAdmin: true,
      subscriptionTier: 'premium',
      storageUsedBytes: 4 * GB,
    });
    const { uploadCanvasImage } = await load();
    await expect(uploadCanvasImage(png, 'u1', 'content-x')).resolves.toContain('cdn.example.com');
  });

  it('respeita o limite próprio da conta', async () => {
    user.mockResolvedValue({
      isAdmin: false,
      subscriptionTier: 'free',
      storageLimitBytes: 10 * GB,
      storageUsedBytes: 4 * GB,
    });
    const { uploadCanvasImage } = await load();
    await expect(uploadCanvasImage(png, 'u1', 'content-x')).resolves.toContain('cdn.example.com');
  });

  it('continua barrando quem está acima do plano grátis', async () => {
    user.mockResolvedValue({
      isAdmin: false,
      subscriptionTier: 'free',
      storageUsedBytes: 200 * 1024 ** 2,
    });
    const { uploadCanvasImage } = await load();
    await expect(uploadCanvasImage(png, 'u1', 'content-x')).rejects.toThrow(
      /Storage limit exceeded/
    );
  });
});
