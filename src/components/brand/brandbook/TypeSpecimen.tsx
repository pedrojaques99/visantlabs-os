/**
 * TypeSpecimen — one brand family, set live in its own face: the big "Aa",
 * the character set, the weights the brand declares. Loads the family itself
 * (same Google Fonts loader the page uses), so it never shows a fallback by
 * accident; the stack still ends in a generic face if the font isn't hosted.
 */
import React from 'react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuidelineTypography } from '@/lib/figma-types';
import { fontFamilyOf, fontStack } from '@/components/brand/brand-shared-config';
import { useGoogleFonts } from '@/components/brand/guidelines/preview/useBrandFonts';

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const DIGITS = '0123456789 &?!@%';

const STYLE_WEIGHT: Record<string, number> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
};

export function weightOfStyle(style?: string): number | undefined {
  if (!style) return undefined;
  return STYLE_WEIGHT[style.toLowerCase().replace(/[\s-]/g, '')];
}

/** Roles are stored in English (`heading`, `body`); custom ones show as written. */
export function fontRoleLabel(
  role: string | undefined,
  tOr: (key: string, fallback: string) => string
): string {
  const raw = role?.trim();
  if (!raw) return '';
  return tOr(`brandbook.type.role.${raw.toLowerCase()}`, raw);
}

export const TypeSpecimen: React.FC<{
  font: BrandGuidelineTypography;
  className?: string;
}> = ({ font, className }) => {
  const { t, tOr } = useTranslation();
  const family = fontFamilyOf(font) || '';
  const role = fontRoleLabel(font.role, tOr);
  useGoogleFonts(family ? [family] : []);
  const stack = fontStack(family);
  const declared = [
    ...(font.weights || []),
    ...((font.availableStyles || []).map(weightOfStyle).filter(Boolean) as number[]),
  ];
  const base = weightOfStyle(font.style);
  const weights = [...new Set(declared.length ? declared : base ? [base] : [])].sort(
    (a, b) => a - b
  );

  return (
    <article className={cn('grid grid-cols-12 gap-x-6 gap-y-10', className)}>
      <div className="col-span-12 md:col-span-5">
        <p
          aria-hidden
          className="text-[9rem] leading-[0.8] tracking-tight md:text-[12rem]"
          style={{ fontFamily: stack, fontWeight: base }}
        >
          Aa
        </p>
        <div className="mt-8 space-y-1">
          <h3 className="text-2xl font-medium" style={{ fontFamily: stack }}>
            {family}
          </h3>
          <p className="text-sm text-[var(--brand-text)]/60">
            {[role, font.style].filter(Boolean).join(' · ')}
          </p>
        </div>
      </div>
      <div
        className="col-span-12 space-y-6 md:col-span-7 md:pt-4"
        style={{ fontFamily: stack, fontWeight: base }}
      >
        <p className="break-words text-2xl leading-snug md:text-3xl">{UPPER}</p>
        <p className="break-words text-2xl leading-snug md:text-3xl">{LOWER}</p>
        <p className="text-2xl leading-snug tabular-nums md:text-3xl">{DIGITS}</p>
        {weights.length > 0 && (
          <div className="pt-4">
            <p
              className="mb-3 text-xs text-[var(--brand-text)]/60"
              style={{ fontFamily: 'var(--bb-chrome)' }}
            >
              {t('brandbook.type.weights')}
            </p>
            <ul className="flex flex-wrap gap-x-8 gap-y-3">
              {weights.map((w) => (
                <li key={w} className="text-xl" style={{ fontWeight: w }}>
                  Aa <span className="text-sm tabular-nums text-[var(--brand-text)]/60">{w}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
};
