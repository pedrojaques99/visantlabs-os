/**
 * Logo — the primary mark as a full-width hero on its plate, then the rules the
 * server measured from the file itself (clear space, minimum size, which brand
 * colors it may sit on, misuse) when they exist, then every variation.
 * Downloads stay public, as before.
 */
import React, { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { Copy, Download, FileCode } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { copyImageAsPng, copyToClipboard } from '@/utils/clipboard';
import { getProxiedUrl } from '@/utils/proxyUtils';
import {
  extFromUrl,
  safeFileName,
  triggerAssetDownload,
} from '@/components/brand/brand-shared-config';
import { useLogoPlate, LOGO_PLATE_CLASS, logoPlateStyle } from '@/components/brand/useLogoPlate';
import { Chapter, ChapterBody, FOCUS_RING, HEADING_FONT, QUIET_BUTTON, SubBlock } from './Chapter';
import type { ChapterAction } from './Chapter';
import { LogoPlate } from './LogoPlate';
import type { BrandEditorSection, VisibleChapter } from './chapters';

type Logo = NonNullable<BrandGuideline['logos']>[number];

/** Shape persisted by server/lib/brand/logoRules.ts on each logo (`logo.rules`). */
interface LogoRules {
  clearSpace?: { statement?: string; ratioOfWidth?: number };
  minSize?: { screenPx?: number; printMm?: number; statement?: string };
  backgrounds?: Array<{
    hex: string;
    name?: string;
    contrast: number;
    verdict: 'ok' | 'caution' | 'fail';
  }>;
  misuse?: string[];
}

const rulesOf = (logo?: Logo): LogoRules | undefined =>
  (logo as (Logo & { rules?: LogoRules }) | undefined)?.rules;

const ICON_BUTTON = cn(
  'inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--brand-text)]/70 transition-colors duration-150 ease-out hover:bg-[var(--brand-text)]/[0.06] hover:text-[var(--brand-text)]',
  FOCUS_RING
);

function useLogoActions() {
  const { t } = useTranslation();
  const download = useCallback((logo: Logo) => {
    triggerAssetDownload(
      logo.url,
      `${safeFileName(logo.label || logo.variant)}.${extFromUrl(logo.url)}`
    );
  }, []);
  const copyPng = useCallback(
    async (logo: Logo) => {
      const res = await copyImageAsPng(logo.url);
      if (res.success) toast.success(t('brandView.copiedPng'));
      else toast.error(res.error || t('brandView.copyImageFailed'));
    },
    [t]
  );
  const copySvg = useCallback(
    async (logo: Logo) => {
      try {
        // R2 dev domain lacks CORS headers → fall back to the same-origin proxy.
        let r = await fetch(logo.url).catch(() => null);
        if (!r || !r.ok) r = await fetch(getProxiedUrl(logo.url));
        const ok = await copyToClipboard(await r.text());
        if (ok) toast.success(t('brandView.copiedSvg'));
        else toast.error(t('brandView.copySvgFailed'));
      } catch {
        toast.error(t('brandView.copySvgFailed'));
      }
    },
    [t]
  );
  return { download, copyPng, copySvg };
}

const ClearSpaceDiagram: React.FC<{ url: string; ratio: number; alt: string }> = ({
  url,
  ratio,
  alt,
}) => {
  const plate = useLogoPlate(url);
  const width = 168;
  const pad = Math.min(Math.round(ratio * width), 96);
  return (
    <div
      className={cn(
        'flex aspect-[4/3] items-center justify-center rounded-md border',
        LOGO_PLATE_CLASS[plate]
      )}
      style={logoPlateStyle(plate)}
    >
      <div className="outline-dashed outline-1 outline-[var(--accent)]" style={{ padding: pad }}>
        <img src={url} alt={alt} className="block object-contain" style={{ width }} />
      </div>
    </div>
  );
};

export const LogoChapter: React.FC<{
  guideline: BrandGuideline;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
  actions?: ChapterAction[];
}> = ({ guideline, chapter, editing, onEdit, actions }) => {
  const { t } = useTranslation();
  const { download, copyPng, copySvg } = useLogoActions();
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const logos = (guideline.logos || []).filter((l) => l.url && !failed.has(l.id));
  const hero = logos.find((l) => l.variant === 'primary') || logos[0];
  const rest = logos.filter((l) => l !== hero);
  const rules = rulesOf(hero);
  const markFailed = (id: string) =>
    setFailed((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));

  const verdictKey = {
    ok: 'brandbook.logo.verdictOk',
    caution: 'brandbook.logo.verdictCaution',
    fail: 'brandbook.logo.verdictFail',
  } as const;

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.logo')}
      rule={t('brandbook.logo.rule')}
      editing={editing}
      onEdit={onEdit}
      actions={actions}
    >
      {hero && (
        <ChapterBody bleed>
          <figure>
            <LogoPlate
              url={hero.url}
              alt={hero.label || t('brandView.logo')}
              className="aspect-[4/3] w-full p-[14%] md:aspect-[16/8]"
              imgClassName="h-full w-full"
              onError={() => markFailed(hero.id)}
            />
            <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm">
                {hero.label || t('brandView.logo')}
                <span className="text-[var(--brand-text)]/60">
                  {' '}
                  · {extFromUrl(hero.url).toUpperCase()}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <button type="button" className={QUIET_BUTTON} onClick={() => download(hero)}>
                  <Download size={13} aria-hidden />
                  {t('brandbook.logo.download', { ext: extFromUrl(hero.url).toUpperCase() })}
                </button>
                <button type="button" className={QUIET_BUTTON} onClick={() => copyPng(hero)}>
                  <Copy size={13} aria-hidden />
                  {t('brandView.copyPng')}
                </button>
                {extFromUrl(hero.url) === 'svg' && (
                  <button type="button" className={QUIET_BUTTON} onClick={() => copySvg(hero)}>
                    <FileCode size={13} aria-hidden />
                    {t('brandView.copySvg')}
                  </button>
                )}
              </span>
            </figcaption>
          </figure>
        </ChapterBody>
      )}

      {hero && rules && (rules.clearSpace || rules.minSize) && (
        <ChapterBody className="mt-20 md:mt-24">
          <div className="grid gap-x-10 gap-y-12 md:grid-cols-2">
            {rules.clearSpace && (
              <div>
                <h3 className="mb-6 text-sm text-[var(--brand-text)]/60">
                  {t('brandbook.logo.clearSpace')}
                </h3>
                <ClearSpaceDiagram
                  url={hero.url}
                  ratio={rules.clearSpace.ratioOfWidth ?? 0.25}
                  alt={hero.label || t('brandView.logo')}
                />
                {rules.clearSpace.statement && (
                  <p className="mt-4 max-w-[48ch] leading-relaxed text-[var(--brand-text)]/75">
                    {rules.clearSpace.statement}
                  </p>
                )}
              </div>
            )}
            {rules.minSize && (
              <div>
                <h3 className="mb-6 text-sm text-[var(--brand-text)]/60">
                  {t('brandbook.logo.minSize')}
                </h3>
                <dl className="grid grid-cols-2 gap-6">
                  {rules.minSize.screenPx != null && (
                    <div>
                      <dt className="text-sm text-[var(--brand-text)]/60">
                        {t('brandbook.logo.screen')}
                      </dt>
                      <dd className="mt-1 text-5xl tabular-nums" style={HEADING_FONT}>
                        {rules.minSize.screenPx}
                        <span className="ml-1 text-lg text-[var(--brand-text)]/60">px</span>
                      </dd>
                    </div>
                  )}
                  {rules.minSize.printMm != null && (
                    <div>
                      <dt className="text-sm text-[var(--brand-text)]/60">
                        {t('brandbook.logo.print')}
                      </dt>
                      <dd className="mt-1 text-5xl tabular-nums" style={HEADING_FONT}>
                        {rules.minSize.printMm}
                        <span className="ml-1 text-lg text-[var(--brand-text)]/60">mm</span>
                      </dd>
                    </div>
                  )}
                </dl>
                {rules.minSize.statement && (
                  <p className="mt-6 max-w-[48ch] leading-relaxed text-[var(--brand-text)]/75">
                    {rules.minSize.statement}
                  </p>
                )}
              </div>
            )}
          </div>
        </ChapterBody>
      )}

      <ChapterBody className="mt-20 md:mt-24">
        <SubBlock
          title={t('brandbook.logo.backgrounds')}
          hasData={!!hero && !!rules?.backgrounds?.length}
          editing={false}
          onEdit={onEdit}
        >
          <ul className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            {rules?.backgrounds?.map((b) => (
              <li key={b.hex}>
                <div
                  className="flex aspect-[4/3] items-center justify-center rounded-md p-[18%] ring-1 ring-inset ring-[var(--brand-text)]/10"
                  style={{ backgroundColor: b.hex }}
                >
                  {hero && (
                    <img src={hero.url} alt="" className="max-h-full max-w-full object-contain" />
                  )}
                </div>
                <p className="mt-3 text-sm">{b.name || b.hex}</p>
                <p className="text-sm text-[var(--brand-text)]/60">
                  <span className="tabular-nums">{b.contrast.toFixed(1)}:1</span> ·{' '}
                  {t(verdictKey[b.verdict])}
                </p>
              </li>
            ))}
          </ul>
        </SubBlock>

        <SubBlock
          title={t('brandView.dont')}
          hasData={!!rules?.misuse?.length}
          editing={false}
          onEdit={onEdit}
        >
          <ul className="grid max-w-[68ch] gap-3">
            {rules?.misuse?.map((m, i) => (
              <li key={i} className="grid grid-cols-[2rem_1fr] leading-relaxed">
                <span className="tabular-nums text-sm text-[var(--brand-text)]/60">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="text-[var(--brand-text)]/85">{m}</span>
              </li>
            ))}
          </ul>
        </SubBlock>
      </ChapterBody>

      {rest.length > 0 && (
        <ChapterBody bleed className="mt-20 md:mt-24">
          <h3 className="mb-6 text-sm text-[var(--brand-text)]/60">
            {t('brandbook.logo.variations')}
          </h3>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((logo) => (
              <li key={logo.id}>
                <LogoPlate
                  url={logo.url}
                  alt={logo.label || t('brandView.logo')}
                  className="aspect-[4/3] w-full p-[16%]"
                  imgClassName="h-full w-full"
                  onError={() => markFailed(logo.id)}
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-sm">
                    {logo.label || t('brandView.untitled')}
                    <span className="text-[var(--brand-text)]/60">
                      {' '}
                      · {extFromUrl(logo.url).toUpperCase()}
                    </span>
                  </p>
                  <span className="flex shrink-0">
                    <button
                      type="button"
                      className={ICON_BUTTON}
                      onClick={() => copyPng(logo)}
                      aria-label={`${t('brandView.copyPng')}: ${logo.label || ''}`}
                      title={t('brandView.copyPng')}
                    >
                      <Copy size={14} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className={ICON_BUTTON}
                      onClick={() => download(logo)}
                      aria-label={`${t('brandView.download')}: ${logo.label || ''}`}
                      title={t('brandView.download')}
                    >
                      <Download size={14} aria-hidden />
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </ChapterBody>
      )}
    </Chapter>
  );
};
