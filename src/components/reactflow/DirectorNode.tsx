import React, { memo, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { type NodeProps, Position } from '@xyflow/react';
import {
  Compass,
  PanelRight,
  Image as ImageIcon,
  Check,
  Dices,
  Zap,
  Copy,
  Trash2,
} from '@/lib/ui/icons';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { PremiumGlitchLoader } from '@/components/ui/PremiumGlitchLoader';
import type { DirectorNodeData } from '@/types/reactFlow';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { RunButton } from './shared/RunButton';
import { LabeledHandle } from './shared/LabeledHandle';
import { useTranslation } from '@/hooks/useTranslation';
import { NodeButton } from './shared/node-button';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';

import { Thumb } from '@/components/ui/Thumb';

// No custom memo comparator: the side panel writes many fields (every tag group,
// colors, design type) and a hand-picked list kept showing stale state.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const DirectorNode = memo(({ data, selected, id, dragging, width }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const nodeData = data as DirectorNodeData;
  const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();

  const rawConnected = nodeData.connectedImage;
  const connectedImage =
    typeof rawConnected === 'string' && rawConnected.trim().length > 0
      ? rawConnected.trim()
      : undefined;
  const isAnalyzing = nodeData.isAnalyzing || false;
  const hasAnalyzed = nodeData.hasAnalyzed || false;
  const isGeneratingPrompt = nodeData.isGeneratingPrompt || false;
  const activeGenerations = nodeData.activeGenerations || 0;

  // Count selected tags
  const selectedTagCount = [
    nodeData.selectedBrandingTags?.length || 0,
    nodeData.selectedCategoryTags?.length || 0,
    nodeData.selectedLocationTags?.length || 0,
    nodeData.selectedAngleTags?.length || 0,
    nodeData.selectedLightingTags?.length || 0,
    nodeData.selectedEffectTags?.length || 0,
    nodeData.selectedMaterialTags?.length || 0,
    nodeData.selectedColors?.length || 0,
  ].reduce((a, b) => a + b, 0);

  const handleOpenSidePanel = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (actions.director.openSidePanel) {
        actions.director.openSidePanel(id);
      }
    },
    [actions.director.openSidePanel, id]
  );

  const handleGeneratePrompt = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (actions.director.generatePrompt) {
        actions.director.generatePrompt(id);
      }
    },
    [actions.director.generatePrompt, id]
  );

  const handleGenerateMockup = useCallback(() => {
    actions.director.generateMockup?.(id);
  }, [actions.director.generateMockup, id]);

  // Check if we have selections for generate button
  const hasSelections =
    nodeData.selectedDesignType !== null &&
    nodeData.selectedDesignType !== undefined &&
    ((nodeData.selectedBrandingTags?.length || 0) > 0 ||
      (nodeData.selectedCategoryTags?.length || 0) > 0 ||
      (nodeData.selectedLocationTags?.length || 0) > 0 ||
      (nodeData.selectedAngleTags?.length || 0) > 0 ||
      (nodeData.selectedLightingTags?.length || 0) > 0 ||
      (nodeData.selectedEffectTags?.length || 0) > 0 ||
      (nodeData.selectedMaterialTags?.length || 0) > 0 ||
      (nodeData.selectedColors?.length || 0) > 0);

  const handleResize = useCallback(
    (nextWidth: number) => {
      handleResizeWithDebounce(id, nextWidth, 'auto');
    },
    [id, handleResizeWithDebounce]
  );

  const handleFitToContent = useCallback(() => {
    fitToContent(id, 'auto', 'auto');
  }, [id, fitToContent]);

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
      type="director"
      selected={selected}
      dragging={dragging}
      width={width}
      icon={Compass}
      title={t('canvasNodes.directorNode.title')}
      menu={menu}
      onResize={(w) => handleResize(w)}
      onFitToContent={handleFitToContent}
    >
      {/* Image Input Handle */}
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="image-input"
        label={t('canvasNodes.directorNode.imageInput')}
        handleType="image"
        style={{ top: '50%' }}
      />

      <div className="flex flex-col gap-[var(--node-gap)]">
        {/* Connected Image Preview */}
        <div className="">
          {connectedImage ? (
            <div className="relative rounded-md overflow-hidden border-node border-neutral-700/50 bg-neutral-900/50">
              <Thumb
                src={
                  connectedImage.startsWith('data:')
                    ? connectedImage
                    : connectedImage.startsWith('http://') || connectedImage.startsWith('https://')
                      ? connectedImage
                      : `data:image/png;base64,${connectedImage}`
                }
                alt=""
                className="w-full h-32 object-cover"
              />
              <div className="absolute top-2 right-2 bg-neutral-950/60 rounded-full p-1 border-node border-neutral-700/30">
                <Check size={12} aria-hidden="true" className="text-foreground" />
              </div>
            </div>
          ) : (
            <div className="w-full h-24 rounded-md border-node border-dashed border-neutral-700/50 bg-neutral-900/30 flex flex-col items-center justify-center gap-2 opacity-70">
              <ImageIcon size={16} className="text-neutral-600" />
              <span className="text-2xs font-medium text-neutral-500">
                {t('canvasNodes.directorNode.noImage')}
              </span>
            </div>
          )}
        </div>

        {/* Active generations indicator */}
        {activeGenerations > 0 && (
          <div className="p-2.5 rounded-md border-node border-neutral-800 bg-neutral-900/50">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-2xs font-medium text-foreground">
                {t('canvasNodes.directorNode.activeMockups', { count: activeGenerations })}
              </span>
              <span className="text-2xs text-neutral-500">
                {t('canvasNodes.directorNode.generating')}
              </span>
            </div>
            <PremiumGlitchLoader color="var(--brand-cyan)" />
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col gap-2">
          {/* Generate Mockup — always available, fires new prompt each time */}
          <RunButton
            label={t('canvasNodes.directorNode.generateMockup')}
            icon={Zap}
            onClick={handleGenerateMockup}
            disabled={!connectedImage || isGeneratingPrompt}
            disabledReason={!connectedImage ? t('canvasNodes.directorNode.needsImage') : undefined}
          />

          {/* Open Side Panel — advanced users */}
          <NodeButton
            variant="default"
            size="full"
            onClick={handleOpenSidePanel}
            disabled={!connectedImage}
            title={!connectedImage ? t('canvasNodes.directorNode.needsImage') : undefined}
            className="nodrag"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <PanelRight size={14} className="mr-2" />
            <span>{t('canvasNodes.directorNode.openDirector')}</span>
          </NodeButton>

          {/* Generate Prompt Button (only shown when analyzed and has selections) */}
          {hasAnalyzed && (
            <NodeButton
              variant="default"
              size="full"
              onClick={handleGeneratePrompt}
              disabled={!hasSelections || isGeneratingPrompt}
              title={!hasSelections ? t('canvasNodes.directorNode.needsSelection') : undefined}
              className="nodrag"
              onMouseDown={(e) => e.stopPropagation()}
            >
              {isGeneratingPrompt ? (
                <>
                  <GlitchLoader size={14} className="mr-2" color="currentColor" />
                  <span>{t('canvasNodes.directorNode.generating')}</span>
                </>
              ) : (
                <>
                  <Dices size={14} className="mr-2" />
                  <span>{t('canvasNodes.directorNode.generatePrompt')}</span>
                </>
              )}
            </NodeButton>
          )}
        </div>
      </div>
    </NodeShell>
  );
});

DirectorNode.displayName = 'DirectorNode';
