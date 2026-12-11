import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Drive e R2 são rede — aqui só importa a regra de tier e o caminho de storage.
vi.mock('../driveService.js', () => ({
  getCachedOrDownload: vi.fn(async () => {
    throw new Error('não deveria baixar o PSD');
  }),
  isDriveConfigured: vi.fn(() => true),
  allFolderIds: vi.fn(() => ['team-folder', 'public-folder']),
  publicFolderIds: vi.fn(() =>
    (process.env.GOOGLE_DRIVE_PUBLIC_FOLDER_IDS || '').split(',').filter(Boolean)
  ),
  findFileByName: vi.fn(async () => null),
  configuredFoldersContaining: vi.fn(async () => ['public-folder']),
}));
vi.mock('../r2Service.js', () => ({
  uploadPrivateObject: vi.fn(async (_b: Buffer, key: string) => ({ key })),
  getPrivateObjectUrl: vi.fn(async (key: string) => `https://r2.example/${key}?sig=1`),
  downloadPrivateObject: vi.fn(async () => Buffer.from('png')),
  privateObjectExists: vi.fn(async (key: string) => !key.includes('missing')),
}));

import * as drive from '../driveService.js';
import {
  canTierAccessScene,
  sceneInPublicFolder,
  sceneAssetsInStorage,
  signedSceneResponse,
  sceneDriveFolderIds,
} from '../sceneStore.js';

describe('scene tier access (sem baixar o PSD)', () => {
  beforeEach(() => {
    process.env.GOOGLE_DRIVE_PUBLIC_FOLDER_IDS = 'public-folder';
    vi.mocked(drive.findFileByName).mockClear();
  });
  afterEach(() => {
    delete process.env.GOOGLE_DRIVE_PUBLIC_FOLDER_IDS;
  });

  it('equipe/admin vê qualquer scene', async () => {
    expect(await canTierAccessScene({ psdFileName: 'x.psd', driveFolderIds: [] }, 'all')).toBe(
      true
    );
  });

  it('público: decide pela pasta gravada no registro, sem ir ao Drive', async () => {
    expect(
      await canTierAccessScene(
        { psdFileName: 'a.psd', driveFolderIds: ['public-folder'] },
        'public'
      )
    ).toBe(true);
    expect(
      await canTierAccessScene({ psdFileName: 'b.psd', driveFolderIds: ['team-folder'] }, 'public')
    ).toBe(false);
    expect(drive.findFileByName).not.toHaveBeenCalled();
    expect(drive.getCachedOrDownload).not.toHaveBeenCalled();
  });

  it('público: registro antigo consulta só metadados no Drive', async () => {
    vi.mocked(drive.findFileByName).mockResolvedValueOnce({ id: '1', name: 'old.psd' });
    expect(await canTierAccessScene({ psdFileName: 'old.psd' }, 'public')).toBe(true);
    expect(drive.findFileByName).toHaveBeenCalledWith('old.psd', ['public-folder']);
    expect(await canTierAccessScene({ psdFileName: 'old2.psd' }, 'public')).toBe(false);
    expect(drive.getCachedOrDownload).not.toHaveBeenCalled();
  });

  it('público sem GOOGLE_DRIVE_PUBLIC_FOLDER_IDS: ninguém entra', async () => {
    delete process.env.GOOGLE_DRIVE_PUBLIC_FOLDER_IDS;
    expect(
      await canTierAccessScene(
        { psdFileName: 'a.psd', driveFolderIds: ['public-folder'] },
        'public'
      )
    ).toBe(false);
  });

  it('sceneInPublicFolder: undefined quando o registro não tem a pasta', () => {
    expect(sceneInPublicFolder({}, ['public-folder'])).toBeUndefined();
    expect(sceneInPublicFolder({ driveFolderIds: ['public-folder'] }, ['public-folder'])).toBe(
      true
    );
    expect(sceneInPublicFolder({ driveFolderIds: ['team-folder'] }, ['public-folder'])).toBe(false);
  });

  it('sceneDriveFolderIds grava as pastas do Drive', async () => {
    expect(await sceneDriveFolderIds('a.psd')).toEqual(['public-folder']);
  });
});

describe('scene storage no R2', () => {
  it('assina as camadas pelo R2', async () => {
    const out = await signedSceneResponse(
      {
        doc: { width: 1, height: 1, faces: [], layers: [], warnings: [] },
        files: [{ ref: 'base-0', key: 'scenes/h/base-0.png', bytes: 1 }],
      } as any,
      600
    );
    expect(out.assets['base-0']).toBe('https://r2.example/scenes/h/base-0.png?sig=1');
  });

  it('idempotência: só considera pronta se todas as camadas existem', async () => {
    expect(
      await sceneAssetsInStorage({ files: [{ ref: 'a', key: 'scenes/h/a.png', bytes: 1 }] })
    ).toBe(true);
    expect(
      await sceneAssetsInStorage({
        files: [
          { ref: 'a', key: 'scenes/h/a.png', bytes: 1 },
          { ref: 'b', key: 'scenes/h/missing.png', bytes: 1 },
        ],
      })
    ).toBe(false);
    expect(await sceneAssetsInStorage({ files: [] })).toBe(false);
  });
});
