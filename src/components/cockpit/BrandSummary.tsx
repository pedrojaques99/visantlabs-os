/**
 * BrandSummary — the brandbook at a glance on the cockpit: logo, palette, the
 * brand's real type set live, and how it speaks. What the brand IS, before what
 * to make with it.
 *
 * Composition only — every piece is the brandbook's own: `LogoPlate` (plate the
 * logo's pixels ask for), `Swatch` band (WCAG ink, click copies), and the two
 * compact siblings of the type/voice chapters (`FontSpecimenCard`,
 * `VoiceSummary`). Nothing here draws brand data its own way.
 *
 * Three-way state, never merged: the detail failed → ErrorState with retry; the
 * detail is still the list placeholder (no strategy/typography yet) → skeleton;
 * a block with no data → a one-line gap that opens the editor. A failed fetch
 * must never read as "this brand has no fonts".
 */
import React, { useMemo } from 'react';
import { ChevronRight, Plus } from '@/lib/ui/icons';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/ErrorState';
import { SkeletonLoader } from '@/components/ui/SkeletonLoader';
import { useTranslation } from '@/hooks/useTranslation';
import { cn } from '@/lib/utils';
import type { BrandGuideline } from '@/lib/figma-types';
import { getBrandLogoUrl } from '@/utils/brandLogo';
import { fontFamilyOf } from '@/components/brand/brand-shared-config';
import { LogoPlate } from '@/components/brand/brandbook/LogoPlate';
import { Swatch } from '@/components/brand/brandbook/Swatch';
import { FontSpecimenCard } from '@/components/brand/brandbook/FontSpecimenCard';
import { VoiceSummary, hasVoiceData } from '@/components/brand/brandbook/VoiceSummary';

const MAX_COLORS = 6;
const MAX_FONTS = 2;

// Display faces lead: the specimen should open on the face that carries the brand.
const ROLE_ORDER: Record<string, number> = {
  display: 0,
  heading: 1,
  headline: 1,
  title: 1,
  primary: 2,
  body: 3,
  text: 3,
  secondary: 4,
};

interface BrandSummaryProps {
  guideline?: BrandGuideline | null;
  /** The detail is not in yet (or only the list row stands in for it). */
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Opens the full brandbook. */
  onOpen: () => void;
  /** Opens the guideline editor (fills a gap). */
  onEdit: () => void;
  onAddLogo: () => void;
  className?: string;
}

const BlockLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="mb-3 text-xs text-muted-foreground">{children}</p>
);

/** A block with no data: says what's missing and is the way to add it. */
const Gap: React.FC<{ label: string; onClick: () => void; className?: string }> = ({
  label,
  onClick,
  className,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(
      'flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-4 py-6 text-xs text-muted-foreground transition-colors hover:border-ring hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      className
    )}
  >
    <Plus size={12} aria-hidden />
    {label}
  </button>
);

export const BrandSummary: React.FC<BrandSummaryProps> = ({
  guideline,
  loading,
  error,
  onRetry,
  onOpen,
  onEdit,
  onAddLogo,
  className,
}) => {
  const { t } = useTranslation();

  const logoUrl = guideline ? getBrandLogoUrl(guideline, 'primary') : undefined;
  const brandName = guideline?.identity?.name || guideline?.name || '';

  const colors = useMemo(() => {
    const seen = new Set<string>();
    return [...(guideline?.colors ?? [])]
      .sort((a, b) => (a.usageRank ?? 99) - (b.usageRank ?? 99))
      .filter((c) => {
        const hex = c.hex?.toLowerCase();
        if (!hex || seen.has(hex)) return false;
        seen.add(hex);
        return true;
      });
  }, [guideline]);

  const fonts = useMemo(() => {
    const seen = new Set<string>();
    return [...(guideline?.typography ?? [])]
      .filter((f) => {
        const fam = fontFamilyOf(f)?.toLowerCase();
        if (!fam || seen.has(fam)) return false;
        seen.add(fam);
        return true;
      })
      .sort(
        (a, b) =>
          (ROLE_ORDER[a.role?.toLowerCase() ?? ''] ?? 5) -
          (ROLE_ORDER[b.role?.toLowerCase() ?? ''] ?? 5)
      );
  }, [guideline]);

  const headingFamily = fonts[0] ? fontFamilyOf(fonts[0]) : undefined;
  // The brand's own words read better in a specimen than a pangram.
  const sample = guideline?.identity?.tagline || brandName;

  const header = (
    <div className="mb-5 flex items-center justify-between gap-3">
      <h3 className="text-sm font-medium tracking-tight text-foreground">
        {t('cockpit.brandbook.title')}
      </h3>
      {!error && (
        <Button variant="surface" size="xs" onClick={onOpen} className="gap-1.5">
          {t('cockpit.brandbook.open')}
          <ChevronRight size={12} />
        </Button>
      )}
    </div>
  );

  if (error && !guideline) {
    return (
      <section data-vsn-region="brandbook" className={className}>
        {header}
        <ErrorState description={t('cockpit.brandbook.loadError')} onRetry={onRetry} />
      </section>
    );
  }

  if (loading || !guideline) {
    return (
      <section data-vsn-region="brandbook" aria-busy className={className}>
        {header}
        <div className="grid gap-6 lg:grid-cols-12">
          <SkeletonLoader height="9rem" className="lg:col-span-3 rounded-md" />
          <SkeletonLoader height="9rem" className="lg:col-span-4 rounded-md" />
          <SkeletonLoader height="9rem" className="lg:col-span-5 rounded-md" />
          <SkeletonLoader height="5rem" className="lg:col-span-12 rounded-md" />
        </div>
      </section>
    );
  }

  const shownColors = colors.slice(0, MAX_COLORS);
  const extraColors = colors.length - shownColors.length;

  return (
    <section
      data-vsn-region="brandbook"
      aria-label={t('cockpit.brandbook.title')}
      className={className}
    >
      {header}
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-12">
        {/* Logo */}
        <div className="min-w-0 lg:col-span-3">
          <BlockLabel>{t('brandView.logos')}</BlockLabel>
          {logoUrl ? (
            <button
              type="button"
              onClick={onAddLogo}
              title={t('cockpit.changeLogo')}
              aria-label={t('cockpit.changeLogo')}
              className="block w-full rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogoPlate
                url={logoUrl}
                alt={brandName}
                className="h-28 w-full p-5 lg:h-auto lg:aspect-[4/3] lg:p-6"
              />
            </button>
          ) : (
            <Gap
              label={t('cockpit.brandbook.logo.add')}
              onClick={onAddLogo}
              className="h-28 lg:h-auto lg:aspect-[4/3]"
            />
          )}
        </div>

        {/* Colors */}
        <div className="min-w-0 lg:col-span-4">
          <BlockLabel>{t('brandView.colors')}</BlockLabel>
          {shownColors.length > 0 ? (
            <>
              <div className="flex h-28 w-full overflow-hidden lg:h-auto lg:aspect-[4/3] rounded-md ring-1 ring-inset ring-border">
                {shownColors.map((c, i) => (
                  <Swatch
                    key={`${c.hex}-${i}`}
                    color={c}
                    variant="band"
                    // The lead color gets the room: a palette is a hierarchy, not a row of equals.
                    grow={i === 0 ? 2 : 1}
                  />
                ))}
              </div>
              {extraColors > 0 && (
                <button
                  type="button"
                  onClick={onOpen}
                  className="mt-2 text-xs tabular-nums text-muted-foreground transition-colors hover:text-foreground"
                >
                  {t('cockpit.brandbook.colors.more', { n: extraColors })}
                </button>
              )}
            </>
          ) : (
            <Gap
              label={t('cockpit.brandbook.colors.add')}
              onClick={onEdit}
              className="h-28 lg:h-auto lg:aspect-[4/3]"
            />
          )}
        </div>

        {/* Typography — the real faces, loaded */}
        <div className="min-w-0 lg:col-span-5">
          <BlockLabel>{t('brandView.typography')}</BlockLabel>
          {fonts.length > 0 ? (
            <div className="flex flex-col divide-y divide-border">
              {fonts.slice(0, MAX_FONTS).map((f, i) => (
                <FontSpecimenCard
                  key={`${fontFamilyOf(f)}-${i}`}
                  font={f}
                  sample={i === 0 ? sample : undefined}
                  className={cn(
                    i > 0 && 'pt-4',
                    i < Math.min(fonts.length, MAX_FONTS) - 1 && 'pb-4'
                  )}
                />
              ))}
            </div>
          ) : (
            <Gap label={t('cockpit.brandbook.type.add')} onClick={onEdit} className="py-12" />
          )}
        </div>

        {/* Tone of voice */}
        <div className="min-w-0 border-t border-border pt-6 lg:col-span-12">
          <BlockLabel>{t('brandView.voice')}</BlockLabel>
          {hasVoiceData(guideline) ? (
            <VoiceSummary guideline={guideline} headingFamily={headingFamily} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-prose text-sm text-muted-foreground">
                {t('cockpit.brandbook.voice.empty')}
              </p>
              <Button variant="surface" size="xs" onClick={onEdit} className="gap-1.5">
                <Plus size={12} aria-hidden />
                {t('cockpit.brandbook.voice.add')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
