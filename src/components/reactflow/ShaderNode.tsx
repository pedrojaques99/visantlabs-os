import React, { useEffect, memo, useRef, useCallback, useState } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { type NodeProps, type Node } from '@xyflow/react';
import { useParams } from 'react-router-dom';
import { Download, Maximize2, Image as ImageIcon, PanelRight, Copy, Trash2 } from '@/lib/ui/icons';
import { openCanvasSidePanel } from '@/components/canvas/sidePanelEvents';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { NodeHeaderIconButton } from './shared/node-header';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { MediaSlot } from './shared/MediaSlot';
import { Tooltip } from '@/components/ui/Tooltip';
import type { ShaderNodeData } from '@/types/reactFlow';
import { cn } from '@/lib/utils';
import { NodeHandles } from './shared/NodeHandles';
import { NodePlaceholder } from './shared/NodePlaceholder';
import { RealtimeShaderVideo } from './shared/RealtimeShaderVideo';
import { useTranslation } from '@/hooks/useTranslation';
import { useNodeDownload } from './shared/useNodeDownload';
import { fileToBase64, videoToBase64, validateFile } from '@/utils/fileUtils';
import { canvasApi } from '@/services/canvasApi';
import { toast } from 'sonner';
import type { ShaderSettings } from '@/utils/shaders/shaderRenderer';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';

import { Thumb } from '@/components/ui/Thumb';
import { hoverReveal } from '@/lib/ui/hoverReveal';

const ShaderNodeComponent: React.FC<NodeProps<Node<ShaderNodeData>>> = ({
  data,
  selected,
  id,
  dragging,
  width,
}) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
  const { id: canvasId } = useParams<{ id: string }>();
  const isLoading = data.isLoading || false;
  const hasResult = !!(
    data.resultImageUrl ||
    data.resultImageBase64 ||
    data.resultVideoUrl ||
    data.resultVideoBase64
  );
  const hasVideoResult = !!(data.resultVideoUrl || data.resultVideoBase64);
  const hasConnectedImage = !!data.connectedImage;
  const isVideoInput = data.connectedImage
    ? data.connectedImage.startsWith('data:video/') ||
      /\.(mp4|webm|ogg|mov|avi|mkv)$/i.test(data.connectedImage) ||
      data.connectedImage.includes('video')
    : false;
  const previousConnectedImageRef = useRef<string | undefined>(undefined);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const previousSettingsRef = useRef<
    | {
        shaderType: string;
        halftoneVariant?: string;
        dotSize?: number;
        angle?: number;
        contrast?: number;
        spacing?: number;
        halftoneThreshold?: number;
        tapeWaveIntensity?: number;
        tapeCreaseIntensity?: number;
        switchingNoiseIntensity?: number;
        bloomIntensity?: number;
        acBeatIntensity?: number;
        matrixSize?: number;
        bias?: number;
        ditherSize?: number;
        ditherContrast?: number;
        offset?: number;
        bitDepth?: number;
        palette?: number;
        asciiCharSize?: number;
        asciiContrast?: number;
        asciiBrightness?: number;
        asciiCharSet?: number;
        asciiColored?: number;
        asciiInvert?: number;
        duotoneShadowColor?: [number, number, number];
        duotoneHighlightColor?: [number, number, number];
        duotoneIntensity?: number;
        duotoneContrast?: number;
        duotoneBrightness?: number;
      }
    | undefined
  >(undefined);

  // Shader type with default
  const shaderType = data.shaderType ?? 'halftone';
  const halftoneVariant = data.halftoneVariant ?? 'ellipse';
  const borderSize = 0; // Always 0, no borders

  // Halftone shader settings with defaults
  const dotSize = data.dotSize ?? 5.0;
  const angle = data.angle ?? 0.0;
  const contrast = data.contrast ?? 1.0;
  const spacing = data.spacing ?? 2.0;
  const halftoneThreshold = data.halftoneThreshold ?? 1.0;

  // VHS shader settings with defaults
  const tapeWaveIntensity = data.tapeWaveIntensity ?? 1.0;
  const tapeCreaseIntensity = data.tapeCreaseIntensity ?? 1.0;
  const switchingNoiseIntensity = data.switchingNoiseIntensity ?? 1.0;
  const bloomIntensity = data.bloomIntensity ?? 1.0;
  const acBeatIntensity = data.acBeatIntensity ?? 1.0;

  // Matrix Dither shader settings with defaults
  const matrixSize = data.matrixSize ?? 4.0;
  const bias = data.bias ?? 0.0;

  // Dither shader settings with defaults
  const ditherSize = data.ditherSize ?? 4.0;
  const ditherContrast = data.ditherContrast ?? 1.5;
  const offset = data.offset ?? 0.0;
  const bitDepth = data.bitDepth ?? 4.0;
  const palette = data.palette ?? 0.0;

  // ASCII shader settings with defaults
  const asciiCharSize = data.asciiCharSize ?? 8.0;
  const asciiContrast = data.asciiContrast ?? 1.0;
  const asciiBrightness = data.asciiBrightness ?? 0.0;
  const asciiCharSet = data.asciiCharSet ?? 3.0;
  const asciiColored = data.asciiColored ?? 0.0;
  const asciiInvert = data.asciiInvert ?? 0.0;

  // Duotone shader settings with defaults
  const duotoneShadowColor =
    data.duotoneShadowColor ?? ([0.1, 0.0, 0.2] as [number, number, number]);
  const duotoneHighlightColor =
    data.duotoneHighlightColor ?? ([0.3, 0.9, 0.9] as [number, number, number]);
  const duotoneIntensity = data.duotoneIntensity ?? 1.0;
  const duotoneContrast = data.duotoneContrast ?? 1.0;
  const duotoneBrightness = data.duotoneBrightness ?? 0.0;

  // Prioritize base64 for immediate display (real-time preview)
  // Only use URL if base64 is not available
  const resultImageUrl =
    (data.resultImageBase64 ? `data:image/png;base64,${data.resultImageBase64}` : null) ||
    data.resultImageUrl ||
    null;
  const resultVideoUrl =
    data.resultVideoUrl ||
    (data.resultVideoBase64
      ? data.resultVideoBase64.startsWith('data:')
        ? data.resultVideoBase64
        : `data:video/webm;base64,${data.resultVideoBase64}`
      : null);
  const { handleDownload } = useNodeDownload(
    hasVideoResult ? resultVideoUrl : resultImageUrl,
    'shader-result'
  );

  // Build shader settings object for real-time rendering
  const shaderSettings: ShaderSettings = {
    shaderType,
    halftoneVariant: shaderType === 'halftone' ? halftoneVariant : undefined,
    borderSize: 0,
    // Halftone
    dotSize: shaderType === 'halftone' ? dotSize : undefined,
    angle: shaderType === 'halftone' ? angle : undefined,
    contrast: shaderType === 'halftone' ? contrast : undefined,
    spacing: shaderType === 'halftone' ? spacing : undefined,
    halftoneThreshold: shaderType === 'halftone' ? halftoneThreshold : undefined,
    halftoneInvert: shaderType === 'halftone' ? (data.halftoneInvert ?? 0.0) : undefined,
    // VHS
    tapeWaveIntensity: shaderType === 'vhs' ? tapeWaveIntensity : undefined,
    tapeCreaseIntensity: shaderType === 'vhs' ? tapeCreaseIntensity : undefined,
    switchingNoiseIntensity: shaderType === 'vhs' ? switchingNoiseIntensity : undefined,
    bloomIntensity: shaderType === 'vhs' ? bloomIntensity : undefined,
    acBeatIntensity: shaderType === 'vhs' ? acBeatIntensity : undefined,
    // Matrix Dither
    matrixSize: shaderType === 'matrixDither' ? matrixSize : undefined,
    bias: shaderType === 'matrixDither' ? bias : undefined,
    // Dither
    ditherSize: shaderType === 'dither' ? ditherSize : undefined,
    ditherContrast: shaderType === 'dither' ? ditherContrast : undefined,
    ditherOffset: shaderType === 'dither' ? offset : undefined,
    ditherBitDepth: shaderType === 'dither' ? bitDepth : undefined,
    ditherPalette: shaderType === 'dither' ? palette : undefined,
    // ASCII
    asciiCharSize: shaderType === 'ascii' ? asciiCharSize : undefined,
    asciiContrast: shaderType === 'ascii' ? asciiContrast : undefined,
    asciiBrightness: shaderType === 'ascii' ? asciiBrightness : undefined,
    asciiCharSet: shaderType === 'ascii' ? asciiCharSet : undefined,
    asciiColored: shaderType === 'ascii' ? asciiColored : undefined,
    asciiInvert: shaderType === 'ascii' ? asciiInvert : undefined,
    // Duotone
    duotoneShadowColor: shaderType === 'duotone' ? duotoneShadowColor : undefined,
    duotoneHighlightColor: shaderType === 'duotone' ? duotoneHighlightColor : undefined,
    duotoneIntensity: shaderType === 'duotone' ? duotoneIntensity : undefined,
    duotoneContrast: shaderType === 'duotone' ? duotoneContrast : undefined,
    duotoneBrightness: shaderType === 'duotone' ? duotoneBrightness : undefined,
  };

  // Handle file upload (image or video)
  const handleFileUpload = useCallback(
    async (file: File) => {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');

      const error = validateFile(file, ['image', 'video'], isImage ? 10 : 50);
      if (error) {
        toast.error(error);
        return;
      }

      try {
        if (isVideo && canvasId) {
          // For videos: upload directly to R2 and store only the URL
          toast.info(t('common.uploadingVideo'), { duration: 2000 });
          const videoUrl = await canvasApi.uploadVideoToR2Direct(file, canvasId, id);

          // Update node with R2 URL only (no base64)
          if (actions.shader.updateData) {
            actions.shader.updateData(id, { connectedImage: videoUrl });
          }

          toast.success(t('common.videoUploadedSuccess'), { duration: 2000 });
        } else {
          // For images: use base64 (can be converted to R2 later if needed)
          let dataUrl: string;

          if (isVideo) {
            // Fallback: if no canvasId, use base64
            const videoData = await videoToBase64(file);
            dataUrl = `data:${videoData.mimeType};base64,${videoData.base64}`;
          } else {
            const imageData = await fileToBase64(file);
            dataUrl = `data:${imageData.mimeType};base64,${imageData.base64}`;
          }

          // Update node with uploaded file
          if (actions.shader.updateData) {
            actions.shader.updateData(id, { connectedImage: dataUrl });
          }

          toast.success(
            isImage ? t('common.imageUploadedSuccess') : t('common.videoUploadedSuccess')
          );
        }
      } catch (error) {
        console.error(`Error uploading ${isImage ? 'image' : 'video'}:`, error);
        toast.error(isImage ? t('common.failedToUploadImage') : t('common.failedToUploadVideo'));
      }
    },
    [data, id, canvasId, t]
  );

  // Auto-apply shader when image is connected or settings change
  useEffect(() => {
    const currentConnectedImage = data.connectedImage;
    const previousConnectedImage = previousConnectedImageRef.current;
    const currentSettings = {
      shaderType,
      halftoneVariant: shaderType === 'halftone' ? halftoneVariant : undefined,
      dotSize: shaderType === 'halftone' ? dotSize : undefined,
      angle: shaderType === 'halftone' ? angle : undefined,
      contrast: shaderType === 'halftone' ? contrast : undefined,
      spacing: shaderType === 'halftone' ? spacing : undefined,
      halftoneThreshold: shaderType === 'halftone' ? halftoneThreshold : undefined,
      tapeWaveIntensity: shaderType === 'vhs' ? tapeWaveIntensity : undefined,
      tapeCreaseIntensity: shaderType === 'vhs' ? tapeCreaseIntensity : undefined,
      switchingNoiseIntensity: shaderType === 'vhs' ? switchingNoiseIntensity : undefined,
      bloomIntensity: shaderType === 'vhs' ? bloomIntensity : undefined,
      acBeatIntensity: shaderType === 'vhs' ? acBeatIntensity : undefined,
      matrixSize: shaderType === 'matrixDither' ? matrixSize : undefined,
      bias: shaderType === 'matrixDither' ? bias : undefined,
      ditherSize: shaderType === 'dither' ? ditherSize : undefined,
      ditherContrast: shaderType === 'dither' ? ditherContrast : undefined,
      offset: shaderType === 'dither' ? offset : undefined,
      bitDepth: shaderType === 'dither' ? bitDepth : undefined,
      palette: shaderType === 'dither' ? palette : undefined,
      asciiCharSize: shaderType === 'ascii' ? asciiCharSize : undefined,
      asciiContrast: shaderType === 'ascii' ? asciiContrast : undefined,
      asciiBrightness: shaderType === 'ascii' ? asciiBrightness : undefined,
      asciiCharSet: shaderType === 'ascii' ? asciiCharSet : undefined,
      asciiColored: shaderType === 'ascii' ? asciiColored : undefined,
      asciiInvert: shaderType === 'ascii' ? asciiInvert : undefined,
      duotoneShadowColor: shaderType === 'duotone' ? duotoneShadowColor : undefined,
      duotoneHighlightColor: shaderType === 'duotone' ? duotoneHighlightColor : undefined,
      duotoneIntensity: shaderType === 'duotone' ? duotoneIntensity : undefined,
      duotoneContrast: shaderType === 'duotone' ? duotoneContrast : undefined,
      duotoneBrightness: shaderType === 'duotone' ? duotoneBrightness : undefined,
    };
    const previousSettings = previousSettingsRef.current;

    // Check if this is the initial mount (no previous settings/image tracked)
    const isInitialMount = previousSettings === undefined && previousConnectedImage === undefined;

    // Check if settings changed
    const settingsChanged =
      !previousSettings ||
      previousSettings.shaderType !== currentSettings.shaderType ||
      previousSettings.halftoneVariant !== currentSettings.halftoneVariant ||
      (shaderType === 'halftone' &&
        (previousSettings.dotSize !== currentSettings.dotSize ||
          previousSettings.angle !== currentSettings.angle ||
          previousSettings.contrast !== currentSettings.contrast ||
          previousSettings.spacing !== currentSettings.spacing ||
          previousSettings.halftoneThreshold !== currentSettings.halftoneThreshold)) ||
      (shaderType === 'vhs' &&
        (previousSettings.tapeWaveIntensity !== currentSettings.tapeWaveIntensity ||
          previousSettings.tapeCreaseIntensity !== currentSettings.tapeCreaseIntensity ||
          previousSettings.switchingNoiseIntensity !== currentSettings.switchingNoiseIntensity ||
          previousSettings.bloomIntensity !== currentSettings.bloomIntensity ||
          previousSettings.acBeatIntensity !== currentSettings.acBeatIntensity)) ||
      (shaderType === 'matrixDither' &&
        (previousSettings.matrixSize !== currentSettings.matrixSize ||
          previousSettings.bias !== currentSettings.bias)) ||
      (shaderType === 'dither' &&
        (previousSettings.ditherSize !== currentSettings.ditherSize ||
          previousSettings.ditherContrast !== currentSettings.ditherContrast ||
          previousSettings.offset !== currentSettings.offset ||
          previousSettings.bitDepth !== currentSettings.bitDepth ||
          previousSettings.palette !== currentSettings.palette)) ||
      (shaderType === 'ascii' &&
        (previousSettings.asciiCharSize !== currentSettings.asciiCharSize ||
          previousSettings.asciiContrast !== currentSettings.asciiContrast ||
          previousSettings.asciiBrightness !== currentSettings.asciiBrightness ||
          previousSettings.asciiCharSet !== currentSettings.asciiCharSet ||
          previousSettings.asciiColored !== currentSettings.asciiColored ||
          previousSettings.asciiInvert !== currentSettings.asciiInvert)) ||
      (shaderType === 'duotone' &&
        (JSON.stringify(previousSettings.duotoneShadowColor) !==
          JSON.stringify(currentSettings.duotoneShadowColor) ||
          JSON.stringify(previousSettings.duotoneHighlightColor) !==
            JSON.stringify(currentSettings.duotoneHighlightColor) ||
          previousSettings.duotoneIntensity !== currentSettings.duotoneIntensity ||
          previousSettings.duotoneContrast !== currentSettings.duotoneContrast ||
          previousSettings.duotoneBrightness !== currentSettings.duotoneBrightness));

    // Check if image changed
    const imageChanged = currentConnectedImage !== previousConnectedImage;

    // Only auto-apply if:
    // 1. There's a connected image
    // 2. (Initial mount without result OR the connected image changed OR (settings changed AND not video))
    // 3. Not currently loading
    // 4. Handler is available
    // For videos: real-time rendering handles settings changes, no need to reprocess
    // For images: reprocess when settings change
    const shouldApply =
      currentConnectedImage &&
      !isLoading &&
      actions.shader.apply &&
      ((isInitialMount && !hasResult) || // Initial mount: only if no result exists
        imageChanged || // Always reapply when image changes
        (settingsChanged && !isVideoInput)); // For images: reapply when settings change (videos use real-time rendering)

    if (shouldApply) {
      // Update refs immediately to prevent duplicate calls
      previousConnectedImageRef.current = currentConnectedImage;
      previousSettingsRef.current = currentSettings;

      // Apply shader immediately for both image and settings changes
      actions.shader.apply(id, currentConnectedImage).catch((error) => {
        console.error('[ShaderNode] Error auto-applying shader:', error);
      });
    } else if (!currentConnectedImage) {
      // Clear refs when image is disconnected
      previousConnectedImageRef.current = undefined;
      previousSettingsRef.current = undefined;
    } else if (currentConnectedImage === previousConnectedImage && !settingsChanged) {
      // Update settings ref even if image didn't change (for next time)
      previousSettingsRef.current = currentSettings;
    }
  }, [
    data.connectedImage,
    actions.shader.apply,
    id,
    isLoading,
    hasResult,
    shaderType,
    halftoneVariant,
    dotSize,
    angle,
    contrast,
    spacing,
    halftoneThreshold,
    tapeWaveIntensity,
    tapeCreaseIntensity,
    switchingNoiseIntensity,
    bloomIntensity,
    acBeatIntensity,
    matrixSize,
    bias,
    ditherSize,
    ditherContrast,
    offset,
    bitDepth,
    palette,
    asciiCharSize,
    asciiContrast,
    asciiBrightness,
    asciiCharSet,
    asciiColored,
    asciiInvert,
    duotoneShadowColor,
    duotoneHighlightColor,
    duotoneIntensity,
    duotoneContrast,
    duotoneBrightness,
  ]);

  const handleApply = async () => {
    if (!actions.shader.apply) {
      return;
    }

    const connectedImageFromData = data.connectedImage;

    if (!connectedImageFromData) {
      return;
    }

    await actions.shader.apply(id, connectedImageFromData);
  };

  const handleFitToContent = useCallback(() => {
    const width = data.imageWidth as number;
    const height = data.imageHeight as number;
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
    }
  }, [id, data.imageWidth, data.imageHeight, fitToContent]);

  // Handle resize from NodeResizer (com debounce - aplica apenas quando soltar o mouse)
  const handleResize = useCallback(
    (_: any, params: { width: number; height: number }) => {
      const { width } = params;
      handleResizeWithDebounce(id, width, 'auto');
    },
    [id, handleResizeWithDebounce]
  );

  // Control video playback - auto-play connected video in loop, unmute on hover
  useEffect(() => {
    if (videoRef.current) {
      if (hasConnectedImage && isVideoInput) {
        // Auto-play connected video in loop
        videoRef.current.loop = true;
        videoRef.current.muted = !isHovered;
        videoRef.current.play().catch((e) => {
          // Ignore play errors (e.g., autoplay restrictions)
          console.debug('Video play:', e);
        });
      } else if (hasResult && hasVideoResult) {
        // For result video, play on hover
        if (isHovered) {
          videoRef.current.muted = false;
          videoRef.current.play().catch((e) => {
            console.debug('Video play on hover:', e);
          });
        } else {
          videoRef.current.muted = true;
        }
      }
    }
  }, [isHovered, hasConnectedImage, isVideoInput, hasResult, hasVideoResult]);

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
      type="shader"
      selected={selected}
      dragging={dragging}
      width={width}
      title={t('canvasNodes.shaderNode.title')}
      warning={data.oversizedWarning}
      onFitToContent={handleFitToContent}
      className="h-full"
      resizer={{ keepAspectRatio: true, onResize: handleResize }}
      menu={menu}
      isBrandActive={data.isBrandActive}
      onToggleBrand={(active) => actions.shader.updateData?.(id, { isBrandActive: active })}
      headerActions={
        <Tooltip content={t('canvasNodes.shaderNode.openControls')} position="top">
          <NodeHeaderIconButton
            onClick={(e) => {
              e.stopPropagation();
              openCanvasSidePanel(id);
            }}
            aria-label={t('canvasNodes.shaderNode.openControls')}
          >
            <PanelRight size={14} />
          </NodeHeaderIconButton>
        </Tooltip>
      }
    >
      <NodeHandles />

      {/* Status/Info - Show manual apply option when ready (only for images, videos auto-process) */}
      {!isLoading && hasConnectedImage && !hasResult && !isVideoInput ? (
        <div className="w-full px-4 py-3 bg-muted/40 border-node border-border rounded-md text-xs text-muted-foreground flex items-center justify-center gap-3">
          <ImageIcon size={14} aria-hidden="true" />
          {t('canvasNodes.shaderNode.readyToProcess')}
        </div>
      ) : null}

      {!hasConnectedImage ? (
        <MediaSlot
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/ogg,video/quicktime,video/x-msvideo"
          onFiles={(files) => files[0] && handleFileUpload(files[0])}
          label={t('canvasNodes.shaderNode.uploadImageOrVideo')}
          hint={t('canvasNodes.shaderNode.connectImage')}
        />
      ) : hasConnectedImage && !hasResult && !isVideoInput && !isLoading ? (
        <div className="w-full px-2 py-1.5 bg-muted/40 border-node border-border rounded-md text-xs text-muted-foreground flex items-center justify-center gap-3">
          <ImageIcon size={14} aria-hidden="true" />
          <span>{t('canvasNodes.shaderNode.imageConnected')}</span>
        </div>
      ) : null}

      {/* Connected Video Preview - Show connected video in loop when no result yet, or loading state */}
      {hasConnectedImage && isVideoInput && !hasResult && (
        <>
          {isLoading ? (
            <div className="mt-2 pt-2 border-t border-neutral-700/30 flex-1 min-h-[200px] flex items-center justify-center">
              <NodePlaceholder
                isLoading={true}
                emptyMessage={t('canvasNodes.shaderNode.processingVideo')}
                emptySubmessage={t('canvasNodes.shaderNode.applyingShader')}
              />
            </div>
          ) : (
            <div
              className="mt-2 pt-2 border-t border-neutral-700/30 relative group flex-1 min-h-0 flex flex-col"
              onMouseEnter={() => setIsHovered(true)}
              onMouseLeave={() => setIsHovered(false)}
            >
              <div className="relative w-full h-full flex items-center justify-center min-h-[200px]">
                <RealtimeShaderVideo
                  videoSrc={data.connectedImage || ''}
                  settings={shaderSettings}
                  className="w-full h-full object-contain rounded"
                  loop={true}
                  muted={!isHovered}
                  playsInline={true}
                />
              </div>
            </div>
          )}
        </>
      )}

      {/* Result Preview with Action Icons */}
      {hasResult && (hasVideoResult ? resultVideoUrl : resultImageUrl) && (
        <div
          className="mt-2 pt-2 border-t border-neutral-700/30 relative group flex-1 min-h-0 flex flex-col"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {hasVideoResult ? (
            <div className="relative w-full h-full flex items-center justify-center">
              <video
                ref={videoRef}
                src={resultVideoUrl || undefined}
                controls
                loop
                muted={!isHovered}
                playsInline
                className="w-full h-full object-contain rounded"
                onLoadedMetadata={(e) => {
                  const video = e.target as HTMLVideoElement;
                  if (video.videoWidth > 0 && video.videoHeight > 0) {
                    if (actions.shader.updateData) {
                      actions.shader.updateData(String(id), {
                        imageWidth: video.videoWidth,
                        imageHeight: video.videoHeight,
                      });
                    }
                  }
                }}
                onError={(e) => {
                  const target = e.target as HTMLVideoElement;
                  target.style.display = 'none';
                }}
              />
            </div>
          ) : (
            <div className="relative w-full h-full flex items-center justify-center">
              <Thumb
                src={resultImageUrl || undefined}
                alt={t('common.shaderResult')}
                className="w-full h-full object-contain rounded"
                onLoad={(e) => {
                  const img = e.target as HTMLImageElement;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    if (actions.shader.updateData) {
                      actions.shader.updateData(String(id), {
                        imageWidth: img.naturalWidth,
                        imageHeight: img.naturalHeight,
                      });
                    }
                  }
                }}
              />
            </div>
          )}

          {/* Floating Processing Indicator - subtle icon button */}
          {isLoading && (
            <div className="absolute top-3 left-3 z-20">
              <div className="p-1.5 rounded-md bg-neutral-950/80 border-node border-neutral-800 shadow-lg">
                <GlitchLoader size={14} />
              </div>
            </div>
          )}

          {/* Action Icons - appears on hover or when selected */}
          <div
            className={cn(
              'absolute top-3 right-3 flex gap-1.5 transition-opacity duration-[var(--dur-fast)] ease-[var(--ease-out)] z-10',
              selected ? 'opacity-100' : hoverReveal
            )}
          >
            <NodeHeaderIconButton
              onClick={(e) => {
                e.stopPropagation();
                if (actions.node.viewFullscreen) {
                  const paletteNames = [
                    t('canvasNodes.shaderNode.palettes.monochrome'),
                    t('canvasNodes.shaderNode.palettes.gameboy'),
                    t('canvasNodes.shaderNode.palettes.crtAmber'),
                    t('canvasNodes.shaderNode.palettes.crtGreen'),
                    t('canvasNodes.shaderNode.palettes.sepia'),
                  ];
                  const sliders =
                    shaderType === 'halftone'
                      ? [
                          {
                            label: t('canvasNodes.shaderNode.sliders.dotSize'),
                            value: dotSize,
                            min: 0.1,
                            max: 20,
                            step: 0.1,
                            onChange: (value: number) => {
                              if (actions.shader.updateData) {
                                actions.shader.updateData(id, { dotSize: value });
                              }
                            },
                            formatValue: (value: number) => value.toFixed(1),
                          },
                          {
                            label: t('canvasNodes.shaderNode.sliders.angle'),
                            value: angle,
                            min: 0,
                            max: 360,
                            step: 1,
                            onChange: (value: number) => {
                              if (actions.shader.updateData) {
                                actions.shader.updateData(id, { angle: value });
                              }
                            },
                            formatValue: (value: number) => `${Math.round(value)}°`,
                          },
                          {
                            label: t('canvasNodes.shaderNode.sliders.contrast'),
                            value: contrast,
                            min: 0,
                            max: 2,
                            step: 0.01,
                            onChange: (value: number) => {
                              if (actions.shader.updateData) {
                                actions.shader.updateData(id, { contrast: value });
                              }
                            },
                            formatValue: (value: number) => value.toFixed(2),
                          },
                          {
                            label: t('canvasNodes.shaderNode.sliders.spacing'),
                            value: spacing,
                            min: 0.5,
                            max: 5,
                            step: 0.1,
                            onChange: (value: number) => {
                              if (actions.shader.updateData) {
                                actions.shader.updateData(id, { spacing: value });
                              }
                            },
                            formatValue: (value: number) => value.toFixed(1),
                          },
                        ]
                      : shaderType === 'dither'
                        ? [
                            {
                              label: t('canvasNodes.shaderNode.sliders.ditherSize'),
                              value: ditherSize,
                              min: 1,
                              max: 16,
                              step: 1,
                              onChange: (value: number) => {
                                if (actions.shader.updateData) {
                                  actions.shader.updateData(id, { ditherSize: value });
                                }
                              },
                              formatValue: (value: number) => value.toFixed(0),
                            },
                            {
                              label: t('canvasNodes.shaderNode.sliders.contrast'),
                              value: ditherContrast,
                              min: 0.1,
                              max: 3,
                              step: 0.1,
                              onChange: (value: number) => {
                                if (actions.shader.updateData) {
                                  actions.shader.updateData(id, { ditherContrast: value });
                                }
                              },
                              formatValue: (value: number) => value.toFixed(1),
                            },
                            {
                              label: t('canvasNodes.shaderNode.sliders.offset'),
                              value: offset,
                              min: -0.5,
                              max: 0.5,
                              step: 0.01,
                              onChange: (value: number) => {
                                if (actions.shader.updateData) {
                                  actions.shader.updateData(id, { offset: value });
                                }
                              },
                              formatValue: (value: number) => value.toFixed(2),
                            },
                            {
                              label: t('canvasNodes.shaderNode.sliders.bitDepth'),
                              value: bitDepth,
                              min: 1,
                              max: 8,
                              step: 1,
                              onChange: (value: number) => {
                                if (actions.shader.updateData) {
                                  actions.shader.updateData(id, { bitDepth: value });
                                }
                              },
                              formatValue: (value: number) => value.toFixed(0),
                            },
                            {
                              label: t('canvasNodes.shaderNode.sliders.palette'),
                              value: palette,
                              min: 0,
                              max: 4,
                              step: 1,
                              onChange: (value: number) => {
                                if (actions.shader.updateData) {
                                  actions.shader.updateData(id, { palette: value });
                                }
                              },
                              formatValue: (value: number) =>
                                paletteNames[Math.floor(value)] || paletteNames[0],
                            },
                          ]
                        : shaderType === 'matrixDither'
                          ? [
                              {
                                label: t('canvasNodes.shaderNode.sliders.matrixSize'),
                                value: matrixSize,
                                min: 2,
                                max: 8,
                                step: 1,
                                onChange: (value: number) => {
                                  if (actions.shader.updateData) {
                                    actions.shader.updateData(id, { matrixSize: value });
                                  }
                                },
                                formatValue: (value: number) =>
                                  `${value.toFixed(0)}x${value.toFixed(0)}`,
                              },
                              {
                                label: t('canvasNodes.shaderNode.sliders.bias'),
                                value: bias,
                                min: -1,
                                max: 1,
                                step: 0.01,
                                onChange: (value: number) => {
                                  if (actions.shader.updateData) {
                                    actions.shader.updateData(id, { bias: value });
                                  }
                                },
                                formatValue: (value: number) => value.toFixed(2),
                              },
                            ]
                          : shaderType === 'ascii'
                            ? [
                                {
                                  label: t('canvasNodes.shaderNode.sliders.charSize'),
                                  value: asciiCharSize,
                                  min: 2,
                                  max: 32,
                                  step: 1,
                                  onChange: (value: number) => {
                                    if (actions.shader.updateData) {
                                      actions.shader.updateData(id, { asciiCharSize: value });
                                    }
                                  },
                                  formatValue: (value: number) => `${value.toFixed(0)}px`,
                                },
                                {
                                  label: t('canvasNodes.shaderNode.sliders.contrast'),
                                  value: asciiContrast,
                                  min: 0.1,
                                  max: 3,
                                  step: 0.1,
                                  onChange: (value: number) => {
                                    if (actions.shader.updateData) {
                                      actions.shader.updateData(id, { asciiContrast: value });
                                    }
                                  },
                                  formatValue: (value: number) => value.toFixed(1),
                                },
                                {
                                  label: t('canvasNodes.shaderNode.sliders.brightness'),
                                  value: asciiBrightness,
                                  min: -0.5,
                                  max: 0.5,
                                  step: 0.01,
                                  onChange: (value: number) => {
                                    if (actions.shader.updateData) {
                                      actions.shader.updateData(id, { asciiBrightness: value });
                                    }
                                  },
                                  formatValue: (value: number) => value.toFixed(2),
                                },
                              ]
                            : shaderType === 'duotone'
                              ? [
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.intensity'),
                                    value: duotoneIntensity,
                                    min: 0,
                                    max: 1,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, { duotoneIntensity: value });
                                      }
                                    },
                                    formatValue: (value: number) => `${Math.round(value * 100)}%`,
                                  },
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.contrast'),
                                    value: duotoneContrast,
                                    min: 0.5,
                                    max: 2,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, { duotoneContrast: value });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.brightness'),
                                    value: duotoneBrightness,
                                    min: -0.5,
                                    max: 0.5,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, { duotoneBrightness: value });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                ]
                              : [
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.tapeWave'),
                                    value: tapeWaveIntensity,
                                    min: 0,
                                    max: 2,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, { tapeWaveIntensity: value });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.tapeCrease'),
                                    value: tapeCreaseIntensity,
                                    min: 0,
                                    max: 2,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, {
                                          tapeCreaseIntensity: value,
                                        });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.switchingNoise'),
                                    value: switchingNoiseIntensity,
                                    min: 0,
                                    max: 2,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, {
                                          switchingNoiseIntensity: value,
                                        });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.bloom'),
                                    value: bloomIntensity,
                                    min: 0,
                                    max: 2,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, { bloomIntensity: value });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                  {
                                    label: t('canvasNodes.shaderNode.sliders.acBeat'),
                                    value: acBeatIntensity,
                                    min: 0,
                                    max: 2,
                                    step: 0.01,
                                    onChange: (value: number) => {
                                      if (actions.shader.updateData) {
                                        actions.shader.updateData(id, { acBeatIntensity: value });
                                      }
                                    },
                                    formatValue: (value: number) => value.toFixed(2),
                                  },
                                ];

                  actions.node.viewFullscreen(resultImageUrl, data.resultImageBase64, sliders);
                }
              }}
              className="bg-background/80"
              title={t('common.viewFullscreen')}
              aria-label={t('common.viewFullscreen')}
            >
              <Maximize2 size={14} strokeWidth={2} />
            </NodeHeaderIconButton>
            <NodeHeaderIconButton
              onClick={handleDownload}
              className="bg-background/80"
              title={hasVideoResult ? t('common.downloadVideo') : t('common.downloadImage')}
              aria-label={hasVideoResult ? t('common.downloadVideo') : t('common.downloadImage')}
            >
              <Download size={14} strokeWidth={2} />
            </NodeHeaderIconButton>
          </div>
        </div>
      )}
    </NodeShell>
  );
};

export const ShaderNode = memo(ShaderNodeComponent, (prevProps, nextProps) => {
  const prevConnectedImage = prevProps.data.connectedImage ?? undefined;
  const nextConnectedImage = nextProps.data.connectedImage ?? undefined;
  const connectedImageChanged = prevConnectedImage !== nextConnectedImage;

  const prevShaderType = prevProps.data.shaderType ?? 'halftone';
  const nextShaderType = nextProps.data.shaderType ?? 'halftone';
  const prevHalftoneVariant = prevProps.data.halftoneVariant ?? 'ellipse';
  const nextHalftoneVariant = nextProps.data.halftoneVariant ?? 'ellipse';

  const prevSettings = {
    shaderType: prevShaderType,
    halftoneVariant: prevShaderType === 'halftone' ? prevHalftoneVariant : undefined,
    dotSize: prevShaderType === 'halftone' ? (prevProps.data.dotSize ?? 5.0) : undefined,
    angle: prevShaderType === 'halftone' ? (prevProps.data.angle ?? 0.0) : undefined,
    contrast: prevShaderType === 'halftone' ? (prevProps.data.contrast ?? 1.0) : undefined,
    spacing: prevShaderType === 'halftone' ? (prevProps.data.spacing ?? 2.0) : undefined,
    halftoneThreshold:
      prevShaderType === 'halftone' ? (prevProps.data.halftoneThreshold ?? 1.0) : undefined,
    tapeWaveIntensity:
      prevShaderType === 'vhs' ? (prevProps.data.tapeWaveIntensity ?? 1.0) : undefined,
    tapeCreaseIntensity:
      prevShaderType === 'vhs' ? (prevProps.data.tapeCreaseIntensity ?? 1.0) : undefined,
    switchingNoiseIntensity:
      prevShaderType === 'vhs' ? (prevProps.data.switchingNoiseIntensity ?? 1.0) : undefined,
    bloomIntensity: prevShaderType === 'vhs' ? (prevProps.data.bloomIntensity ?? 1.0) : undefined,
    acBeatIntensity: prevShaderType === 'vhs' ? (prevProps.data.acBeatIntensity ?? 1.0) : undefined,
    ditherSize: prevShaderType === 'dither' ? (prevProps.data.ditherSize ?? 4.0) : undefined,
    ditherContrast:
      prevShaderType === 'dither' ? (prevProps.data.ditherContrast ?? 1.5) : undefined,
    offset: prevShaderType === 'dither' ? (prevProps.data.offset ?? 0.0) : undefined,
    bitDepth: prevShaderType === 'dither' ? (prevProps.data.bitDepth ?? 4.0) : undefined,
    palette: prevShaderType === 'dither' ? (prevProps.data.palette ?? 0.0) : undefined,
    asciiCharSize: prevShaderType === 'ascii' ? (prevProps.data.asciiCharSize ?? 8.0) : undefined,
    asciiContrast: prevShaderType === 'ascii' ? (prevProps.data.asciiContrast ?? 1.0) : undefined,
    asciiBrightness:
      prevShaderType === 'ascii' ? (prevProps.data.asciiBrightness ?? 0.0) : undefined,
    asciiCharSet: prevShaderType === 'ascii' ? (prevProps.data.asciiCharSet ?? 3.0) : undefined,
    asciiColored: prevShaderType === 'ascii' ? (prevProps.data.asciiColored ?? 0.0) : undefined,
    asciiInvert: prevShaderType === 'ascii' ? (prevProps.data.asciiInvert ?? 0.0) : undefined,
    duotoneShadowColor:
      prevShaderType === 'duotone'
        ? (prevProps.data.duotoneShadowColor ?? [0.1, 0.0, 0.2])
        : undefined,
    duotoneHighlightColor:
      prevShaderType === 'duotone'
        ? (prevProps.data.duotoneHighlightColor ?? [0.3, 0.9, 0.9])
        : undefined,
    duotoneIntensity:
      prevShaderType === 'duotone' ? (prevProps.data.duotoneIntensity ?? 1.0) : undefined,
    duotoneContrast:
      prevShaderType === 'duotone' ? (prevProps.data.duotoneContrast ?? 1.0) : undefined,
    duotoneBrightness:
      prevShaderType === 'duotone' ? (prevProps.data.duotoneBrightness ?? 0.0) : undefined,
  };
  const nextSettings = {
    shaderType: nextShaderType,
    halftoneVariant: nextShaderType === 'halftone' ? nextHalftoneVariant : undefined,
    dotSize: nextShaderType === 'halftone' ? (nextProps.data.dotSize ?? 5.0) : undefined,
    angle: nextShaderType === 'halftone' ? (nextProps.data.angle ?? 0.0) : undefined,
    contrast: nextShaderType === 'halftone' ? (nextProps.data.contrast ?? 1.0) : undefined,
    spacing: nextShaderType === 'halftone' ? (nextProps.data.spacing ?? 2.0) : undefined,
    halftoneThreshold:
      nextShaderType === 'halftone' ? (nextProps.data.halftoneThreshold ?? 1.0) : undefined,
    tapeWaveIntensity:
      nextShaderType === 'vhs' ? (nextProps.data.tapeWaveIntensity ?? 1.0) : undefined,
    tapeCreaseIntensity:
      nextShaderType === 'vhs' ? (nextProps.data.tapeCreaseIntensity ?? 1.0) : undefined,
    switchingNoiseIntensity:
      nextShaderType === 'vhs' ? (nextProps.data.switchingNoiseIntensity ?? 1.0) : undefined,
    bloomIntensity: nextShaderType === 'vhs' ? (nextProps.data.bloomIntensity ?? 1.0) : undefined,
    acBeatIntensity: nextShaderType === 'vhs' ? (nextProps.data.acBeatIntensity ?? 1.0) : undefined,
    ditherSize: nextShaderType === 'dither' ? (nextProps.data.ditherSize ?? 4.0) : undefined,
    ditherContrast:
      nextShaderType === 'dither' ? (nextProps.data.ditherContrast ?? 1.5) : undefined,
    offset: nextShaderType === 'dither' ? (nextProps.data.offset ?? 0.0) : undefined,
    bitDepth: nextShaderType === 'dither' ? (nextProps.data.bitDepth ?? 4.0) : undefined,
    palette: nextShaderType === 'dither' ? (nextProps.data.palette ?? 0.0) : undefined,
    asciiCharSize: nextShaderType === 'ascii' ? (nextProps.data.asciiCharSize ?? 8.0) : undefined,
    asciiContrast: nextShaderType === 'ascii' ? (nextProps.data.asciiContrast ?? 1.0) : undefined,
    asciiBrightness:
      nextShaderType === 'ascii' ? (nextProps.data.asciiBrightness ?? 0.0) : undefined,
    asciiCharSet: nextShaderType === 'ascii' ? (nextProps.data.asciiCharSet ?? 3.0) : undefined,
    asciiColored: nextShaderType === 'ascii' ? (nextProps.data.asciiColored ?? 0.0) : undefined,
    asciiInvert: nextShaderType === 'ascii' ? (nextProps.data.asciiInvert ?? 0.0) : undefined,
    duotoneShadowColor:
      nextShaderType === 'duotone'
        ? (nextProps.data.duotoneShadowColor ?? [0.1, 0.0, 0.2])
        : undefined,
    duotoneHighlightColor:
      nextShaderType === 'duotone'
        ? (nextProps.data.duotoneHighlightColor ?? [0.3, 0.9, 0.9])
        : undefined,
    duotoneIntensity:
      nextShaderType === 'duotone' ? (nextProps.data.duotoneIntensity ?? 1.0) : undefined,
    duotoneContrast:
      nextShaderType === 'duotone' ? (nextProps.data.duotoneContrast ?? 1.0) : undefined,
    duotoneBrightness:
      nextShaderType === 'duotone' ? (nextProps.data.duotoneBrightness ?? 0.0) : undefined,
  };

  const settingsChanged =
    prevSettings.shaderType !== nextSettings.shaderType ||
    prevSettings.halftoneVariant !== nextSettings.halftoneVariant ||
    (nextShaderType === 'halftone' &&
      (prevSettings.dotSize !== nextSettings.dotSize ||
        prevSettings.angle !== nextSettings.angle ||
        prevSettings.contrast !== nextSettings.contrast ||
        prevSettings.spacing !== nextSettings.spacing ||
        prevSettings.halftoneThreshold !== nextSettings.halftoneThreshold)) ||
    (nextShaderType === 'vhs' &&
      (prevSettings.tapeWaveIntensity !== nextSettings.tapeWaveIntensity ||
        prevSettings.tapeCreaseIntensity !== nextSettings.tapeCreaseIntensity ||
        prevSettings.switchingNoiseIntensity !== nextSettings.switchingNoiseIntensity ||
        prevSettings.bloomIntensity !== nextSettings.bloomIntensity ||
        prevSettings.acBeatIntensity !== nextSettings.acBeatIntensity)) ||
    (nextShaderType === 'dither' &&
      (prevSettings.ditherSize !== nextSettings.ditherSize ||
        prevSettings.ditherContrast !== nextSettings.ditherContrast ||
        prevSettings.offset !== nextSettings.offset ||
        prevSettings.bitDepth !== nextSettings.bitDepth ||
        prevSettings.palette !== nextSettings.palette)) ||
    (nextShaderType === 'ascii' &&
      (prevSettings.asciiCharSize !== nextSettings.asciiCharSize ||
        prevSettings.asciiContrast !== nextSettings.asciiContrast ||
        prevSettings.asciiBrightness !== nextSettings.asciiBrightness ||
        prevSettings.asciiCharSet !== nextSettings.asciiCharSet ||
        prevSettings.asciiColored !== nextSettings.asciiColored ||
        prevSettings.asciiInvert !== nextSettings.asciiInvert)) ||
    (nextShaderType === 'duotone' &&
      (JSON.stringify(prevSettings.duotoneShadowColor) !==
        JSON.stringify(nextSettings.duotoneShadowColor) ||
        JSON.stringify(prevSettings.duotoneHighlightColor) !==
          JSON.stringify(nextSettings.duotoneHighlightColor) ||
        prevSettings.duotoneIntensity !== nextSettings.duotoneIntensity ||
        prevSettings.duotoneContrast !== nextSettings.duotoneContrast ||
        prevSettings.duotoneBrightness !== nextSettings.duotoneBrightness));

  if (connectedImageChanged || settingsChanged) {
    return false;
  }

  return (
    prevProps.id === nextProps.id &&
    prevProps.selected === nextProps.selected &&
    prevProps.dragging === nextProps.dragging &&
    prevProps.width === nextProps.width &&
    prevProps.data.isBrandActive === nextProps.data.isBrandActive &&
    prevProps.data.resultVideoUrl === nextProps.data.resultVideoUrl &&
    prevProps.data.isLoading === nextProps.data.isLoading &&
    prevProps.data.resultImageUrl === nextProps.data.resultImageUrl &&
    prevProps.data.resultImageBase64 === nextProps.data.resultImageBase64
  );
});

ShaderNode.displayName = 'ShaderNode';
