import { useReducer, useCallback, useRef, useEffect } from 'react';
import type { Node, Edge } from '@xyflow/react';
import type { FlowNodeData } from '@/types/reactFlow';
import type { DrawingStroke } from './useCanvasDrawing';
import { toast } from 'sonner';
import { translate } from '@/utils/localeUtils';
import { collectR2UrlsForDeletion } from './utils/r2UploadHelpers';

const maxHistorySize = 50;

// Helper function to remove functions from an object recursively
export const removeFunctions = (obj: any): any => {
  if (obj === null || obj === undefined) {
    return obj;
  }

  if (typeof obj === 'function') {
    return undefined; // Remove functions
  }

  if (Array.isArray(obj)) {
    return obj.map(removeFunctions).filter((item) => item !== undefined);
  }

  if (typeof obj === 'object') {
    const cleaned: any = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const value = removeFunctions(obj[key]);
        if (value !== undefined) {
          cleaned[key] = value;
        }
      }
    }
    return cleaned;
  }

  return obj;
};

// Efficient deep clone - uses structuredClone if available, otherwise falls back to JSON
// Strips functions before cloning since structuredClone can't clone them
export const deepClone = <T>(obj: T): T => {
  const cleaned = removeFunctions(obj);

  if (typeof structuredClone !== 'undefined') {
    try {
      return structuredClone(cleaned) as T;
    } catch (error) {
      return JSON.parse(JSON.stringify(cleaned)) as T;
    }
  }
  return JSON.parse(JSON.stringify(cleaned)) as T;
};

type HistoryEntry = {
  nodes: Node<FlowNodeData>[];
  edges: Edge[];
  drawings?: DrawingStroke[];
  /** Content signature (see historySignature). Entries without one never dedupe. */
  sig?: string;
  /** Structural signature (see historySignature with structuralOnly). */
  shape?: string;
};

/**
 * Content signature of a canvas state, ignoring volatile UI fields
 * (selected, dragging, measured) and functions. Two states with the same
 * signature look identical on screen, so recording both is a no-op undo step.
 */
export const historySignature = (
  nodes: Node<FlowNodeData>[],
  edges: Edge[],
  drawings?: DrawingStroke[],
  structuralOnly = false
): string | undefined => {
  try {
    return JSON.stringify({
      n: nodes.map((n) => ({
        id: n.id,
        t: n.type,
        p: n.position,
        pa: n.parentId,
        w: n.width,
        h: n.height,
        s: n.style,
        // Structural mode ignores node data: sync effects write derived data
        // (connectedImage…) after a snapshot, which is not a user change.
        d: structuralOnly ? undefined : n.data,
      })),
      e: edges.map((e) => ({
        id: e.id,
        s: e.source,
        t: e.target,
        sh: e.sourceHandle,
        th: e.targetHandle,
      })),
      dr: drawings,
    });
  } catch {
    return undefined;
  }
};

type HistoryState = {
  entries: HistoryEntry[];
  index: number;
};

type HistoryAction =
  | { type: 'INIT'; entry: HistoryEntry }
  | { type: 'ADD'; entry: HistoryEntry }
  /** Undo when the live canvas has unrecorded changes: snapshot it (so redo
   *  can come back) and land on the last recorded entry. */
  | { type: 'UNDO_WITH_SNAPSHOT'; entry: HistoryEntry }
  | { type: 'UNDO' }
  | { type: 'REDO' };

export type { HistoryEntry, HistoryState, HistoryAction };

const initialState: HistoryState = { entries: [], index: -1 };

export function historyReducer(state: HistoryState, action: HistoryAction): HistoryState {
  switch (action.type) {
    case 'INIT':
      return { entries: [action.entry], index: 0 };

    case 'ADD': {
      // Callers record before AND after each action; when "before" equals the
      // current entry it would be a no-op undo step, so skip it.
      const current = state.entries[state.index];
      if (action.entry.sig && current?.sig && action.entry.sig === current.sig) {
        return state;
      }
      // Slice off any forward history (actions after an undo)
      const base = state.entries.slice(0, state.index + 1);
      const next = [...base, action.entry];

      if (next.length > maxHistorySize) {
        next.shift();
        return { entries: next, index: maxHistorySize - 1 };
      }

      return { entries: next, index: next.length - 1 };
    }

    case 'UNDO_WITH_SNAPSHOT': {
      if (state.index < 0) return state;
      const base = state.entries.slice(0, state.index + 1);
      const next = [...base, action.entry];
      if (next.length > maxHistorySize) next.shift();
      return { entries: next, index: next.length - 2 };
    }

    case 'UNDO':
      if (state.index <= 0) return state;
      return { ...state, index: state.index - 1 };

    case 'REDO':
      if (state.index >= state.entries.length - 1) return state;
      return { ...state, index: state.index + 1 };

    default:
      return state;
  }
}

export const useCanvasHistory = (
  nodes: Node<FlowNodeData>[],
  edges: Edge[],
  setNodes: (nodes: Node<FlowNodeData>[]) => void,
  setEdges: (edges: Edge[]) => void,
  drawings?: DrawingStroke[],
  setDrawings?: (drawings: DrawingStroke[]) => void
) => {
  const [state, dispatch] = useReducer(historyReducer, initialState);
  const hasInitializedHistory = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const makeEntry = (
    entryNodes: Node<FlowNodeData>[],
    entryEdges: Edge[],
    entryDrawings?: DrawingStroke[]
  ): HistoryEntry => {
    const clonedNodes = deepClone(entryNodes);
    const clonedEdges = deepClone(entryEdges);
    const clonedDrawings = entryDrawings ? deepClone(entryDrawings) : undefined;
    return {
      nodes: clonedNodes,
      edges: clonedEdges,
      drawings: clonedDrawings,
      sig: historySignature(clonedNodes, clonedEdges, clonedDrawings),
      shape: historySignature(clonedNodes, clonedEdges, clonedDrawings, true),
    };
  };

  // Seed history once on mount. For a saved project this is the empty canvas
  // that exists BEFORE the load finishes, so the page calls resetHistory()
  // once the project is loaded (otherwise the first undo wipes the canvas).
  useEffect(() => {
    if (hasInitializedHistory.current) return;
    hasInitializedHistory.current = true;

    dispatch({ type: 'INIT', entry: makeEntry(nodes, edges, drawings) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length, edges.length, drawings?.length]);

  /** Replace the whole history with the given state (e.g. right after a project load). */
  const resetHistory = useCallback(
    (newNodes: Node<FlowNodeData>[], newEdges: Edge[], newDrawings?: DrawingStroke[]) => {
      hasInitializedHistory.current = true;
      dispatch({ type: 'INIT', entry: makeEntry(newNodes, newEdges, newDrawings) });
    },
    []
  );

  const addToHistory = useCallback(
    (newNodes: Node<FlowNodeData>[], newEdges: Edge[], newDrawings?: DrawingStroke[]) => {
      dispatch({ type: 'ADD', entry: makeEntry(newNodes, newEdges, newDrawings) });
    },
    []
  );

  /**
   * R2 URLs referenced by any history entry. Autosave must not delete these:
   * an undo could bring the node (and its file) back.
   */
  const getReferencedR2Urls = useCallback((): Set<string> => {
    const urls = new Set<string>();
    for (const entry of stateRef.current.entries) {
      for (const node of entry.nodes) {
        collectR2UrlsForDeletion(node, false).forEach((url) => urls.add(url));
      }
    }
    return urls;
  }, []);

  const applyEntry = (entry: HistoryEntry) => {
    setNodes(entry.nodes);
    setEdges(entry.edges);
    if (setDrawings && entry.drawings !== undefined) {
      setDrawings(entry.drawings);
    }
  };

  const handleUndo = useCallback(() => {
    const top = state.entries[state.index];
    const liveShape = top ? historySignature(nodes, edges, drawings, true) : undefined;

    // Live canvas differs structurally from the last recorded entry (an
    // action recorded only its "before" state, e.g. a drawing): undo goes
    // back to that entry, and the live state is kept as the redo target.
    if (top && liveShape && top.shape && liveShape !== top.shape) {
      applyEntry(top);
      dispatch({ type: 'UNDO_WITH_SNAPSHOT', entry: makeEntry(nodes, edges, drawings) });
      toast.success(translate('canvas.undone'), { duration: 1500 });
      return;
    }

    if (state.index <= 0) {
      toast.info(translate('canvas.nothingToUndo'), { duration: 1500 });
      return;
    }

    const entry = state.entries[state.index - 1];
    if (entry) {
      applyEntry(entry);
      dispatch({ type: 'UNDO' });
      toast.success(translate('canvas.undone'), { duration: 1500 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, nodes, edges, drawings, setNodes, setEdges, setDrawings]);

  const handleRedo = useCallback(() => {
    if (state.index >= state.entries.length - 1) {
      toast.info(translate('canvas.nothingToRedo'), { duration: 1500 });
      return;
    }

    const entry = state.entries[state.index + 1];
    if (entry) {
      applyEntry(entry);
      dispatch({ type: 'REDO' });
      toast.success(translate('canvas.redone'), { duration: 1500 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, setNodes, setEdges, setDrawings]);

  return {
    addToHistory,
    handleUndo,
    handleRedo,
    resetHistory,
    getReferencedR2Urls,
  };
};
