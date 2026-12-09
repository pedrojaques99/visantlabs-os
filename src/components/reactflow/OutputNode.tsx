import React, { useRef, useState, useCallback, memo, useEffect, useMemo } from 'react';
import {
  useCanvasActions,
  useCanvasUserMockups,
} from '@/components/canvas/CanvasActionsContext';
import { type NodeProps, useReactFlow, useStore, useNodesData } from '@xyflow/react';
import { Maximize2 } from '@/lib/ui/icons';
import type { OutputNodeData, FlowNodeData } from '@/types/reactFlow';
import type { Node } from '@xyflow/react';

type FlowNode = Node<FlowNodeData>;
import { cn } from '@/lib/utils';
import { mockupApi } from '@/services/mockupApi';
import { aiApi } from '@/services/aiApi';
import { normalizeImageToBase64 } from '@/services/reactFlowService';
import { toast } from 'sonner';
import { NodeHandles } from './shared/NodeHandles';
import { NodeShell } from './shared/NodeShell';
import { NodeImageContainer } from './shared/NodeImageContainer';
import { NodePlaceholder } from './shared/NodePlaceholder';
import { NodeActionBar } from './shared/NodeActionBar';
import { ImageNodeActionButtons } from './shared/ImageNodeActionButtons';
import { NodeFeedbackButtons } from './shared/NodeFeedbackButtons';
import { isSafeUrl } from '@/utils/imageUtils';
import { useNodeDownload } from './shared/useNodeDownload';
import { useTranslation } from '@/hooks/useTranslation';
import { useMockupLike } from '@/hooks/useMockupLike';
import { ConfirmationModal } from '../ConfirmationModal';
import { MockupPresetModal } from '../MockupPresetModal';
import { useMediaSource } from '@/hooks/canvas/useMediaSource';
import { useBaseNode } from '@/hooks/canvas/useBaseNode';
import { SendToButton } from '@/components/shared/SendToButton';

import { Thumb } from '@/components/ui/Thumb';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const OutputNode = memo(
  ({ data, selected, id, dragging, width }: NodeProps<any>) => {
    const actions = useCanvasActions();
    const userMockups = useCanvasUserMockups();
    const { t } = useTranslation();
    const { getNode, getZoom } = useReactFlow();
    // Targeted reads: the incoming edge and the source node's data only. Dragging any node
    // (even the source) no longer re-renders this one.
    const incomingEdge = useStore((s) => s.edges.find((e) => e.target === id) ?? null);
    const sourceNodeData = useNodesData(incomingEdge?.source ?? '');
    const sourceNodes = useMemo(
      () =>
        sourceNodeData
          ? [{ ...sourceNodeData, position: { x: 0, y: 0 } } as unknown as FlowNode]
          : [],
      [sourceNodeData]
    );
    const sourceEdges = useMemo(() => (incomingEdge ? [incomingEdge] : []), [incomingEdge]);
    const nodeData = data as OutputNodeData;
    const { handleResize: baseResize, handleFitToContent: baseFitToContent } = useBaseNode(
      id,
      nodeData
    );
    const containerRef = useRef<HTMLDivElement>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [isLiked, setIsLiked] = useState(nodeData.isLiked || false);
    const [savedMockupId, setSavedMockupId] = useState<string | null>(
      nodeData.savedMockupId || null
    );
    const [isDescribing, setIsDescribing] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [showBrandKitModal, setShowBrandKitModal] = useState(false);
    const [elapsedTime, setElapsedTime] = useState(0);
    const loadingStartTimeRef = useRef<number | null>(null);

    const isLoading = nodeData.isLoading || false;

    // Track elapsed time during loading
    useEffect(() => {
      if (isLoading) {
        loadingStartTimeRef.current = Date.now();
        const interval = setInterval(() => {
          if (loadingStartTimeRef.current) {
            setElapsedTime(Math.floor((Date.now() - loadingStartTimeRef.current) / 1000));
          }
        }, 1000);
        return () => clearInterval(interval);
      } else {
        loadingStartTimeRef.current = null;
        setElapsedTime(0);
      }
    }, [isLoading]);

    // Use centralized media source hook - replaces 130+ lines of useEffect
    const ownResult = useMemo(
      () => ({
        imageUrl: nodeData.resultImageUrl,
        imageBase64: nodeData.resultImageBase64,
        videoUrl: nodeData.resultVideoUrl,
        videoBase64: nodeData.resultVideoBase64,
      }),
      [
        nodeData.resultImageUrl,
        nodeData.resultImageBase64,
        nodeData.resultVideoUrl,
        nodeData.resultVideoBase64,
      ]
    );

    const mediaSource = useMediaSource({
      nodeId: id,
      nodes: sourceNodes,
      edges: sourceEdges,
      ownResult,
    });

    const mediaUrl = mediaSource.url;
    const isVideo = mediaSource.isVideo;
    const { handleDownload, isDownloading } = useNodeDownload(mediaUrl, 'output-media');

    // Sync state with nodeData
    useEffect(() => {
      if (nodeData.savedMockupId !== undefined) {
        setSavedMockupId(nodeData.savedMockupId);
      }
      if (nodeData.isLiked !== undefined) {
        setIsLiked(nodeData.isLiked);
      }
    }, [nodeData.savedMockupId, nodeData.isLiked]);

    // Use centralized like hook
    const { toggleLike: handleToggleLike } = useMockupLike({
      mockupId: savedMockupId || undefined,
      isLiked,
      onLikeStateChange: (newIsLiked) => {
        setIsLiked(newIsLiked);
        actions.output.updateData(String(id), {
          isLiked: newIsLiked,
        });
      },
      translationKeyPrefix: 'canvas',
    });

    const handleSave = useCallback(async () => {
      if (!mediaUrl || isSaving) return;

      // Only save if mediaUrl is from R2 (not a data URL)
      if (typeof mediaUrl === 'string' && mediaUrl.startsWith('data:')) {
        toast.error(t('canvasNodes.outputNode.pleaseUseImageFromR2'), { duration: 3000 });
        return;
      }

      // If already saved, toggle like status using hook
      if (savedMockupId) {
        await handleToggleLike();
        return;
      }

      setIsSaving(true);
      try {
        const savedMockup = await mockupApi.save({
          imageUrl: mediaUrl,
          prompt: t('canvasNodes.outputNode.defaultPrompt'),
          designType: 'other',
          tags: [],
          brandingTags: [],
          aspectRatio: '16:9',
          isLiked: true, // Save as liked by default
        });

        const mockupId = savedMockup._id || null;
        setSavedMockupId(mockupId);
        setIsLiked(true);

        // Update node data with saved mockup info
        if (actions.output.updateData) {
          actions.output.updateData(String(id), {
            savedMockupId: mockupId,
            isLiked: true,
          });
        }

        toast.success(t('canvasNodes.outputNode.imageSavedToFavorites'), { duration: 3000 });
      } catch (error: any) {
        toast.error(error?.message || t('common.failedToSaveImage'), { duration: 3000 });
        console.error('Failed to save:', error);
      } finally {
        setIsSaving(false);
      }
    }, [mediaUrl, isSaving, savedMockupId, handleToggleLike]);

    const handleView = useCallback(() => {
      if (mediaUrl && actions.output.view) {
        actions.output.view(mediaUrl);
      }
    }, [mediaUrl, nodeData]);

    const handleDescribe = useCallback(async () => {
      if (!mediaUrl || isDescribing) return;

      // Get image base64 from URL or use base64 fallback
      let imageInput: string | { base64: string; mimeType: string };

      // Check for base64 fallback first (from resultImageBase64)
      const base64Fallback = nodeData.resultImageBase64;

      if (mediaUrl && typeof mediaUrl === 'string' && mediaUrl.startsWith('data:')) {
        // Already a data URL, use directly
        imageInput = mediaUrl;
      } else if (base64Fallback && typeof base64Fallback === 'string') {
        // Use base64 fallback if available (avoids fetch)
        const cleanBase64 = base64Fallback.startsWith('data:')
          ? base64Fallback.split(',')[1] || base64Fallback
          : base64Fallback;
        // Try to detect mimeType from URL or default to png
        let mimeType = 'image/png';
        if (mediaUrl.includes('.jpg') || mediaUrl.includes('.jpeg')) {
          mimeType = 'image/jpeg';
        } else if (mediaUrl.includes('.webp')) {
          mimeType = 'image/webp';
        } else if (mediaUrl.includes('.gif')) {
          mimeType = 'image/gif';
        }
        imageInput = {
          base64: cleanBase64,
          mimeType: mimeType,
        };
      } else {
        // Convert URL to base64 using utility function (with base64 fallback if available)
        try {
          const base64 = await normalizeImageToBase64(mediaUrl, base64Fallback);
          // Try to detect mimeType from URL or default to png
          let mimeType = 'image/png';
          if (mediaUrl.includes('.jpg') || mediaUrl.includes('.jpeg')) {
            mimeType = 'image/jpeg';
          } else if (mediaUrl.includes('.webp')) {
            mimeType = 'image/webp';
          } else if (mediaUrl.includes('.gif')) {
            mimeType = 'image/gif';
          }
          imageInput = {
            base64: base64,
            mimeType: mimeType,
          };
        } catch (error: any) {
          toast.error(error?.message || t('canvas.failedToLoadImageForAnalysis'), {
            duration: 3000,
          });
          console.error('Failed to convert image to base64:', error);
          return;
        }
      }

      // Set loading state
      setIsDescribing(true);
      if (actions.output.updateData) {
        actions.output.updateData(String(id), { isDescribing: true });
      }

      try {
        const generatedDescription = await aiApi.describeImage(imageInput);

        if (actions.node.addTextNode) {
          const currentNode = getNode(id);
          if (currentNode) {
            const currentHeight =
              currentNode.measured?.height ??
              (currentNode.style?.height as number) ??
              currentNode.height ??
              300;

            const GAP = 50;

            const newNodePosition = {
              x: currentNode.position.x,
              y: currentNode.position.y + currentHeight + GAP,
            };

            actions.node.addTextNode(newNodePosition, generatedDescription, true);
            toast.success(t('canvasNodes.outputNode.imageDescriptionGenerated'), {
              duration: 2000,
            });
          } else {
            // Fallback if node not found
            toast.error(t('canvas.sourceNodeNotFound'));
          }
        } else {
          // Fallback to internal update if addTextNode not available
          if (actions.output.updateData) {
            actions.output.updateData(String(id), {
              description: generatedDescription,
            });
          }
          toast.success(t('canvasNodes.outputNode.imageDescriptionGenerated'), { duration: 2000 });
        }

        setIsDescribing(false);
        if (actions.output.updateData) {
          actions.output.updateData(String(id), { isDescribing: false });
        }
      } catch (error: any) {
        console.error('Failed to describe image:', error);
        toast.error(error?.message || t('canvas.failedToGenerateDescription'), { duration: 3000 });

        // Clear loading state on error
        setIsDescribing(false);
        if (actions.output.updateData) {
          actions.output.updateData(String(id), { isDescribing: false });
        }
      }
    }, [mediaUrl, isDescribing, nodeData, id]);

    // Handle resize from NodeResizer
    const handleResize = useCallback(
      (w: number, h: number) => {
        baseResize(w, h);
      },
      [baseResize]
    );

    const handleDuplicate = () => {
      if (actions.node.duplicate) {
        actions.node.duplicate(id);
      }
    };

    const handleFitToContent = useCallback(() => {
      baseFitToContent();
    }, [baseFitToContent]);

    const hasMedia = !!mediaUrl;

    return (
      <NodeShell
        type="output"
        hideHeader
        selected={selected}
        dragging={dragging}
        width={width}
        containerRef={containerRef}
        warning={nodeData.oversizedWarning}
        onFitToContent={handleFitToContent}
        resizer={{ keepAspectRatio: true }}
        onResize={handleResize}
        className={cn('group', dragging ? 'node-dragging' : 'node-dragging-static')}
        style={hasMedia ? { opacity: 1 } : undefined}
      >
        <NodeHandles />

        <NodeImageContainer
          className="flex items-center justify-center"
          style={{ width: '100%', height: '100%', flex: '1 1 0%', minHeight: 0 }}
        >
          {isVideo && mediaUrl ? (
            <div
              className="relative flex items-center justify-center group/video"
              style={{ width: '100%', height: '100%' }}
            >
              <video
                src={mediaUrl}
                controls
                className={cn(
                  'object-contain rounded-md node-image',
                  dragging ? 'node-image-dragging' : 'node-image-static'
                )}
                style={{
                  width: '100%',
                  height: '100%',
                }}
                onLoadedMetadata={(e) => {
                  const video = e.target as HTMLVideoElement;
                  if (video.videoWidth > 0 && video.videoHeight > 0) {
                    if (actions.output.updateData) {
                      actions.output.updateData(String(id), {
                        imageWidth: video.videoWidth,
                        imageHeight: video.videoHeight,
                      });
                    }
                  }
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {t('canvasNodes.outputNode.videoNotSupported')}
              </video>
              {isLoading && elapsedTime > 0 && (
                <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 z-10">
                  <span className="text-neutral-500/40 text-2xs font-mono">
                    {Math.floor(elapsedTime / 60)}:{(elapsedTime % 60).toString().padStart(2, '0')}
                  </span>
                </div>
              )}
            </div>
          ) : mediaUrl ? (
            <div
              className="relative flex items-center justify-center group/image"
              style={{ width: '100%', height: '100%' }}
            >
              <Thumb
                src={
                  mediaUrl &&
                  (isSafeUrl(mediaUrl) ||
                    mediaUrl.startsWith('http') ||
                    mediaUrl.startsWith('blob:') ||
                    mediaUrl.startsWith('data:'))
                    ? mediaUrl
                    : ''
                }
                alt={t('canvasNodes.outputNode.title')}
                className={cn(
                  'object-contain rounded-md node-image',
                  dragging ? 'node-image-dragging' : 'node-image-static'
                )}
                style={{
                  width: '100%',
                  height: '100%',
                }}
                draggable={false}
                onLoad={(e) => {
                  const img = e.target as HTMLImageElement;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    if (actions.output.updateData) {
                      actions.output.updateData(String(id), {
                        imageWidth: img.naturalWidth,
                        imageHeight: img.naturalHeight,
                      });
                    }
                  }
                }}
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  if (target) {
                    target.style.display = 'none';
                  }
                }}
              />
              {isLoading && elapsedTime > 0 && (
                <div className="absolute bottom-2 left-1/2 transform -translate-x-1/2 z-10">
                  <span className="text-neutral-500/40 text-2xs font-mono">
                    {Math.floor(elapsedTime / 60)}:{(elapsedTime % 60).toString().padStart(2, '0')}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <NodePlaceholder
              isLoading={isLoading}
              emptyMessage={t('canvasNodes.outputNode.noOutput')}
              emptySubmessage={t('canvasNodes.outputNode.connectNodeToSeeResult')}
              elapsedTime={isLoading ? elapsedTime : 0}
            />
          )}
        </NodeImageContainer>

        {!dragging && mediaUrl && (
          <NodeActionBar selected={selected} getZoom={getZoom}>
            <ImageNodeActionButtons
              onView={handleView}
              showView={!!actions.output.view}
              onDownload={handleDownload}
              isDownloading={isDownloading}
              showDownload={true}
              onDelete={() => setShowDeleteModal(true)}
              showDelete={!!(actions.node.remove && savedMockupId)}
              onBrandKit={() => setShowBrandKitModal(true)}
              showBrandKit={!!(actions.node.brandKit && mediaUrl)}
              onSave={() => handleSave()}
              isLiked={isLiked}
              isSaving={isSaving}
              showLike={true}
              onDescribe={handleDescribe}
              isDescribing={isDescribing}
              describeDisabled={!mediaUrl}
              showDescribe={true}
              translationKeyPrefix="canvasNodes.outputNode"
              t={t}
            />
            <SendToButton
              source="canvas"
              outputMime="image/png"
              imageUrl={
                typeof mediaUrl === 'string' && !mediaUrl.startsWith('data:') ? mediaUrl : undefined
              }
              imageBase64={
                typeof mediaUrl === 'string' && mediaUrl.startsWith('data:')
                  ? mediaUrl
                  : nodeData.resultImageBase64
              }
              mimeType="image/png"
              label={nodeData.label || t('canvasNodes.outputNode.defaultLabel')}
              variant="node"
            />
            <NodeFeedbackButtons
              generationId={nodeData.generationId ?? null}
              feature="canvas"
              context={() => ({ imageUrl: mediaUrl ?? undefined })}
              rating={nodeData.feedbackRating ?? null}
              onRatingChange={(rating) =>
                actions.output.updateData?.(String(id), { feedbackRating: rating })
              }
            />
          </NodeActionBar>
        )}

        {/* Brand Kit Modal */}
        {actions.node.brandKit && (
          <MockupPresetModal
            isOpen={showBrandKitModal}
            selectedPresetId=""
            onClose={() => setShowBrandKitModal(false)}
            onSelectPresets={(presetIds) => {
              actions.node.brandKit?.(String(id), presetIds);
              setShowBrandKitModal(false);
            }}
            userMockups={userMockups}
            isLoading={false}
            multiSelect={true}
            maxSelections={5}
          />
        )}

        {/* Delete Confirmation Modal */}
        <ConfirmationModal
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={() => {
            if (savedMockupId) {
              actions.node.remove?.(savedMockupId);
            }
            setShowDeleteModal(false);
          }}
          title={t('canvasNodes.imageNode.deleteMockup')}
          message={t('canvasNodes.imageNode.deleteMockupMessage')}
          confirmText={t('common.delete')}
          cancelText={t('common.cancel')}
          variant="danger"
        />
      </NodeShell>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison - only re-render if important props changed
    const prevData = prevProps.data as OutputNodeData;
    const nextData = nextProps.data as OutputNodeData;

    // Compare important fields
    if (
      prevData.resultImageUrl !== nextData.resultImageUrl ||
      prevData.resultImageBase64 !== nextData.resultImageBase64 ||
      prevData.resultVideoUrl !== nextData.resultVideoUrl ||
      prevData.resultVideoBase64 !== nextData.resultVideoBase64 ||
      prevData.isLoading !== nextData.isLoading ||
      prevProps.selected !== nextProps.selected ||
      prevProps.dragging !== nextProps.dragging ||
      prevProps.width !== nextProps.width ||
      prevData.label !== nextData.label ||
      prevData.isLiked !== nextData.isLiked ||
      prevData.savedMockupId !== nextData.savedMockupId ||
      prevData.feedbackRating !== nextData.feedbackRating ||
      prevProps.id !== nextProps.id
    ) {
      return false; // Re-render
    }

    return true; // Skip re-render
  }
);
