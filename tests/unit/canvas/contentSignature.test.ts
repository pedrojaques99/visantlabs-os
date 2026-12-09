import { describe, it, expect } from 'vitest';
import { canvasContentSignature } from '@/utils/canvas/contentSignature';

const node = (over: Record<string, unknown> = {}) => ({
  id: 'n1',
  type: 'prompt',
  position: { x: 10, y: 20 },
  data: { prompt: 'hello' },
  ...over,
});

const sig = (nodes: unknown[], edges: unknown[] = []) =>
  canvasContentSignature({ nodes, edges, projectName: 'P', drawings: [], linkedGuidelineId: null });

describe('canvasContentSignature', () => {
  it('ignores selection, dragging and measured size', () => {
    expect(sig([node({ selected: true, dragging: true, measured: { width: 1, height: 2 } })])).toBe(
      sig([node()])
    );
  });

  it('ignores handler functions re-injected into data', () => {
    expect(sig([node({ data: { prompt: 'hello', onGenerate: () => {} } })])).toBe(sig([node()]));
  });

  it('changes when content changes', () => {
    expect(sig([node({ data: { prompt: 'bye' } })])).not.toBe(sig([node()]));
    expect(sig([node({ position: { x: 11, y: 20 } })])).not.toBe(sig([node()]));
  });

  it('ignores edge selection but not edge handles', () => {
    const edge = { id: 'e', source: 'a', target: 'b', targetHandle: 'input-1' };
    expect(sig([], [{ ...edge, selected: true }])).toBe(sig([], [edge]));
    expect(sig([], [{ ...edge, targetHandle: 'input-2' }])).not.toBe(sig([], [edge]));
  });

  it('keeps long strings cheap but still distinct', () => {
    const a = 'x'.repeat(10_000);
    const b = 'x'.repeat(9_999) + 'y';
    const out = sig([node({ data: { img: a } })]);
    expect(out.length).toBeLessThan(1000);
    expect(out).not.toBe(sig([node({ data: { img: b } })]));
  });
});
