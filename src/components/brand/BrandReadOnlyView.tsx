/**
 * BrandReadOnlyView — the brand as a tight, read-only sidebar digest (ChatShell's
 * brand panel). The full page is the brandbook (`brand/brandbook/`); this file
 * also hosts the theme math every brand surface shares (`extractBrandTheme`).
 */
import React from 'react';
import { colord } from 'colord';
import { useTranslation } from '@/hooks/useTranslation';
import { toast } from 'sonner';
import { MicroTitle } from '@/components/ui/MicroTitle';
import type { BrandGuideline } from '@/lib/figma-types';
import { manifestoText } from '@/lib/brandManifesto';
import { copyToClipboard } from '@/utils/clipboard';
import { fontFamilyOf, fontStack } from './brand-shared-config';

export type BrandViewSection =
  | 'identity'
  | 'manifesto'
  | 'archetypes'
  | 'personas'
  | 'voiceValues'
  | 'colors'
  | 'typography'
  | 'guidelines';

export interface BrandReadOnlyViewProps {
  guideline: BrandGuideline;
  /** The digest is always compact; kept so call sites read as what they get. */
  compact?: true;
  /** Restrict which sections render. Default: all. */
  sections?: BrandViewSection[];
}

// ──────────────────────────────────────────────────────────────────────────────
// Accessibility + theming helpers (reusable)
// ──────────────────────────────────────────────────────────────────────────────

export function getRelativeLuminance(hex: string): number {
  // Normalize any CSS color (3-digit hex, rgb(), named) to 6-digit hex first —
  // the raw `.replace/.padEnd` below mis-parses '#fff' as '#fff000'.
  const c = colord(hex);
  const h = (c.isValid() ? c.toHex() : '#000000').replace('#', '').padEnd(6, '0');
  const rgb = [
    parseInt(h.substring(0, 2), 16) / 255,
    parseInt(h.substring(2, 4), 16) / 255,
    parseInt(h.substring(4, 6), 16) / 255,
  ].map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

export function getContrastRatio(l1: number, l2: number): number {
  const brightest = Math.max(l1, l2);
  const darkest = Math.min(l1, l2);
  return (brightest + 0.05) / (darkest + 0.05);
}

// WCAG AA contrast threshold for normal-size text.
const AA_TEXT = 4.5;

/** WCAG contrast ratio between two hex colors. */
function contrastHex(a: string, b: string): number {
  return getContrastRatio(getRelativeLuminance(a), getRelativeLuminance(b));
}

/**
 * Nudge `fg` (hue preserved) toward the bg's opposite luminance pole until it
 * clears `target` WCAG contrast on `bg`, re-saturating lightly so the brand hue
 * stays vivid instead of washing out. Snaps to pure ink only if unreachable.
 * This is what keeps brand accents/links readable instead of hard black/white.
 */
function ensureReadable(fg: string, bg: string, target = AA_TEXT): string {
  let c = colord(fg);
  if (!c.isValid()) c = colord('#888888');
  if (contrastHex(c.toHex(), bg) >= target) return c.toHex();
  const towardLight = colord(bg).isDark();
  for (let i = 0; i < 50; i++) {
    // Lighten/darken only — never saturate: re-saturating a near-neutral color
    // amplifies its residual hue into a hallucinated cast (black → rose).
    c = towardLight ? c.lighten(0.04) : c.darken(0.04);
    const hex = c.toHex();
    if (contrastHex(hex, bg) >= target) return hex;
    const b = c.brightness();
    if ((towardLight && b >= 0.98) || (!towardLight && b <= 0.02)) break;
  }
  return colord(bg).isDark() ? '#ffffff' : '#111111';
}

/** `fg` composited at `alpha` over `bg` — what `text-[var(--brand-text)]/60` really paints. */
function mixOver(fg: string, bg: string, alpha: number): string {
  const a = colord(fg).toRgb();
  const b = colord(bg).toRgb();
  const m = (x: number, y: number) => Math.round(x * alpha + y * (1 - alpha));
  return colord({ r: m(a.r, b.r), g: m(a.g, b.g), b: m(a.b, b.b) }).toHex();
}

// The page sets most secondary copy at 60% of --brand-text.
const MUTED_ALPHA = 0.6;

/**
 * Body ink for the canvas. `ensureReadable` alone stops at exactly 4.5:1 — on a
 * palette that is all near-black that's a washed mid-gray, and every `/60`
 * label on top of it fails AA. Push further (hue kept) until the MUTED tone
 * also clears AA, snapping to pure ink when the bg can't support it.
 */
function ensureReadableText(fg: string, bg: string): string {
  const ok = (hex: string) =>
    contrastHex(hex, bg) >= AA_TEXT && contrastHex(mixOver(hex, bg, MUTED_ALPHA), bg) >= AA_TEXT;
  let c = colord(ensureReadable(fg, bg, AA_TEXT));
  if (ok(c.toHex())) return c.toHex();
  const towardLight = colord(bg).isDark();
  for (let i = 0; i < 50; i++) {
    c = towardLight ? c.lighten(0.04) : c.darken(0.04);
    if (ok(c.toHex())) return c.toHex();
    const b = c.brightness();
    if ((towardLight && b >= 0.98) || (!towardLight && b <= 0.02)) break;
  }
  return towardLight ? '#ffffff' : '#111111';
}

/** Most chromatic, mid-luminance palette color — the brand's signature hue. */
function pickChromatic(hexes: string[]): string | undefined {
  return hexes
    .map((hex) => ({ hex, hsl: colord(hex).toHsl() }))
    .filter((x) => x.hsl.l > 10 && x.hsl.l < 90)
    .sort((a, b) => b.hsl.s - a.hsl.s)[0]?.hex;
}

/** Saturated & mid-luminance enough to serve as a UI accent (a pop, not ink). */
function isVivid(hex: string): boolean {
  const { s, l } = colord(hex).toHsl();
  return s >= 25 && l >= 20 && l <= 88;
}

export type BrandTheme = {
  accent: string;
  accentRgb: string;
  /** Readable text color to use ON the accent background (black or white, WCAG AA). */
  accentText: string;
  bg: string;
  surface: string;
  text: string;
  isCustomBg: boolean;
};

/**
 * Resolve a readable theme from a brand palette for a given visual mode.
 * Used by PublicBrandGuideline's light/dark/brand toggle. Exported so other
 * routes can theme themselves from a guideline without reimplementing the
 * contrast-fix logic.
 */
export function extractBrandTheme(
  guideline: BrandGuideline | null | undefined,
  mode: 'brand' | 'light' | 'dark' = 'brand'
): BrandTheme {
  const findByRole = (role: string) =>
    guideline?.colors?.find(
      (c) => c.role?.toUpperCase() === role || c.name?.toUpperCase() === role
    );
  const findByMatch = (keywords: string[]) =>
    guideline?.colors?.find((c) =>
      keywords.some((k) => c.name?.toLowerCase().includes(k) || c.role?.toLowerCase().includes(k))
    );

  const colors = guideline?.colors || [];
  const hexes = colors.map((c) => c.hex).filter(Boolean) as string[];

  // ── Accent: the brand's VIVID signature, not a base neutral. A black or
  // white tagged "primary" is ink/canvas — honor an explicit accent role only
  // when it's actually chromatic; otherwise take the most chromatic swatch. ──
  const roleAccent =
    findByRole('ACCENT')?.hex ||
    findByRole('PRIMARY')?.hex ||
    findByMatch(['brand', 'primary', 'accent', 'main'])?.hex;
  const accentRaw =
    (roleAccent && isVivid(roleAccent) ? roleAccent : undefined) ||
    pickChromatic(hexes) ||
    roleAccent ||
    hexes[0] ||
    '#888888';

  // Palette poles by luminance drive the light/dark derivations.
  const byLum = [...hexes].sort((a, b) => getRelativeLuminance(a) - getRelativeLuminance(b));
  const lightest = byLum[byLum.length - 1] || '#ffffff';
  const darkest = byLum[0] || '#0a0a0a';

  const accentHsl = colord(accentRaw).toHsl();
  // Grayscale brands shouldn't get a phantom color cast on their dark canvas.
  const tintS = accentHsl.s < 12 ? 0 : 16;

  let rBg: string;
  let rSurface: string;
  let rText: string;

  if (mode === 'light') {
    // Brand LIGHT theme: near-white canvas, darkest brand ink for text.
    rBg = getRelativeLuminance(lightest) > 0.75 ? lightest : '#ffffff';
    rSurface = colord(rBg).darken(0.05).toHex();
    rText = ensureReadableText(darkest, rBg);
  } else if (mode === 'dark') {
    // Brand DARK theme: near-black canvas subtly tinted with the brand hue,
    // light ink lifted to AA. This is what the app renders in dark mode.
    rBg = colord({ h: accentHsl.h, s: tintS, l: 7 }).toHex();
    rSurface = colord({ h: accentHsl.h, s: Math.min(tintS, 14), l: 12 }).toHex();
    rText = ensureReadableText(lightest, rBg);
  } else {
    // 'brand' — honor declared tokens, falling back to the palette's poles,
    // then enforce contrast so a self-declared theme still reads.
    const bgTok =
      findByRole('BACKGROUND') || findByRole('BG') || findByMatch(['background', 'canvas', 'bg']);
    const surfTok = findByRole('SURFACE') || findByRole('CARD') || findByMatch(['surface', 'card']);
    const textTok =
      findByRole('TEXT') || findByRole('HEADLINE') || findByMatch(['text', 'content', 'body']);
    rBg = bgTok?.hex || darkest || '#0a0a0a';
    const bgDark = colord(rBg).isDark();
    rSurface =
      surfTok?.hex ||
      (bgDark ? colord(rBg).lighten(0.06).toHex() : colord(rBg).darken(0.05).toHex());
    rText = ensureReadableText(textTok?.hex || (bgDark ? lightest : darkest), rBg);
  }

  // Surface must read as a distinct layer from the canvas.
  if (contrastHex(rSurface, rBg) < 1.08) {
    rSurface = colord(rBg).isDark()
      ? colord(rBg).lighten(0.06).toHex()
      : colord(rBg).darken(0.05).toHex();
  }

  const toRgb = (hex: string) => {
    const { r, g, b } = colord(hex).toRgb();
    return `${r}, ${g}, ${b}`;
  };

  // Accent is used both as a fill AND as text/icon on the canvas, so pin it to
  // AA against the resolved bg (hue preserved) — links/labels never wash out.
  const accent = ensureReadable(accentRaw, rBg, AA_TEXT);
  const accentText = contrastHex(accent, '#000000') >= AA_TEXT ? '#000000' : '#ffffff';

  return {
    accent,
    accentRgb: toRgb(accent),
    accentText,
    bg: rBg,
    surface: rSurface,
    text: rText,
    isCustomBg:
      mode === 'brand' && (!!findByRole('BACKGROUND') || !!findByMatch(['background', 'bg'])),
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Compact digest
// ──────────────────────────────────────────────────────────────────────────────

/** One titled block of the digest, separated from the previous by a hairline. */
const DigestBlock: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div className="flex flex-col gap-2 pt-4 mt-4 border-t border-border">
    <MicroTitle className="text-xs text-muted-foreground">{label}</MicroTitle>
    {children}
  </div>
);

const IdentityDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const identity = guideline.identity || {};
  if (!identity.description && !identity.tagline) return null;
  return (
    <DigestBlock label={t('brandView.identity')}>
      {identity.tagline && (
        <p className="text-xs font-medium text-foreground">{identity.tagline}</p>
      )}
      {identity.description && (
        <p className="text-xs text-muted-foreground leading-relaxed">{identity.description}</p>
      )}
    </DigestBlock>
  );
};

const ManifestoDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const fullText = manifestoText(guideline.strategy?.manifesto);
  if (!fullText) return null;
  return (
    <DigestBlock label={t('brandView.manifesto')}>
      <p className="text-xs text-muted-foreground italic leading-relaxed whitespace-pre-line line-clamp-6">
        &ldquo;{fullText}&rdquo;
      </p>
    </DigestBlock>
  );
};

const ArchetypesDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const archetypes = guideline.strategy?.archetypes || [];
  if (archetypes.length === 0) return null;
  return (
    <DigestBlock label={t('brandView.archetypes')}>
      <div className="flex flex-col gap-1.5">
        {archetypes.map((a, i) => (
          <div key={i} className="text-xs">
            <span className="font-medium text-foreground">{a.name}</span>
            {a.description && (
              <p className="text-2xs text-muted-foreground leading-snug mt-0.5 line-clamp-2">
                {a.description}
              </p>
            )}
          </div>
        ))}
      </div>
    </DigestBlock>
  );
};

const PersonasDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const personas = guideline.strategy?.personas || [];
  if (personas.length === 0) return null;
  return (
    <DigestBlock label={t('brandView.personas')}>
      <div className="flex flex-col gap-1.5">
        {personas.map((p, i) => (
          <div key={i} className="text-xs">
            <span className="font-medium text-foreground">
              {p.name}
              {p.age ? `, ${p.age}` : ''}
            </span>
            {p.traits && p.traits.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {p.traits.slice(0, 4).map((trait, idx) => (
                  <span
                    key={idx}
                    className="px-1.5 py-0.5 rounded-full border border-border bg-muted text-2xs text-muted-foreground"
                  >
                    {trait}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </DigestBlock>
  );
};

const VoiceDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const voiceValues = guideline.strategy?.voiceValues || [];
  // Copy examples share this block: voiceValues describe the tone, these show it.
  const copyExamples = (guideline.strategy?.copyExamples || []).filter((c) => c.text);
  if (voiceValues.length === 0 && copyExamples.length === 0) return null;
  return (
    <DigestBlock label={t('brandView.voice')}>
      <div className="flex flex-col gap-1.5">
        {voiceValues.map((v, i) => (
          <div key={i} className="text-xs">
            <span className="font-medium text-foreground">{v.title}</span>
            {v.description && (
              <p className="text-2xs text-muted-foreground leading-snug mt-0.5 line-clamp-2">
                {v.description}
              </p>
            )}
          </div>
        ))}
        {copyExamples.map((c, i) => (
          <p key={`copy-${i}`} className="text-2xs text-muted-foreground leading-snug italic">
            "{c.text}"
          </p>
        ))}
      </div>
    </DigestBlock>
  );
};

const ColorsDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const colors = guideline.colors || [];
  if (colors.length === 0) return null;
  const copy = (hex: string) => {
    copyToClipboard(hex);
    toast.success(t('brandView.copied', { hex }));
  };
  return (
    <DigestBlock label={t('brandView.colors')}>
      <div className="grid grid-cols-6 gap-1.5">
        {colors.slice(0, 12).map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => copy(c.hex)}
            className="aspect-square rounded border border-border cursor-pointer hover:border-ring transition-colors"
            style={{ backgroundColor: c.hex }}
            title={`${c.name || ''} ${c.hex}`.trim()}
          />
        ))}
      </div>
    </DigestBlock>
  );
};

const TypographyDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const typography = guideline.typography || [];
  if (typography.length === 0) return null;
  return (
    <DigestBlock label={t('brandView.typography')}>
      <div className="flex flex-col gap-1">
        {typography.map((font, i) => (
          <div key={i} className="flex items-baseline justify-between gap-2 text-xs">
            <span
              className="font-medium text-foreground truncate"
              style={{ fontFamily: fontStack(fontFamilyOf(font)) }}
            >
              {fontFamilyOf(font)}
            </span>
            <span className="text-2xs text-muted-foreground shrink-0">{font.role}</span>
          </div>
        ))}
      </div>
    </DigestBlock>
  );
};

const GuidelinesDigest: React.FC<{ guideline: BrandGuideline }> = ({ guideline }) => {
  const { t } = useTranslation();
  const g = guideline.guidelines || {};
  if (!(g.voice || g.dos?.length || g.donts?.length)) return null;
  return (
    <DigestBlock label={t('brandView.guidelines')}>
      {g.voice && (
        <p className="text-2xs text-muted-foreground italic leading-snug mb-2">"{g.voice}"</p>
      )}
      {g.dos && g.dos.length > 0 && (
        <ul className="space-y-1 mb-2">
          {g.dos.slice(0, 5).map((item, i) => (
            <li key={i} className="flex gap-2 text-2xs text-muted-foreground">
              <span className="mt-1.5 w-1 h-1 rounded-full bg-success shrink-0" />
              <span className="leading-snug">{item}</span>
            </li>
          ))}
        </ul>
      )}
      {g.donts && g.donts.length > 0 && (
        <ul className="space-y-1">
          {g.donts.slice(0, 5).map((item, i) => (
            <li key={i} className="flex gap-2 text-2xs text-muted-foreground">
              <span className="mt-1.5 w-1 h-1 rounded-full bg-destructive shrink-0" />
              <span className="leading-snug">{item}</span>
            </li>
          ))}
        </ul>
      )}
    </DigestBlock>
  );
};

/** Render order is fixed; `sections` only filters. */
const DIGEST: Array<[BrandViewSection, React.FC<{ guideline: BrandGuideline }>]> = [
  ['identity', IdentityDigest],
  ['manifesto', ManifestoDigest],
  ['archetypes', ArchetypesDigest],
  ['personas', PersonasDigest],
  ['voiceValues', VoiceDigest],
  ['colors', ColorsDigest],
  ['typography', TypographyDigest],
  ['guidelines', GuidelinesDigest],
];

export const BrandReadOnlyView: React.FC<BrandReadOnlyViewProps> = ({ guideline, sections }) => {
  if (!guideline) return null;
  const enabled = sections ? new Set(sections) : null;
  return (
    <div className="flex flex-col">
      {DIGEST.filter(([id]) => !enabled || enabled.has(id)).map(([id, View]) => (
        <View key={id} guideline={guideline} />
      ))}
    </div>
  );
};
