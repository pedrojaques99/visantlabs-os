import React, { memo, useState, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { type NodeProps, type Node } from '@xyflow/react';
import { Maximize2, Copy, Trash2 } from '@/lib/ui/icons';
import { GeneratingImageCard } from '@/components/ui/GeneratingImageCard';
import type { UpscaleNodeData } from '@/types/reactFlow';
import type { Resolution, GeminiModel } from '@/types/types';
import { Select } from '@/components/ui/select';
import { mockupApi } from '@/services/mockupApi';
import { toast } from 'sonner';
import { ConnectedImagesDisplay } from './ConnectedImagesDisplay';
import { NodeHandles } from './shared/NodeHandles';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { RunButton } from './shared/RunButton';
import { NodeLabel } from './shared/node-label';
import { useTranslation } from '@/hooks/useTranslation';
import { getCreditsRequired } from '@/utils/creditCalculator';
import { GEMINI_MODELS } from '@/constants/geminiModels';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';
import { NodeMediaDisplay } from './shared/NodeMediaDisplay';

export const UpscaleNode: React.FC<NodeProps<Node<UpscaleNodeData>>> = memo(
  ({ data, selected, id, dragging, width }) => {
    const actions = useCanvasActions();
    const { t } = useTranslation();
    const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
    const isLoading = data.isLoading || false;
    const targetResolution = data.targetResolution || '4K';
    const [isSaving, setIsSaving] = useState(false);
    const resultImageUrl = data.resultImageUrl;
    const connectedImage = (data as any).connectedImage as string | undefined;
    const hasConnectedImage = !!connectedImage;
    // Upscale uses gemini-3-pro-image-preview for 4K, gemini-3.1-flash-image-preview for 2K
    const upscaleModel: GeminiModel =
      targetResolution === '4K' ? GEMINI_MODELS.PRO : GEMINI_MODELS.NB2;
    const creditsRequired = getCreditsRequired(upscaleModel, targetResolution);

    const handleUpscale = async () => {
      if (!actions.upscale.upscale) {
        console.warn('Upscale handler not available');
        return;
      }

      // Read connected image directly from nodeData to ensure we have the latest value
      const connectedImageFromData = (data as any).connectedImage as string | undefined;

      try {
        await actions.upscale.upscale(id, connectedImageFromData || '', targetResolution);
      } catch (error) {
        console.error('Error in handleUpscale:', error);
      }
    };

    const handleSave = useCallback(async () => {
      if (!resultImageUrl || isSaving) return;

      if (resultImageUrl.startsWith('data:')) {
        toast.error(t('canvasNodes.upscaleNode.pleaseUseImageFromR2'), { duration: 3000 });
        return;
      }

      setIsSaving(true);
      try {
        await mockupApi.save({
          imageUrl: resultImageUrl,
          prompt: `Upscaled image (${targetResolution})`,
          designType: 'other',
          tags: [],
          brandingTags: [],
          aspectRatio: '16:9',
          isLiked: false,
        });

        toast.success(t('canvasNodes.upscaleNode.imageSavedSuccessfully'), { duration: 3000 });
      } catch (error: any) {
        toast.error(error?.message || t('canvasNodes.shared.failedToSaveImage'), {
          duration: 3000,
        });
      } finally {
        setIsSaving(false);
      }
    }, [resultImageUrl, isSaving, targetResolution, t]);

    const handleResize = useCallback(
      (_: any, params: { width: number }) => {
        handleResizeWithDebounce(id, params.width, 'auto');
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

    const resultUrl =
      data.resultImageUrl ||
      (data.resultImageBase64
        ? data.resultImageBase64.startsWith('data:')
          ? data.resultImageBase64
          : `data:image/png;base64,${data.resultImageBase64}`
        : null);

    return (
      <NodeShell
        type="upscale"
        selected={selected}
        dragging={dragging}
        width={width}
        title={t('canvasNodes.upscaleNode.title')}
        icon={Maximize2}
        menu={menu}
        warning={data.oversizedWarning}
        onFitToContent={handleFitToContent}
        resizer={{ onResize: handleResize }}
        footer={
          <RunButton
            label={t('canvasNodes.upscaleNode.upscale')}
            loadingLabel={t('canvasNodes.upscaleNode.upscaling')}
            icon={Maximize2}
            isLoading={isLoading}
            credits={creditsRequired}
            hint={`${t('canvasNodes.promptNode.creditsRequired')} ${creditsRequired} ${t('canvasNodes.promptNode.credits')}`}
            disabled={!actions.upscale.upscale || !hasConnectedImage}
            disabledReason={t('canvasNodes.upscaleNode.connectImageNode')}
            onClick={handleUpscale}
          />
        }
      >
        <NodeHandles />

        {/* Connected Image Thumbnail - unified component */}
        <ConnectedImagesDisplay
          images={[connectedImage]}
          label={t('canvasNodes.upscaleNode.inputImage')}
          showLabel={hasConnectedImage}
        />

        {!hasConnectedImage && (
          <p className="text-xs text-neutral-500">
            {t('canvasNodes.upscaleNode.connectImageNode')}
          </p>
        )}

        {/* Resolution Selector */}
        <div
          className="node-interactive-z nodrag nopan"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <NodeLabel>{t('canvasNodes.upscaleNode.targetResolution')}</NodeLabel>
          <Select
            value={targetResolution}
            onChange={(value) =>
              actions.upscale.updateData?.(id, { targetResolution: value as Resolution })
            }
            options={[
              { value: '2K', label: '2K' },
              { value: '4K', label: '4K' },
            ]}
            disabled={isLoading || !actions.upscale.updateData}
            className="text-xs"
            onMouseDown={(e) => e.stopPropagation()}
          />
        </div>

        {/* Result / loading */}
        {isLoading && !resultUrl && <GeneratingImageCard isLoading variant="inline" />}
        {resultUrl && (
          <NodeMediaDisplay
            url={resultUrl}
            isLoading={isLoading}
            dragging={dragging}
            alt={t('canvasNodes.upscaleNode.resultAlt')}
          />
        )}
      </NodeShell>
    );
  },
  (prevProps, nextProps) => {
    const prevConnectedImage = (prevProps.data as any).connectedImage ?? undefined;
    const nextConnectedImage = (nextProps.data as any).connectedImage ?? undefined;
    const connectedImageChanged = prevConnectedImage !== nextConnectedImage;

    if (connectedImageChanged) {
      return false;
    }

    return (
      prevProps.id === nextProps.id &&
      prevProps.selected === nextProps.selected &&
      prevProps.dragging === nextProps.dragging &&
      prevProps.width === nextProps.width &&
      prevProps.data.isLoading === nextProps.data.isLoading &&
      prevProps.data.resultImageUrl === nextProps.data.resultImageUrl &&
      prevProps.data.resultImageBase64 === nextProps.data.resultImageBase64 &&
      prevProps.data.targetResolution === nextProps.data.targetResolution
    );
  }
);

UpscaleNode.displayName = 'UpscaleNode';
