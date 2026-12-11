/**
 * FontSpecimenCard — the compact sibling of `TypeSpecimen`: one brand family
 * set in its own face at summary size (cockpit brandbook). Same loader, same
 * weight/role helpers as the full chapter, so both read the data identically.
 *
 * It says when the face did NOT arrive: a family that isn't on Google Fonts
 * falls back to the system stack, and a specimen drawn in Arial while labelled
 * "Neue Haas" is the one lie a type specimen can't tell.
 */
import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuidelineTypography } from '@/lib/figma-types';
import { fontFamilyOf, fontStack } from '@/components/brand/brand-shared-config';
import { useGoogleFonts } from '@/components/brand/guidelines/preview/useBrandFonts';
import { fontRoleLabel, weightOfStyle } from './TypeSpecimen';

type LoadState = 'loading' | 'ready' | 'fallback';

// Faces every OS ships: never fetched as webfonts, so `fonts.load` finds no
// @font-face for them and would cry "fallback" while they render fine.
const SYSTEM_FACES =
  /^(arial|helvetica( neue)?|times( new roman)?|georgia|verdana|courier( new)?|system-ui|sans-serif|serif|monospace)$/i;

/** Resolves once the browser has (or definitively hasn't) got the face. */
function useFontLoadState(family: string, weight: number): LoadState {
  const [state, setState] = useState<{ key: string; value: LoadState }>({
    key: '',
    value: 'loading',
  });
  const key = `${family}|${weight}`;
  useEffect(() => {
    if (!family || typeof document === 'undefined' || !document.fonts) return;
    if (SYSTEM_FACES.test(family.trim())) return;
    let alive = true;
    const spec = `${weight} 32px "${family.replace(/"/g, '')}"`;
    // The Google CSS <link> lands async; give it a beat before judging.
    const timer = window.setTimeout(() => {
      document.fonts
        .load(spec)
        .then((faces) => {
          if (alive) setState({ key, value: faces.length > 0 ? 'ready' : 'fallback' });
        })
        .catch(() => alive && setState({ key, value: 'fallback' }));
    }, 600);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [family, weight, key]);
  if (SYSTEM_FACES.test(family.trim())) return 'ready';
  return state.key === key ? state.value : 'loading';
}

export const FontSpecimenCard: React.FC<{
  font: BrandGuidelineTypography;
  /** Line set in the face — the brand's own words read better than a pangram. */
  sample?: string;
  className?: string;
}> = ({ font, sample, className }) => {
  const { t, tOr } = useTranslation();
  const family = fontFamilyOf(font) || '';
  useGoogleFonts(family ? [family] : []);
  const stack = fontStack(family);
  const base = weightOfStyle(font.style) ?? 400;
  const declared = [
    ...(font.weights || []),
    ...((font.availableStyles || []).map(weightOfStyle).filter(Boolean) as number[]),
  ];
  const weights = [...new Set(declared)].sort((a, b) => a - b);
  const role = fontRoleLabel(font.role, tOr);
  const load = useFontLoadState(family, base);

  return (
    <article className={cn('flex min-w-0 flex-col gap-3', className)}>
      <div className="flex items-end gap-4 min-w-0">
        <span
          aria-hidden
          className={cn(
            'text-6xl leading-[0.85] tracking-tight text-foreground transition-opacity duration-200',
            load === 'loading' && 'opacity-40'
          )}
          style={{ fontFamily: stack, fontWeight: base }}
        >
          Aa
        </span>
        <div className="min-w-0 pb-0.5">
          <h4 className="truncate text-sm font-medium text-foreground">{family}</h4>
          <p className="truncate text-xs text-muted-foreground">
            {[role, weights.length > 1 ? weights.join(' · ') : font.style]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>
      {sample && (
        <p
          className="line-clamp-2 text-lg leading-snug text-foreground/85 break-words"
          style={{ fontFamily: stack, fontWeight: base }}
        >
          {sample}
        </p>
      )}
      {load === 'fallback' && (
        <p className="text-xs text-muted-foreground">{t('cockpit.brandbook.type.fallback')}</p>
      )}
    </article>
  );
};
