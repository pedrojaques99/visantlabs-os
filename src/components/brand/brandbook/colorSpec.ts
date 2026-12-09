/**
 * Print/screen values and contrast grades for a brand color. Pure math over the
 * existing color utils — no second converter.
 */
import { colord } from 'colord';
import {
  hexToRgb,
  hexToCmyk,
  getContrastRatioPublic,
  checkWCAGCompliance,
} from '@/utils/colorUtils';
import type { BrandGuidelineColor } from '@/lib/figma-types';

export function normalizeHex(hex?: string): string | null {
  if (!hex) return null;
  const c = colord(hex.startsWith('#') || !/^[0-9a-f]{3,8}$/i.test(hex) ? hex : `#${hex}`);
  return c.isValid() ? c.toHex().toUpperCase() : null;
}

export interface ColorSpec {
  hex: string;
  rgb: string;
  cmyk: string;
  /** true when CMYK came from the brand's data; false = computed from HEX. */
  cmykFromData: boolean;
}

export function colorSpec(color: Pick<BrandGuidelineColor, 'hex' | 'cmyk'>): ColorSpec | null {
  const hex = normalizeHex(color.hex);
  if (!hex) return null;
  const [r, g, b] = hexToRgb(hex.slice(0, 7));
  const cm = color.cmyk ?? hexToCmyk(hex.slice(0, 7));
  return {
    hex,
    rgb: `${r} ${g} ${b}`,
    cmyk: `${cm.c} ${cm.m} ${cm.y} ${cm.k}`,
    cmykFromData: !!color.cmyk,
  };
}

export type ContrastGrade = 'AAA' | 'AA' | 'AA18' | 'fail';

export function contrastGrade(ratio: number): ContrastGrade {
  const w = checkWCAGCompliance(ratio);
  if (w.normalAAA) return 'AAA';
  if (w.normalAA) return 'AA';
  if (w.largeAA) return 'AA18';
  return 'fail';
}

export interface ContrastPair {
  bg: { hex: string; name?: string };
  fg: { hex: string; name?: string };
  ratio: number;
  grade: ContrastGrade;
}

/**
 * For each brand color used as a background, the palette color that reads best
 * on it. When the palette has nothing readable (or one color), pure black/white
 * stand in — named as such, so the page never pretends they're brand colors.
 */
export function bestContrastPairs(
  colors: Array<{ hex: string; name?: string }>,
  inkNames: { black: string; white: string }
): ContrastPair[] {
  const unique = new Map<string, { hex: string; name?: string }>();
  for (const c of colors) {
    const hex = normalizeHex(c.hex);
    if (hex && !unique.has(hex)) unique.set(hex, { hex, name: c.name });
  }
  const list = [...unique.values()];
  const inks = [
    { hex: '#000000', name: inkNames.black },
    { hex: '#FFFFFF', name: inkNames.white },
  ];
  return list.map((bg) => {
    const candidates = list.filter((c) => c.hex !== bg.hex);
    let best = candidates
      .map((fg) => ({ fg, ratio: getContrastRatioPublic(fg.hex, bg.hex) }))
      .sort((a, b) => b.ratio - a.ratio)[0];
    if (!best || best.ratio < 4.5) {
      const ink = inks
        .map((fg) => ({ fg, ratio: getContrastRatioPublic(fg.hex, bg.hex) }))
        .sort((a, b) => b.ratio - a.ratio)[0];
      if (!best || ink.ratio > best.ratio) best = ink;
    }
    const ratio = Math.round(best.ratio * 10) / 10;
    return { bg, fg: best.fg, ratio, grade: contrastGrade(ratio) };
  });
}
