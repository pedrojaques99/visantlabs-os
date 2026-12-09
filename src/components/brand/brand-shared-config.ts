/**
 * brand-shared-config.ts — Single source of truth for brand section metadata
 * shared between admin (BrandGuidelinesPage) and public (PublicBrandGuideline).
 *
 * Both pages derive their tabs, icons, section visibility, and download utils from here.
 */

import {
  FileText,
  Compass,
  Image as ImageIcon,
  Palette,
  Type,
  Tag,
  Layers,
  ShieldCheck,
  Link,
  BookOpen,
  Blend,
  Layers2,
  Zap,
  Frame,
  MessageCircle,
  User,
  Diamond,
  MessageSquare,
  LayoutTemplate,
  Globe,
  Smartphone,
} from '@/lib/ui/icons';
import type { BrandViewSection } from './BrandReadOnlyView';
import type { BrandGuideline } from '@/lib/figma-types';
import { colord } from 'colord';
import { getBrandLogoUrl, getBrandInitial } from '@/utils/brandLogo';

// ── Icon Map ────────────────────────────────────────────────────────────────

export const SECTION_ICON_MAP: Record<
  string,
  React.ComponentType<{ size?: number; className?: string }>
> = {
  identity: FileText,
  strategy: Compass,
  logos: ImageIcon,
  colors: Palette,
  typography: Type,
  tags: Tag,
  tokens: Layers,
  editorial: FileText,
  media: ImageIcon,
  accessibility: ShieldCheck,
  knowledge: BookOpen,
  figma: Link,
  gradients: Blend,
  shadows: Layers2,
  motion: Zap,
  borders: Frame,
  manifesto: BookOpen,
  archetypes: Diamond,
  mensagem_central: MessageSquare,
  voice: MessageCircle,
  personas: User,
  preview: LayoutTemplate,
  'design-system-output': Layers,
};

// ── Section visibility per context ──────────────────────────────────────────

export interface SectionVisibility {
  admin: boolean;
  public: boolean;
  label: string;
}

export const SECTION_VISIBILITY: Record<string, SectionVisibility> = {
  identity: { admin: true, public: true, label: 'Identity' },
  manifesto: { admin: true, public: true, label: 'Manifesto' },
  archetypes: { admin: true, public: true, label: 'Archetypes' },
  mensagem_central: { admin: true, public: false, label: 'Mensagem Central' },
  voice: { admin: true, public: true, label: 'Tone of Voice' },
  personas: { admin: true, public: true, label: 'Personas' },
  colors: { admin: true, public: true, label: 'Colors' },
  typography: { admin: true, public: true, label: 'Typography' },
  logos: { admin: true, public: true, label: 'Logos' },
  media: { admin: true, public: true, label: 'Media Kit' },
  editorial: { admin: true, public: true, label: 'Editorial' },
  tags: { admin: true, public: false, label: 'Tags' },
  tokens: { admin: true, public: false, label: 'Design Tokens' },
  gradients: { admin: true, public: true, label: 'Gradients' },
  shadows: { admin: true, public: true, label: 'Shadows' },
  borders: { admin: true, public: false, label: 'Borders' },
  motion: { admin: true, public: false, label: 'Motion' },
  accessibility: { admin: true, public: true, label: 'Accessibility' },
  knowledge: { admin: true, public: false, label: 'Knowledge' },
  figma: { admin: true, public: false, label: 'Figma' },
  preview: { admin: true, public: true, label: 'Preview' },
  'design-system-output': { admin: true, public: false, label: 'Design System Output' },
};

// ── Public page tab groups ──────────────────────────────────────────────────

export interface PublicTab {
  id: string;
  label: string;
  /** Chave i18n da aba (brandView.*); `label` fica só como fallback de dev. */
  labelKey: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  sections: BrandViewSection[];
}

export const PUBLIC_TABS: PublicTab[] = [
  {
    id: 'all',
    label: 'Overview',
    labelKey: 'brandView.tabOverview',
    icon: Globe,
    sections: [
      'identity',
      'coreMessage',
      'pillars',
      'manifesto',
      'archetypes',
      'personas',
      'voiceValues',
      'colors',
      'typography',
      'logos',
      'media',
      'guidelines',
    ],
  },
  {
    id: 'identity',
    label: 'Identity',
    labelKey: 'brandView.identity',
    icon: FileText,
    sections: ['identity', 'guidelines'],
  },
  {
    id: 'strategy',
    label: 'Strategy',
    labelKey: 'brandView.tabStrategy',
    icon: Compass,
    sections: [
      'coreMessage',
      'pillars',
      'manifesto',
      'archetypes',
      'personas',
      'voiceValues',
      'guidelines',
    ],
  },
  {
    id: 'colors',
    label: 'Colors',
    labelKey: 'brandView.colors',
    icon: Palette,
    sections: ['colors'],
  },
  {
    id: 'typography',
    label: 'Typography',
    labelKey: 'brandView.typography',
    icon: Type,
    sections: ['typography'],
  },
  {
    id: 'logos',
    label: 'Assets',
    labelKey: 'brandView.tabAssets',
    icon: ImageIcon,
    sections: ['logos'],
  },
  {
    id: 'media',
    label: 'Library',
    labelKey: 'brandView.tabLibrary',
    icon: ImageIcon,
    sections: ['media'],
  },
  {
    id: 'preview',
    label: 'Preview',
    labelKey: 'brandView.tabPreview',
    icon: Smartphone,
    sections: [],
  },
];

// ── Tab ↔ URL slug mapping ───────────────────────────────────────────────────
// Drives the per-tab dynamic route (public: /brand/:slug/<seg>, admin: ?tab=<seg>).
// `all` (Overview) is the base route — it has no segment. Slugs follow the tab
// *label* where it differs from the internal id (logos→assets, media→library).
export const TAB_SLUGS: Record<string, string> = {
  all: 'overview',
  identity: 'identity',
  strategy: 'strategy',
  colors: 'colors',
  typography: 'typography',
  logos: 'assets',
  media: 'library',
  preview: 'preview',
};

export const SLUG_TO_TAB: Record<string, string> = Object.fromEntries(
  Object.entries(TAB_SLUGS).map(([id, slug]) => [slug, id])
);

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

export function getBrandAvatar(g?: BrandGuideline | null): BrandAvatar {
  const colors = g?.colors || [];
  const primary = colors.find((c) => c.role?.toUpperCase() === 'PRIMARY') || colors[0];
  const bg = primary?.hex || '#888888';
  return {
    logoUrl: getBrandLogoUrl(g, 'primary'),
    initial: getBrandInitial(g),
    bg,
    fg: readableInk(bg),
  };
}
