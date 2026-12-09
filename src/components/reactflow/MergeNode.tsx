import React, { useState, memo, useEffect, useRef, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Position, type NodeProps, type Node } from '@xyflow/react';
import { Layers, Diamond, Copy, Trash2 } from '@/lib/ui/icons';
import { GeneratingImageCard } from '@/components/ui/GeneratingImageCard';
import type { MergeNodeData } from '@/types/reactFlow';
import type { GeminiModel, SeedreamModel, Resolution } from '@/types/types';
import { cn } from '@/lib/utils';
import { ConnectedImagesDisplay } from './ConnectedImagesDisplay';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { RunButton } from './shared/RunButton';
import { PromptField } from './shared/PromptField';
import { LabeledHandle } from './shared/LabeledHandle';
import { NODE_LAYOUT } from '@/constants/nodeLayout';
import { ModelSelector } from '../shared/ModelSelector';
import { useTranslation } from '@/hooks/useTranslation';
import { getCreditsRequired } from '@/utils/creditCalculator';
import { DEFAULT_MODEL } from '@/constants/geminiModels';
import { supportsOutputConfig } from '@/utils/canvas/generationContext';
import { isSeedreamModel } from '@/constants/seedreamModels';
import { isOpenAIImageModel } from '@/constants/openaiModels';
import { resolveProvider, resolveGenerationContext } from '@/utils/canvas/generationContext';
import { useNodeDataUpdater } from '@/hooks/canvas/useNodeDataUpdater';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';

import { Thumb } from '@/components/ui/Thumb';

export const MergeNode: React.FC<NodeProps<Node<MergeNodeData>>> = memo(
  ({ data, selected, id, dragging, width }) => {
    const actions = useCanvasActions();
    const { t } = useTranslation();
    const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
    const [prompt, setPrompt] = useState(data.prompt || '');
    const [model, setModel] = useState<GeminiModel | SeedreamModel>(data.model || DEFAULT_MODEL);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const isLoading = data.isLoading || false;
    const isGeneratingPrompt = data.isGeneratingPrompt || false;
    const hasResult = !!(data.resultImageUrl || data.resultImageBase64);
    const connectedImages = data.connectedImages || [];
    const hasEnoughImages = connectedImages.length >= 2;
    const isSeedream = isSeedreamModel(model);
    const isOpenAI = isOpenAIImageModel(model);
    const { resolution: effectiveResolution } = resolveGenerationContext(model, {
      resolution: data.resolution as Resolution | undefined,
    });
    const creditsRequired = getCreditsRequired(model, effectiveResolution, resolveProvider(model));

    // Sync prompt and model with data
    useEffect(() => {
      if (data.prompt !== undefined) setPrompt(data.prompt);
      if (data.model) setModel(data.model);
    }, [data.prompt, data.model]);

    const handleGeneratePrompt = async () => {
      if (!actions.merge.generatePrompt || !hasEnoughImages) {
        return;
      }

      await actions.merge.generatePrompt(id, connectedImages);
    };

    const handleGenerateImage = async () => {
      if (!actions.merge.generate || !prompt.trim()) {
        return;
      }

      // Update model in node data
      if (actions.merge.updateData && model !== data.model) {
        actions.merge.updateData(id, { model });
      }

      // Read connected images directly from nodeData to ensure we have the latest values
      // This prevents synchronization issues between local state and nodeData
      const connectedImagesFromData = data.connectedImages || [];

      await actions.merge.generate(id, connectedImagesFromData, prompt, model);
    };

    const { debouncedUpdate: debouncedUpdateData } = useNodeDataUpdater<MergeNodeData>(
      actions.merge.updateData,
      id
    );

    // Handle resize from NodeResizer (com debounce - aplica apenas quando soltar o mouse)
    const handleResize = useCallback(
      (width: number, height: number) => {
        handleResizeWithDebounce(id, width, 'auto');
      },
      [id, handleResizeWithDebounce]
    );

    const handleFitToContent = useCallback(() => {
      const width = data.imageWidth;
      const height = data.imageHeight;

      if (width && height) {
        // Calculate a reasonable size if image is too large
        let targetWidth = width;
        let targetHeight = height;
        const MAX_FIT_WIDTH = 1200;

        if (targetWidth > MAX_FIT_WIDTH) {
          const ratio = MAX_FIT_WIDTH / targetWidth;
          targetWidth = MAX_FIT_WIDTH;
          targetHeight = targetHeight * ratio;
        }

        fitToContent(id, Math.round(targetWidth), Math.round(targetHeight));
      } else {
        // For nodes without result image yet, reset to a clean state
        fitToContent(id, 280, 'auto');
      }
    }, [id, data.imageWidth, data.imageHeight, fitToContent]);

    const menu: NodeMenuItem[] = [
      ...(actions.node.duplicate
        ? [
            {
              label: t('canvasNodes.shared.duplicate'),
              icon: Copy,
              onSelect: () => actions.node.duplicate(id),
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
              onSelect: () => actions.node.remove(id),
            },
          ]
        : []),
    ];

    const imageDisabledReason = !prompt.trim() ? t('canvasNodes.mergeNode.needsPrompt') : undefined;

    return (
      <NodeShell
        type="merge"
        selected={selected}
        dragging={dragging}
        width={width}
        icon={Layers}
        title={t('canvasNodes.mergeNode.title')}
        onFitToContent={handleFitToContent}
        warning={data.oversizedWarning}
        resizer={{ keepAspectRatio: hasResult }}
        onResize={handleResize}
        menu={menu}
        footer={
          <RunButton
            label={t('canvasNodes.mergeNode.generateImage')}
            loadingLabel={t('canvasNodes.mergeNode.generatingImage')}
            icon={Layers}
            isLoading={isLoading}
            disabled={isGeneratingPrompt || !prompt.trim()}
            disabledReason={imageDisabledReason}
            credits={creditsRequired}
            hint={`${t('canvasNodes.promptNode.creditsRequired')} ${creditsRequired} ${t('canvasNodes.promptNode.credits')}`}
            onClick={handleGenerateImage}
          />
        }
      >
        {/* Input Handles - up to 3 images, spaced like the other nodes */}
        {[1, 2, 3].map((n) => (
          <LabeledHandle
            key={n}
            type="target"
            position={Position.Left}
            id={`input-${n}`}
            label={`${t('canvasNodes.mergeNode.imageInput')} ${n}`}
            handleType="image"
            style={{
              top: `${NODE_LAYOUT.HANDLE_START_TOP + NODE_LAYOUT.HANDLE_SPACING * (n - 1)}px`,
            }}
          />
        ))}

        <div className="flex flex-col gap-[var(--node-gap)]">
          {/* Connected Images Thumbnails - unified component */}
          <ConnectedImagesDisplay
            images={connectedImages}
            label={t('canvasNodes.mergeNode.inputImages')}
            showLabel={connectedImages.length > 0}
            maxThumbnails={3}
          />
          {!hasEnoughImages && (
            <p className="text-2xs text-neutral-500">{t('canvasNodes.mergeNode.connectTwoHint')}</p>
          )}

          {/* Prompt Input */}
          <PromptField
            textareaRef={textareaRef}
            value={prompt}
            onChange={(newPrompt) => {
              setPrompt(newPrompt);
              debouncedUpdateData({ prompt: newPrompt });
            }}
            onMouseDown={(e) => e.stopPropagation()}
            placeholder={t('canvasNodes.mergeNode.promptPlaceholder')}
            className="text-xs"
            minHeight={60}
            disabled={isLoading || isGeneratingPrompt}
          />

          {/* Write the prompt from the connected images (secondary action) */}
          {hasEnoughImages && (
            <RunButton
              label={t('canvasNodes.mergeNode.generatePrompt')}
              loadingLabel={t('canvasNodes.mergeNode.generatingPrompt')}
              icon={Diamond}
              isLoading={isGeneratingPrompt}
              disabled={isLoading}
              onClick={handleGeneratePrompt}
              className="h-8 border-border bg-transparent text-xs hover:bg-accent"
            />
          )}

          <ModelSelector
            type="image"
            variant="node"
            selectedModel={model}
            onModelChange={(newModel, provider, meta) => {
              setModel(newModel as GeminiModel | SeedreamModel);
              // Auto-swap of an unavailable model: shown, saved only on generate.
              if (meta?.auto) return;
              if (actions.merge.updateData) {
                actions.merge.updateData(id, {
                  model: newModel as GeminiModel | SeedreamModel,
                  provider,
                });
              }
            }}
            disabled={isLoading || isGeneratingPrompt}
          />

          {/* Result Preview */}
          {isLoading && !hasResult && <GeneratingImageCard isLoading variant="inline" />}
          {hasResult && (data.resultImageUrl || data.resultImageBase64) && (
            <GeneratingImageCard isLoading={isLoading} variant="inline">
              <Thumb
                src={
                  data.resultImageUrl ||
                  (data.resultImageBase64
                    ? data.resultImageBase64.startsWith('data:')
                      ? data.resultImageBase64
                      : `data:image/png;base64,${data.resultImageBase64}`
                    : '')
                }
                alt={t('canvasNodes.mergeNode.result')}
                className="w-full h-auto rounded-md border-node border-neutral-700/30"
                onLoad={(e) => {
                  const img = e.target as HTMLImageElement;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    if (actions.merge.updateData) {
                      actions.merge.updateData(id, {
                        imageWidth: img.naturalWidth,
                        imageHeight: img.naturalHeight,
                      });
                    }
                  }
                }}
              />
            </GeneratingImageCard>
          )}
        </div>

        {/* Output Handle */}
        <LabeledHandle
          type="source"
          position={Position.Right}
          label={t('canvasNodes.mergeNode.result')}
          handleType="image"
          className={cn(!hasResult && 'opacity-50')}
        />
      </NodeShell>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison - re-render if connectedImages change
    // This ensures thumbnails are shown/removed when edges are connected/disconnected
    const prevImages = prevProps.data.connectedImages || [];
    const nextImages = nextProps.data.connectedImages || [];

    // Compare arrays - re-render if length or content changed
    if (prevImages.length !== nextImages.length) {
      return false; // Re-render
    }

    for (let i = 0; i < prevImages.length; i++) {
      if (prevImages[i] !== nextImages[i]) {
        return false; // Re-render
      }
    }

    // Otherwise, check other important props
    return (
      prevProps.id === nextProps.id &&
      prevProps.selected === nextProps.selected &&
      prevProps.dragging === nextProps.dragging &&
      prevProps.width === nextProps.width &&
      prevProps.data.isGeneratingPrompt === nextProps.data.isGeneratingPrompt &&
      prevProps.data.isLoading === nextProps.data.isLoading &&
      prevProps.data.resultImageUrl === nextProps.data.resultImageUrl &&
      prevProps.data.resultImageBase64 === nextProps.data.resultImageBase64 &&
      prevProps.data.prompt === nextProps.data.prompt &&
      prevProps.data.model === nextProps.data.model
    );
  }
);
