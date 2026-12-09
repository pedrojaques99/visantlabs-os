/**
 * Canvas actions: what a node can DO, kept out of what a node IS.
 *
 * `node.data` is plain JSON (saved, cloned into history, synced to Liveblocks).
 * Handlers used to live inside it, so every save/undo/sync stripped them and a
 * page-wide effect re-injected them, with no-op fallbacks while "not ready".
 * Now a node reads its actions from this context and passes its own id:
 *
 *   const actions = useCanvasActions();
 *   actions.prompt.generate(id, prompt, images, model);
 *
 * The object is created once per canvas and never changes identity; each call
 * goes to the latest implementation (the page re-registers it every render),
 * so there is no stale closure and memoized nodes never re-render because of
 * it. An action without an implementation reads as `undefined`, so optional
 * features stay hidden instead of silently doing nothing.
 */
import React, { createContext, useContext, useMemo, useRef } from 'react';
import type { CustomNodeDefinition } from '@/types/customNode';
import type { Mockup } from '@/services/mockupApi';
import type { GeminiModel, SeedreamModel, Resolution, AspectRatio } from '@/types/types';
import type {
  FlowNodeData,
  FlowNodeType,
  ImageNodeData,
  OutputNodeData,
  LogoNodeData,
  MergeNodeData,
  UpscaleNodeData,
  UpscaleBicubicNodeData,
  MockupNodeData,
  AngleNodeData,
  TextureNodeData,
  AmbienceNodeData,
  LuminanceNodeData,
  ShaderNodeData,
  TextureFilterNodeData,
  Studio3DNodeData,
  PromptNodeData,
  PDFNodeData,
  VideoInputNodeData,
  StrategyNodeData,
  BrandCoreData,
  VideoNodeData,
  GenerateVideoParams,
  BrandNodeData,
  ColorExtractorNodeData,
  TextNodeData,
  DirectorNodeData,
  ChatNodeData,
  BatchRunnerNodeData,
  BrandBatchNodeData,
  DataNodeData,
  VariablesNodeData,
  NodeBuilderData,
  CustomNodeData,
} from '@/types/reactFlow';

type UpdateData<T> = (nodeId: string, patch: Partial<T>) => void;

export type AddTextNodeFn = (
  customPosition?: { x: number; y: number },
  initialText?: string,
  isFlowPosition?: boolean
) => string | undefined;

export interface FullscreenSlider {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
}

export type ViewFullscreenFn = (
  imageUrl: string | null,
  imageBase64?: string | null,
  sliders?: FullscreenSlider[]
) => void;

/** Preset generators (angle, texture, ambience, luminance) share one shape. */
export interface PresetGenerateActions<T> {
  generate: (nodeId: string, imageBase64: string, presetId: string) => Promise<void>;
  updateData: UpdateData<T>;
}

export interface ApplyActions<T> {
  apply: (nodeId: string, imageBase64?: string) => Promise<void>;
  updateData: UpdateData<T>;
}

export interface CanvasActions {
  /** Any node type. */
  node: {
    /** Remove from the canvas (undoable). An image node also matches by its mockup id. */
    remove: (nodeId: string) => Promise<void>;
    /** Delete with confirmation where the type asks for it (chat) and R2 cleanup. */
    deleteWithConfirm: (nodeId: string) => Promise<void>;
    duplicate: (nodeId: string) => void;
    updateData: UpdateData<FlowNodeData>;
    addTextNode: AddTextNodeFn;
    brandKit: (nodeId: string, presetIds: string[]) => Promise<void>;
    viewFullscreen: ViewFullscreenFn;
  };
  image: {
    view: (mockup: Mockup) => void;
    edit: (mockup: Mockup) => void;
    upload: (nodeId: string, imageBase64: string) => Promise<void> | void;
    resize: (nodeId: string, width: number, height: number) => void;
    updateData: UpdateData<ImageNodeData>;
  };
  output: {
    view: (imageUrl: string) => void;
    edit: (imageUrl: string) => void;
    updateData: UpdateData<OutputNodeData>;
  };
  logo: {
    upload: (nodeId: string, imageBase64: string) => Promise<void> | void;
    updateData: UpdateData<LogoNodeData>;
  };
  merge: {
    /** No implementation exists today (the merge node is legacy, render-only). */
    generate?: (
      nodeId: string,
      connectedImages: string[],
      prompt: string,
      model?: GeminiModel | SeedreamModel
    ) => Promise<void>;
    generatePrompt?: (nodeId: string, images: string[]) => Promise<void>;
    updateData: UpdateData<MergeNodeData>;
  };
  prompt: {
    generate: (
      nodeId: string,
      prompt: string,
      connectedImages?: string[],
      model?: GeminiModel | SeedreamModel
    ) => Promise<void>;
    suggestPrompts: (nodeId: string, prompt: string) => Promise<void>;
    savePrompt: (prompt: string) => void;
    updateData: UpdateData<PromptNodeData>;
    removeEdge: (nodeId: string, targetHandle: string) => void;
  };
  mockup: {
    generate: (
      nodeId: string,
      imageBase64: string,
      presetId: string,
      selectedColors?: string[],
      withHuman?: boolean,
      customPrompt?: string,
      model?: GeminiModel | SeedreamModel,
      resolution?: Resolution,
      aspectRatio?: AspectRatio
    ) => Promise<void>;
    updateData: UpdateData<MockupNodeData>;
    /** Adds another mockup node next to `nodeId`. */
    addMockupNode: (nodeId: string) => void;
  };
  angle: PresetGenerateActions<AngleNodeData>;
  texture: PresetGenerateActions<TextureNodeData>;
  ambience: PresetGenerateActions<AmbienceNodeData>;
  luminance: PresetGenerateActions<LuminanceNodeData>;
  shader: ApplyActions<ShaderNodeData>;
  textureFilter: ApplyActions<TextureFilterNodeData>;
  studio3d: ApplyActions<Studio3DNodeData>;
  upscaleBicubic: ApplyActions<UpscaleBicubicNodeData>;
  upscale: {
    upscale: (nodeId: string, imageBase64: string, resolution: Resolution) => Promise<void>;
    updateData: UpdateData<UpscaleNodeData>;
  };
  video: {
    generate: (params: GenerateVideoParams) => Promise<void>;
    updateData: UpdateData<VideoNodeData>;
  };
  videoInput: {
    uploadVideo: (nodeId: string, videoData: string | File) => Promise<void>;
    updateData: UpdateData<VideoInputNodeData>;
  };
  brand: {
    analyze: (
      nodeId: string,
      logoBase64: string,
      identityBase64: string,
      identityType: 'pdf' | 'png'
    ) => Promise<void>;
    uploadLogo: (nodeId: string, imageBase64: string) => void;
    uploadPdf: (nodeId: string, pdfBase64: string) => void;
    updateData: UpdateData<BrandNodeData>;
  };
  pdf: {
    uploadPdf: (nodeId: string, pdfBase64: string) => Promise<void> | void;
    updateData: UpdateData<PDFNodeData>;
  };
  colorExtractor: {
    extract: (nodeId: string, imageBase64: string, shouldRandomize?: boolean) => Promise<void>;
    regenerateOne: (nodeId: string, imageBase64: string, index: number) => Promise<void>;
    upload: (nodeId: string, imageBase64: string) => void;
    updateData: UpdateData<ColorExtractorNodeData>;
  };
  strategy: {
    generate: (nodeId: string, strategyType: string, prompt?: string) => Promise<void>;
    generateSection: (nodeId: string, sectionType: string) => Promise<void>;
    generateAll: (nodeId: string) => Promise<void>;
    initialAnalysis: (nodeId: string, prompt?: string) => Promise<void>;
    cancelGeneration: (nodeId: string, sectionType?: string) => void;
    generatePDF: (nodeId: string) => void;
    save: (nodeId: string) => Promise<string | undefined>;
    updateData: UpdateData<StrategyNodeData>;
    openProjectModal: (nodeId: string) => void;
  };
  brandCore: {
    analyze: (
      nodeId: string,
      logoBase64: string,
      identityBase64: string,
      identityType: 'pdf' | 'png'
    ) => Promise<void>;
    cancelAnalyze: (nodeId: string) => void;
    generateVisualPrompts: (nodeId: string) => Promise<void>;
    generateStrategicPrompts: (nodeId: string) => Promise<void>;
    updateData: UpdateData<BrandCoreData>;
    uploadPdfToR2: (nodeId: string, pdfBase64: string) => Promise<string>;
  };
  text: { updateData: UpdateData<TextNodeData> };
  data: { updateData: UpdateData<DataNodeData> };
  variables: { updateData: UpdateData<VariablesNodeData> };
  chat: {
    sendMessage: (
      nodeId: string,
      message: string,
      context: {
        images?: string[];
        text?: string;
        strategyData?: StrategyNodeData['strategyData'];
      }
    ) => Promise<void>;
    updateData: UpdateData<ChatNodeData>;
    clearHistory: (nodeId: string) => void;
    addPromptNode: (nodeId: string, prompt: string) => void;
    createNode: (
      chatNodeId: string,
      nodeType: FlowNodeType,
      initialData?: Partial<FlowNodeData>,
      connectToChat?: boolean
    ) => string | undefined;
    editConnectedNode: (targetNodeId: string, updates: Partial<FlowNodeData>) => void;
    attachMedia: (chatNodeId: string, imageBase64: string, mimeType: string) => string | undefined;
    openSidebar: (nodeId: string) => void;
    removeEdge: (nodeId: string, targetHandle: string) => void;
  };
  director: {
    analyze: (nodeId: string) => Promise<void>;
    generatePrompt: (nodeId: string) => Promise<void>;
    generateMockup: (nodeId: string) => Promise<void>;
    updateData: UpdateData<DirectorNodeData>;
    openSidePanel: (nodeId: string) => void;
  };
  nodeBuilder: {
    sendMessage: (nodeId: string, message: string) => Promise<void>;
    spawnCustomNode: (nodeId: string, definition: CustomNodeDefinition) => void;
    updateData: UpdateData<NodeBuilderData>;
  };
  custom: {
    execute: (nodeId: string) => Promise<void>;
    updateData: UpdateData<CustomNodeData>;
  };
  batchRunner: {
    run: (nodeId: string) => void;
    cancel: (nodeId: string) => void;
    updateData: UpdateData<BatchRunnerNodeData>;
  };
  brandBatch: {
    run: (nodeId: string) => void;
    cancel: (nodeId: string) => void;
    updateData: UpdateData<BrandBatchNodeData>;
    addReferences: (
      nodeId: string,
      references: Array<{ id: string; name: string; referenceImageUrl: string }>
    ) => void;
  };
}

/**
 * What the page registers: same shape, every member optional so a namespace can
 * leave out what it does not implement (it then reads as `undefined`).
 */
export type CanvasActionImpls = {
  [K in keyof CanvasActions]?: Partial<CanvasActions[K]>;
};

type AnyFn = (...args: unknown[]) => unknown;

/**
 * A stable `CanvasActions` whose members forward to `getImpls()` at call time.
 * Namespace objects and delegate functions are cached, so their identities
 * never change either (safe in deps arrays and memo comparators).
 */
export function createStableActions(getImpls: () => CanvasActionImpls): CanvasActions {
  const namespaces = new Map<string, object>();

  const namespaceProxy = (ns: string) => {
    const delegates = new Map<string, AnyFn>();
    return new Proxy(
      {},
      {
        get(_target, fn) {
          if (typeof fn !== 'string') return undefined;
          const impl = (
            getImpls()[ns as keyof CanvasActionImpls] as Record<string, unknown> | undefined
          )?.[fn];
          if (typeof impl !== 'function') return undefined;
          let delegate = delegates.get(fn);
          if (!delegate) {
            delegate = (...args: unknown[]) => {
              const current = (
                getImpls()[ns as keyof CanvasActionImpls] as Record<string, unknown> | undefined
              )?.[fn];
              if (typeof current !== 'function') {
                if (import.meta.env?.DEV) {
                  console.warn(`[canvas] action ${ns}.${fn} has no implementation`);
                }
                return undefined;
              }
              return (current as AnyFn)(...args);
            };
            delegates.set(fn, delegate);
          }
          return delegate;
        },
        has(_target, fn) {
          if (typeof fn !== 'string') return false;
          const impl = (
            getImpls()[ns as keyof CanvasActionImpls] as Record<string, unknown> | undefined
          )?.[fn];
          return typeof impl === 'function';
        },
      }
    );
  };

  return new Proxy({} as CanvasActions, {
    get(_target, ns) {
      if (typeof ns !== 'string') return undefined;
      let proxy = namespaces.get(ns);
      if (!proxy) {
        proxy = namespaceProxy(ns);
        namespaces.set(ns, proxy);
      }
      return proxy;
    },
  });
}

const EMPTY_IMPLS: CanvasActionImpls = {};
/** Outside a canvas (previews, tests) every action reads as `undefined`. */
const DETACHED_ACTIONS = createStableActions(() => EMPTY_IMPLS);

const CanvasActionsContext = createContext<CanvasActions>(DETACHED_ACTIONS);

/** The user's saved mockups (brand-kit picker). Lives here, not in node data. */
const CanvasUserMockupsContext = createContext<Mockup[]>([]);

export const useCanvasActions = (): CanvasActions => useContext(CanvasActionsContext);

export const useCanvasUserMockups = (): Mockup[] => useContext(CanvasUserMockupsContext);

/**
 * Keeps the latest implementations and returns the stable actions object.
 * Call it in the component that owns the handlers, on every render.
 */
export function useStableCanvasActions(impls: CanvasActionImpls): CanvasActions {
  const implsRef = useRef(impls);
  // Latest-ref pattern: actions run in event handlers/effects after commit and
  // must see this render's handlers; assigning here (not in an effect) also
  // covers children that act inside their own mount effects.
  implsRef.current = impls;
  return useMemo(() => createStableActions(() => implsRef.current), []);
}

interface CanvasActionsProviderProps {
  actions: CanvasActions;
  userMockups: Mockup[];
  children: React.ReactNode;
}

export const CanvasActionsProvider: React.FC<CanvasActionsProviderProps> = ({
  actions,
  userMockups,
  children,
}) => (
  <CanvasActionsContext.Provider value={actions}>
    <CanvasUserMockupsContext.Provider value={userMockups}>
      {children}
    </CanvasUserMockupsContext.Provider>
  </CanvasActionsContext.Provider>
);
