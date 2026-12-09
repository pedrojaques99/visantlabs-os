import React, { memo, useCallback, useState } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Position, type NodeProps } from '@xyflow/react';
import { Layers, Play, Square, RotateCcw, Plus, Flame, Copy, Trash2 } from '@/lib/ui/icons';
import { useReferenceSearch } from '@/hooks/useReferenceSearch';
import { useLinkedGuidelineId } from '@/components/canvas/CanvasHeaderContext';
import type { ReferenceResult } from '@/services/referenceApi';
import type { BrandBatchNodeData } from '@/types/reactFlow';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { NodeSection } from './shared/NodeSection';
import { PromptField } from './shared/PromptField';
import { RunButton } from './shared/RunButton';
import { NodeButton } from './shared/node-button';
import { LabeledHandle } from './shared/LabeledHandle';
import { cn } from '@/lib/utils';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { ModelSelector, getPreferredImageModel } from '../shared/ModelSelector';
import { DEFAULT_ASPECT_RATIO } from '@/constants/geminiModels';
import type { GeminiModel, SeedreamModel, AspectRatio, Resolution } from '@/types/types';
import { getCreditsRequired } from '@/utils/creditCalculator';
import { Thumb } from '@/components/ui/Thumb';
import { useTranslation } from '@/hooks/useTranslation';

export const BrandBatchNode = memo(({ data, selected, id, dragging, width }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const nodeData = data as BrandBatchNodeData;
  const { status = 'idle', items = [], connectedImages = [], prompt = '' } = nodeData;
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const linkedGuidelineId = useLinkedGuidelineId();
  const refSearch = useReferenceSearch({
    brandGuidelineId: linkedGuidelineId || undefined,
    enabled: showSuggestions,
    limit: 6,
  });
  const suggestions = refSearch.results.slice(0, 3);

  const handleAddRef = useCallback(
    (ref: ReferenceResult) => {
      actions.brandBatch.addReferences?.(id, [ref]);
    },
    [id, nodeData]
  );

  const isRunning = status === 'running';
  const isDone = status === 'done' || status === 'cancelled';

  const total = items.length;
  const done = items.filter((r) => r.status === 'done').length;
  const failed = items.filter((r) => r.status === 'error').length;
  const progress = total > 0 ? Math.round(((done + failed) / total) * 100) : 0;

  const hasBrand = !!(
    nodeData.connectedLogo ||
    nodeData.connectedIdentity ||
    nodeData.connectedTextDirection
  );
  const imageCount = connectedImages.filter(Boolean).length;

  const model = (nodeData.model || getPreferredImageModel()) as GeminiModel | SeedreamModel;
  const aspectRatio = (nodeData.aspectRatio || DEFAULT_ASPECT_RATIO) as AspectRatio;
  const resolution = (nodeData.resolution || '1K') as Resolution;
  const credits = imageCount > 0 ? imageCount * getCreditsRequired(model, resolution) : 0;

  const handleRun = useCallback(() => {
    actions.brandBatch.run?.(id);
  }, [id, nodeData]);

  const handleCancel = useCallback(() => {
    actions.brandBatch.cancel?.(id);
  }, [id, nodeData]);

  const handleReset = useCallback(() => {
    actions.brandBatch.updateData?.(id, { status: 'idle', items: [] });
  }, [id, nodeData]);

  const handlePromptChange = useCallback(
    (value: string) => {
      actions.brandBatch.updateData?.(id, { prompt: value });
    },
    [id, nodeData]
  );

  const handleModelChange = useCallback(
    (m: GeminiModel | SeedreamModel) => {
      actions.brandBatch.updateData?.(id, { model: m });
    },
    [id, nodeData]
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

  const footer = isRunning ? (
    <NodeButton variant="default" size="full" onClick={handleCancel} className="h-10 py-0">
      <Square size={12} aria-hidden="true" />
      {t('common.cancel')}
    </NodeButton>
  ) : isDone ? (
    <div className="flex gap-2">
      <NodeButton variant="default" size="full" onClick={handleReset} className="h-10 py-0">
        <RotateCcw size={12} aria-hidden="true" />
        {t('common.reset')}
      </NodeButton>
      <RunButton
        label={t('canvasNodes.batchRunnerNode.rerun')}
        icon={Play}
        onClick={handleRun}
        credits={credits}
      />
    </div>
  ) : (
    <RunButton
      label={t('canvasNodes.brandBatchNode.generateAll', { count: imageCount })}
      icon={Play}
      onClick={handleRun}
      disabled={imageCount === 0}
      disabledReason={t('canvasNodes.brandBatchNode.connectImages')}
      credits={credits}
    />
  );

  return (
    <NodeShell
      type="brandBatch"
      selected={selected}
      dragging={dragging}
      width={width}
      icon={Layers}
      title={t('canvasNodes.brandBatchNode.title')}
      menu={menu}
      resizer={false}
      footer={footer}
      headerActions={
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-2xs font-medium',
            status === 'running' || status === 'done'
              ? 'bg-accent text-foreground'
              : 'bg-muted text-muted-foreground'
          )}
        >
          {t(`canvasNodes.batchRunnerNode.status.${status}`)}
        </span>
      }
    >
      {/* Image inputs */}
      {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
        <LabeledHandle
          key={`input-${i}`}
          type="target"
          position={Position.Left}
          id={`input-${i}`}
          handleType="image"
          label={`${t('canvasNodes.promptNode.imageInput')} ${i}`}
          style={{ top: `${12 + i * 8}%` }}
        />
      ))}

      {/* Output handle */}
      <LabeledHandle
        type="source"
        position={Position.Right}
        id="output"
        handleType="image"
        label={t('canvasNodes.promptNode.output')}
        style={{ top: '50%' }}
      />

      <div className="flex flex-col gap-[var(--node-gap)]">
        {/* Connection info */}
        <div className="space-y-1.5 text-2xs text-muted-foreground">
          <p className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                hasBrand ? 'bg-success' : 'bg-neutral-600'
              )}
            />
            {hasBrand
              ? t('canvasNodes.brandBatchNode.brandConnected')
              : t('canvasNodes.brandBatchNode.connectBrand')}
          </p>
          <p className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={cn(
                'h-1.5 w-1.5 shrink-0 rounded-full',
                imageCount > 0 ? 'bg-success' : 'bg-neutral-600'
              )}
            />
            {imageCount > 0
              ? t(
                  imageCount > 1
                    ? 'canvasNodes.brandBatchNode.imagesConnected'
                    : 'canvasNodes.brandBatchNode.imageConnected',
                  { count: imageCount }
                )
              : t('canvasNodes.brandBatchNode.connectImages')}
          </p>
        </div>

        {/* Smart Reference Suggestions */}
        {!isRunning && !isDone && imageCount < 8 && (
          <div>
            {!showSuggestions ? (
              <NodeButton
                variant="default"
                size="full"
                onClick={() => setShowSuggestions(true)}
                className="h-8 py-0 text-2xs"
              >
                <Flame size={12} aria-hidden="true" />
                {t('canvasNodes.brandBatchNode.suggestRefs')}
              </NodeButton>
            ) : refSearch.isLoading ? (
              <div className="flex items-center justify-center py-2">
                <GlitchLoader size={10} />
              </div>
            ) : suggestions.length > 0 ? (
              <div className="flex gap-1">
                {suggestions.map((ref) => (
                  <button
                    type="button"
                    key={ref.id}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAddRef(ref);
                    }}
                    aria-label={ref.name}
                    title={ref.name}
                    className="nodrag nopan group relative aspect-square flex-1 cursor-pointer overflow-hidden rounded border-node border-border bg-muted transition-[border-color] duration-[var(--dur-fast)] hover:border-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Thumb
                      src={ref.referenceImageUrl}
                      alt={ref.name}
                      loading="lazy"
                      className="h-full w-full object-cover opacity-70 transition-opacity duration-[var(--dur-fast)] group-hover:opacity-100 group-focus-visible:opacity-100"
                      fallbackClassName="[&>svg]:w-3 [&>svg]:h-3"
                    />
                    {/* EXCEÇÃO ao ui-scale/opacidade-cru: scrim sobre mídia */}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition-opacity duration-[var(--dur-fast)] group-hover:opacity-100 group-focus-visible:opacity-100">
                      <Plus size={12} className="text-white" />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-1 text-center text-2xs text-muted-foreground">
                {t('canvasNodes.brandBatchNode.noRefs')}
              </p>
            )}
          </div>
        )}

        {/* Prompt */}
        <PromptField
          value={prompt}
          onChange={handlePromptChange}
          placeholder={t('canvasNodes.brandBatchNode.promptPlaceholder')}
          minHeight={56}
          maxHeight={160}
          className="text-xs"
          disabled={isRunning}
        />

        {/* Settings */}
        <NodeSection
          title={t('canvasNodes.brandBatchNode.settings')}
          open={isSettingsOpen}
          onOpenChange={setIsSettingsOpen}
        >
          <ModelSelector
            selectedModel={model}
            onModelChange={(m) => handleModelChange(m as any)}
            type="image"
            variant="node"
          />
        </NodeSection>

        {/* Progress */}
        {total > 0 && (
          <div>
            <div className="mb-1 flex justify-between text-2xs text-muted-foreground">
              <span>
                {t('canvasNodes.batchRunnerNode.progress', {
                  done,
                  failed,
                  left: total - (done + failed),
                })}
              </span>
              <span className="tabular-nums">{progress}%</span>
            </div>
            <div
              className="h-1 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-muted-foreground transition-[width] duration-300 ease-[var(--ease-out)]"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </NodeShell>
  );
});

BrandBatchNode.displayName = 'BrandBatchNode';
