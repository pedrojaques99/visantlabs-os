/**
 * Canvas node registry — the single source of truth for node types.
 *
 * Everything that lists node types reads from here: the ReactFlow `nodeTypes`
 * map (see `nodeTypes.ts`, typed `Record<CanvasNodeType, …>`), the drag-and-drop
 * allowlist (`DROPPABLE_NODE_TYPES` in `utils/canvasConstants.ts`), "Export all",
 * the add-node palette (Cmd/Ctrl+K and right-click), and the left rail.
 *
 * Adding a node = one entry here + its component in `nodeTypes.ts` + its
 * creator in `useCanvasNodeCreation`. tsc fails if any of the three is missing.
 *
 * Visibility:
 * - `primary` → left rail + palette
 * - `more`    → palette only
 * - `legacy`  → still renders saved projects, never offered in menus
 * - `system`  → created by the app itself (e.g. generation results)
 *
 * Kept free of node components on purpose so unit tests (node env) can import it.
 */
import type { ComponentType } from 'react';
import {
  Pickaxe,
  ImageIcon,
  Video,
  FileText,
  Layers,
  MessageSquare,
  Palette,
  Lightbulb,
  Brush,
  Compass,
  Camera,
  Dna,
  Target,
  Grid3x3,
  Maximize2,
  Box,
  Pipette,
  Blocks,
  Braces,
  Table2,
  Workflow,
  Cpu,
  Film,
  Type,
} from '@/lib/ui/icons';

export type NodeCategory = 'generate' | 'input' | 'edit' | 'brand' | 'assistant' | 'advanced';
export type NodeVisibility = 'primary' | 'more' | 'legacy' | 'system';

/** Creator names exposed by `useCanvasNodeCreation`. */
export type NodeCreatorName =
  | 'addPromptNode'
  | 'addImageNode'
  | 'addMockupNode'
  | 'addVideoNode'
  | 'addTextNode'
  | 'addMergeNode'
  | 'addChatNode'
  | 'addBrandCoreNode'
  | 'addBrandNode'
  | 'addStrategyNode'
  | 'addBrandBatchNode'
  | 'addBrandKitNodes'
  | 'addShaderNode'
  | 'addUpscaleNode'
  | 'addUpscaleBicubicNode'
  | 'addDirectorNode'
  | 'addVideoInputNode'
  | 'addAngleNode'
  | 'addTextureNode'
  | 'addAmbienceNode'
  | 'addLuminanceNode'
  | 'addLogoNode'
  | 'addTextureFilterNode'
  | 'addStudio3DNode'
  | 'addColorExtractorNode'
  | 'addPDFNode'
  | 'addNodeBuilderNode'
  | 'addVariablesNode'
  | 'addDataNode'
  | 'addBatchRunnerNode'
  | 'addOutputNode';

export interface NodeRegistryEntry {
  /** i18n key of the visible name. */
  labelKey: string;
  /** i18n key of the one-line description shown in the palette. */
  descriptionKey: string;
  icon: ComponentType<{ size?: number; className?: string }>;
  category: NodeCategory;
  visibility: NodeVisibility;
  /** Hidden from menus without premium access. */
  premium?: boolean;
  /** Can be dragged from the rail onto the canvas. */
  droppable: boolean;
  /** Holds an image/video result that "Export all" should include. */
  exportable: boolean;
  /** Creator to call; undefined for nodes only the app creates. */
  create?: NodeCreatorName;
  /** Target handle used when auto-connecting from a source node (edge dropped on empty pane). */
  connectTargetHandle?: string;
  /** Rail click wires the first selected node into the new node (legacy toolbar behavior). */
  connectsFromSelection?: boolean;
  /** Keyboard hint shown in the palette (`mod` = ⌘ on Mac, Ctrl elsewhere). */
  shortcut?: string;
  /** Menu-only recipe that creates several nodes (no node component of its own). */
  recipe?: boolean;
  /** Width a new node opens at (px). The node keeps it until the user resizes. */
  defaultWidth?: number;
  /** Smallest width (px): CSS min-width and the resize control read the same number. */
  minWidth?: number;
  /** Smallest height (px) the resize control allows. */
  minHeight?: number;
}

const k = (type: string) => ({
  labelKey: `canvasNodeRegistry.${type}.label`,
  descriptionKey: `canvasNodeRegistry.${type}.description`,
});

export const NODE_REGISTRY = {
  // ── Primary: the daily set (usage: output/prompt/image/mockup lead by far) ──
  prompt: {
    defaultWidth: 400,
    minWidth: 320,
    minHeight: 200,
    ...k('prompt'),
    icon: Pickaxe,
    category: 'generate',
    visibility: 'primary',
    droppable: true,
    exportable: true,
    create: 'addPromptNode',
    connectTargetHandle: 'input-1',
    connectsFromSelection: true,
    shortcut: 'mod+P',
  },
  image: {
    defaultWidth: 300,
    minWidth: 220,
    minHeight: 160,
    ...k('image'),
    icon: ImageIcon,
    category: 'input',
    visibility: 'primary',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addImageNode',
  },
  mockup: {
    defaultWidth: 360,
    minWidth: 300,
    minHeight: 200,
    ...k('mockup'),
    icon: Camera,
    category: 'generate',
    visibility: 'primary',
    premium: true,
    droppable: true,
    exportable: true,
    create: 'addMockupNode',
    connectsFromSelection: true,
    shortcut: 'mod+M',
  },
  video: {
    defaultWidth: 400,
    minWidth: 320,
    minHeight: 200,
    ...k('video'),
    icon: Video,
    category: 'generate',
    visibility: 'primary',
    premium: true,
    droppable: true,
    exportable: true,
    create: 'addVideoNode',
    connectTargetHandle: 'input-1',
  },
  text: {
    defaultWidth: 320,
    minWidth: 260,
    minHeight: 160,
    ...k('text'),
    icon: Type,
    category: 'input',
    visibility: 'primary',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addTextNode',
  },
  merge: {
    defaultWidth: 360,
    minWidth: 300,
    minHeight: 200,
    ...k('merge'),
    icon: Layers,
    category: 'generate',
    // Legacy: generation was never wired (handleMergeGenerate had no implementation, even on main).
    // Prompt takes up to 4 images and covers the same job; old projects still render the node.
    visibility: 'legacy',
    premium: true,
    droppable: false,
    exportable: true,
    create: 'addMergeNode',
  },
  chat: {
    defaultWidth: 500,
    minWidth: 420,
    minHeight: 480,
    ...k('chat'),
    icon: MessageSquare,
    category: 'assistant',
    visibility: 'primary',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addChatNode',
  },

  // ── More: in the palette only ──
  brandCore: {
    defaultWidth: 400,
    minWidth: 340,
    minHeight: 240,
    // ONE "Brand" entry: BrandCore is the maintained node (strategies + visual
    // prompts); the older `brand` node is legacy.
    ...k('brandCore'),
    icon: Palette,
    category: 'brand',
    visibility: 'more',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addBrandCoreNode',
  },
  strategy: {
    defaultWidth: 500,
    minWidth: 500,
    minHeight: 600,
    ...k('strategy'),
    icon: Lightbulb,
    category: 'brand',
    visibility: 'more',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addStrategyNode',
  },
  brandBatch: {
    defaultWidth: 360,
    minWidth: 300,
    minHeight: 200,
    ...k('brandBatch'),
    icon: Workflow,
    category: 'brand',
    visibility: 'more',
    droppable: true,
    exportable: false,
    create: 'addBrandBatchNode',
  },
  brandkit: {
    ...k('brandkit'),
    icon: Grid3x3,
    category: 'brand',
    visibility: 'more',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addBrandKitNodes',
    connectsFromSelection: true,
    recipe: true,
  },
  shader: {
    defaultWidth: 360,
    minWidth: 320,
    minHeight: 200,
    ...k('shader'),
    icon: Brush,
    category: 'edit',
    visibility: 'more',
    droppable: true,
    exportable: true,
    create: 'addShaderNode',
    connectsFromSelection: true,
  },
  upscale: {
    defaultWidth: 320,
    minWidth: 280,
    minHeight: 200,
    // ONE "Upscale" entry: the AI upscale. Bicubic stays for saved projects.
    ...k('upscale'),
    icon: Maximize2,
    category: 'edit',
    visibility: 'more',
    premium: true,
    droppable: true,
    exportable: true,
    create: 'addUpscaleNode',
    connectsFromSelection: true,
    shortcut: 'mod+U',
  },
  director: {
    defaultWidth: 360,
    minWidth: 300,
    minHeight: 200,
    ...k('director'),
    icon: Compass,
    category: 'assistant',
    visibility: 'more',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addDirectorNode',
    connectsFromSelection: true,
  },
  videoInput: {
    defaultWidth: 320,
    minWidth: 260,
    minHeight: 160,
    // The image node shows video results but can't upload video: keep this.
    ...k('videoInput'),
    icon: Film,
    category: 'input',
    visibility: 'more',
    premium: true,
    droppable: true,
    exportable: false,
    create: 'addVideoInputNode',
  },

  // ── Legacy: render saved projects, never offered ──
  // Mockup's preset picker already covers angle/texture/ambience/luminance
  // (PRESET_TYPE_TO_NODE_TYPE maps all five to `mockup`).
  angle: {
    ...k('angle'),
    icon: Camera,
    category: 'edit',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addAngleNode',
  },
  texture: {
    ...k('texture'),
    icon: Dna,
    category: 'edit',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addTextureNode',
  },
  ambience: {
    ...k('ambience'),
    icon: Target,
    category: 'edit',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addAmbienceNode',
  },
  luminance: {
    ...k('luminance'),
    icon: Grid3x3,
    category: 'edit',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addLuminanceNode',
  },
  brand: {
    defaultWidth: 400,
    minWidth: 340,
    minHeight: 240,
    ...k('brand'),
    icon: Palette,
    category: 'brand',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addBrandNode',
  },
  logo: {
    ...k('logo'),
    icon: ImageIcon,
    category: 'input',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addLogoNode',
  },
  upscaleBicubic: {
    ...k('upscaleBicubic'),
    icon: Maximize2,
    category: 'edit',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addUpscaleBicubicNode',
  },
  textureFilter: {
    ...k('textureFilter'),
    icon: Layers,
    category: 'edit',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addTextureFilterNode',
  },
  studio3d: {
    ...k('studio3d'),
    icon: Box,
    category: 'advanced',
    visibility: 'legacy',
    droppable: false,
    exportable: true,
    create: 'addStudio3DNode',
  },
  colorExtractor: {
    ...k('colorExtractor'),
    icon: Pipette,
    category: 'brand',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addColorExtractorNode',
  },
  pdf: {
    ...k('pdf'),
    icon: FileText,
    category: 'input',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addPDFNode',
  },
  nodeBuilder: {
    ...k('nodeBuilder'),
    icon: Blocks,
    category: 'advanced',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addNodeBuilderNode',
  },
  custom: {
    ...k('custom'),
    icon: Cpu,
    category: 'advanced',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
  },
  variables: {
    ...k('variables'),
    icon: Braces,
    category: 'advanced',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addVariablesNode',
  },
  data: {
    ...k('data'),
    icon: Table2,
    category: 'advanced',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addDataNode',
  },
  batchRunner: {
    ...k('batchRunner'),
    icon: Workflow,
    category: 'advanced',
    visibility: 'legacy',
    droppable: false,
    exportable: false,
    create: 'addBatchRunnerNode',
  },

  // ── System: created by generation, not by the user ──
  output: {
    defaultWidth: 320,
    minWidth: 240,
    minHeight: 160,
    ...k('output'),
    icon: ImageIcon,
    category: 'generate',
    visibility: 'system',
    droppable: false,
    exportable: true,
    create: 'addOutputNode',
  },
} as const satisfies Record<string, NodeRegistryEntry>;

export type RegistryKey = keyof typeof NODE_REGISTRY;

/** Keys that are menu-only recipes (no ReactFlow component). */
type RecipeKey = {
  [K in RegistryKey]: (typeof NODE_REGISTRY)[K] extends { recipe: true } ? K : never;
}[RegistryKey];

/** Every ReactFlow node type the canvas can render. */
export type CanvasNodeType = Exclude<RegistryKey, RecipeKey>;

/** Ids the rail can drag onto the canvas. */
export type DroppableNodeType = {
  [K in RegistryKey]: (typeof NODE_REGISTRY)[K]['droppable'] extends true ? K : never;
}[RegistryKey];

export type RegistryItem = NodeRegistryEntry & { type: RegistryKey };

export const REGISTRY_ITEMS: RegistryItem[] = (
  Object.keys(NODE_REGISTRY) as RegistryKey[]
).map((type) => ({ type, ...(NODE_REGISTRY[type] as NodeRegistryEntry) }));

export const CATEGORY_ORDER: NodeCategory[] = [
  'generate',
  'input',
  'edit',
  'brand',
  'assistant',
  'advanced',
];

export const isInMenus = (item: NodeRegistryEntry) =>
  item.visibility === 'primary' || item.visibility === 'more';

/** Entries offered in the add-node palette, in category order. */
export const getMenuItems = (hasPremium: boolean): RegistryItem[] =>
  CATEGORY_ORDER.flatMap((category) =>
    REGISTRY_ITEMS.filter(
      (item) =>
        item.category === category && isInMenus(item) && (hasPremium || !item.premium)
    )
  );

/** Entries pinned to the left rail. */
export const getRailItems = (hasPremium: boolean): RegistryItem[] =>
  REGISTRY_ITEMS.filter(
    (item) => item.visibility === 'primary' && (hasPremium || !item.premium)
  );

export const DROPPABLE_TYPES = REGISTRY_ITEMS.filter((item) => item.droppable).map(
  (item) => item.type
) as DroppableNodeType[];

export const EXPORTABLE_TYPES = new Set<string>(
  REGISTRY_ITEMS.filter((item) => item.exportable).map((item) => item.type)
);

export const getRegistryEntry = (type: string | undefined): RegistryItem | undefined =>
  type && type in NODE_REGISTRY
    ? { type: type as RegistryKey, ...(NODE_REGISTRY[type as RegistryKey] as NodeRegistryEntry) }
    : undefined;

/** Image/video result of a node for "Export all", or null. */
export const getExportableMedia = (node: {
  type?: string;
  data?: unknown;
}): { url: string; kind: 'image' | 'video' } | null => {
  if (!node.type || !EXPORTABLE_TYPES.has(node.type)) return null;
  const data = (node.data ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  const asDataUrl = (b64: string, mime: string) =>
    b64.startsWith('data:') ? b64 : `data:${mime};base64,${b64}`;

  const videoUrl = str(data.resultVideoUrl);
  const videoB64 = str(data.resultVideoBase64);
  if (videoUrl) return { url: videoUrl, kind: 'video' };
  if (videoB64) return { url: asDataUrl(videoB64, 'video/mp4'), kind: 'video' };

  const imageUrl = str(data.resultImageUrl);
  const imageB64 = str(data.resultImageBase64);
  if (imageUrl) return { url: imageUrl, kind: 'image' };
  if (imageB64) return { url: asDataUrl(imageB64, 'image/png'), kind: 'image' };
  return null;
};

/** Fallback sizes for types without their own numbers. */
export const DEFAULT_NODE_SIZE = { defaultWidth: 320, minWidth: 260, minHeight: 160 } as const;

/** Width/min sizes of a node type: one number for the CSS min-width, the resizer and new nodes. */
export const getNodeSize = (
  type: string | undefined
): { defaultWidth: number; minWidth: number; minHeight: number } => {
  const entry = getRegistryEntry(type);
  return {
    defaultWidth: entry?.defaultWidth ?? DEFAULT_NODE_SIZE.defaultWidth,
    minWidth: entry?.minWidth ?? DEFAULT_NODE_SIZE.minWidth,
    minHeight: entry?.minHeight ?? DEFAULT_NODE_SIZE.minHeight,
  };
};

/** `mod+K` → `⌘K` on Mac, `Ctrl+K` elsewhere. */
export const formatShortcut = (shortcut: string, isMac: boolean): string =>
  shortcut
    .split('+')
    .map((part) =>
      part === 'mod' ? (isMac ? '⌘' : 'Ctrl') : part === 'shift' ? (isMac ? '⇧' : 'Shift') : part
    )
    .join(isMac ? '' : '+');
