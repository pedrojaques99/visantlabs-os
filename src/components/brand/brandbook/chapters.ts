/**
 * The brandbook's table of contents — single source for the index, the
 * scroll-spy, the deep links (/brand/:slug/:chapter, ?tab=) and the editors
 * each chapter opens. A chapter exists in the book only when the brand has
 * data for it; owners in edit mode also see the empty ones, as "+ Adicionar".
 */
import type { BrandGuideline } from '@/lib/figma-types';
import { manifestoText } from '@/lib/brandManifesto';

export type ChapterId =
  | 'brand'
  | 'logo'
  | 'colors'
  | 'typography'
  | 'voice'
  | 'imagery'
  | 'applications';

/**
 * Everything the section editor sheet can edit. The first block lives inside a
 * chapter; the second is reached from "Mais configurações" (owner ⋯ menu).
 */
export type BrandEditorSection =
  | 'identity'
  | 'manifesto'
  | 'coreMessage'
  | 'pillars'
  | 'logos'
  | 'colors'
  | 'typography'
  | 'guidelines'
  | 'voiceValues'
  | 'archetypes'
  | 'personas'
  | 'media'
  | 'graphicSystem'
  // ── Mais configurações ──
  | 'marketResearch'
  | 'colorThemes'
  | 'gradients'
  | 'shadows'
  | 'borders'
  | 'motion'
  | 'tokens'
  | 'accessibility'
  | 'tags'
  | 'knowledge'
  | 'figma'
  | 'designSystemOutput';

export const SETTINGS_SECTIONS: BrandEditorSection[] = [
  'marketResearch',
  'colorThemes',
  'gradients',
  'shadows',
  'borders',
  'motion',
  'tokens',
  'accessibility',
  'tags',
  'knowledge',
  'figma',
  'designSystemOutput',
];

/** i18n label per editable section (sheet title, edit menus, "+ Adicionar"). */
export const EDITOR_SECTION_LABEL_KEYS: Record<BrandEditorSection, string> = {
  identity: 'brandView.identity',
  manifesto: 'brandView.manifesto',
  coreMessage: 'brandView.coreMessage',
  pillars: 'brandView.pillars',
  logos: 'brandView.logos',
  colors: 'brandView.colors',
  typography: 'brandView.typography',
  guidelines: 'brandView.guidelines',
  voiceValues: 'brandView.voice',
  archetypes: 'brandView.archetypes',
  personas: 'brandView.personas',
  media: 'brandView.media',
  graphicSystem: 'brandEditor.graphicSystem',
  marketResearch: 'brandEditor.marketResearch',
  colorThemes: 'brandEditor.colorThemes',
  gradients: 'brandEditor.gradients',
  shadows: 'brandEditor.shadows',
  borders: 'brandEditor.borders',
  motion: 'brandEditor.motion',
  tokens: 'brandEditor.designTokens',
  accessibility: 'brandEditor.accessibility',
  tags: 'brandEditor.tags',
  knowledge: 'brandEditor.knowledge',
  figma: 'brandbook.section.figma',
  designSystemOutput: 'brandEditor.dsOutput',
};

export interface ChapterDef {
  id: ChapterId;
  /** URL segment: /brand/:slug/<slug> (public) or ?tab=<slug> (in-app). */
  slug: string;
  labelKey: string;
  /** Editors this chapter opens, in reading order. */
  sections: BrandEditorSection[];
}

export const CHAPTERS: ChapterDef[] = [
  {
    id: 'brand',
    slug: 'brand',
    labelKey: 'brandbook.chapter.brand',
    sections: ['identity', 'manifesto', 'coreMessage', 'pillars'],
  },
  { id: 'logo', slug: 'logo', labelKey: 'brandbook.chapter.logo', sections: ['logos'] },
  { id: 'colors', slug: 'colors', labelKey: 'brandbook.chapter.colors', sections: ['colors'] },
  {
    id: 'typography',
    slug: 'typography',
    labelKey: 'brandbook.chapter.typography',
    sections: ['typography'],
  },
  {
    id: 'voice',
    slug: 'voice',
    labelKey: 'brandbook.chapter.voice',
    sections: ['guidelines', 'voiceValues', 'archetypes', 'personas'],
  },
  {
    id: 'imagery',
    slug: 'imagery',
    labelKey: 'brandbook.chapter.imagery',
    sections: ['media', 'graphicSystem'],
  },
  {
    id: 'applications',
    slug: 'applications',
    labelKey: 'brandbook.chapter.applications',
    sections: [],
  },
];

/** Old tab slugs (pre-brandbook links in the wild) → chapter. */
const LEGACY_SLUGS: Record<string, ChapterId> = {
  overview: 'brand',
  identity: 'brand',
  strategy: 'brand',
  assets: 'logo',
  library: 'imagery',
  preview: 'applications',
};

export function chapterFromSlug(slug?: string | null): ChapterId | null {
  if (!slug) return null;
  const direct = CHAPTERS.find((c) => c.slug === slug);
  return direct?.id ?? LEGACY_SLUGS[slug] ?? null;
}

export function chapterDomId(id: ChapterId): string {
  return `chapter-${id}`;
}

/** Same emptiness rule the chapter bodies use to decide what to draw. */
export function sectionHasData(section: BrandEditorSection, g: BrandGuideline): boolean {
  const st = g.strategy;
  const gl = g.guidelines || {};
  switch (section) {
    case 'identity':
      return !!(g.identity?.name || g.identity?.tagline || g.identity?.description);
    case 'manifesto':
      return !!manifestoText(st?.manifesto);
    case 'coreMessage': {
      const cm = st?.coreMessage;
      return !!(cm?.product || cm?.differential || cm?.emotionalBond);
    }
    case 'pillars':
      return !!st?.pillars?.length;
    case 'logos':
      return (g.logos || []).some((l) => l.url);
    case 'colors':
      return !!g.colors?.length;
    case 'typography':
      return !!g.typography?.length;
    case 'guidelines':
      return !!(gl.voice || gl.dos?.length || gl.donts?.length || gl.imagery);
    case 'voiceValues':
      return !!st?.voiceValues?.length || (st?.copyExamples || []).some((c) => c.text);
    case 'archetypes':
      return !!st?.archetypes?.length;
    case 'personas':
      return !!st?.personas?.length;
    case 'media':
      // Curated applications live in chapter 07, not the imagery library.
      return !!g.media?.some((m) => m.role !== 'application');
    case 'graphicSystem': {
      const gs = st?.graphicSystem;
      return !!(
        gs?.patterns?.length ||
        gs?.grafisms?.length ||
        gs?.imageRules?.length ||
        gs?.editorialGrid
      );
    }
    default:
      return true;
  }
}

type Media = NonNullable<BrandGuideline['media']>[number];

/** The brand's curated applications (chapter 07), in book order. */
export function brandApplications(g: BrandGuideline): Media[] {
  return (g.media || []).filter((m) => m.role === 'application' && m.type === 'image' && !!m.url);
}

const isApplication = (g: BrandGuideline) => brandApplications(g).length > 0;

export function chapterHasData(id: ChapterId, g: BrandGuideline): boolean {
  switch (id) {
    case 'brand':
      return true; // the cover always exists — it carries the name
    case 'voice': {
      const gl = g.guidelines || {};
      return (
        !!(gl.voice || gl.dos?.length || gl.donts?.length) ||
        sectionHasData('voiceValues', g) ||
        sectionHasData('archetypes', g) ||
        sectionHasData('personas', g)
      );
    }
    case 'imagery':
      return (
        sectionHasData('media', g) || !!g.guidelines?.imagery || sectionHasData('graphicSystem', g)
      );
    case 'applications':
      return (
        isApplication(g) ||
        !!(g.colors?.length || (g.logos || []).some((l) => l.url) || g.identity?.name)
      );
    default: {
      const def = CHAPTERS.find((c) => c.id === id);
      return !!def?.sections.some((s) => sectionHasData(s, g));
    }
  }
}

export interface VisibleChapter extends ChapterDef {
  /** "01", "02"… — numbered after filtering, so the book never skips a number. */
  number: string;
  empty: boolean;
}

export function visibleChapters(g: BrandGuideline, showEmpty: boolean): VisibleChapter[] {
  return CHAPTERS.map((c) => ({ ...c, empty: !chapterHasData(c.id, g) }))
    .filter((c) => showEmpty || !c.empty)
    .map((c, i) => ({ ...c, number: String(i + 1).padStart(2, '0') }));
}

/**
 * Completeness rule (brandCompleteness.ts) → the editor that fixes it. Lets
 * the "N pendências" list jump straight to the right sheet.
 */
export const GAP_TO_SECTION: Record<string, BrandEditorSection> = {
  name: 'identity',
  tagline: 'identity',
  description: 'identity',
  colors_2: 'colors',
  colors_named: 'colors',
  colors_role: 'colors',
  typography: 'typography',
  logo: 'logos',
  logo_variants: 'logos',
  manifesto: 'manifesto',
  archetype: 'archetypes',
  persona: 'personas',
  voice_tone: 'guidelines',
  voice_dos: 'guidelines',
  voice_donts: 'guidelines',
  spacing: 'tokens',
  radius: 'tokens',
  shadow: 'shadows',
  border: 'borders',
  motion: 'motion',
  media: 'media',
  public_or_figma: 'figma',
};
