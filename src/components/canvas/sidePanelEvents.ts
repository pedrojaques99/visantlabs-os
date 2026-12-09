/**
 * Explicit "open in side panel" from inside a node, without threading a
 * handler through node.data. Panels never open on selection alone: the user
 * asks for them (node button or header).
 */
export const CANVAS_OPEN_SIDE_PANEL_EVENT = 'vsn:canvas-open-side-panel';

export const openCanvasSidePanel = (nodeId: string) => {
  window.dispatchEvent(new CustomEvent(CANVAS_OPEN_SIDE_PANEL_EVENT, { detail: { nodeId } }));
};
