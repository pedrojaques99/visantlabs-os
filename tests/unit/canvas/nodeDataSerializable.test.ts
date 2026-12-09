// @vitest-environment jsdom
/**
 * node.data is plain JSON: handlers come from CanvasActionsContext by node id.
 * Guards the three places a function used to sneak into data — node creation,
 * generation output, and history snapshots — plus the derived-data pass.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Node, Edge } from '@xyflow/react';
import type { FlowNodeData } from '@/types/reactFlow';

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock('@/utils/canvasAnalytics', () => ({ trackCanvasEvent: vi.fn() }));
vi.mock('@/services/canvasApi', () => ({ canvasApi: {} }));

import { useCanvasNodeCreation } from '@/hooks/canvas/useCanvasNodeCreation';
import { createOutputNodeWithSkeleton } from '@/hooks/canvas/utils/nodeGenerationUtils';
import { deepClone } from '@/hooks/canvas/useCanvasHistory';
import { syncDerivedNodeData } from '@/hooks/canvas/useCanvasNodeSync';

/** Paths in `value` that hold something JSON can't represent (functions, symbols…). */
function nonJsonPaths(value: unknown, path = 'data'): string[] {
  if (value === null || value === undefined) return [];
  const t = typeof value;
  if (t === 'function' || t === 'symbol' || t === 'bigint') return [path];
  if (t !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap((v, i) => nonJsonPaths(v, `${path}[${i}]`));
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    return [`${path} (${proto?.constructor?.name})`];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    nonJsonPaths(v, `${path}.${k}`)
  );
}

const flowInstance = {
  screenToFlowPosition: (p: { x: number; y: number }) => p,
  getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
  getNodes: () => [],
  getEdges: () => [],
  fitView: vi.fn(),
  setCenter: vi.fn(),
} as any;

function createAllNodes(): Node<FlowNodeData>[] {
  let state: Node<FlowNodeData>[] = [];
  const setNodes = (next: any) => {
    state = typeof next === 'function' ? next(state) : next;
  };
  const nodesRef = { current: state };
  const { result } = renderHook(() =>
    useCanvasNodeCreation(
      flowInstance,
      [],
      [],
      setNodes,
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn().mockResolvedValue(undefined),
      vi.fn(),
      { current: {} },
      null,
      nodesRef,
      vi.fn(),
      undefined,
      'canvas-test',
      null
    )
  );
  const creators = Object.entries(result.current).filter(
    ([name, fn]) => /^add[A-Z]\w*Node$/.test(name) && typeof fn === 'function'
  );
  expect(creators.length).toBeGreaterThan(20);
  act(() => {
    for (const [, create] of creators) {
      (create as (pos: { x: number; y: number }) => unknown)({ x: 10, y: 10 });
    }
  });
  return state;
}

describe('node data stays plain JSON', () => {
  it('after creating every node type', () => {
    const nodes = createAllNodes();
    expect(nodes.length).toBeGreaterThan(20);
    for (const node of nodes) {
      expect(nonJsonPaths(node.data), `${node.type}`).toEqual([]);
    }
  });

  it('after a generation adds its output node', () => {
    const source = { id: 'p1', type: 'prompt', position: { x: 0, y: 0 }, data: { type: 'prompt' } };
    const made = createOutputNodeWithSkeleton(source as any, 'p1', flowInstance);
    expect(made).not.toBeNull();
    expect(nonJsonPaths(made!.node.data)).toEqual([]);
  });

  it('through history snapshots (structuredClone, no stripping needed)', () => {
    const nodes = createAllNodes();
    const snapshot = deepClone(nodes);
    expect(snapshot).toEqual(nodes);
    expect(() => structuredClone(nodes)).not.toThrow();
  });

  it('derived data is JSON and settles in one pass', () => {
    const nodes: Node<FlowNodeData>[] = [
      {
        id: 'img',
        type: 'image',
        position: { x: 0, y: 0 },
        data: { type: 'image', mockup: { _id: 'm', imageUrl: 'https://x/y.png' } } as any,
      },
      { id: 'up', type: 'upscale', position: { x: 0, y: 0 }, data: { type: 'upscale' } as any },
      { id: 'mg', type: 'merge', position: { x: 0, y: 0 }, data: { type: 'merge' } as any },
    ];
    const edges: Edge[] = [
      { id: 'e1', source: 'img', target: 'up' },
      { id: 'e2', source: 'img', target: 'mg' },
    ];
    const once = syncDerivedNodeData(nodes, edges);
    expect(once).not.toBe(nodes);
    expect((once[1].data as any).connectedImage).toBe('https://x/y.png');
    for (const n of once) expect(nonJsonPaths(n.data)).toEqual([]);
    // Idempotent: a second pass returns the very same array (no render loop).
    expect(syncDerivedNodeData(once, edges)).toBe(once);
  });
});
