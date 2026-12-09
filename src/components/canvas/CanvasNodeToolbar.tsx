import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Image as ImageIcon,
  Camera,
  Palette,
  FileText,
  Target,
  Dna,
  Upload,
  FileText as FileTextIcon,
  MessageSquare,
  ChevronLeft,
  ChevronDown,
  Layers,
  Diamond,
  Building2,
  Grid3x3,
  Pickaxe,
  X,
  Compass,
  Blocks,
  Brush,
  Box,
} from '@/lib/ui/icons';
import { useTranslation } from '@/hooks/useTranslation';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/utils';
import { getTextColors, lightenColor } from '@/utils/colorUtils';
import { Button } from '@/components/ui/button';
import type { DroppableNodeType } from '@/utils/canvasConstants';

interface CanvasToolbarProps {
  onAddMerge: () => void;
  onAddEdit?: () => void;
  onAddUpscale: () => void;
  onAddMockup: () => void;
  onAddAngle: () => void;
  onAddTexture?: () => void;
  onAddAmbience?: () => void;
  onAddLuminance?: () => void;
  onAddBrandKit: () => void;
  onAddLogo?: () => void;
  onAddPDF?: () => void;
  onAddStrategy?: () => void;
  onAddBrandCore?: () => void;
  onAddPrompt?: () => void;
  onAddChat?: () => void;
  onAddNodeBuilder?: () => void;
  onAddShader?: () => void;
  onAddTextureFilter?: () => void;
  onAddStudio3D?: () => void;
  onAddBrandBatch?: () => void;
  onAddColorExtractor?: () => void;
  onAddDirector?: () => void;
  onToggleDrawing?: () => void;
  isDrawingMode?: boolean;
  experimentalMode?: boolean;
  selectedNodesCount: number;
  variant?: 'standalone' | 'stacked';
  forceCollapsed?: boolean;
  position?: 'left' | 'right';
  isCollapsed?: boolean;
  onCollapseChange?: (collapsed: boolean) => void;
  onClose?: () => void;
  backgroundColor?: string;
  onToggleToolbar?: () => void;
}

interface ToolItem {
  // Typed against the drop allowlist so every toolbar item is draggable.
  id: DroppableNodeType;
  icon: React.ReactNode;
  label: string;
  tooltip: string;
  onClick: () => void;
  category?: 'core' | 'composition' | 'branding';
}

// Export the component
export const CanvasToolbar: React.FC<CanvasToolbarProps> = ({
  onAddMerge,
  onAddEdit,
  onAddUpscale,
  onAddMockup,
  onAddAngle,
  onAddTexture,
  onAddAmbience,
  onAddLuminance,
  onAddBrandKit,
  onAddLogo,
  onAddPDF,
  onAddStrategy,
  onAddBrandCore,
  onAddPrompt,
  onAddChat,
  onAddNodeBuilder,
  onAddShader,
  onAddTextureFilter,
  onAddStudio3D,
  onAddBrandBatch,
  onAddColorExtractor,
  onAddDirector,
  onToggleDrawing,
  isDrawingMode = false,
  experimentalMode = false,
  selectedNodesCount,
  variant = 'standalone',
  forceCollapsed = false,
  position = 'right',
  isCollapsed: externalIsCollapsed,
  onCollapseChange,
  onClose,
  backgroundColor = '#0C0C0C',
  onToggleToolbar,
}) => {
  const { t } = useTranslation();
  const [internalIsCollapsed, setInternalIsCollapsed] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Calculate text colors based on canvas background
  const textColors = useMemo(() => getTextColors(backgroundColor), [backgroundColor]);
  const isLight = textColors.primary === '#000000';
  const toolbarBg = useMemo(() => {
    if (isLight) {
      return lightenColor(backgroundColor, 0.02);
    }
    return '#0a0a0a';
  }, [backgroundColor, isLight]);

  // Use external state if provided, otherwise use internal state
  const isCollapsed = externalIsCollapsed !== undefined ? externalIsCollapsed : internalIsCollapsed;
  const setIsCollapsed = (value: boolean) => {
    if (onCollapseChange) {
      onCollapseChange(value);
    } else {
      setInternalIsCollapsed(value);
    }
  };

  // Auto-collapse when forceCollapsed is true
  useEffect(() => {
    if (forceCollapsed && !isCollapsed) {
      setIsCollapsed(true);
    }
  }, [forceCollapsed, isCollapsed]);

  const [showAdvanced, setShowAdvanced] = useState(false);

  // Top 10 most-used tools — shown by default
  const PRIMARY_IDS: DroppableNodeType[] = [
    'prompt',
    'mockup',
    'director',
    'merge',
    'upscale',
    'angle',
    'studio3d',
    'shader',
    'brandBatch',
    'chat',
  ];

  // All available tools (flat list, no categories)
  const allTools: ToolItem[] = [
    ...(onAddPrompt
      ? [
          {
            id: 'prompt' as const,
            icon: <Pickaxe className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.prompt'),
            tooltip: t('canvasToolbar.addPromptNode'),
            onClick: onAddPrompt,
          },
        ]
      : []),
    {
      id: 'mockup' as const,
      icon: <ImageIcon className="w-3.5 h-3.5" />,
      label: t('canvasToolbar.labels.mockup'),
      tooltip: t('canvasToolbar.addMockupPresetNode'),
      onClick: onAddMockup,
    },
    ...(onAddDirector
      ? [
          {
            id: 'director' as const,
            icon: <Compass className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.director'),
            tooltip: t('canvasToolbar.addDirectorNode'),
            onClick: onAddDirector,
          },
        ]
      : []),
    ...(onAddMerge
      ? [
          {
            id: 'merge' as const,
            icon: <Layers className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.merge'),
            tooltip: t('canvasToolbar.addMergeNode'),
            onClick: onAddMerge,
          },
        ]
      : []),
    ...(onAddUpscale
      ? [
          {
            id: 'upscale' as const,
            icon: <Diamond className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.upscale'),
            tooltip: t('canvasToolbar.addUpscaleNode'),
            onClick: onAddUpscale,
          },
        ]
      : []),
    {
      id: 'angle' as const,
      icon: <Camera className="w-3.5 h-3.5" />,
      label: t('canvasToolbar.labels.angle'),
      tooltip: t('canvasToolbar.addCameraAngleNode'),
      onClick: onAddAngle,
    },
    ...(onAddStudio3D
      ? [
          {
            id: 'studio3d' as const,
            icon: <Box className="w-3.5 h-3.5" />,
            label: '3D Studio',
            tooltip: 'Add 3D Studio Node',
            onClick: onAddStudio3D,
          },
        ]
      : []),
    ...(onAddShader
      ? [
          {
            id: 'shader' as const,
            icon: <Brush className="w-3.5 h-3.5" />,
            label: 'Shader',
            tooltip: 'Add Shader Node',
            onClick: onAddShader,
          },
        ]
      : []),
    ...(onAddBrandBatch
      ? [
          {
            id: 'brandBatch' as const,
            icon: <Layers className="w-3.5 h-3.5" />,
            label: 'Brand Batch',
            tooltip: 'Batch generate with branding applied',
            onClick: onAddBrandBatch,
          },
        ]
      : []),
    ...(onAddChat
      ? [
          {
            id: 'chat' as const,
            icon: <MessageSquare className="w-3.5 h-3.5" />,
            label: 'Chat',
            tooltip: t('canvasToolbar.addChatNode'),
            onClick: onAddChat,
          },
        ]
      : []),
    // Advanced tools
    ...(onAddAmbience
      ? [
          {
            id: 'ambience' as const,
            icon: <Target className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.ambience'),
            tooltip: t('canvasToolbar.addAmbienceNode'),
            onClick: onAddAmbience,
          },
        ]
      : []),
    ...(onAddLuminance
      ? [
          {
            id: 'luminance' as const,
            icon: <Grid3x3 className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.luminance'),
            tooltip: t('canvasToolbar.addLuminanceNode'),
            onClick: onAddLuminance,
          },
        ]
      : []),
    ...(onAddTexture
      ? [
          {
            id: 'texture' as const,
            icon: <Dna className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.texture'),
            tooltip: t('canvasToolbar.addTextureNode'),
            onClick: onAddTexture,
          },
        ]
      : []),
    ...(onAddTextureFilter
      ? [
          {
            id: 'textureFilter' as const,
            icon: <Layers className="w-3.5 h-3.5" />,
            label: 'Texture Filter',
            tooltip: 'Add Texture Filter Node',
            onClick: onAddTextureFilter,
          },
        ]
      : []),
    ...(onAddNodeBuilder
      ? [
          {
            id: 'nodeBuilder' as const,
            icon: <Blocks className="w-3.5 h-3.5" />,
            label: 'Node Builder',
            tooltip: 'Build a custom AI node',
            onClick: onAddNodeBuilder,
          },
        ]
      : []),
    ...(onAddBrandCore
      ? [
          {
            id: 'brandCore' as const,
            icon: <Diamond className="w-3.5 h-3.5" />,
            label: 'Brand Core',
            tooltip: 'Add Brand Core Node',
            onClick: onAddBrandCore,
          },
        ]
      : []),
    {
      id: 'brandkit' as const,
      icon: <Palette className="w-3.5 h-3.5" />,
      label: t('canvasToolbar.labels.brandKit'),
      tooltip: t('canvasToolbar.addBrandKit'),
      onClick: onAddBrandKit,
    },
    ...(onAddColorExtractor
      ? [
          {
            id: 'colorExtractor' as const,
            icon: <Building2 className="w-3.5 h-3.5" />,
            label: 'Color Extract',
            tooltip: 'Add Color Extractor Node',
            onClick: onAddColorExtractor,
          },
        ]
      : []),
    ...(onAddPDF
      ? [
          {
            id: 'pdf' as const,
            icon: <FileTextIcon className="w-3.5 h-3.5" />,
            label: t('canvasToolbar.labels.pdf'),
            tooltip: t('canvasToolbar.addPdfNode'),
            onClick: onAddPDF,
          },
        ]
      : []),
    ...(onAddStrategy
      ? [
          {
            id: 'strategy' as const,
            icon: <Compass className="w-3.5 h-3.5" />,
            label: 'Strategy',
            tooltip: 'Add Strategy Node',
            onClick: onAddStrategy,
          },
        ]
      : []),
  ];

  const primaryTools = allTools.filter((t) => PRIMARY_IDS.includes(t.id));
  const advancedTools = allTools.filter((t) => !PRIMARY_IDS.includes(t.id));

  const EXPANDED_WIDTH = 180;

  // Determine position based on variant and position prop
  const getPositionClasses = () => {
    if (variant === 'standalone') {
      return 'fixed left-4 top-[65px]';
    }
    // Stacked: the parent wrapper positions it (CanvasPage stacks it below
    // the Pipeline Inbox). A fixed position here ignored the wrapper and put
    // the toolbar on top of the inbox button.
    return 'relative';
  };

  const handleDragStart = (e: React.DragEvent, toolId: string) => {
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('application/vsn-toolbar-node', toolId);
    e.dataTransfer.setData('text/plain', toolId);
  };

  const ToolButton: React.FC<{ tool: ToolItem }> = ({ tool }) => (
    <Tooltip content={tool.tooltip} position="right">
      <button
        draggable
        onDragStart={(e) => handleDragStart(e, tool.id)}
        onClick={tool.onClick}
        className={cn(
          'w-full px-2 py-1 rounded',
          'flex items-center gap-2 cursor-grab active:cursor-grabbing',
          'transition-colors duration-100',
          isLight ? 'hover:bg-neutral-200/60' : 'hover:bg-white/[0.06]'
        )}
        style={{ color: textColors.muted }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = textColors.primary;
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = textColors.muted;
        }}
        aria-label={tool.label}
      >
        <span className="flex-shrink-0">{tool.icon}</span>
        <span className="text-2xs font-medium whitespace-nowrap">{tool.label}</span>
      </button>
    </Tooltip>
  );

  if (isCollapsed) {
    return null;
  }

  return (
    <aside
      ref={toolbarRef}
      className={cn(
        getPositionClasses(),
        'z-40',
        // EXCEÇÃO ao ruido-scan/blur-em-card: barra flutuante ancorada sobre o canvas
        // (z-40, posição absoluta); não é card no fluxo, o fundo é o board.
        'backdrop-blur-md border',
        isLight ? 'border-neutral-300/50' : 'border-neutral-800/50',
        'rounded-xl shadow-2xl',
        'transition-[color,background-color,border-color,box-shadow,filter] duration-300 ease-out',
        'flex flex-col'
      )}
      style={{
        width: `${EXPANDED_WIDTH}px`,
        height: 'auto',
        maxHeight: 'calc(100vh - 140px)',
        backgroundColor: isLight ? `${toolbarBg}dd` : `${toolbarBg}cc`,
        color: textColors.primary,
      }}
    >
      <div className="w-full flex flex-col h-full overflow-hidden">
        {/* Header */}
        <div
          className={cn(
            'flex items-center justify-between border-b',
            isLight ? 'border-neutral-300/30' : 'border-neutral-800/30'
          )}
        >
          <h2 className="text-2xs font-medium px-3 py-2" style={{ color: textColors.primary }}>
            {t('canvasToolbar.title')}
          </h2>
          <div className="flex items-center">
            {onToggleToolbar && (
              <button
                onClick={onToggleToolbar}
                className={cn(
                  'p-1.5 transition-colors',
                  isLight ? 'hover:bg-neutral-200/50' : 'hover:bg-neutral-800/50'
                )}
                style={{ color: textColors.muted }}
                onMouseEnter={(e) => (e.currentTarget.style.color = textColors.primary)}
                onMouseLeave={(e) => (e.currentTarget.style.color = textColors.muted)}
                aria-label="Collapse Toolbar"
              >
                <ChevronLeft size={12} />
              </button>
            )}
            {onClose && (
              <button
                onClick={onClose}
                className={cn(
                  'p-1.5 border-l transition-colors',
                  isLight
                    ? 'border-neutral-300/50 hover:bg-neutral-200/50'
                    : 'border-neutral-800/50 hover:bg-neutral-800/50'
                )}
                style={{ color: textColors.muted }}
                onMouseEnter={(e) => (e.currentTarget.style.color = textColors.primary)}
                onMouseLeave={(e) => (e.currentTarget.style.color = textColors.muted)}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Tools */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden scrollbar-thin scrollbar-thumb-neutral-700 scrollbar-track-transparent">
          <div className="flex flex-col p-1.5 gap-0.5">
            {primaryTools.map((tool) => (
              <ToolButton key={tool.id} tool={tool} />
            ))}

            {advancedTools.length > 0 && (
              <>
                <button
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className={cn(
                    'w-full flex items-center gap-1.5 px-2 py-1 mt-1 rounded',
                    'text-2xs font-medium',
                    'transition-colors duration-100',
                    isLight ? 'hover:bg-neutral-200/40' : 'hover:bg-white/[0.04]'
                  )}
                  style={{ color: textColors.subtle }}
                >
                  <ChevronDown
                    size={10}
                    className={cn(
                      'transition-transform duration-150',
                      showAdvanced && 'rotate-180'
                    )}
                  />
                  {t('canvasToolbar.categories.advanced')}
                  <span
                    className="ml-auto text-3xs tabular-nums"
                    style={{ color: textColors.subtle }}
                  >
                    {advancedTools.length}
                  </span>
                </button>
                {showAdvanced && (
                  <div className="flex flex-col gap-0.5 mt-0.5">
                    {advancedTools.map((tool) => (
                      <ToolButton key={tool.id} tool={tool} />
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};
