/**
 * 01 Marca — the cover spread (name huge in the brand's heading face, tagline,
 * the logo on its plate, the palette as a band) followed by what the brand
 * believes: manifesto as a pull-quote, core message, pillars.
 * Also the back cover, which closes the book with the real actions.
 */
import React from 'react';
import { Plug, Share2 } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { manifestoText } from '@/lib/brandManifesto';
import { getBrandLogoUrl } from '@/utils/brandLogo';
import { LogoPlate } from './LogoPlate';
import { Swatch } from './Swatch';
import {
  AddSlot,
  ChapterBody,
  ChapterEditControl,
  ChapterNumber,
  FOCUS_RING,
  HEADING_FONT,
  QUIET_BUTTON,
  SubBlock,
  type ChapterAction,
} from './Chapter';
import {
  chapterDomId,
  sectionHasData,
  type BrandEditorSection,
  type VisibleChapter,
} from './chapters';
import { sortColors } from './ColorChapter';

interface CoverProps {
  guideline: BrandGuideline;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
  actions?: ChapterAction[];
}

export const CoverChapter: React.FC<CoverProps> = ({
  guideline: g,
  chapter,
  editing,
  onEdit,
  actions,
}) => {
  const { t } = useTranslation();
  const name = g.identity?.name || g.name || '';
  const tagline = g.identity?.tagline || g.tagline;
  const description = g.identity?.description || g.description;
  const logoUrl = getBrandLogoUrl(g, 'primary');
  const colors = sortColors(g.colors || []);
  const usageTotal = colors.reduce((s, c) => s + (c.usage ?? 0), 0);

  const raw = g.strategy?.manifesto;
  const structured = typeof raw === 'object' && raw ? raw : null;
  const fullManifesto = manifestoText(raw);
  const [lead, ...restParas] = fullManifesto.split(/\n+/).filter(Boolean);
  const arc = structured
    ? (
        [
          ['provocation', structured.provocation],
          ['tension', structured.tension],
          ['promise', structured.promise],
        ] as const
      ).filter(([, v]) => !!v)
    : [];

  const cm = g.strategy?.coreMessage;
  const cmFields = (
    [
      ['product', cm?.product],
      ['differential', cm?.differential],
      ['emotionalBond', cm?.emotionalBond],
    ] as const
  ).filter(([, v]) => !!v);
  const pillars = g.strategy?.pillars || [];

  return (
    <section
      id={chapterDomId(chapter.id)}
      data-chapter={chapter.id}
      aria-labelledby="brandbook-cover-title"
      className="scroll-mt-14 pb-20 pt-12 md:pb-28 md:pt-20"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <ChapterNumber number={chapter.number} />
        {editing && (
          <ChapterEditControl sections={chapter.sections} actions={actions} onEdit={onEdit} />
        )}
      </div>
      <h1
        id="brandbook-cover-title"
        className="mt-6 break-words text-[clamp(3.25rem,10vw,9rem)] leading-[0.92] tracking-tight"
        style={HEADING_FONT}
      >
        {name || t('publicBrand.namePlaceholder')}
      </h1>

      {/* Tagline and description read as one paragraph group under the name; the
          mark sits beside them on its plate. No logo → the text keeps its measure. */}
      <div className="mt-8 grid grid-cols-12 items-start gap-x-6 gap-y-12 md:mt-12">
        {(tagline || description || editing) && (
          <div
            className={cn('col-span-12', logoUrl || editing ? 'md:col-span-6' : 'md:col-span-9')}
          >
            {tagline && (
              <p className="max-w-[34ch] text-2xl leading-snug text-[var(--brand-text)]/75 md:text-3xl">
                {tagline}
              </p>
            )}
            {description ? (
              <p
                className={cn(
                  'max-w-[60ch] text-lg leading-relaxed text-[var(--brand-text)]/80 md:text-xl',
                  tagline && 'mt-6 md:mt-8'
                )}
              >
                {description}
              </p>
            ) : (
              editing && (
                <div className={cn(tagline && 'mt-6 md:mt-8')}>
                  <AddSlot section="identity" onAdd={() => onEdit('identity')} />
                </div>
              )
            )}
          </div>
        )}
        {(logoUrl || editing) && (
          <div
            className={cn(
              'col-span-12',
              tagline || description || editing ? 'md:col-span-5 md:col-start-8' : 'md:col-span-7'
            )}
          >
            {logoUrl ? (
              <LogoPlate
                url={logoUrl}
                alt={name}
                className="aspect-[4/3] w-full p-[14%]"
                imgClassName="h-full w-full"
              />
            ) : (
              <AddSlot section="logos" onAdd={() => onEdit('logos')} />
            )}
          </div>
        )}
      </div>

      {colors.length > 0 && (
        <div
          className="relative mt-16 flex h-28 overflow-hidden rounded-md md:mt-20 md:h-36"
          role="group"
          aria-label={t('brandView.colors')}
        >
          {colors.map((c, i) => (
            <Swatch
              key={`${c.hex}-${i}`}
              color={c}
              variant="band"
              // Usage data weights the band the way the brand actually spends color.
              grow={usageTotal > 0 ? Math.max(c.usage ?? 0, 0.05) : 1}
              className="min-w-[44px] basis-0"
            />
          ))}
          {/* Hairline frame drawn ABOVE the bands, so a color equal to the page (cream on cream) keeps its edge. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-md ring-1 ring-inset ring-[var(--brand-text)]/15"
          />
        </div>
      )}

      <ChapterBody className="mt-24 md:mt-32">
        <SubBlock
          section="manifesto"
          hasData={sectionHasData('manifesto', g)}
          editing={editing}
          onEdit={onEdit}
          title={t('brandView.manifesto')}
        >
          {lead && (
            <blockquote
              className="max-w-[24ch] text-3xl leading-[1.12] tracking-tight md:text-5xl"
              style={HEADING_FONT}
            >
              {lead}
            </blockquote>
          )}
          {restParas.length > 0 && !structured?.provocation && (
            <div className="mt-10 grid max-w-[68ch] gap-6 md:mt-12">
              {restParas.map((p, i) => (
                <p key={i} className="text-lg leading-relaxed text-[var(--brand-text)]/75">
                  {p}
                </p>
              ))}
            </div>
          )}
          {arc.length > 0 && structured?.full && (
            <dl className="mt-12 grid gap-x-10 gap-y-8 md:grid-cols-3">
              {arc.map(([k, v]) => (
                <div key={k}>
                  <dt className="mb-2 text-sm text-[var(--brand-text)]/60">
                    {t(`brandView.${k}`)}
                  </dt>
                  <dd className="leading-relaxed text-[var(--brand-text)]/85">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </SubBlock>

        <SubBlock
          section="coreMessage"
          hasData={cmFields.length > 0}
          editing={editing}
          onEdit={onEdit}
          title={t('brandView.coreMessage')}
        >
          <dl
            className={cn(
              'grid gap-x-10 gap-y-8',
              cmFields.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
            )}
          >
            {cmFields.map(([k, v]) => (
              <div key={k}>
                <dt className="mb-2 text-sm text-[var(--brand-text)]/60">{t(`brandView.${k}`)}</dt>
                <dd className="text-lg leading-snug">{v}</dd>
              </div>
            ))}
          </dl>
        </SubBlock>

        <SubBlock
          section="pillars"
          hasData={pillars.length > 0}
          editing={editing}
          onEdit={onEdit}
          title={t('brandView.pillars')}
        >
          <ol className="grid gap-x-12 gap-y-10 md:grid-cols-2">
            {pillars.map((p, i) => (
              <li key={i} className="grid grid-cols-[2.5rem_1fr] gap-x-2">
                <span className="pt-1 text-sm tabular-nums text-[var(--brand-text)]/60">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h4 className="text-2xl leading-tight" style={HEADING_FONT}>
                    {p.value}
                  </h4>
                  {p.description && (
                    <p className="mt-2 leading-relaxed text-[var(--brand-text)]/70">
                      {p.description}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </SubBlock>
      </ChapterBody>
    </section>
  );
};

export const BackCover: React.FC<{
  guideline: BrandGuideline;
  canConnect: boolean;
  connecting: boolean;
  onConnect: () => void;
  onShare?: () => void;
}> = ({ guideline: g, canConnect, connecting, onConnect, onShare }) => {
  const { t } = useTranslation();
  const name = g.identity?.name || g.name || '';
  const tagline = g.identity?.tagline || g.tagline;
  return (
    <footer className="border-t border-[var(--brand-text)]/10 pb-16 pt-20 md:pb-20 md:pt-28">
      <div>
        <ChapterNumber number="" className="mb-5 md:mb-6" />
        <div>
          <p className="text-4xl leading-[1.02] tracking-tight md:text-6xl" style={HEADING_FONT}>
            {name}
          </p>
          {tagline && (
            <p className="mt-4 max-w-[48ch] text-lg text-[var(--brand-text)]/70">{tagline}</p>
          )}
          {(canConnect || onShare) && (
            <div className="mt-12 grid max-w-[68ch] gap-8 sm:grid-cols-2">
              {canConnect && (
                <div>
                  <p className="mb-4 text-sm leading-relaxed text-[var(--brand-text)]/70">
                    {t('brandbook.back.connectBody')}
                  </p>
                  <button
                    type="button"
                    onClick={onConnect}
                    disabled={connecting}
                    className={cn(
                      'inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-text)] transition-opacity duration-150 ease-out hover:opacity-90 disabled:cursor-default disabled:opacity-60',
                      FOCUS_RING
                    )}
                  >
                    <Plug size={14} aria-hidden />
                    {connecting
                      ? t('public.brand.guideline.connecting')
                      : t('brandbook.back.connect')}
                  </button>
                </div>
              )}
              {onShare && (
                <div>
                  <p className="mb-4 text-sm leading-relaxed text-[var(--brand-text)]/70">
                    {t('brandbook.back.shareBody')}
                  </p>
                  <button type="button" onClick={onShare} className={cn(QUIET_BUTTON, 'h-10 px-4')}>
                    <Share2 size={14} aria-hidden />
                    {t('brandbook.back.share')}
                  </button>
                </div>
              )}
            </div>
          )}
          <p className="mt-20 text-xs text-[var(--brand-text)]/60">{t('brandbook.back.credit')}</p>
        </div>
      </div>
    </footer>
  );
};
