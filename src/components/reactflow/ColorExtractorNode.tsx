import React, { useCallback, memo } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { UploadCloud, Palette, RefreshCw, Copy, Trash2 } from '@/lib/ui/icons';
import type { ColorExtractorNodeData } from '@/types/reactFlow';
import { fileToBase64 } from '@/utils/fileUtils';
import { toast } from 'sonner';
import { normalizeImageToBase64 } from '@/services/reactFlowService';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { NodeHeaderIconButton } from './shared/node-header';
import { NodeLabel } from './shared/node-label';
import { NodeButton } from './shared/node-button';
import { MediaSlot } from './shared/MediaSlot';
import { RunButton } from './shared/RunButton';
import { LabeledHandle } from './shared/LabeledHandle';
import { useTranslation } from '@/hooks/useTranslation';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';
import { copyToClipboard } from '@/utils/clipboard';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ColorExtractorNode = memo(
  ({ data, selected, id, dragging, width }: NodeProps<any>) => {
    const actions = useCanvasActions();
    const { t } = useTranslation();
    const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
    const nodeData = data as ColorExtractorNodeData;

    const connectedImage = nodeData.connectedImage;
    const imageBase64 = connectedImage || nodeData.imageBase64;
    const extractedColors = nodeData.extractedColors || [];
    const isExtracting = nodeData.isExtracting || false;

    const imageUrl = imageBase64
      ? imageBase64.startsWith('data:') || imageBase64.startsWith('http')
        ? imageBase64
        : `data:image/png;base64,${imageBase64}`
      : undefined;

    const handleFile = async (file: File | undefined) => {
      if (!file || !actions.colorExtractor.upload) return;

      if (!file.type.startsWith('image/')) {
        toast.error(t('canvasNodes.imageNode.pleaseSelectImageFile'), { duration: 3000 });
        return;
      }

      const MAX_FILE_SIZE = 10 * 1024 * 1024;
      if (file.size > MAX_FILE_SIZE) {
        toast.error(t('canvasNodes.imageNode.fileSizeExceedsLimitMessage'), { duration: 5000 });
        return;
      }

      try {
        const imageData = await fileToBase64(file);
        actions.colorExtractor.upload(id, imageData.base64);
        toast.success(t('canvasNodes.imageNode.imageSavedSuccessfully'), { duration: 2000 });
      } catch (error: any) {
        toast.error(error?.message || t('canvas.failedToProcessImage'), { duration: 5000 });
        console.error('Failed to process image:', error);
      }
    };

    const handleExtract = useCallback(
      async (isRegeneration = false) => {
        if (!actions.colorExtractor.extract || !imageBase64) {
          toast.error(t('canvasNodes.directorNode.connectImageFirst'), { duration: 3000 });
          return;
        }

        let imageForExtraction = imageBase64;

        if (imageBase64.startsWith('http://') || imageBase64.startsWith('https://')) {
          try {
            imageForExtraction = await normalizeImageToBase64(imageBase64);
          } catch (error: any) {
            toast.error(t('canvas.failedToLoadImage'), { duration: 3000 });
            return;
          }
        }

        await actions.colorExtractor.extract(id, imageForExtraction, isRegeneration);
      },
      [nodeData, id, imageBase64, t]
    );

    const handleRemoveImage = () => {
      if (actions.colorExtractor.updateData) {
        actions.colorExtractor.updateData(id, { imageBase64: undefined });
      }
    };

    const handleCopyColor = useCallback(
      async (color: string) => {
        try {
          await copyToClipboard(color);
          toast.success(t('canvasNodes.chatNode.messageCopied'), { duration: 2000 });
        } catch (error) {
          console.error('Failed to copy color:', error);
        }
      },
      [t]
    );

    const handleColorChange = useCallback(
      (index: number, newColor: string) => {
        if (!actions.colorExtractor.updateData || !extractedColors) return;

        const updatedColors = [...extractedColors];
        updatedColors[index] = newColor.toUpperCase();
        actions.colorExtractor.updateData(id, { extractedColors: updatedColors });
      },
      [nodeData, id, extractedColors]
    );

    const canExtract = !!(imageBase64 && !isExtracting);

    const handleRegenerateOne = useCallback(
      async (index: number) => {
        if (!actions.colorExtractor.regenerateOne || !imageBase64) return;
        try {
          await actions.colorExtractor.regenerateOne(id, imageBase64, index);
        } catch (error) {
          console.error('Failed to regenerate color:', error);
        }
      },
      [nodeData, id, imageBase64]
    );

    const handleFitToContent = useCallback(() => {
      fitToContent(id, 'auto', 'auto');
    }, [id, fitToContent]);

    // Width from the user, height from the content.
    const handleResize = useCallback(
      (nextWidth: number) => {
        handleResizeWithDebounce(id, nextWidth, 'auto');
      },
      [id, handleResizeWithDebounce]
    );

    const menu: NodeMenuItem[] = [
      ...(actions.node.duplicate
        ? [
            {
              label: t('canvasNodes.shared.duplicate'),
              icon: Copy,
              onSelect: () => actions.node.duplicate?.(id),
            },
          ]
        : []),
      ...(actions.node.remove
        ? [
            {
              label: t('canvasNodes.shared.delete'),
              icon: Trash2,
              destructive: true,
              separated: true,
              onSelect: () => actions.node.remove?.(id),
            },
          ]
        : []),
    ];

    return (
      <NodeShell
        type="colorExtractor"
        selected={selected}
        dragging={dragging}
        width={width}
        icon={Palette}
        title={t('canvasNodes.colorExtractorNode.title')}
        menu={menu}
        onResize={(w) => handleResize(w)}
        onFitToContent={handleFitToContent}
        footer={
          <RunButton
            label={t('canvasNodes.colorExtractorNode.extractColors')}
            loadingLabel={t('canvasNodes.colorExtractorNode.extracting')}
            icon={Palette}
            onClick={() => handleExtract(false)}
            isLoading={isExtracting}
            disabled={!canExtract}
            disabledReason={
              !imageBase64 ? t('canvasNodes.directorNode.connectImageFirst') : undefined
            }
            credits={1}
          />
        }
      >
        <LabeledHandle
          type="target"
          position={Position.Left}
          id="image-input"
          label={t('canvasNodes.imageNode.imageInput')}
          handleType="image"
          style={{ top: '90px' }}
        />

        <Handle type="source" position={Position.Right} className="node-handle" />

        <div>
          <NodeLabel className="mb-2 text-2xs">
            {t('canvasNodes.imageNode.imageInput')}{' '}
            {connectedImage && (
              <span className="text-2xs text-neutral-500">({t('common.connected')})</span>
            )}
          </NodeLabel>
          <MediaSlot
            value={imageUrl}
            accept="image/*"
            size="sm"
            icon={UploadCloud}
            label={t('canvasNodes.imageNode.uploadImage')}
            onFiles={(files) => handleFile(files[0])}
            onRemove={!connectedImage ? handleRemoveImage : undefined}
            disabled={!!connectedImage}
            previewClassName="max-h-64 p-2"
            alt={t('canvasNodes.colorExtractorNode.imageToExtractFrom')}
          />
        </div>

        {extractedColors.length > 0 && (
          <div className="space-y-3 border-t border-neutral-700/30 pt-4">
            <div className="flex items-center justify-between gap-2">
              <NodeLabel className="mb-0">
                {t('canvasNodes.colorExtractorNode.extractedColors')} ({extractedColors.length})
              </NodeLabel>
              <NodeButton
                onClick={() => handleExtract(true)}
                disabled={!canExtract}
                variant="default"
                size="xs"
                className="px-2"
              >
                <RefreshCw size={12} aria-hidden="true" />
                {t('canvasNodes.colorExtractorNode.regenerateAll')}
              </NodeButton>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {extractedColors.map((color, index) => (
                <div
                  key={`${color}-${index}`}
                  className="group/color flex items-center gap-1 rounded border-node border-neutral-700/30 bg-neutral-900/50 p-1.5 transition-colors duration-[var(--dur-fast)] hover:border-neutral-700"
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyColor(color);
                    }}
                    title={t('canvasNodes.colorExtractorNode.copyHex')}
                    aria-label={`${t('canvasNodes.colorExtractorNode.copyHex')} ${color}`}
                    className="nodrag nopan flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className="h-8 w-8 shrink-0 rounded border-node border-neutral-700/50"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate font-mono text-xs text-neutral-400">{color}</span>
                  </button>
                  <div className="flex shrink-0 items-center opacity-100 transition-opacity duration-[var(--dur-fast)] [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/color:opacity-100 group-focus-within/color:opacity-100">
                    <NodeHeaderIconButton
                      className="h-6 w-6"
                      aria-label={t('canvasNodes.colorExtractorNode.regenerateOne')}
                      title={t('canvasNodes.colorExtractorNode.regenerateOne')}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRegenerateOne(index);
                      }}
                    >
                      <RefreshCw size={12} />
                    </NodeHeaderIconButton>
                    <label
                      className="relative flex h-6 w-6 cursor-pointer items-center justify-center rounded-md hover:bg-accent focus-within:ring-2 focus-within:ring-ring"
                      title={t('canvasNodes.brandNode.pickColor')}
                    >
                      <input
                        type="color"
                        value={color}
                        aria-label={t('canvasNodes.brandNode.pickColor')}
                        onChange={(e) => handleColorChange(index, e.target.value)}
                        className="nodrag absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                      <span className="h-2.5 w-2.5 rounded-full border-node border-neutral-400/50 bg-neutral-400" />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </NodeShell>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.id === nextProps.id &&
      prevProps.selected === nextProps.selected &&
      prevProps.dragging === nextProps.dragging &&
      prevProps.width === nextProps.width &&
      prevProps.data.isExtracting === nextProps.data.isExtracting &&
      prevProps.data.imageBase64 === nextProps.data.imageBase64 &&
      prevProps.data.connectedImage === nextProps.data.connectedImage &&
      prevProps.data.extractedColors === nextProps.data.extractedColors
    );
  }
);

ColorExtractorNode.displayName = 'ColorExtractorNode';
