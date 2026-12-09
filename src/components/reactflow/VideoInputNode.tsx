import React, { useState, useEffect, memo, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Video, Copy, Trash2 } from '@/lib/ui/icons';
import type { VideoInputNodeData } from '@/types/reactFlow';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { MediaSlot } from './shared/MediaSlot';
import { useTranslation } from '@/hooks/useTranslation';
import { toast } from 'sonner';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';
import { validateFile } from '@/utils/fileUtils';

/** Reads a local video file's pixel size without uploading it. */
const readVideoSize = (file: File): Promise<{ width: number; height: number } | null> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const size =
        video.videoWidth > 0 && video.videoHeight > 0
          ? { width: video.videoWidth, height: video.videoHeight }
          : null;
      URL.revokeObjectURL(url);
      resolve(size);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    video.src = url;
  });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VideoInputNode = memo(
  ({ data, selected, id, dragging, width }: NodeProps<any>) => {
    const actions = useCanvasActions();
    const { t } = useTranslation();
    const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
    const nodeData = data as VideoInputNodeData;
    const [uploadedVideo, setUploadedVideo] = useState<string | undefined>(
      nodeData.uploadedVideo || nodeData.uploadedVideoUrl
    );
    const [isUploading, setIsUploading] = useState(false);

    const hasUploadedVideo = !!uploadedVideo;

    useEffect(() => {
      setUploadedVideo(nodeData.uploadedVideo || nodeData.uploadedVideoUrl);
    }, [nodeData.uploadedVideo, nodeData.uploadedVideoUrl]);

    const handleVideoRemove = () => {
      if (actions.videoInput.updateData) {
        actions.videoInput.updateData(id, {
          uploadedVideo: undefined,
          uploadedVideoUrl: undefined,
        });
      }
      setUploadedVideo(undefined);
    };

    const handleFiles = async (files: File[]) => {
      const file = files[0];
      if (!file || !actions.videoInput.uploadVideo) return;

      const error = validateFile(file, 'video', 50);
      if (error) {
        toast.error(error, { duration: 3000 });
        return;
      }

      setIsUploading(true);
      try {
        const size = await readVideoSize(file);
        await actions.videoInput.uploadVideo(id, file);
        if (size && actions.videoInput.updateData) {
          actions.videoInput.updateData(id, { imageWidth: size.width, imageHeight: size.height });
        }
      } catch (error: any) {
        toast.error(error?.message || t('common.failedToProcessVideo'), { duration: 5000 });
        console.error('Failed to process uploaded video:', error);
      } finally {
        setIsUploading(false);
      }
    };

    const handleFitToContent = useCallback(() => {
      const w = nodeData.imageWidth;
      const h = nodeData.imageHeight;

      if (w && h) {
        let targetWidth = w;
        let targetHeight = h;
        const MAX_FIT_WIDTH = 1200;

        if (targetWidth > MAX_FIT_WIDTH) {
          const ratio = MAX_FIT_WIDTH / targetWidth;
          targetWidth = MAX_FIT_WIDTH;
          targetHeight = targetHeight * ratio;
        }

        fitToContent(id, Math.round(targetWidth), Math.round(targetHeight));
      }
    }, [id, nodeData.imageWidth, nodeData.imageHeight, fitToContent]);

    const handleResize = useCallback(
      (_: unknown, params: { width: number }) => {
        handleResizeWithDebounce(id, params.width, 'auto');
      },
      [id, handleResizeWithDebounce]
    );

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

    return (
      <NodeShell
        type="videoInput"
        selected={selected}
        dragging={dragging}
        width={width}
        icon={Video}
        title={t('canvasNodes.videoInputNode.title')}
        onFitToContent={handleFitToContent}
        className="overflow-visible"
        resizer={{ keepAspectRatio: hasUploadedVideo, onResize: handleResize }}
        menu={menu}
      >
        <Handle type="source" position={Position.Right} className="node-handle handle-video" />

        <MediaSlot
          kind="video"
          accept="video/*"
          value={uploadedVideo}
          onFiles={handleFiles}
          onRemove={handleVideoRemove}
          isLoading={isUploading}
          label={t('canvasNodes.videoInputNode.uploadVideo')}
          alt={t('canvasNodes.videoInputNode.uploadedVideo')}
        />
      </NodeShell>
    );
  },
  (prevProps, nextProps) => {
    const prevData = prevProps.data as VideoInputNodeData;
    const nextData = nextProps.data as VideoInputNodeData;

    return (
      prevData.uploadedVideo === nextData.uploadedVideo &&
      prevData.uploadedVideoUrl === nextData.uploadedVideoUrl &&
      prevData.imageWidth === nextData.imageWidth &&
      prevData.imageHeight === nextData.imageHeight &&
      prevProps.selected === nextProps.selected &&
      prevProps.dragging === nextProps.dragging &&
      prevProps.width === nextProps.width
    );
  }
);

VideoInputNode.displayName = 'VideoInputNode';
