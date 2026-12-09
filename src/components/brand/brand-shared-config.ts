/**
 * brand-shared-config.ts — brand helpers shared across the brandbook, the
 * cockpit and the list: downloads, the brand's primary color, readable ink,
 * font stacks, the avatar mark. (Chapter structure lives in brandbook/chapters.)
 */

import type { BrandGuideline } from '@/lib/figma-types';
import { colord } from 'colord';
import { getBrandLogoUrl, getBrandInitial } from '@/utils/brandLogo';

// ── Download utilities ──────────────────────────────────────────────────────

export function downloadBlob(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function triggerAssetDownload(url: string, filename: string) {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  } catch {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.target = '_blank';
    a.click();
  }
}

export function safeFileName(label?: string, fallback = 'asset'): string {
  return (label || fallback).replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
}

export function extFromUrl(url?: string): string {
  if (!url) return 'png';
  return url.split('.').pop()?.split('?')[0] || 'png';
}

// ── Brand avatar / default ────────────────────────────────────────────────────
// A brand's canonical "mark" for large display (hero lockup): the logo when
// present, otherwise a themed initial chip over the brand's primary color.
// Delegates logo/initial resolution to the shared `brandLogo` SSoT and only
// adds the AA-contrast color pair the initial chip needs.

export interface BrandAvatar {
  /** Logo image URL when the brand has one (primary > icon > first). */
  logoUrl?: string;
  /** Uppercase first letter fallback when there's no logo. */
  initial: string;
  /** Background for the initial chip — the brand's primary color. */
  bg: string;
  /** Foreground picked for AA contrast against `bg`. */
  fg: string;
}

const INK_DARK = '#111111';
const INK_LIGHT = '#ffffff';

function wcagLuminance(hex: string): number {
  // colord parses 3-digit hex, rgb() and named colors — the old hand parser
  // padded '#fff' into '#fff000' (yellow) and picked the wrong ink.
  const c = colord(hex);
  const { r, g, b } = (c.isValid() ? c : colord('#888888')).toRgb();
  const lin = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/**
 * Readable ink for text ON a solid color: whichever of near-black / white has
 * the HIGHER WCAG contrast ratio. The old `luminance > 0.5` cut put white on
 * mid-tone primaries (~2.6:1, fails AA) — the real crossover is ≈0.18.
 */
export function readableInk(hex: string): string {
  const L = wcagLuminance(hex);
  const darkInkContrast = (L + 0.05) / (wcagLuminance(INK_DARK) + 0.05);
  const lightInkContrast = 1.05 / (L + 0.05);
  return darkInkContrast >= lightInkContrast ? INK_DARK : INK_LIGHT;
}

/** Family name from a typography entry — the DB drifts between `family` and `fontFamily`. */
export function fontFamilyOf(font: unknown): string | undefined {
  const f = font as { family?: string; fontFamily?: string } | undefined;
  return f?.family || f?.fontFamily || undefined;
}

/**
 * CSS font stack that always ends in a generic family, so an unloaded or
 * misspelled brand font degrades to a sane face instead of the UA default.
 */
export function fontStack(family?: string, generic: 'sans-serif' | 'serif' = 'sans-serif'): string {
  const f = family?.trim();
  if (!f) return generic;
  if (/,/.test(f)) return f; // already a stack
  return `'${f.replace(/'/g, '')}', ${generic}`;
}

/**
 * The brand's primary color: the one whose role says "primary" (any casing,
 * pt "primária" included), else the first color. Normalized to `#rrggbb`;
 * undefined when there is no valid color. One resolver for the avatar, the
 * list cards and anything else that needs "the" brand color.
 */
export function resolvePrimaryColor(g?: Pick<BrandGuideline, 'colors'> | null): string | undefined {
  const colors = Array.isArray(g?.colors) ? g.colors : [];
  const hex = (colors.find((c) => /primar/i.test(c?.role || '')) ?? colors[0])?.hex;
  if (!hex) return undefined;
  const c = colord(hex.startsWith('#') ? hex : `#${hex}`);
  return c.isValid() ? c.toHex() : undefined;
}

export function getBrandAvatar(g?: BrandGuideline | null): BrandAvatar {
  const bg = resolvePrimaryColor(g) || '#888888';
  return {
    logoUrl: getBrandLogoUrl(g, 'primary'),
    initial: getBrandInitial(g),
    bg,
    fg: readableInk(bg),
  };
}
