/**
 * Canvas header state, split by how often it changes so a consumer re-renders
 * only for what it reads:
 *
 * - settings  — canvas look (background, grid, minimap…), persisted in localStorage
 * - project   — name, id, share/collab state, linked guideline, active side panel
 * - setters   — every setter above, one stable object (never re-renders anyone)
 * - actions   — header menu callbacks registered by CanvasPage. Held in a ref:
 *               a new handler identity re-renders nothing; only a handler
 *               appearing/disappearing does (the header hides absent items).
 *
 * The provider sits at App level because CanvasHeader renders from Layout and
 * CreativeStudio/BrandKitContext read it outside the canvas route.
 * `useCanvasHeader()` merges all four for the two places that need most of it
 * (CanvasPage, CanvasHeader); everything else uses the focused hook.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { BrandGuideline } from '@/lib/figma-types';

// ── settings ─────────────────────────────────────────────────────────────────

export interface CanvasSettingsValue {
  backgroundColor: string;
  gridColor: string;
  showGrid: boolean;
  showMinimap: boolean;
  showControls: boolean;
  cursorColor: string;
  brandCyan: string;
  experimentalMode: boolean;
  edgeStyle: 'solid' | 'dashed';
  edgeStrokeWidth: 'normal' | 'thin';
}

// ── project ──────────────────────────────────────────────────────────────────

export interface CanvasProjectValue {
  projectName?: string;
  projectId: string | null;
  linkedGuidelineId: string | null;
  linkedGuideline: BrandGuideline | null;
  shareId: string | null;
  isCollaborative: boolean;
  canEdit: string[];
  canView: string[];
  othersCount: number;
  activeSidePanel: string | null;
}

// ── setters ──────────────────────────────────────────────────────────────────

export interface CanvasHeaderSetters {
  setBackgroundColor: (color: string) => void;
  setGridColor: (color: string) => void;
  setShowGrid: (show: boolean) => void;
  setShowMinimap: (show: boolean) => void;
  setShowControls: (show: boolean) => void;
  setCursorColor: (color: string) => void;
  setBrandCyan: (color: string) => void;
  setExperimentalMode: (value: boolean) => void;
  setEdgeStyle: (style: 'solid' | 'dashed') => void;
  setEdgeStrokeWidth: (width: 'normal' | 'thin') => void;
  setProjectName: (name: string) => void;
  setProjectId: (id: string | null) => void;
  setLinkedGuidelineId: (id: string | null) => void;
  setLinkedGuideline: (guideline: BrandGuideline | null) => void;
  setShareId: (id: string | null) => void;
  setIsCollaborative: (value: boolean) => void;
  setCanEdit: (users: string[]) => void;
  setCanView: (users: string[]) => void;
  setOthersCount: (value: number) => void;
  setActiveSidePanel: (panel: string | null) => void;
}

// ── header actions ───────────────────────────────────────────────────────────

export interface CanvasHeaderActions {
  onProjectNameChange: (name: string) => void;
  onLinkedGuidelineChange: (id: string | null) => void;
  onImportCommunityPreset: (preset: any, type: string) => void;
  onSaveWorkflow: () => void;
  onLoadWorkflow: () => void;
  onExportImagesRequest: () => void;
  onExportAllImagesRequest: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
}
type ActionName = keyof CanvasHeaderActions;

interface ActionsRegistry {
  /** Stable callers for the actions currently registered (absent ones are undefined). */
  actions: Partial<CanvasHeaderActions>;
  register: (source: { current: Partial<CanvasHeaderActions> }, names: ActionName[]) => () => void;
}

const SettingsContext = createContext<CanvasSettingsValue | null>(null);
const ProjectContext = createContext<CanvasProjectValue | null>(null);
const SettersContext = createContext<CanvasHeaderSetters | null>(null);
const ActionsContext = createContext<ActionsRegistry | null>(null);

const need = <T,>(value: T | null, hook: string): T => {
  if (!value) throw new Error(`${hook} must be used within CanvasHeaderProvider`);
  return value;
};

export const useCanvasSettings = () => need(useContext(SettingsContext), 'useCanvasSettings');
export const useCanvasProjectInfo = () => need(useContext(ProjectContext), 'useCanvasProjectInfo');
export const useCanvasHeaderSetters = () =>
  need(useContext(SettersContext), 'useCanvasHeaderSetters');
export const useCanvasHeaderActions = () =>
  need(useContext(ActionsContext), 'useCanvasHeaderActions').actions;

/**
 * Register header menu callbacks for as long as the caller is mounted. The
 * latest closures are always the ones called; only the SET of names present
 * is observable to the header.
 */
export function useRegisterCanvasHeaderActions(handlers: Partial<CanvasHeaderActions>) {
  const registry = need(useContext(ActionsContext), 'useRegisterCanvasHeaderActions');
  const latest = useRef(handlers);
  latest.current = handlers;
  const names = (Object.keys(handlers) as ActionName[]).filter((k) => !!handlers[k]).sort();
  const key = names.join(',');
  const { register } = registry;
  useEffect(() => register(latest, key ? (key.split(',') as ActionName[]) : []), [register, key]);
}

/** Everything at once — for CanvasPage and CanvasHeader. Prefer a focused hook. */
export const useCanvasHeader = () => {
  const settings = useCanvasSettings();
  const project = useCanvasProjectInfo();
  const setters = useCanvasHeaderSetters();
  const actions = useCanvasHeaderActions();
  return { ...settings, ...project, ...setters, ...actions };
};

// Focused context for nodes that only need linkedGuidelineId.
const LinkedGuidelineContext = createContext<{ linkedGuidelineId: string | null }>({
  linkedGuidelineId: null,
});
export const useLinkedGuidelineId = () => useContext(LinkedGuidelineContext).linkedGuidelineId;

// Helper hook for localStorage
const useLocalStorage = <T,>(key: string, defaultValue: T): [T, (value: T) => void] => {
  const [state, setState] = useState<T>(() => {
    if (typeof window === 'undefined') return defaultValue;
    const item = localStorage.getItem(key);
    if (item === null) return defaultValue;
    if (typeof defaultValue === 'boolean') return (item === 'true') as T;
    if (typeof defaultValue === 'string') return item as T;
    return defaultValue;
  });

  const setValue = useCallback(
    (value: T) => {
      setState(value);
      if (typeof window !== 'undefined') {
        localStorage.setItem(key, String(value));
      }
    },
    [key]
  );

  return [state, setValue];
};

const ACTION_NAMES: ActionName[] = [
  'onProjectNameChange',
  'onLinkedGuidelineChange',
  'onImportCommunityPreset',
  'onSaveWorkflow',
  'onLoadWorkflow',
  'onExportImagesRequest',
  'onExportAllImagesRequest',
  'onExportJson',
  'onImportJson',
];

export const CanvasHeaderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projectName, setProjectNameState] = useState<string>('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [linkedGuidelineId, setLinkedGuidelineId] = useState<string | null>(null);
  const [linkedGuideline, setLinkedGuideline] = useState<BrandGuideline | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [canEdit, setCanEdit] = useState<string[]>([]);
  const [canView, setCanView] = useState<string[]>([]);
  const [othersCount, setOthersCount] = useState(0);
  const [activeSidePanel, setActiveSidePanel] = useState<string | null>(null);

  const [backgroundColor, setBackgroundColor] = useLocalStorage('canvasBackgroundColor', '#0C0C0C');
  const [gridColor, setGridColor] = useLocalStorage('canvasGridColor', 'rgba(255, 255, 255, 0.1)');
  const [showGrid, setShowGrid] = useLocalStorage('canvasShowGrid', true);
  const [showMinimap, setShowMinimap] = useLocalStorage('canvasShowMinimap', true);
  const [showControls, setShowControls] = useLocalStorage('canvasShowControls', true);
  const [cursorColor, setCursorColor] = useLocalStorage('canvasCursorColor', '#FFFFFF');
  const [brandCyan, setBrandCyan] = useLocalStorage('canvasBrandCyan', 'brand-cyan');
  const [experimentalMode, setExperimentalMode] = useLocalStorage('canvasExperimentalMode', false);
  const [edgeStyle, setEdgeStyle] = useLocalStorage<'solid' | 'dashed'>('canvasEdgeStyle', 'solid');
  const [edgeStrokeWidth, setEdgeStrokeWidth] = useLocalStorage<'normal' | 'thin'>(
    'canvasEdgeStrokeWidth',
    'normal'
  );

  const setProjectName = useCallback((name: string) => {
    setProjectNameState(name && typeof name === 'string' ? name : '');
  }, []);

  const settings = useMemo<CanvasSettingsValue>(
    () => ({
      backgroundColor,
      gridColor,
      showGrid,
      showMinimap,
      showControls,
      cursorColor,
      brandCyan,
      experimentalMode,
      edgeStyle,
      edgeStrokeWidth,
    }),
    [
      backgroundColor,
      gridColor,
      showGrid,
      showMinimap,
      showControls,
      cursorColor,
      brandCyan,
      experimentalMode,
      edgeStyle,
      edgeStrokeWidth,
    ]
  );

  const project = useMemo<CanvasProjectValue>(
    () => ({
      projectName,
      projectId,
      linkedGuidelineId,
      linkedGuideline,
      shareId,
      isCollaborative,
      canEdit,
      canView,
      othersCount,
      activeSidePanel,
    }),
    [
      projectName,
      projectId,
      linkedGuidelineId,
      linkedGuideline,
      shareId,
      isCollaborative,
      canEdit,
      canView,
      othersCount,
      activeSidePanel,
    ]
  );

  // All setters are stable (useState / useCallback), so this object never changes.
  const setters = useMemo<CanvasHeaderSetters>(
    () => ({
      setBackgroundColor,
      setGridColor,
      setShowGrid,
      setShowMinimap,
      setShowControls,
      setCursorColor,
      setBrandCyan,
      setExperimentalMode,
      setEdgeStyle,
      setEdgeStrokeWidth,
      setProjectName,
      setProjectId,
      setLinkedGuidelineId,
      setLinkedGuideline,
      setShareId,
      setIsCollaborative,
      setCanEdit,
      setCanView,
      setOthersCount,
      setActiveSidePanel,
    }),
    [
      setBackgroundColor,
      setGridColor,
      setShowGrid,
      setShowMinimap,
      setShowControls,
      setCursorColor,
      setBrandCyan,
      setExperimentalMode,
      setEdgeStyle,
      setEdgeStrokeWidth,
      setProjectName,
    ]
  );

  // Header actions: handlers live in a ref; state holds only which names exist.
  const sourceRef = useRef<{ current: Partial<CanvasHeaderActions> } | null>(null);
  const [present, setPresent] = useState('');
  const register = useCallback<ActionsRegistry['register']>((source, names) => {
    sourceRef.current = source;
    setPresent(names.join(','));
    return () => {
      if (sourceRef.current === source) {
        sourceRef.current = null;
        setPresent('');
      }
    };
  }, []);
  const callers = useMemo(() => {
    const out = {} as CanvasHeaderActions;
    for (const name of ACTION_NAMES) {
      out[name] = ((...args: unknown[]) =>
        (sourceRef.current?.current[name] as ((...a: unknown[]) => void) | undefined)?.(
          ...args
        )) as never;
    }
    return out;
  }, []);
  const registry = useMemo<ActionsRegistry>(() => {
    const names = new Set(present ? present.split(',') : []);
    const actions: Partial<CanvasHeaderActions> = {};
    for (const name of ACTION_NAMES) {
      if (names.has(name)) (actions as Record<string, unknown>)[name] = callers[name];
    }
    return { actions, register };
  }, [present, callers, register]);

  const linkedGuidelineValue = useMemo(() => ({ linkedGuidelineId }), [linkedGuidelineId]);

  return (
    <SettersContext.Provider value={setters}>
      <SettingsContext.Provider value={settings}>
        <ProjectContext.Provider value={project}>
          <ActionsContext.Provider value={registry}>
            <LinkedGuidelineContext.Provider value={linkedGuidelineValue}>
              {children}
            </LinkedGuidelineContext.Provider>
          </ActionsContext.Provider>
        </ProjectContext.Provider>
      </SettingsContext.Provider>
    </SettersContext.Provider>
  );
};
