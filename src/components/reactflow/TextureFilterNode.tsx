import React, { useEffect, memo, useRef, useCallback, useState } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { type NodeProps, type Node, NodeResizer } from '@xyflow/react';
import { Download, Maximize2, Layers, Image as ImageIcon } from '@/lib/ui/icons';
import { NodeHeader } from './shared/node-header';
import type { TextureFilterNodeData } from '@/types/reactFlow';
import { cn } from '@/lib/utils';
import { NodeHandles } from './shared/NodeHandles';
import { NodeContainer } from './shared/NodeContainer';
import { NodePlaceholder } from './shared/NodePlaceholder';
import { useTranslation } from '@/hooks/useTranslation';
import { useNodeDownload } from './shared/useNodeDownload';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';
import { NodeButton } from './shared/node-button';
import { NodeSlider } from '@/components/ui/NodeSlider';
import { TEXTURE_FILTER_RENDER_DEFAULTS } from '@/utils/textureFilter/renderTextureFilter';
import { FILTER_PRESETS } from '@/stores/textureFilterStore';

import { NodeMediaDisplay } from './shared/NodeMediaDisplay';

const BLEND_MODES = [
  { id: 'multiply', key: 'multiply' },
  { id: 'screen', key: 'screen' },
  { id: 'overlay', key: 'overlay' },
  { id: 'soft-light', key: 'softLight' },
  { id: 'hard-light', key: 'hardLight' },
  { id: 'color-burn', key: 'burn' },
  { id: 'color-dodge', key: 'dodge' },
] as const;

const TextureFilterNodeComponent: React.FC<NodeProps<Node<TextureFilterNodeData>>> = ({
  data,
  selected,
  id,
  dragging,
}) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
  const isLoading = data.isLoading || false;
  const hasResult = !!(data.resultImageUrl || data.resultImageBase64);
  const hasConnectedImage = !!data.connectedImage;
  const resultImageUrl = data.resultImageUrl || data.resultImageBase64;
  const previousConnectedImageRef = useRef<string | undefined>(undefined);

  const opacity = data.opacity ?? TEXTURE_FILTER_RENDER_DEFAULTS.opacity;
  const scale = data.scale ?? TEXTURE_FILTER_RENDER_DEFAULTS.scale;
  const blendMode = data.blendMode ?? TEXTURE_FILTER_RENDER_DEFAULTS.blendMode;
  const maskMode = data.maskMode ?? TEXTURE_FILTER_RENDER_DEFAULTS.maskMode;
  const tileMode = data.tileMode ?? TEXTURE_FILTER_RENDER_DEFAULTS.tileMode;
  const rotation = data.rotation ?? TEXTURE_FILTER_RENDER_DEFAULTS.rotation;

  // Auto-apply when connected image arrives or settings change
  useEffect(() => {
    if (!actions.textureFilter.apply || !hasConnectedImage) return;

    const imageChanged = data.connectedImage !== previousConnectedImageRef.current;
    const isInitialMount = previousConnectedImageRef.current === undefined;
    previousConnectedImageRef.current = data.connectedImage;

    if (isInitialMount && hasResult && !imageChanged) return;

    if (imageChanged || !hasResult) {
      actions.textureFilter.apply(id, data.connectedImage!).catch(console.error);
    }
  }, [data.connectedImage]);

  // Re-apply when settings change. A change made while a render is running is NOT dropped:
  // `isLoading` is a dependency, so once the render ends the latest settings are applied.
  const settingsKey = JSON.stringify([
    opacity,
    scale,
    blendMode,
    maskMode,
    tileMode,
    rotation,
    data.maskInvert,
    data.useOriginalColor,
    data.textureColor,
    data.textureSrc,
    data.tileGapX,
    data.tileGapY,
    data.offsetX,
    data.offsetY,
  ]);
  const appliedSettingsKeyRef = useRef(settingsKey);
  useEffect(() => {
    if (!actions.textureFilter.apply || !hasConnectedImage || !hasResult || isLoading) return;
    if (appliedSettingsKeyRef.current === settingsKey) return;
    appliedSettingsKeyRef.current = settingsKey;
    actions.textureFilter.apply(id, data.connectedImage!).catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsKey, isLoading, hasResult, hasConnectedImage]);

  const { handleDownload } = useNodeDownload(resultImageUrl || null, 'texture-filter-result');

  const handleFitToContent = useCallback(() => {
    const width = data.imageWidth as number;
    const height = data.imageHeight as number;
    if (width && height) {
      let tw = width,
        th = height;
      if (tw > 1200) {
        const r = 1200 / tw;
        tw = 1200;
        th = th * r;
      }
      fitToContent(id, Math.round(tw), Math.round(th));
    }
  }, [id, data.imageWidth, data.imageHeight, fitToContent]);

  const handleResize = useCallback(
    (_: any, params: { width: number; height: number }) => {
      handleResizeWithDebounce(id, params.width, 'auto');
    },
    [id, handleResizeWithDebounce]
  );

  const updateSetting = useCallback(
    (key: string, value: any) => {
      if (actions.textureFilter.updateData) actions.textureFilter.updateData(id, { [key]: value });
    },
    [actions.textureFilter.updateData, id]
  );

  return (
    <NodeContainer
      selected={selected}
      dragging={dragging}
      warning={data.oversizedWarning}
      onFitToContent={handleFitToContent}
      minWidth={320}
      className="w-full h-full"
    >
      {selected && !dragging && (
        <NodeResizer
          color="var(--brand-cyan)"
          isVisible={selected}
          minWidth={320}
          minHeight={200}
          maxWidth={2000}
          maxHeight={2000}
          keepAspectRatio={true}
          onResize={handleResize}
        />
      )}
      <NodeHandles />

      <NodeHeader
        icon={Layers}
        title={t('canvasNodes.textureFilterNode.title')}
        selected={selected}
        isBrandActive={data.isBrandActive}
        onToggleBrand={(active) =>
          actions.textureFilter.updateData?.(id, { isBrandActive: active })
        }
      />

      {/* Empty state */}
      {!hasConnectedImage && (
        <div className="w-full px-4 py-3 bg-muted/40 border-node border-border rounded-md text-xs text-muted-foreground flex items-center justify-center gap-3">
          <ImageIcon size={14} aria-hidden="true" />
          {t('canvasNodes.textureFilterNode.connect')}
        </div>
      )}

      {/* Processing indicator */}
      {hasConnectedImage && !hasResult && isLoading && (
        <div className="mt-2 pt-2 border-t border-neutral-700/30 flex-1 min-h-[100px] flex items-center justify-center">
          <NodePlaceholder
            isLoading={true}
            emptyMessage={t('canvasNodes.textureFilterNode.applying')}
          />
        </div>
      )}

      {/* Result preview */}
      {hasResult && resultImageUrl && (
        <NodeMediaDisplay
          variant="result"
          url={resultImageUrl}
          alt={t('canvasNodes.textureFilterNode.title')}
          isLoading={isLoading}
          selected={selected}
          onMediaLoad={(width, height) =>
            actions.textureFilter.updateData?.(id, { imageWidth: width, imageHeight: height })
          }
          actions={
            <>
              {actions.node.viewFullscreen && (
                <NodeButton
                  variant="ghost"
                  size="xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.node.viewFullscreen!(resultImageUrl, data.resultImageBase64);
                  }}
                  aria-label={t('common.viewFullscreen')}
                >
                  <Maximize2 size={14} />
                </NodeButton>
              )}
              <NodeButton
                variant="ghost"
                size="xs"
                onClick={handleDownload}
                aria-label={t('common.download')}
              >
                <Download size={14} />
              </NodeButton>
            </>
          }
        />
      )}

      {/* Inline settings */}
      {hasConnectedImage && (
        <div className="mt-2 pt-2 border-t border-neutral-700/30 space-y-[var(--node-gap-sm)]">
          {/* Preset chips */}
          <div className="flex flex-wrap gap-1">
            {Object.keys(FILTER_PRESETS).map((name) => (
              <button
                type="button"
                key={name}
                onClick={() => {
                  const preset = FILTER_PRESETS[name];
                  Object.entries(preset).forEach(([k, v]) => updateSetting(k, v));
                }}
                className="nodrag cursor-pointer px-2 py-0.5 rounded text-2xs border-node transition-colors duration-[var(--dur-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring bg-neutral-800/50 text-neutral-400 border-neutral-700/30 hover:bg-neutral-800 hover:text-neutral-200"
              >
                {name}
              </button>
            ))}
          </div>

          {/* Blend mode chips */}
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => updateSetting('maskMode', !maskMode)}
              className={cn(
                'nodrag cursor-pointer px-2 py-0.5 rounded text-2xs border-node transition-colors duration-[var(--dur-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                maskMode
                  ? 'bg-accent text-foreground border-border-hover'
                  : 'bg-neutral-800/50 text-neutral-500 border-neutral-700/30 hover:bg-neutral-800'
              )}
            >
              {t('canvasNodes.textureFilterNode.mask')}
            </button>
            {!maskMode &&
              BLEND_MODES.map((m) => (
                <button
                  type="button"
                  key={m.id}
                  onClick={() => updateSetting('blendMode', m.id)}
                  className={cn(
                    'nodrag cursor-pointer px-2 py-0.5 rounded text-2xs border-node transition-colors duration-[var(--dur-fast)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    blendMode === m.id
                      ? 'bg-accent text-foreground border-border-hover'
                      : 'bg-neutral-800/50 text-neutral-500 border-neutral-700/30 hover:bg-neutral-800'
                  )}
                >
                  {t(`canvasNodes.textureFilterNode.blend.${m.key}`)}
                </button>
              ))}
          </div>

          <NodeSlider
            label={t('canvasNodes.textureFilterNode.opacity')}
            value={opacity}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => updateSetting('opacity', v)}
          />
          <NodeSlider
            label={t('canvasNodes.textureFilterNode.scale')}
            value={scale}
            min={0.1}
            max={5}
            step={0.01}
            onChange={(v) => updateSetting('scale', v)}
          />
          <NodeSlider
            label={t('canvasNodes.textureFilterNode.rotation')}
            value={rotation}
            min={0}
            max={360}
            step={1}
            onChange={(v) => updateSetting('rotation', v)}
            formatValue={(v) => `${Math.round(v)}°`}
          />

          {/* Tile toggle */}
          <button
            type="button"
            onClick={() => updateSetting('tileMode', !tileMode)}
            className={cn(
              'nodrag cursor-pointer w-full px-2 py-1 rounded text-2xs border-node transition-colors duration-[var(--dur-fast)] text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              tileMode
                ? 'bg-accent text-foreground border-border-hover'
                : 'bg-neutral-800/50 text-neutral-500 border-neutral-700/30 hover:bg-neutral-800'
            )}
          >
            {tileMode
              ? t('canvasNodes.textureFilterNode.tileOn')
              : t('canvasNodes.textureFilterNode.tileOff')}
          </button>
        </div>
      )}
    </NodeContainer>
  );
};

export const TextureFilterNode = memo(TextureFilterNodeComponent);
