/**
 * Re-extrai os Scene Packages pro R2.
 *
 * Por quê: as camadas das scenes moravam no DO Spaces (bucket `boxy`), que saiu
 * do ar — todo GET de camada volta 404 NoSuchBucket e o "Mockups grátis" do
 * cockpit termina em "Não deu pra compor os mockups agora". O registro no Mongo
 * (`psd_scenes`) sobreviveu; as imagens não. Este script refaz as imagens a partir
 * do PSD no Drive, com a MESMA extração de sempre (psd-scene-extract.ts →
 * sceneStore.extractSceneFromPsd → @visant/psd-engine/scene), e grava no R2.
 *
 * Sem IA: só lê PSD, gera PNG e sobe. Nenhum provedor pago é chamado.
 *
 * Uso (no container do backend, com env de prod):
 *   npx tsx server/scripts/reextract-scenes-to-r2.ts              # dry-run: só conta
 *   npx tsx server/scripts/reextract-scenes-to-r2.ts --apply      # re-extrai até 10
 *   npx tsx server/scripts/reextract-scenes-to-r2.ts --apply --limit 50
 *   npx tsx server/scripts/reextract-scenes-to-r2.ts --apply --only "Uns - Flag.psd"
 *
 * Idempotente: scene cujas camadas já estão no R2 é pulada (só ganha a pasta do
 * Drive no registro, se faltar). Rode de novo até "faltam 0".
 *
 * Cada PSD roda num processo filho (psd-scene-extract.ts --upload --keep-license),
 * como o psd-scene-batch: memória zerada por arquivo, e a licença marcada por um
 * admin não é sobrescrita.
 */
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  SCENES_COLLECTION,
  sceneAssetsInStorage,
  sceneDriveFolderIds,
} from '../services/sceneStore.js';
import { isR2Configured } from '../services/r2Service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTRACT_SCRIPT = path.join(__dirname, 'psd-scene-extract.ts');

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx !== -1 ? process.argv[idx + 1] : undefined;
}

const APPLY = process.argv.includes('--apply');
const LIMIT = Math.max(1, parseInt(getArg('limit') || '10', 10) || 10);
const ONLY = getArg('only');

type Row = { psdFileName: string; files?: Array<{ ref: string; key: string }>; driveFolderIds?: string[] };

function runExtract(psdName: string): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    // shell:true no Windows não preserva args com espaço — quote manual (igual ao batch).
    const proc = spawn(
      'npx',
      ['tsx', `"${EXTRACT_SCRIPT}"`, '--psd', `"${psdName}"`, '--upload', '--keep-license'],
      { env: process.env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let out = '';
    proc.stdout.on('data', (d) => (out += d));
    proc.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => proc.kill(), 10 * 60 * 1000); // 10min por PSD
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0 && out.includes('registro gravado no Mongo'), output: out });
    });
  });
}

async function main() {
  // mongodb.js carrega o .env — importa antes de checar o R2.
  const { connectToMongoDB } = await import('../db/mongodb.js');
  if (!isR2Configured()) {
    console.error('[reextract] R2 não configurado (R2_ACCOUNT_ID/ACCESS_KEY_ID/SECRET_ACCESS_KEY/BUCKET_NAME).');
    process.exit(1);
  }
  const db = await connectToMongoDB();
  const col = db.collection(SCENES_COLLECTION);

  const rows = (await col
    .find(ONLY ? { psdFileName: ONLY } : {}, {
      projection: { _id: 0, psdFileName: 1, files: 1, driveFolderIds: 1 },
    })
    .sort({ psdFileName: 1 })
    .toArray()) as unknown as Row[];
  console.log(`[reextract] ${rows.length} scene(s) no catálogo. Modo: ${APPLY ? 'APPLY' : 'dry-run'}`);

  // 1. Classifica: camadas já no R2 (ok / só falta a pasta) vs. precisa re-extrair.
  const ready: Row[] = [];
  const needFolders: Row[] = [];
  const needExtract: Row[] = [];
  for (const r of rows) {
    let inR2 = false;
    try {
      inR2 = await sceneAssetsInStorage({ files: (r.files || []) as any });
    } catch (err: any) {
      console.error(`[reextract] HEAD no R2 falhou pra "${r.psdFileName}": ${err.message || err}`);
      process.exit(1);
    }
    if (!inR2) needExtract.push(r);
    else if (!r.driveFolderIds) needFolders.push(r);
    else ready.push(r);
  }
  console.log(`[reextract] já no R2 e completas: ${ready.length}`);
  console.log(`[reextract] no R2, falta só a pasta do Drive no registro: ${needFolders.length}`);
  console.log(`[reextract] precisam re-extrair do PSD: ${needExtract.length}`);

  if (!APPLY) {
    for (const r of needExtract.slice(0, 20)) console.log(`  - ${r.psdFileName}`);
    if (needExtract.length > 20) console.log(`  … e mais ${needExtract.length - 20}`);
    console.log('[reextract] dry-run: nada foi escrito. Use --apply pra executar.');
    process.exit(0);
  }

  // 2. Só metadado: grava a pasta do Drive (sem baixar o PSD).
  for (const r of needFolders) {
    const driveFolderIds = await sceneDriveFolderIds(r.psdFileName);
    if (!driveFolderIds) break; // Drive não configurado — nada a fazer aqui
    await col.updateOne({ psdFileName: r.psdFileName }, { $set: { driveFolderIds } });
    console.log(`[reextract] pasta gravada: ${r.psdFileName} → [${driveFolderIds.join(', ')}]`);
  }

  // 3. Re-extração, um PSD por vez, até --limit.
  const batch = needExtract.slice(0, LIMIT);
  const failed: Array<{ name: string; note: string }> = [];
  for (let i = 0; i < batch.length; i++) {
    const name = batch[i].psdFileName;
    process.stdout.write(`[reextract] (${i + 1}/${batch.length}) ${name} ... `);
    const { ok, output } = await runExtract(name);
    if (ok) {
      console.log('OK');
    } else {
      const note = output.match(/erro: .+/)?.[0] || 'falhou';
      console.log(`FALHOU — ${note}`);
      failed.push({ name, note });
    }
  }

  const remaining = needExtract.length - (batch.length - failed.length);
  console.log(
    `\n[reextract] concluído: ${batch.length - failed.length}/${batch.length} OK; faltam ${remaining}.`
  );
  if (failed.length) {
    console.log('[reextract] falhas:');
    for (const f of failed) console.log(`  - ${f.name}: ${f.note}`);
  }
  process.exit(failed.length ? 2 : 0);
}

main().catch((err) => {
  console.error('[reextract] erro fatal:', err?.message || err);
  process.exit(1);
});
