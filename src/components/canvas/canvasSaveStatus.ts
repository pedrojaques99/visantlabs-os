import { useSyncExternalStore } from 'react';

/**
 * Real save status of the open canvas, for the header (rendered by Layout,
 * outside CanvasPage). A tiny external store instead of a field on the
 * 60-field CanvasHeaderContext, so a status flip doesn't re-render the app.
 */
export type CanvasSaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export interface CanvasSaveSnapshot {
  status: CanvasSaveState;
  lastSavedAt: Date | null;
}

let snapshot: CanvasSaveSnapshot = { status: 'idle', lastSavedAt: null };
const listeners = new Set<() => void>();

export const setCanvasSaveStatus = (next: CanvasSaveSnapshot) => {
  if (next.status === snapshot.status && next.lastSavedAt === snapshot.lastSavedAt) return;
  snapshot = next;
  listeners.forEach((l) => l());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useCanvasSaveStatus = (): CanvasSaveSnapshot =>
  useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot
  );
