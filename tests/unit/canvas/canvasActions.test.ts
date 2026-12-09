// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useStableCanvasActions } from '@/components/canvas/CanvasActionsContext';

describe('CanvasActionsContext', () => {
  it('keeps the same actions object (and members) across renders', () => {
    const { result, rerender } = renderHook(
      ({ remove }) => useStableCanvasActions({ node: { remove } }),
      { initialProps: { remove: vi.fn() } }
    );
    const first = result.current;
    const firstRemove = first.node.remove;

    const latest = vi.fn();
    rerender({ remove: latest });

    expect(result.current).toBe(first);
    expect(result.current.node).toBe(first.node);
    expect(result.current.node.remove).toBe(firstRemove);

    // …while always calling the latest implementation.
    result.current.node.remove('n1');
    expect(latest).toHaveBeenCalledWith('n1');
  });

  it('reads a missing action as undefined so nodes can hide its control', () => {
    const { result } = renderHook(() => useStableCanvasActions({ merge: {} }));
    expect(result.current.merge.generate).toBeUndefined();
  });
});
