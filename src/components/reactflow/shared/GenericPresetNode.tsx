import React, { ComponentType, memo, useCallback, useEffect, useState, useRef } from 'react';
import { type NodeProps, type Node } from '@xyflow/react';
import { ChevronDown, type LucideIcon, Copy, Trash2 } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { ConnectedImagesDisplay } from '../ConnectedImagesDisplay';
import { NodeHandles } from './NodeHandles';
import { NodeShell, type NodeMenuItem } from './NodeShell';
import { RunButton } from './RunButton';
import { useTranslation } from '@/hooks/useTranslation';
import { NodeButton } from './node-button';
import { useBrandKit } from '@/contexts/BrandKitContext';
import { useBaseNode } from '@/hooks/canvas/useBaseNode';
import { getCreditsRequired } from '@/utils/creditCalculator';
import { GeneratingImageCard } from '@/components/ui/GeneratingImageCard';
import { Thumb } from '@/components/ui/Thumb';
import {
  useCanvasActions,
  type CanvasActions,
  type PresetGenerateActions,
} from '@/components/canvas/CanvasActionsContext';

interface PresetItem {
  id: string;
  name: string;
  description?: string;
  prompt?: string;
}

interface GenericPresetNodeConfig<TPresetType extends string, TNodeData> {
  // Node configuration
  /** Registry key (sizes, default title). */
  nodeType?: string;
  icon: LucideIcon;
  title: string;
  defaultPresetId: TPresetType;

  // Preset management
  getAllPresets: () => PresetItem[];
  getPreset: (id: TPresetType) => PresetItem | undefined;

  // Modal component - accepts any modal with compatible props
  PresetModal: ComponentType<any>;

  // Data accessors
  getSelectedPreset: (data: TNodeData) => TPresetType | string | undefined;
  getConnectedImage: (data: TNodeData) => string | undefined;
  getResultImageUrl: (data: TNodeData) => string | undefined;
  getResultImageBase64: (data: TNodeData) => string | undefined;
  getIsLoading: (data: TNodeData) => boolean | undefined;
  /** This node type's actions (generate, updateData) from the canvas actions. */
  getActions: (actions: CanvasActions) => Partial<PresetGenerateActions<TNodeData>>;

  // Translation keys
  translationKeys: {
    title: string;
    selectPreset: string;
    inputImage: string;
    connectImageNode: string;
    generating: string;
    generateButton: string;
    result: string;
  };

  // Node name for logging
  nodeName: string;
}

export function createGenericPresetNode<
  TPresetType extends string,
  TNodeData extends Record<string, any>,
>(config: GenericPresetNodeConfig<TPresetType, TNodeData>) {
  const GenericPresetNodeComponent: React.FC<NodeProps<Node<TNodeData>>> = ({
    data,
    selected,
    id,
    dragging,
    width,
  }) => {
    const { t } = useTranslation();
    const nodeActions = config.getActions(useCanvasActions());
    const { handleResize: baseResize, handleFitToContent: baseFitToContent } = useBaseNode(
      id,
      data
    );
    const [selectedPresetId, setSelectedPresetId] = useState<TPresetType | string>(
      (config.getSelectedPreset(data) as TPresetType | string) || config.defaultPresetId
    );
    const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
    const { openLibrary, closeLibrary } = useBrandKit();
    const containerRef = useRef<HTMLDivElement>(null);

    const isLoading = config.getIsLoading(data) || false;
    const resultImageUrl = config.getResultImageUrl(data);
    const resultImageBase64 = config.getResultImageBase64(data);
    const hasResult = !!(resultImageUrl || resultImageBase64);
    const connectedImage = config.getConnectedImage(data);
    const hasConnectedImage = !!connectedImage;

    const selectedPreset = config.getPreset(selectedPresetId as TPresetType);
    const Icon = config.icon;
    const PresetModal = config.PresetModal;

    // Sync preset with data
    useEffect(() => {
      const dataPreset = config.getSelectedPreset(data);
      if (dataPreset && dataPreset !== selectedPresetId) {
        setSelectedPresetId(dataPreset as TPresetType);
      }
    }, [config.getSelectedPreset(data)]);

    const handlePresetChange = (presetId: string | TPresetType) => {
      setSelectedPresetId(presetId);
      const onUpdateData = nodeActions.updateData;
      if (onUpdateData) {
        onUpdateData(id, { selectedPreset: presetId } as unknown as Partial<TNodeData>);
      }
    };

    const handleGenerate = async () => {
      const onGenerate = nodeActions.generate;
      if (!onGenerate || !connectedImage) {
        return;
      }

      await onGenerate(id, connectedImage, selectedPresetId);
    };

    const handleSelectAsset = (url: string, type: 'image' | 'logo') => {
      const onUpdateData = nodeActions.updateData;
      if (onUpdateData) {
        onUpdateData(id, { connectedImage: url } as any);
      }
      closeLibrary();
    };

    const handleOpenMediaLibrary = () => {
      openLibrary({ onSelectAsset: handleSelectAsset });
    };

    const handleFitToContent = useCallback(() => {
      baseFitToContent();
    }, [baseFitToContent]);

    const handleResize = useCallback(
      (_: any, params: { width: number; height: number }) => {
        baseResize(params.width, params.height);
      },
      [baseResize]
    );

    const credits = getCreditsRequired('mockup');
    const menu: NodeMenuItem[] = [
      ...((data as any).onDuplicate
        ? [
            {
              label: t('canvasNodes.shared.duplicate'),
              icon: Copy,
              onSelect: () => (data as any).onDuplicate(id),
            },
          ]
        : []),
      ...((data as any).onDelete
        ? [
            {
              label: t('canvasNodes.shared.delete'),
              icon: Trash2,
              destructive: true,
              separated: true,
              onSelect: () => (data as any).onDelete(id),
            },
          ]
        : []),
    ];

    return (
      <NodeShell
        type={config.nodeType ?? 'mockup'}
        containerRef={containerRef}
        selected={selected}
        dragging={dragging}
        width={width}
        icon={Icon}
        title={t(config.translationKeys.title)}
        onFitToContent={handleFitToContent}
        resizer={{ keepAspectRatio: hasResult, onResize: handleResize }}
        isBrandActive={data.isBrandActive}
        onToggleBrand={(active) => {
          const onUpdateData = nodeActions.updateData;
          if (onUpdateData) {
            onUpdateData(id, { isBrandActive: active } as any);
          }
        }}
        onOpenMediaLibrary={handleOpenMediaLibrary}
        menu={menu}
        footer={
          <RunButton
            label={t(config.translationKeys.generateButton)}
            loadingLabel={t(config.translationKeys.generating)}
            icon={Icon}
            isLoading={isLoading}
            disabled={!hasConnectedImage}
            disabledReason={t(config.translationKeys.connectImageNode)}
            credits={credits}
            hint={`${t('canvasNodes.promptNode.creditsRequired')} ${credits} ${t('canvasNodes.promptNode.credits')}`}
            onClick={handleGenerate}
          />
        }
      >
        <NodeHandles />

        {/* Preset Selector - Button to open modal */}
        <div className="node-margin">
          <NodeButton
            variant="ghost"
            size="full"
            onClick={(e) => {
              e.stopPropagation();
              setIsPresetModalOpen(true);
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
            disabled={isLoading}
            className={cn(
              'w-full flex items-center gap-3 p-1.5 rounded-md border-node transition-[color,background-color,border-color,opacity] text-left node-interactive',
              'bg-neutral-900/30 border-neutral-800 hover:bg-neutral-800/50 hover:border-neutral-700',
              isLoading && 'opacity-50 cursor-not-allowed'
            )}
          >
            {selectedPreset?.id ? (
              <div className="w-10 h-10 bg-neutral-900/30 border-node border-neutral-700/30 rounded flex items-center justify-center flex-shrink-0 overflow-hidden">
                <Icon size={14} className="text-neutral-400" />
              </div>
            ) : (
              <div className="w-10 h-10 bg-neutral-900/30 border-node border-neutral-700/30 rounded flex items-center justify-center flex-shrink-0">
                <Icon size={14} className="text-neutral-400" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-xs truncate text-foreground font-medium">
                {selectedPreset?.name || t(config.translationKeys.selectPreset)}
              </div>
              {selectedPreset?.description && (
                <div className="text-2xs text-neutral-500 truncate">
                  {selectedPreset.description}
                </div>
              )}
            </div>
            <ChevronDown size={14} className="text-neutral-400 flex-shrink-0" />
          </NodeButton>
        </div>

        {/* Connected Image Thumbnail */}
        <ConnectedImagesDisplay
          images={[connectedImage]}
          label={t(config.translationKeys.inputImage)}
          showLabel={hasConnectedImage}
        />

        {!hasConnectedImage && (
          <div className="mb-2">
            <span className="text-xs text-neutral-500">
              {t(config.translationKeys.connectImageNode)}
            </span>
          </div>
        )}

        {/* Result Preview */}
        {isLoading && !hasResult && <GeneratingImageCard isLoading variant="inline" />}
        {hasResult && (resultImageUrl || resultImageBase64) && (
          <div className="mt-2 pt-2 border-t border-neutral-700/30">
            <Thumb
              src={
                resultImageUrl ||
                (resultImageBase64 ? `data:image/png;base64,${resultImageBase64}` : '')
              }
              alt={t(config.translationKeys.result)}
              className="w-full h-auto rounded"
              onLoad={(e) => {
                const img = e.target as HTMLImageElement;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  const onUpdateData = nodeActions.updateData;
                  if (onUpdateData) {
                    onUpdateData(id, {
                      imageWidth: img.naturalWidth,
                      imageHeight: img.naturalHeight,
                    } as any);
                  }
                }
              }}
            />
          </div>
        )}

        {/* Preset Selection Modal */}
        <PresetModal
          isOpen={isPresetModalOpen}
          selectedPresetId={selectedPresetId}
          onClose={() => setIsPresetModalOpen(false)}
          onSelectPreset={(presetId: string) => {
            handlePresetChange(presetId);
          }}
          isLoading={isLoading}
        />
      </NodeShell>
    );
  };

  return memo(GenericPresetNodeComponent, (prevProps, nextProps) => {
    const prevConnectedImage = config.getConnectedImage(prevProps.data) ?? undefined;
    const nextConnectedImage = config.getConnectedImage(nextProps.data) ?? undefined;
    const connectedImageChanged = prevConnectedImage !== nextConnectedImage;

    if (connectedImageChanged) {
      return false;
    }

    return (
      prevProps.id === nextProps.id &&
      prevProps.selected === nextProps.selected &&
      prevProps.dragging === nextProps.dragging &&
      prevProps.width === nextProps.width &&
      prevProps.data.isBrandActive === nextProps.data.isBrandActive &&
      config.getIsLoading(prevProps.data) === config.getIsLoading(nextProps.data) &&
      config.getSelectedPreset(prevProps.data) === config.getSelectedPreset(nextProps.data) &&
      config.getResultImageUrl(prevProps.data) === config.getResultImageUrl(nextProps.data) &&
      config.getResultImageBase64(prevProps.data) === config.getResultImageBase64(nextProps.data)
    );
  });
}
