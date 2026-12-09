import { useReducer, useState, useCallback, useRef, useEffect } from 'react';
import type { BrandGuideline } from '@/lib/figma-types';

const MAX_HISTORY = 50;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
export type GuidelineSaveFn = (patch: Partial<BrandGuideline>) => void | Promise<unknown>;

/**
 * Debounced, MERGING patch saver shared by the local and Liveblocks editors.
 *
 * - Merges every patch typed inside the window (the old code kept only the last
 *   patch, so editing `identity` then `colors` within 800ms dropped `identity`).
 * - Reports a real status: `saving` while waiting/in flight, `saved` when the
 *   server answered, `error` when it failed — `retry()` re-sends what failed.
 * - Flushes on unmount so closing the sheet never loses the tail of a sentence.
 */
export function useDebouncedPatchSave(onSave: GuidelineSaveFn, debounceMs = 800) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Partial<BrandGuideline> | null>(null);
  const failedRef = useRef<Partial<BrandGuideline> | null>(null);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const mountedRef = useRef(true);

  const send = useCallback(async (patch: Partial<BrandGuideline>) => {
    if (mountedRef.current) setStatus('saving');
    try {
      await onSaveRef.current(patch);
      failedRef.current = null;
      // A newer patch may already be waiting — keep showing "saving" for it.
      if (mountedRef.current && !pendingRef.current) setStatus('saved');
    } catch {
      failedRef.current = { ...(failedRef.current || {}), ...patch };
      if (mountedRef.current) setStatus('error');
    }
  }, []);

  const flush = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = null;
    const patch = pendingRef.current;
    pendingRef.current = null;
    if (patch) void send(patch);
  }, [send]);

  const schedule = useCallback(
    (patch: Partial<BrandGuideline>) => {
      pendingRef.current = { ...(pendingRef.current || {}), ...patch };
      setStatus('saving');
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(flush, debounceMs);
    },
    [debounceMs, flush]
  );

  const retry = useCallback(() => {
    const failed = failedRef.current;
    if (!failed) return;
    failedRef.current = null;
    schedule(failed);
    flush();
  }, [schedule, flush]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      const patch = pendingRef.current;
      pendingRef.current = null;
      if (patch) void Promise.resolve(onSaveRef.current(patch)).catch(() => {});
    };
  }, []);

  /** Keys typed locally and not yet sent — server echoes must not overwrite them. */
  const pendingPatch = useCallback(() => pendingRef.current, []);

  return { schedule, flush, retry, status, pendingPatch };
}

interface DraftState {
  history: BrandGuideline[];
  current: BrandGuideline;
  future: BrandGuideline[];
}

type DraftAction =
  | { type: 'PATCH'; patch: Partial<BrandGuideline> }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'RESET'; guideline: BrandGuideline };

function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case 'PATCH': {
      const next = { ...state.current, ...action.patch };
      const history = [...state.history, state.current].slice(-MAX_HISTORY);
      return { history, current: next, future: [] };
    }
    case 'UNDO': {
      if (state.history.length === 0) return state;
      const previous = state.history[state.history.length - 1];
      const history = state.history.slice(0, -1);
      const future = [state.current, ...state.future];
      return { history, current: previous, future };
    }
    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const future = state.future.slice(1);
      const history = [...state.history, state.current];
      return { history, current: next, future };
    }
    case 'RESET':
      return { history: [], current: action.guideline, future: [] };
  }
}

interface UseBrandGuidelineDraftOptions {
  guideline: BrandGuideline;
  onSave: GuidelineSaveFn;
  debounceMs?: number;
}

export function useBrandGuidelineDraft({
  guideline,
  onSave,
  debounceMs = 800,
}: UseBrandGuidelineDraftOptions) {
  const [state, dispatch] = useReducer(draftReducer, {
    history: [],
    current: guideline,
    future: [],
  });

  const saver = useDebouncedPatchSave(onSave, debounceMs);
  const { pendingPatch } = saver;

  useEffect(() => {
    // Reset when the server copy changes (new id, or new updatedAt after a save
    // or an external edit) — but re-apply what's still unsent, or the echo of
    // the previous save would roll back what was typed while it was in flight.
    dispatch({ type: 'RESET', guideline: { ...guideline, ...(pendingPatch() || {}) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideline.id, guideline.updatedAt]);

  const { schedule } = saver;
  const updateDraft = useCallback(
    (patch: Partial<BrandGuideline>) => {
      dispatch({ type: 'PATCH', patch });
      schedule(patch);
    },
    [schedule]
  );

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const redo = useCallback(() => dispatch({ type: 'REDO' }), []);

  return {
    draft: state.current,
    updateDraft,
    undo,
    redo,
    canUndo: state.history.length > 0,
    canRedo: state.future.length > 0,
    isDirty: state.history.length > 0,
    isSaving: saver.status === 'saving',
    saveStatus: saver.status,
    retrySave: saver.retry,
  };
}
