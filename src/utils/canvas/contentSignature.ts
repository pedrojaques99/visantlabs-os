/**
 * Content signature of a canvas: what a save would change on the server.
 *
 * Autosave compares this against the signature of the last loaded/saved state
 * so selecting, hovering or measuring never sends a PUT. UI-only keys are skipped; long
 * strings (base64, data URLs) are reduced to length + ends so a drag frame
 * stays cheap.
 */

/** Keys React Flow (or the UI) writes that are not project content. */
const UI_ONLY_KEYS = new Set([
  'selected',
  'dragging',
  'measured',
  'resizing',
  'positionAbsolute',
  'internals',
  'handleBounds',
  'focusable',
  // Older saves carried the user's mockup library inside node data.
  'userMockups',
  // Natural size of a node's media, re-measured whenever the image loads: a
  // cache, not an edit. It still rides along with the next real save.
  'imageWidth',
  'imageHeight',
]);

const LONG_STRING = 256;

const replacer = (key: string, value: unknown) => {
  if (UI_ONLY_KEYS.has(key)) return undefined;
  if (typeof value === 'string' && value.length > LONG_STRING) {
    return `#${value.length}:${value.slice(0, 48)}…${value.slice(-48)}`;
  }
  return value;
};

export interface CanvasContent {
  nodes: readonly unknown[];
  edges: readonly unknown[];
  projectName?: string | null;
  drawings?: readonly unknown[] | null;
  linkedGuidelineId?: string | null;
}

export function canvasContentSignature({
  nodes,
  edges,
  projectName,
  drawings,
  linkedGuidelineId,
}: CanvasContent): string {
  return JSON.stringify(
    {
      n: nodes,
      e: edges,
      p: projectName ?? '',
      d: drawings ?? [],
      g: linkedGuidelineId ?? null,
    },
    replacer
  );
}
