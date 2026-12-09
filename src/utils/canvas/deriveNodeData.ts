/**
 * Pass 2 of the derived-data sync (see `useCanvasNodeSync`): what a node shows
 * because of its incoming edges — connected images, brand identity, logo,
 * identity file, strategies. It writes no defaults: nodes read their own
 * fallbacks, and a default written on open would read as an edit to autosave.
 *
 * Pure: (nodes, edges) → nodes. A node is replaced only when a value really
 * changes, and the result depends only on the SOURCE nodes, so running it
 * again on its own output changes nothing (no effect loop, no guard lists).
 * This used to live in a 1,474-line CanvasPage effect that also re-injected
 * handler functions into `node.data`; handlers now come from
 * `CanvasActionsContext`, so only the data part is left.
 */
import type { Node, Edge } from '@xyflow/react';
import type {
  FlowNodeData,
  MergeNodeData,
  PromptNodeData,
  BrandNodeData,
  BrandCoreData,
  CustomNodeData,
  DirectorNodeData,
  ImageNodeData,
  LogoNodeData,
  OutputNodeData,
  PDFNodeData,
  StrategyNodeData,
} from '@/types/reactFlow';
import type { MultiOutputConfig } from '@/types/customNode';
import { GEMINI_MODELS } from '@/constants/geminiModels';
import { getImageUrl } from '@/utils/imageUtils';
import {
  arraysEqual,
  getConnectedBrandIdentity,
  getImageFromSourceNode,
  syncConnectedImage,
} from './canvasNodeUtils';

type FlowNode = Node<FlowNodeData>;

/** Types whose single `connectedImage` mirrors whatever is wired into them. */
const SINGLE_IMAGE_TYPES = new Set([
  'upscale',
  'mockup',
  'angle',
  'texture',
  'ambience',
  'luminance',
  'shader',
  'upscaleBicubic',
]);

const stripDataUrl = (value: string) =>
  value.startsWith('data:') ? value.split(',')[1] || value : value;

const isHttp = (value?: string) =>
  !!value && (value.startsWith('http://') || value.startsWith('https://'));

/** Image of a logo/image/output node: R2 URL first, base64 (no prefix) as fallback. */
function imageOfNode(source: FlowNode): string | undefined {
  if (source.type === 'image') {
    const mockup = (source.data as ImageNodeData).mockup;
    if (!mockup) return undefined;
    const url = getImageUrl(mockup);
    if (isHttp(url)) return url;
    return mockup.imageBase64 ? stripDataUrl(mockup.imageBase64) : undefined;
  }
  if (source.type === 'logo') {
    const logo = source.data as LogoNodeData;
    if (isHttp(logo.logoImageUrl)) return logo.logoImageUrl;
    return logo.logoBase64 ? stripDataUrl(logo.logoBase64) : undefined;
  }
  if (source.type === 'output') {
    const output = source.data as OutputNodeData;
    if (isHttp(output.resultImageUrl)) return output.resultImageUrl;
    return output.resultImageBase64 ? stripDataUrl(output.resultImageBase64) : undefined;
  }
  return undefined;
}

const isImageSource = (type?: string) => type === 'image' || type === 'logo' || type === 'output';

function derivePrompt(n: FlowNode, nds: FlowNode[], edges: Edge[]): Partial<PromptNodeData> {
  const data = n.data as PromptNodeData;
  const model = data.model || GEMINI_MODELS.FLASH;
  const maxHandles = model === GEMINI_MODELS.PRO ? 4 : 2;

  const imageAt = (handle: string): string | undefined => {
    const edge = edges.find((e) => e.target === n.id && e.targetHandle === handle);
    if (!edge) return undefined;
    const source = nds.find((node) => node.id === edge.source);
    return (source && getImageFromSourceNode(source)) || undefined;
  };

  let brandIdentity = getConnectedBrandIdentity(n.id, nds, edges);
  if (!brandIdentity) {
    const coreEdge = edges.find((e) => e.target === n.id && e.sourceHandle === 'prompt-output');
    const core = coreEdge && nds.find((node) => node.id === coreEdge.source);
    if (core?.type === 'brandCore') {
      brandIdentity = (core.data as BrandCoreData).brandIdentity ?? null;
    }
  }

  let hasPdfIdentity = false;
  for (const edge of edges) {
    if (edge.target !== n.id) continue;
    const source = nds.find((node) => node.id === edge.source);
    if (source?.type === 'brand') {
      const brand = source.data as BrandNodeData;
      if (brand.identityFileType === 'pdf' && (brand.identityPdfBase64 || brand.identityPdfUrl)) {
        hasPdfIdentity = true;
        break;
      }
    } else if (source?.type === 'brandCore' && edge.sourceHandle === 'prompt-output') {
      const core = source.data as BrandCoreData & { uploadedIdentityType?: string };
      if (core.connectedPdf || core.uploadedIdentityType === 'pdf') {
        hasPdfIdentity = true;
        break;
      }
    }
  }

  return {
    connectedImage1: imageAt('input-1'),
    connectedImage2: imageAt('input-2'),
    connectedImage3: maxHandles >= 3 ? imageAt('input-3') : undefined,
    connectedImage4: maxHandles >= 4 ? imageAt('input-4') : undefined,
    connectedBrandIdentity: brandIdentity || undefined,
    ...(!hasPdfIdentity && data.pdfPageReference ? { pdfPageReference: undefined } : {}),
  };
}

function deriveBrand(n: FlowNode, nds: FlowNode[], edges: Edge[]): Partial<BrandNodeData> {
  const data = n.data as BrandNodeData;
  const patch: Partial<BrandNodeData> = {};

  const logoEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'logo-input');
  if (logoEdge) {
    const source = nds.find((node) => node.id === logoEdge.source);
    const logo = source && isImageSource(source.type) ? imageOfNode(source) : undefined;
    if (logo) patch.connectedLogo = logo;
  } else if (data.connectedLogo) {
    patch.connectedLogo = undefined;
  }

  const identityEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'identity-input');
  if (identityEdge) {
    const source = nds.find((node) => node.id === identityEdge.source);
    if (source?.type === 'pdf') {
      const pdf = (source.data as PDFNodeData).pdfBase64;
      if (pdf) {
        patch.connectedIdentity = pdf;
        patch.connectedIdentityType = 'pdf';
      }
    } else if (source && (source.type === 'image' || source.type === 'output')) {
      const image = imageOfNode(source);
      if (image) {
        patch.connectedIdentity = image;
        patch.connectedIdentityType = 'png';
      }
    }
  } else {
    if (data.connectedIdentity) patch.connectedIdentity = undefined;
    if (data.connectedIdentityType) patch.connectedIdentityType = undefined;
  }
  return patch;
}

function deriveBrandCore(n: FlowNode, nds: FlowNode[], edges: Edge[]): Partial<BrandCoreData> {
  const data = n.data as BrandCoreData;
  const patch: Partial<BrandCoreData> = {};

  const logoEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'image-input');
  if (logoEdge) {
    const source = nds.find((node) => node.id === logoEdge.source);
    const logo = source && isImageSource(source.type) ? imageOfNode(source) : undefined;
    if (logo) patch.connectedLogo = logo;
  } else if (data.connectedLogo) {
    patch.connectedLogo = undefined;
  }

  const pdfEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'pdf-input');
  if (pdfEdge) {
    const source = nds.find((node) => node.id === pdfEdge.source);
    if (source?.type === 'pdf') {
      const pdf = (source.data as PDFNodeData).pdfBase64;
      if (pdf) patch.connectedPdf = pdf;
    } else if (source && (source.type === 'image' || source.type === 'output')) {
      // An identity guide PNG can come in through the pdf input too.
      const image = imageOfNode(source);
      if (image) patch.connectedImage = image;
    }
  } else {
    if (data.connectedPdf) patch.connectedPdf = undefined;
    if (data.connectedImage) patch.connectedImage = undefined;
  }

  const strategies: NonNullable<BrandCoreData['connectedStrategies']> = [];
  for (const edge of edges) {
    if (edge.target !== n.id || edge.targetHandle !== 'strategy-input') continue;
    const source = nds.find((node) => node.id === edge.source);
    if (source?.type !== 'strategy') continue;
    const strategy = source.data as StrategyNodeData;
    if (strategy.strategyData) {
      strategies.push({
        nodeId: source.id,
        strategyType: strategy.strategyType || 'all',
        data: strategy.strategyData,
      } as NonNullable<BrandCoreData['connectedStrategies']>[number]);
    }
  }
  patch.connectedStrategies = strategies;
  return patch;
}

function deriveCustom(n: FlowNode, nds: FlowNode[], edges: Edge[]): Partial<CustomNodeData> {
  const data = n.data as CustomNodeData;
  const cfg = data.definition?.behaviorConfig;
  let handleCount = 0;
  if (cfg?.renderCategory === 'multi-input') {
    handleCount = (cfg as { inputCount?: number }).inputCount ?? 1;
  } else if (cfg?.renderCategory === 'transform') {
    handleCount = 1;
  } else if (cfg?.renderCategory === 'multi-output' && (cfg as MultiOutputConfig).acceptsImage) {
    handleCount = 1;
  }
  const images: string[] = [];
  for (let i = 0; i < handleCount; i++) {
    const edge = edges.find((e) => e.target === n.id && e.targetHandle === `input-${i}`);
    const source = edge && nds.find((node) => node.id === edge.source);
    const d = source?.data as Record<string, any> | undefined;
    const image = d?.resultImageBase64 || d?.resultImageUrl || d?.mockup?.imageUrl;
    if (image) images.push(image);
  }
  return { connectedImages: images };
}

function patchFor(n: FlowNode, nds: FlowNode[], edges: Edge[]): Record<string, unknown> | null {
  if (SINGLE_IMAGE_TYPES.has(n.type ?? '')) {
    return { connectedImage: syncConnectedImage(n.id, edges, nds) };
  }
  switch (n.type) {
    case 'merge': {
      const connectedImages = edges
        .filter((e) => e.target === n.id)
        .map((e) => {
          const source = nds.find((node) => node.id === e.source);
          return source ? getImageFromSourceNode(source) : null;
        })
        .filter((img): img is string => typeof img === 'string' && img.length > 0);
      return { connectedImages } satisfies Partial<MergeNodeData>;
    }
    case 'prompt':
      return derivePrompt(n, nds, edges);
    case 'director': {
      const sourceEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'image-input');
      return {
        connectedImage: syncConnectedImage(n.id, edges, nds),
        sourceImageNodeId: sourceEdge?.source,
      } satisfies Partial<DirectorNodeData>;
    }
    case 'custom':
      return deriveCustom(n, nds, edges);
    case 'brand':
      return deriveBrand(n, nds, edges);
    case 'brandCore':
      return deriveBrandCore(n, nds, edges);
    default:
      return null;
  }
}

const isEmpty = (v: unknown) =>
  v === undefined || v === null || (Array.isArray(v) && v.length === 0);

/**
 * Value equality for derived fields (strings, arrays of strings, small objects).
 * Missing and empty list are the same derived value (nothing connected).
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isEmpty(a) && isEmpty(b)) return true;
  if (a === undefined || b === undefined || a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) && Array.isArray(b) && a.every((v) => typeof v === 'string')) {
    return arraysEqual(a as string[], b as string[]);
  }
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Apply derived values to every node; nodes (and the array) are kept when nothing changes. */
export function deriveNodeData(nds: FlowNode[], edges: Edge[]): FlowNode[] {
  let changed = false;
  const next = nds.map((n) => {
    const patch = patchFor(n, nds, edges);
    if (!patch) return n;
    const data = n.data as Record<string, unknown>;
    const diff = Object.keys(patch).filter((key) => !sameValue(data[key], patch[key]));
    if (diff.length === 0) return n;
    changed = true;
    const nextData: Record<string, unknown> = { ...data };
    for (const key of diff) nextData[key] = patch[key];
    return { ...n, data: nextData as FlowNodeData };
  });
  return changed ? next : nds;
}

/**
 * Keep `before[i]` wherever `after[i]` holds the same data by value, and return
 * `before` itself when every node does: a pass that only rebuilt objects is
 * not a change (and must not trigger another render).
 */
export function settleNodes(before: FlowNode[], after: FlowNode[]): FlowNode[] {
  if (after === before) return before;
  if (after.length !== before.length) return after;
  let changed = false;
  const settled = after.map((node, i) => {
    const prev = before[i];
    if (node === prev) return prev;
    if (prev.id !== node.id || prev.type !== node.type) {
      changed = true;
      return node;
    }
    const a = prev.data as Record<string, unknown>;
    const b = node.data as Record<string, unknown>;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      if (!sameValue(a[key], b[key])) {
        changed = true;
        return node;
      }
    }
    return prev;
  });
  return changed ? settled : before;
}
