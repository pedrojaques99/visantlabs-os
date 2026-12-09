import { useCallback } from 'react';
import { useNodeResize } from './useNodeResize';
import { useReactFlow } from '@xyflow/react';
import { NODE_LAYOUT } from '@/constants/nodeLayout';
import { getNodeSize } from '@/components/canvas/nodeRegistry';

/**
 * useBaseNode - Standardized hook for all React Flow nodes.
 *
 * Provides consistent resizing logic, fit-to-content logic,
 * and dimension management based on the global NODE_LAYOUT source of truth.
 *
 * @param id - The node ID
 * @param data - The node data (optionally imageWidth/imageHeight)
 * @param onResize - Persists the new size (only the image node has one)
 */
export function useBaseNode(
  id: string,
  data: any,
  onResize?: (nodeId: string, width: number, height: number) => void
) {
  const { handleResize: resize, fitToContent: fit } = useNodeResize();
  const { getNode } = useReactFlow();

  /**
   * handleResize - Called during manual RedNodeResizer interactions
   */
  const handleResize = useCallback(
    (width: number, height: number | 'auto' = 'auto') => {
      resize(id, width, height, onResize);
    },
    [id, onResize, resize]
  );

  /**
   * handleFitToContent - Standardized logic for "snapping" the node size
   * to its current content (e.g. image or prompt text).
   */
  const handleFitToContent = useCallback(
    (measuredWidth?: number, measuredHeight?: number) => {
      const { imageWidth, imageHeight } = data;

      // 1. If we have explicit image dimensions, use them but respect MAX_FIT_WIDTH
      if (imageWidth && imageHeight) {
        let targetWidth = imageWidth;
        let targetHeight = imageHeight;

        if (targetWidth > NODE_LAYOUT.MAX_FIT_WIDTH) {
          const ratio = NODE_LAYOUT.MAX_FIT_WIDTH / targetWidth;
          targetWidth = NODE_LAYOUT.MAX_FIT_WIDTH;
          targetHeight *= ratio;
        }

        fit(id, Math.round(targetWidth), Math.round(targetHeight), onResize);
      }
      // 2. If we have measured dimensions (from a ResizeObserver or DOM ref), use them
      else if (measuredWidth && measuredHeight) {
        fit(id, measuredWidth, measuredHeight, onResize);
      }
      // 3. Fallback: reset to auto height, maintaining default width
      else {
        // The registry width of this node type (same number the node opened at).
        fit(id, getNodeSize(getNode(id)?.type).defaultWidth, 'auto', onResize);
      }
    },
    [id, data.imageWidth, data.imageHeight, onResize, fit, getNode]
  );

  return {
    handleResize,
    handleFitToContent,
    // Provide standard layout constants for UI consumption
    layout: NODE_LAYOUT,
  };
}
