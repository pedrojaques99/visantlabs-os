import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNodesState, useEdgesState, type Node, type Edge } from '@xyflow/react';
import { useLayout } from '@/hooks/useLayout';
import { usePremiumAccess } from '@/hooks/usePremiumAccess';
import { getImageUrl } from '@/utils/imageUtils';
import { trackCanvasEvent } from '@/utils/canvasAnalytics';
import { isValidDroppableNodeType, type DroppableNodeType } from '@/utils/canvasConstants';
import { ImageNode } from '../components/reactflow/ImageNode';
import { MergeNode } from '../components/reactflow/MergeNode';
import { UpscaleNode } from '../components/reactflow/UpscaleNode';
import { UpscaleBicubicNode } from '../components/reactflow/UpscaleBicubicNode';
import { MockupNode } from '../components/reactflow/MockupNode';
import { AngleNode } from '../components/reactflow/AngleNode';
import { TextureNode } from '../components/reactflow/TextureNode';
import { AmbienceNode } from '../components/reactflow/AmbienceNode';
import { LuminanceNode } from '../components/reactflow/LuminanceNode';
import { ShaderNode } from '../components/reactflow/ShaderNode';
import { PromptNode } from '../components/reactflow/PromptNode';
import { SavePromptModal } from '../components/reactflow/SavePromptModal';
import { OutputNode } from '../components/reactflow/OutputNode';
import { BrandNode } from '../components/reactflow/BrandNode';
import { PDFNode } from '../components/reactflow/PDFNode';
import { StrategyNode } from '../components/reactflow/StrategyNode';
import { BrandCore } from '../components/reactflow/BrandCore';
import { VideoNode } from '../components/reactflow/VideoNode';
import { VideoInputNode } from '../components/reactflow/VideoInputNode';
import { ColorExtractorNode } from '../components/reactflow/ColorExtractorNode';
import { TextNode } from '../components/reactflow/TextNode';
import { ChatNode } from '../components/reactflow/ChatNode';
import { DirectorNode } from '../components/reactflow/DirectorNode';
import { NodeBuilderNode } from '../components/reactflow/NodeBuilderNode';
import { CustomNode } from '../components/reactflow/CustomNode';
import { VariablesNode } from '../components/reactflow/VariablesNode';
import { DataNode } from '../components/reactflow/DataNode';
import { BatchRunnerNode } from '../components/reactflow/BatchRunnerNode';
import { BrandBatchNode } from '../components/reactflow/BrandBatchNode';
import { TextureFilterNode } from '../components/reactflow/TextureFilterNode';
import { Studio3DNode } from '../components/reactflow/Studio3DNode';
import { BrandingProjectSelectModal } from '../components/reactflow/BrandingProjectSelectModal';
import { CanvasBottomToolbar, type CanvasTool } from '../components/canvas/CanvasBottomToolbar';
import { ContextMenu } from '../components/reactflow/contextmenu/ContextMenu';
import { EdgeContextMenu } from '../components/reactflow/contextmenu/EdgeContextMenu';
import { ImageContextMenu } from '../components/reactflow/contextmenu/ImageContextMenu';
import { NodeContextMenu } from '../components/reactflow/contextmenu/NodeContextMenu';
import { usePasteImage } from '@/hooks/usePasteImage';
import type {
  FlowNodeData,
  ImageNodeData,
  MergeNodeData,
  EditNodeData,
  UpscaleNodeData,
  UpscaleBicubicNodeData,
  PromptNodeData,
  OutputNodeData,
  BrandNodeData,
  MockupNodeData,
  LogoNodeData,
  PDFNodeData,
  StrategyNodeData,
  BrandCoreData,
  VideoNodeData,
  VideoInputNodeData,
  AngleNodeData,
  TextureNodeData,
  AmbienceNodeData,
  LuminanceNodeData,
  ShaderNodeData,
  ColorExtractorNodeData,
  TextNodeData,
  ChatNodeData,
  DirectorNodeData,
  NodeBuilderData,
  CustomNodeData,
  VariablesNodeData,
  DataNodeData,
  BatchRunnerNodeData,
  BrandBatchNodeData,
} from '../types/reactFlow';
import type { CustomNodeDefinition, MultiOutputConfig } from '../types/customNode';
import type { Mockup } from '../services/mockupApi';
import { mockupApi } from '../services/mockupApi';
import { FullScreenViewer } from '../components/FullScreenViewer';
import { ImageFullscreenModal } from '../components/reactflow/shared/ImageFullscreenModal';
import { GlitchLoader } from '../components/ui/GlitchLoader';
import { ConfirmationModal } from '../components/ConfirmationModal';
import { useCanvasHistory } from '@/hooks/canvas/useCanvasHistory';
import { useCanvasProject } from '@/hooks/canvas/useCanvasProject';
import { useCanvasNodeHandlers } from '@/hooks/canvas/useCanvasNodeHandlers';
import { useCanvasNodeCreation } from '@/hooks/canvas/useCanvasNodeCreation';
import { useCanvasToolbarActions } from '@/hooks/canvas/useCanvasToolbarActions';
import { useCanvasEvents } from '@/hooks/canvas/useCanvasEvents';
import { useCanvasContextMenu } from '@/hooks/canvas/useCanvasContextMenu';
import { useCanvasKeyboard } from '@/hooks/canvas/useCanvasKeyboard';
import { CanvasToolbar } from '../components/canvas/CanvasNodeToolbar';
import { PipelineInbox } from '../components/canvas/PipelineInbox';
import type { PipelineAsset } from '@/services/pipelineApi';
import { useCanvasHeader } from '../components/canvas/CanvasHeaderContext';
import { CanvasFlow } from '../components/canvas/CanvasFlow';
import { CollaborativeCanvas } from '../components/canvas/CollaborativeCanvas';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { UniversalSidePanel } from '../components/canvas/UniversalSidePanel';
import { DirectorSidePanel } from '../components/canvas/DirectorSidePanel';
import {
  cleanEdgeHandles,
  mockupArraysEqual,
  arraysEqual,
  getConnectedBrandIdentity,
  generateNodeId,
  getImageFromSourceNode,
  syncConnectedImage,
  getMediaFromNodeForCopy,
} from '@/utils/canvas/canvasNodeUtils';
import { toast } from 'sonner';
import type { ReactFlowInstance } from '../types/reactflow-instance';
import { canvasApi } from '../services/canvasApi';
import { MultiExportModal } from '../components/canvas/MultiExportModal';
import { exportImageWithScale } from '@/utils/exportUtils';
import { RoomProvider } from '../config/liveblocks';
import { LiveList } from '@liveblocks/client';
import { useCanvasCollaboration } from '@/hooks/canvas/useCanvasCollaboration';
import { authService } from '../services/authService';
import { getCanvasSettings, updateCanvasSettings } from '../services/userSettingsService';
import { CollaborativeCursors } from '../components/canvas/CollaborativeCursors';
import { applyPresetDataToNodes, PRESET_TYPE_TO_NODE_TYPE } from '../lib/presetImportUtils';
import { useTranslation } from '@/hooks/useTranslation';
import { AuthModal } from '../components/AuthModal';
import { StorageLimitModal } from '../components/StorageLimitModal';
import { useImageNodeHandlers } from '@/hooks/canvas/useImageNodeHandlers';
import { useImmediateR2Upload } from '@/hooks/canvas/useImmediateR2Upload';
import { collectR2UrlsForDeletion } from '@/hooks/canvas/utils/r2UploadHelpers';
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback';
import { useCanvasDrawing } from '@/hooks/canvas/useCanvasDrawing';
import { useDirectorNodeHandler } from '@/hooks/canvas/useDirectorNodeHandler';
import type { UploadedImage, TimerRef } from '../types/types';

import { SaveWorkflowDialog } from '../components/SaveWorkflowDialog';
import { workflowApi } from '../services/workflowApi';
import type { CanvasWorkflow } from '../services/workflowApi';
import {
  exportCanvasToJson,
  downloadJsonFile,
  validateVisantJson,
  readJsonFile,
} from '@/utils/canvas/canvasJsonExport';

import { isLocalDevelopment } from '@/utils/env';
import { ExportModal } from '@/components/shared/ExportModal';
import type { CommunityPrompt } from '../types/communityPrompts';
import { GEMINI_MODELS } from '@/constants/geminiModels';
import { Input } from '@/components/ui/input';
import { PageShell } from '@/components/ui/PageShell';

// Node types
const nodeTypes = {
  image: ImageNode,
  merge: MergeNode,
  logo: ImageNode,
  upscale: UpscaleNode,
  upscaleBicubic: UpscaleBicubicNode,
  mockup: MockupNode,
  angle: AngleNode,
  texture: TextureNode,
  ambience: AmbienceNode,
  luminance: LuminanceNode,
  shader: ShaderNode,
  prompt: PromptNode,
  output: OutputNode,
  brand: BrandNode,
  pdf: PDFNode,
  strategy: StrategyNode,
  brandCore: BrandCore,
  video: VideoNode,
  videoInput: VideoInputNode,
  colorExtractor: ColorExtractorNode,
  text: TextNode,
  chat: ChatNode,
  director: DirectorNode,
  nodeBuilder: NodeBuilderNode,
  custom: CustomNode,
  variables: VariablesNode,
  data: DataNode,
  batchRunner: BatchRunnerNode,
  brandBatch: BrandBatchNode,
  textureFilter: TextureFilterNode,
  studio3d: Studio3DNode,
} as const;

export const CanvasPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, subscriptionStatus, setSubscriptionStatus } = useLayout();
  const { hasAccess, isLoading: isLoadingAccess } = usePremiumAccess();
  const { t } = useTranslation();
  const canvasHeader = useCanvasHeader();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const [reactFlowInstance, setReactFlowInstance] = useState<ReactFlowInstance | null>(null);

  // React Flow state
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<FlowNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  // Log when CanvasPage component mounts
  useEffect(() => {
    if (isLocalDevelopment()) {
      console.log('[CanvasPage] 🎨 Component mounted:', {
        timestamp: new Date().toISOString(),
        isAuthenticated,
        hasAccess,
        isLoadingAccess,
      });
    }
  }, []);

  // Handle node creation from URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const type = params.get('type');
    const presetId = params.get('presetId');

    if (action === 'createNode' && type && presetId) {
      const validTypes = ['mockup', 'angle', 'texture', 'ambience', 'luminance'];

      if (validTypes.includes(type)) {
        const newNode: Node<FlowNodeData> = {
          id: generateNodeId(type),
          type: type,
          position: {
            x: window.innerWidth / 2 - 160,
            y: window.innerHeight / 2 - 100,
          },
          data: {
            selectedPreset: presetId,
            isLoading: false,
          } as any,
        };

        setNodes((nds) => nds.concat(newNode));
        toast.success(t('common.nodeCreated'));

        // Clear query params without reloading
        navigate(window.location.pathname, { replace: true });
      }
    }
  }, [navigate, setNodes, t]);

  // Use settings directly from context instead of duplicating state
  const backgroundColor = canvasHeader.backgroundColor;
  const gridColor = canvasHeader.gridColor;
  const showGrid = canvasHeader.showGrid;
  const showMinimap = canvasHeader.showMinimap;
  const showControls = canvasHeader.showControls;
  const cursorColor = canvasHeader.cursorColor;
  const brandCyan = canvasHeader.brandCyan;
  const edgeStyle = canvasHeader.edgeStyle;
  const edgeStrokeWidth = canvasHeader.edgeStrokeWidth;
  // Universal Panel State
  const [isUniversalPanelOpen, setIsUniversalPanelOpen] = useState(false);
  const [openChatNodeId, setOpenChatNodeId] = useState<string | null>(null);
  const [openDirectorNodeId, setOpenDirectorNodeId] = useState<string | null>(null);
  const chatSidebarRef = useRef<HTMLElement>(null);
  const [isLargeScreen, setIsLargeScreen] = useState(false);

  // Chat sidebar dimensions
  const CHAT_SIDEBAR_WIDTH = 400;
  const CHAT_SIDEBAR_COLLAPSED_WIDTH = 56;
  const RESIZER_WIDTH = 8;
  const [showDeleteChatNodeModal, setShowDeleteChatNodeModal] = useState(false);
  const [chatNodeToDelete, setChatNodeToDelete] = useState<string | null>(null);

  // Check screen size for resizer visibility
  useEffect(() => {
    const checkScreenSize = () => {
      setIsLargeScreen(window.innerWidth >= 1024);
    };

    checkScreenSize();
    window.addEventListener('resize', checkScreenSize);
    return () => window.removeEventListener('resize', checkScreenSize);
  }, []);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    sourceNodeId?: string;
  } | null>(null);
  const [edgeContextMenu, setEdgeContextMenu] = useState<{
    x: number;
    y: number;
    edgeId: string;
  } | null>(null);
  const [imageContextMenu, setImageContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
  } | null>(null);
  const [nodeContextMenu, setNodeContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
  } | null>(null);
  const [selectedMockup, setSelectedMockup] = useState<Mockup | null>(null);
  const [userMockups, setUserMockups] = useState<Mockup[]>([]);
  const [exportPanel, setExportPanel] = useState<{
    nodeId: string;
    nodeName: string;
    imageUrl: string | null;
    nodeType: string;
  } | null>(null);
  const [exportCanvas, setExportCanvas] = useState<HTMLCanvasElement | null>(null);
  const exportCanvasRef = React.useMemo(() => ({ current: exportCanvas }), [exportCanvas]);
  const [isSettingsLoaded, setIsSettingsLoaded] = useState(false);

  // Workflow state

  const [showSaveWorkflow, setShowSaveWorkflow] = useState(false);
  const [showMultiExportModal, setShowMultiExportModal] = useState(false);

  // Storage Limit Modal State
  const [storageLimitModal, setStorageLimitModal] = useState<{
    isOpen: boolean;
    usedMB: string;
    limitMB: string;
  }>({
    isOpen: false,
    usedMB: '0',
    limitMB: '0',
  });

  // Save Prompt Modal State
  const [savePromptModalState, setSavePromptModalState] = useState<{
    isOpen: boolean;
    prompt: string;
    initialData?: { name?: string; description?: string };
  }>({
    isOpen: false,
    prompt: '',
  });

  // Load user settings from backend and update context
  useEffect(() => {
    const loadSettings = async () => {
      if (isAuthenticated === true && !isSettingsLoaded) {
        try {
          const settings = await getCanvasSettings();
          if (settings) {
            if (settings.backgroundColor) canvasHeader.setBackgroundColor(settings.backgroundColor);
            if (settings.gridColor) canvasHeader.setGridColor(settings.gridColor);
            if (settings.showGrid !== undefined) canvasHeader.setShowGrid(settings.showGrid);
            if (settings.showMinimap !== undefined)
              canvasHeader.setShowMinimap(settings.showMinimap);
            if (settings.showControls !== undefined)
              canvasHeader.setShowControls(settings.showControls);
            if (settings.cursorColor) canvasHeader.setCursorColor(settings.cursorColor);
            if (settings.brandCyan) canvasHeader.setBrandCyan(settings.brandCyan);
            if (settings.experimentalMode !== undefined)
              canvasHeader.setExperimentalMode(settings.experimentalMode);
            setIsSettingsLoaded(true);
          }
        } catch (error) {
          console.error('Failed to load canvas settings:', error);
        }
      }
    };

    loadSettings();
  }, [isAuthenticated, isSettingsLoaded, canvasHeader]);

  const [imageFullscreenModal, setImageFullscreenModal] = useState<{
    imageUrl: string | null;
    imageBase64?: string | null;
    title?: string;
    sliders?: Array<{
      label: string;
      value: number;
      min: number;
      max: number;
      step?: number;
      onChange: (value: number) => void;
      formatValue?: (value: number) => string;
    }>;
  } | null>(null);

  // Use experimentalMode directly from context
  const experimentalMode = canvasHeader.experimentalMode;

  // Debounced settings update to backend
  const debouncedUpdateSettings = useDebouncedCallback(async (settings: any) => {
    if (isAuthenticated === true) {
      try {
        await updateCanvasSettings(settings);
      } catch (error) {
        console.error('Failed to update canvas settings on backend:', error);
      }
    }
  }, 1000);

  // Apply brandCyan color to CSS variable when it changes
  // Overrides the index.css default only while the canvas is mounted, and
  // only with a real color (the stored default 'brand-cyan' is a token name,
  // not a color). Cleanup restores the previous inline value so the accent
  // doesn't leak into the rest of the app.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isValidColor =
      typeof brandCyan === 'string' &&
      brandCyan.length > 0 &&
      typeof CSS !== 'undefined' &&
      CSS.supports('color', brandCyan);
    if (!isValidColor) return;

    const root = document.documentElement;
    const previous = root.style.getPropertyValue('--brand-cyan');
    root.style.setProperty('--brand-cyan', brandCyan);
    return () => {
      if (previous) root.style.setProperty('--brand-cyan', previous);
      else root.style.removeProperty('--brand-cyan');
    };
  }, [brandCyan]);

  // Sync selected nodes count and handle Auto-Open Logic
  const setSelectedNodesCountInContext = canvasHeader.setSelectedNodesCount;

  // Track previous selection to avoid unnecessary effect runs
  const prevSelectedNodeIdsRef = useRef<string>('');

  useEffect(() => {
    const selected = nodes.filter((n) => n.selected);
    const selectedIds = selected
      .map((n) => n.id)
      .sort()
      .join(',');

    // Always update count
    setSelectedNodesCountInContext(selected.length);

    // Only run auto-open logic if selection actually touched/changed
    if (selectedIds !== prevSelectedNodeIdsRef.current) {
      prevSelectedNodeIdsRef.current = selectedIds;

      // Auto-open panel if a mockup node is selected (prioritize global prompts)
      const hasMockup = selected.some((n) => n.type === 'mockup');
      const hasShader = selected.some((n) => n.type === 'shader');
      const hasChat = selected.some((n) => n.type === 'chat');
      const hasDirector = selected.some((n) => n.type === 'director');

      // Handle Director Node auto-open/close
      if (hasDirector) {
        const directorNode = selected.find((n) => n.type === 'director');
        if (directorNode && openDirectorNodeId !== directorNode.id) {
          setOpenDirectorNodeId(directorNode.id);
        }
      } else {
        // Close Director side panel if no Director node is selected
        if (openDirectorNodeId) {
          setOpenDirectorNodeId(null);
        }
      }

      if (hasMockup) {
        // If it's a mockup, we want to open the Community Presets panel
        canvasHeader.setActiveSidePanel('community-presets');
        setIsUniversalPanelOpen(true);
      } else {
        // If no mockup is selected, clear community-presets if it was active
        // This ensures the panel closes or switches back to regular tabs on deselection/context switch
        if (canvasHeader.activeSidePanel === 'community-presets') {
          canvasHeader.setActiveSidePanel(null);
        }

        // Handle auto-opening for other node types (shader, chat)
        if (hasShader || hasChat) {
          setIsUniversalPanelOpen(true);
        }
      }

      // Logic: If there is a chat node or active global panel, keep panel open.
      // If NO chat node, no active global panel and nothing selected, close it.
      const hasChatNode = nodes.some((n) => n.type === 'chat');
      const hasActiveGlobalPanel = !!canvasHeader.activeSidePanel;

      if (selected.length === 0 && !hasChatNode && !hasActiveGlobalPanel) {
        setIsUniversalPanelOpen(false);
      }
    }
  }, [
    nodes,
    setSelectedNodesCountInContext,
    canvasHeader.activeSidePanel,
    openDirectorNodeId,
    setOpenDirectorNodeId,
  ]);

  // Effect to auto-open the panel when activeSidePanel is set externally (e.g. from header button)
  useEffect(() => {
    if (canvasHeader.activeSidePanel) {
      setIsUniversalPanelOpen(true);
    }
  }, [canvasHeader.activeSidePanel]);

  // Persist settings to backend (localStorage is handled by context)
  useEffect(() => {
    // Update backend when settings change
    if (isAuthenticated === true) {
      debouncedUpdateSettings({
        backgroundColor,
        gridColor,
        showGrid,
        showMinimap,
        showControls,
        cursorColor,
        brandCyan,
        experimentalMode,
        edgeStyle,
        edgeStrokeWidth,
      });
    }
  }, [
    backgroundColor,
    gridColor,
    showGrid,
    showMinimap,
    showControls,
    cursorColor,
    brandCyan,
    experimentalMode,
    edgeStyle,
    edgeStrokeWidth,
    isAuthenticated,
    debouncedUpdateSettings,
  ]);

  // Drawing hook - initialize before history so we can pass drawings to it
  const drawing = useCanvasDrawing(reactFlowInstance, setNodes);

  // Hooks - initialize history first so it can be used in handlers
  const { addToHistory, handleUndo, handleRedo, resetHistory, getReferencedR2Urls } =
    useCanvasHistory(
    nodes,
    edges,
    setNodes,
    setEdges,
    drawing.drawings,
    drawing.setDrawings
  );

  // Handler functions
  const handleView = useCallback((mockup: Mockup) => {
    setSelectedMockup(mockup);
  }, []);

  const handleViewOutput = useCallback(
    (imageUrl: string) => {
      // Create a temporary mockup from imageUrl for OutputNode
      const tempMockup: Mockup = {
        _id: `temp-output-${Date.now()}`,
        imageUrl: imageUrl.startsWith('data:') ? undefined : imageUrl,
        imageBase64: imageUrl.startsWith('data:') ? imageUrl : undefined,
        prompt: t('canvas.outputImagePrompt'),
        designType: 'blank',
        tags: [],
        brandingTags: [],
        aspectRatio: '16:9',
      };
      setSelectedMockup(tempMockup);
    },
    [t]
  );

  const handleSavePrompt = useCallback(
    (prompt: string) => {
      setSavePromptModalState({
        isOpen: true,
        prompt,
        initialData: { name: t('canvasNodes.promptNode.savedPromptName') },
      });
    },
    [t]
  );

  const handleEdit = useCallback(
    (mockup: Mockup) => {
      const imageUrl = getImageUrl(mockup);
      if (imageUrl && mockup.imageBase64) {
        navigate(`/editor?image=${encodeURIComponent(mockup.imageBase64)}`);
      }
    },
    [navigate]
  );

  const handleEditOutput = useCallback(
    (imageUrl: string) => {
      // If it's already a data URL, use it; otherwise navigate with URL
      if (imageUrl.startsWith('data:')) {
        navigate(`/editor?image=${encodeURIComponent(imageUrl)}`);
      } else {
        // For R2 URLs, we'll need to fetch and convert, but for now just navigate with URL
        navigate(`/editor?imageUrl=${encodeURIComponent(imageUrl)}`);
      }
    },
    [navigate]
  );

  const handleDelete = useCallback(
    async (id: string) => {
      if (!id || !isAuthenticated) {
        return;
      }

      // Add to history before deletion
      addToHistory(nodes, edges, drawing.drawings);

      try {
        await mockupApi.delete(id);

        setNodes((prev: Node<FlowNodeData>[]) => {
          const newNodes = prev.filter((n) => {
            if (n.type === 'image') {
              return (n.data as ImageNodeData).mockup._id !== id;
            }
            return true;
          });

          // Add to history after deletion
          setTimeout(() => {
            addToHistory(newNodes, edges, drawing.drawings);
          }, 0);

          return newNodes;
        });
      } catch (err: any) {
        // Error handling is done by toast in the service, but ensure user sees feedback
        const errorMessage = err?.message || t('canvas.failedToDeleteMockup');
        toast.error(errorMessage, { duration: 5000 });
        if (isLocalDevelopment()) {
          console.error('Failed to delete mockup:', err);
        }
      }
    },
    [isAuthenticated, setNodes, nodes, edges, addToHistory, t]
  );

  const handleDuplicateNodes = useCallback(
    (nodeIds: string[]) => {
      if (!reactFlowInstance || nodeIds.length === 0) return;

      const nodesToDuplicate = nodes.filter((n) => nodeIds.includes(n.id));
      if (nodesToDuplicate.length === 0) return;

      addToHistory(nodes, edges, drawing.drawings);

      const duplicatedNodes: Node<FlowNodeData>[] = nodesToDuplicate.map((node, index) => {
        const newPosition = {
          x: node.position.x + 50 + index * 10,
          y: node.position.y + 50 + index * 10,
        };

        return {
          ...node,
          id: generateNodeId(node.type || 'node'),
          position: newPosition,
          selected: false,
          data: {
            ...node.data,
            isLoading: false,
            isGenerating: false,
            isDescribing: false,
            isAnalyzing: false,
            isGeneratingPrompt: false,
            isSuggestingPrompts: false,
            resultImageBase64: undefined,
            resultImageUrl: undefined,
          } as FlowNodeData,
        };
      });

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, ...duplicatedNodes];
        setTimeout(() => {
          addToHistory(newNodes, edges, drawing.drawings);
        }, 0);
        return newNodes;
      });

      toast.success(
        t('canvas.nodeDuplicated', {
          count: duplicatedNodes.length,
          plural: duplicatedNodes.length > 1 ? 's' : '',
        }),
        { duration: 2000 }
      );
    },
    [nodes, edges, reactFlowInstance, setNodes, addToHistory, t]
  );

  const handleDuplicate = useCallback(
    (id: string) => {
      handleDuplicateNodes([id]);
    },
    [handleDuplicateNodes]
  );

  const handleCloseViewer = () => {
    setSelectedMockup(null);
  };

  const handleExport = useCallback(() => {
    if (!contextMenu?.sourceNodeId) return;

    const node = nodes.find((n) => n.id === contextMenu.sourceNodeId);
    if (!node) return;

    let imageUrl: string | null = null;
    let nodeName = node.data.label || `${node.type}-${node.id.substring(0, 8)}`;

    // Get image URL based on node type
    if (node.type === 'image') {
      const imageData = node.data as ImageNodeData;
      imageUrl = getImageUrl(imageData.mockup) || null;
      nodeName = imageData.mockup.prompt || nodeName;
    } else if (
      node.type === 'merge' ||
      node.type === 'edit' ||
      node.type === 'upscale' ||
      node.type === 'mockup' ||
      node.type === 'angle' ||
      node.type === 'prompt'
    ) {
      const nodeData = node.data as any;
      imageUrl =
        nodeData.resultImageUrl ||
        (nodeData.resultImageBase64 ? `data:image/png;base64,${nodeData.resultImageBase64}` : null);
    } else if (node.type === 'output') {
      const outputData = node.data as OutputNodeData;
      imageUrl =
        outputData.resultImageUrl ||
        (outputData.resultImageBase64
          ? `data:image/png;base64,${outputData.resultImageBase64}`
          : null);
    } else if (node.type === 'brand') {
      const brandData = node.data as BrandNodeData;
      if (brandData.logoBase64) {
        imageUrl = brandData.logoBase64.startsWith('data:')
          ? brandData.logoBase64
          : `data:image/png;base64,${brandData.logoBase64}`;
      } else {
        imageUrl = brandData.logoImage || null;
      }
    }

    if (!imageUrl) {
      toast.error(t('canvas.noImageAvailableToExport'), { duration: 3000 });
      return;
    }

    setExportPanel({
      nodeId: node.id,
      nodeName,
      imageUrl,
      nodeType: node.type || 'unknown',
    });

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d')!.drawImage(img, 0, 0);
      setExportCanvas(c);
    };
    img.src = imageUrl;
  }, [contextMenu, nodes]);

  const {
    isLoadingProject,
    projectName,
    setProjectName,
    showMigrationModal,
    handleMigrationSave,
    handleMigrationDiscard,
    projectId,
    saveImmediately,
    saveNow,
    loadedProjectId,
    shareId,
    isCollaborative,
    canEdit,
    canView,
    linkedGuidelineId,
    setShareId,
    setIsCollaborative,
    setCanEdit,
    setCanView,
    setLinkedGuidelineId,
  } = useCanvasProject(
    isAuthenticated,
    nodes,
    edges,
    setNodes,
    setEdges,
    drawing.drawings,
    drawing.setDrawings,
    getReferencedR2Urls
  );

  // Seed undo history with the LOADED project (it was seeded with the empty
  // pre-load canvas, so the first Ctrl+Z used to wipe everything).
  useEffect(() => {
    if (!loadedProjectId) return;
    resetHistory(nodes, edges, drawing.drawings);
    // Only on load completion — not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedProjectId, resetHistory]);

  // Log when projectId changes (project loaded)
  useEffect(() => {
    if (isLocalDevelopment() && projectId) {
      console.log('[CanvasPage] 📦 Project ID available:', {
        projectId,
        projectName,
        isCollaborative,
        isLoadingProject,
        timestamp: new Date().toISOString(),
      });
    }
  }, [projectId, projectName, isCollaborative, isLoadingProject]);

  // Log when project finishes loading
  useEffect(() => {
    if (isLocalDevelopment() && !isLoadingProject && projectId) {
      console.log('[CanvasPage] ✅ Project fully loaded and ready:', {
        projectId,
        projectName,
        nodeCount: nodes.length,
        edgeCount: edges.length,
        drawingCount: drawing.drawings.length,
        isCollaborative,
        timestamp: new Date().toISOString(),
      });
    }
  }, [
    isLoadingProject,
    projectId,
    projectName,
    nodes.length,
    edges.length,
    drawing.drawings.length,
    isCollaborative,
  ]);

  // Poll for project name updates in collaborative mode
  useEffect(() => {
    if (!isCollaborative || !projectId || !isAuthenticated || isLoadingProject) {
      return;
    }

    // Poll every 5 seconds to check for name updates from other users
    const pollInterval = setInterval(async () => {
      try {
        const project = await canvasApi.getById(projectId);
        // PERSISTED value — `projectName` feeds autosave/rename, so it keeps the
        // literal sentinel. `CanvasHeader` localizes it at render time.
        const latestName = project.name || 'Untitled';

        // Only update if name changed (to avoid unnecessary re-renders)
        if (latestName !== projectName) {
          setProjectName(latestName);
        }
      } catch (error) {
        // Silently fail - don't spam console with errors
        if (isLocalDevelopment()) {
          console.warn('[CanvasPage] Failed to poll project name:', error);
        }
      }
    }, 5000); // Poll every 5 seconds

    return () => clearInterval(pollInterval);
  }, [isCollaborative, projectId, isAuthenticated, isLoadingProject, projectName, setProjectName]);

  const [isAdminOrPremium, setIsAdminOrPremium] = useState(false);
  const [othersCount, setOthersCount] = useState(0);

  // Sync project name with header context
  // Use ref to track previous value and avoid unnecessary updates
  const previousProjectNameRef = useRef<string>(projectName || '');
  const setProjectNameInContext = canvasHeader.setProjectName;
  useEffect(() => {
    // Only update if projectName actually changed
    if (previousProjectNameRef.current !== projectName) {
      previousProjectNameRef.current = projectName || '';
      setProjectNameInContext(projectName || '');
    }
  }, [projectName, setProjectNameInContext]);

  // Sync project name change handler
  // Use useCallback to prevent handler from being recreated on every render
  // Use ref to access latest projectName without causing re-renders
  const projectNameRef = useRef<string>(projectName || '');
  useEffect(() => {
    projectNameRef.current = projectName || '';
  }, [projectName]);

  const handleProjectNameChange = useCallback(
    async (newName: string) => {
      // Only update if name actually changed and is not empty
      if (!newName || typeof newName !== 'string') {
        return; // Safety check: ignore undefined/null/non-string values
      }
      const trimmedName = newName.trim();

      // Save any valid name that's different from current (including generic names with timestamps)
      if (trimmedName && trimmedName !== projectNameRef.current) {
        // Update ref immediately so saveImmediately uses the new name
        const previousName = projectNameRef.current;
        projectNameRef.current = trimmedName;

        // Update local state
        setProjectName(trimmedName);

        // Save to database immediately (don't wait for debounce)
        if (projectId && saveImmediately) {
          try {
            // Small delay to ensure state is updated
            await new Promise((resolve) => setTimeout(resolve, 50));
            await saveImmediately();
            toast.success(t('canvas.projectNameUpdated'), { duration: 1200 });
          } catch (error) {
            console.error('Failed to save project name:', error);
            toast.error(t('canvas.failedToUpdateProjectName'), {
              duration: 3000,
            });
            // Revert to previous name on error
            projectNameRef.current = previousName;
            setProjectName(previousName);
          }
        } else {
          toast.success(t('canvas.projectNameUpdated'), { duration: 1200 });
        }
      }
    },
    [setProjectName, t, projectId, saveImmediately]
  );

  const setOnProjectNameChangeInContext = canvasHeader.setOnProjectNameChange;
  const setOnExportImagesRequestInContext = canvasHeader.setOnExportImagesRequest;
  const setOnExportAllImagesRequestInContext = canvasHeader.setOnExportAllImagesRequest;

  // Handle multi-export requests
  const handleExportImagesRequest = useCallback(() => {
    setShowMultiExportModal(true);
  }, []);

  const handleExportAllImagesRequest = useCallback(async () => {
    // Collect output images from the canvas
    const imagesToExport: Array<{ url: string; name: string }> = [];

    nodes.forEach((node) => {
      let url: string | null = null;
      let name = node.data.label || `${node.type}-${node.id.substring(0, 4)}`;

      // Filter: Only select 'output' nodes or nodes with explicit result data
      if (node.type === 'output') {
        const data = node.data as any;
        url =
          data.resultImageUrl ||
          (data.resultImageBase64
            ? data.resultImageBase64.startsWith('data:')
              ? data.resultImageBase64
              : `data:image/png;base64,${data.resultImageBase64}`
            : null);
        name = data.label || name;
      } else if (
        [
          'merge',
          'edit',
          'upscale',
          'upscaleBicubic',
          'mockup',
          'angle',
          'prompt',
          'shader',
        ].includes(node.type)
      ) {
        // Only include if it has explicit result data
        const data = node.data as any;
        if (data.resultImageUrl || data.resultImageBase64) {
          url =
            data.resultImageUrl ||
            (data.resultImageBase64
              ? data.resultImageBase64.startsWith('data:')
                ? data.resultImageBase64
                : `data:image/png;base64,${data.resultImageBase64}`
              : null);
        }
      }

      if (url) {
        imagesToExport.push({ url, name });
      }
    });

    if (imagesToExport.length === 0) {
      toast.error(t('canvas.noImagesToExport'));
      return;
    }

    // Try using File System Access API for folder selection
    if ('showDirectoryPicker' in window) {
      try {
        const dirHandle = await (window as any).showDirectoryPicker();

        toast.info(t('canvas.exportingImages') + ` (${imagesToExport.length})`);

        let savedCount = 0;
        let errorCount = 0;

        const usedNames = new Set<string>();

        for (const img of imagesToExport) {
          try {
            // Fetch blob
            const response = await fetch(img.url);
            const blob = await response.blob();

            // Prepare unique filename
            const safeName = img.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
            let baseFilename = safeName || 'image';
            let filename = `${baseFilename}.png`;

            // Handle duplicates
            let counter = 1;
            while (usedNames.has(filename)) {
              filename = `${baseFilename}_${counter}.png`;
              counter++;
            }
            usedNames.add(filename);

            // Create/Get file handle
            const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();

            savedCount++;
          } catch (err) {
            console.error(`Failed to save ${img.name}:`, err);
            errorCount++;
          }
        }

        if (savedCount > 0) {
          toast.success(t('canvas.exportComplete') + ` ${savedCount} saved.`);
        }
        if (errorCount > 0) {
          toast.warning(`${errorCount} images failed to save.`);
        }
      } catch (err: any) {
        // User cancelled or API error
        if (err.name !== 'AbortError') {
          console.error('Directory selection failed:', err);
          toast.error(t('canvas.exportFailed'));
        }
      }
    } else {
      // Fallback to serial download for unsupported browsers
      toast.info(t('canvas.exportingImages') + ` (${imagesToExport.length})`);

      for (let i = 0; i < imagesToExport.length; i++) {
        const img = imagesToExport[i];
        setTimeout(async () => {
          try {
            await exportImageWithScale(img.url, 'png', 1.5, img.name);
            if (i === imagesToExport.length - 1) {
              toast.success(t('canvas.exportComplete'));
            }
          } catch (err) {
            console.error(`Failed to export ${img.name}:`, err);
          }
        }, i * 300);
      }
    }
  }, [nodes, t]);

  useEffect(() => {
    setOnProjectNameChangeInContext(() => handleProjectNameChange);
  }, [handleProjectNameChange, setOnProjectNameChangeInContext]);

  useEffect(() => {
    setOnExportImagesRequestInContext(() => handleExportImagesRequest);
  }, [handleExportImagesRequest, setOnExportImagesRequestInContext]);

  useEffect(() => {
    setOnExportAllImagesRequestInContext(() => handleExportAllImagesRequest);
  }, [handleExportAllImagesRequest, setOnExportAllImagesRequestInContext]);

  // Sync project sharing data to context
  const setProjectIdInContext = canvasHeader.setProjectId;
  const setShareIdInContext = canvasHeader.setShareId;
  const setIsCollaborativeInContext = canvasHeader.setIsCollaborative;
  const setCanEditInContext = canvasHeader.setCanEdit;
  const setCanViewInContext = canvasHeader.setCanView;
  const setOthersCountInContext = canvasHeader.setOthersCount;

  useEffect(() => {
    setProjectIdInContext(projectId || null);
  }, [projectId, setProjectIdInContext]);

  useEffect(() => {
    setShareIdInContext(shareId || null);
  }, [shareId, setShareIdInContext]);

  useEffect(() => {
    setIsCollaborativeInContext(isCollaborative);
  }, [isCollaborative, setIsCollaborativeInContext]);

  useEffect(() => {
    setCanEditInContext(canEdit || []);
  }, [canEdit, setCanEditInContext]);

  useEffect(() => {
    setCanViewInContext(canView || []);
  }, [canView, setCanViewInContext]);

  useEffect(() => {
    setOthersCountInContext(othersCount);
  }, [othersCount, setOthersCountInContext]);

  // Sync linked guideline ID to context
  const setLinkedGuidelineIdInContext = canvasHeader.setLinkedGuidelineId;
  useEffect(() => {
    setLinkedGuidelineIdInContext(linkedGuidelineId || null);
  }, [linkedGuidelineId, setLinkedGuidelineIdInContext]);

  // Handle linked guideline change from header
  const handleLinkedGuidelineChange = useCallback(
    async (id: string | null) => {
      setLinkedGuidelineId(id);
      // Save immediately when guideline changes
      if (projectId && saveImmediately) {
        try {
          await saveImmediately();
        } catch (error) {
          console.error('Failed to save linked guideline:', error);
        }
      }
    },
    [setLinkedGuidelineId, projectId, saveImmediately]
  );

  // Set up handler in context
  const setOnLinkedGuidelineChangeInContext = canvasHeader.setOnLinkedGuidelineChange;
  useEffect(() => {
    setOnLinkedGuidelineChangeInContext(() => handleLinkedGuidelineChange);
  }, [handleLinkedGuidelineChange, setOnLinkedGuidelineChangeInContext]);

  const [showProjectModal, setShowProjectModal] = useState(false);
  const [projectModalNodeId, setProjectModalNodeId] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Check if user is admin or premium (still needed for other features)
  useEffect(() => {
    const checkUserStatus = async () => {
      if (isAuthenticated) {
        try {
          const user = await authService.verifyToken();
          const hasActiveSubscription = subscriptionStatus?.hasActiveSubscription || false;
          const isAdmin = user?.isAdmin || false;
          setIsAdminOrPremium(hasActiveSubscription || isAdmin);
        } catch (error) {
          setIsAdminOrPremium(false);
        }
      } else {
        setIsAdminOrPremium(false);
      }
    };
    checkUserStatus();
  }, [isAuthenticated, subscriptionStatus]);

  // Show auth modal if user is not authenticated
  useEffect(() => {
    if (isAuthenticated === false) {
      setShowAuthModal(true);
    } else if (isAuthenticated === true) {
      setShowAuthModal(false);
    }
  }, [isAuthenticated]);

  // Collaboration hook (only used inside RoomProvider)
  const collaboration =
    isCollaborative && projectId
      ? {
          projectId,
          isCollaborative,
          nodes,
          edges,
          setNodes,
          setEdges,
          onSave: saveImmediately,
        }
      : null;

  const {
    handleEditApply,
    handleUpscale,
    handleMockupGenerate,
    handleMockupNodeDataUpdate,
    handleAngleGenerate,
    handleAngleNodeDataUpdate,
    handleUploadImage,
    handleEditNodeDataUpdate,
    handleEditNodeGenerateSmartPrompt,
    handleEditNodeSuggestPrompts,
    handleUpscaleNodeDataUpdate,
    handlePromptNodeDataUpdate,
    handleTextNodeDataUpdate,
    handleVariablesNodeDataUpdate,
    handleDataNodeDataUpdate,
    handleBatchRun,
    handleBatchCancel,
    handleBatchNodeDataUpdate,
    handleBrandBatchRun,
    handleBrandBatchCancel,
    handleBrandBatchNodeDataUpdate,
    handleNodeBuilderSendMessage,
    handleNodeBuilderSpawn,
    handleNodeBuilderUpdateData,
    handleCustomNodeExecute,
    handlersRef,
    nodesRef,
    updateNodeData,
    createOutputNodeWithSkeleton,
    updateOutputNodeWithResult,
    updateOutputNodeWithR2Url,
    uploadImageToR2Auto,
    cleanupFailedNode,
    refreshSubscriptionStatus,
  } = useCanvasNodeHandlers(
    nodes,
    edges,
    setNodes,
    setEdges,
    reactFlowInstance,
    subscriptionStatus,
    setSubscriptionStatus,
    handleView,
    handleEdit,
    handleDelete,
    addToHistory,
    projectId,
    saveImmediately,
    handleSavePrompt
  );

  // Upload imediato de base64 para R2
  useImmediateR2Upload({
    nodes,
    canvasId: projectId,
    isAuthenticated: isAuthenticated === true,
    setNodes,
    handlersRef,
    onStorageLimitError: (usedMB, limitMB) => {
      setStorageLimitModal({
        isOpen: true,
        usedMB,
        limitMB,
      });
    },
  });

  // Create edgesRef for director handler
  const edgesRef = useRef<Edge[]>(edges);
  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  // Director Node handlers
  const {
    handleDirectorAnalyze,
    handleDirectorGeneratePrompt,
    handleDirectorGenerateMockup,
    handleDirectorNodeDataUpdate,
  } = useDirectorNodeHandler({
    nodesRef,
    edgesRef,
    updateNodeData,
    setNodes,
    setEdges,
    addToHistory,
    handlersRef,
    linkedGuideline: canvasHeader.linkedGuideline,
    createOutputNodeWithSkeleton,
    updateOutputNodeWithResult,
    updateOutputNodeWithR2Url,
    uploadImageToR2Auto,
    cleanupFailedNode,
    refreshSubscriptionStatus,
  });

  // Canvas tool state
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');
  const [isToolbarCollapsed, setIsToolbarCollapsed] = useState(false);

  // Handle tool changes
  const handleToolChange = useCallback(
    (tool: CanvasTool) => {
      setActiveTool(tool);

      if (tool === 'hand') {
        // Enable pan mode (space key behavior)
        // This is handled by the space key logic in CanvasFlow
      } else if (tool === 'select') {
        // Disable drawing mode
        if (drawing.drawingState.isDrawingMode) {
          drawing.setIsDrawingMode(false);
        }
      } else if (tool === 'draw') {
        // Drawing mode is toggled by onToggleDrawing
      } else if (tool === 'type') {
        // Type tool is independent - does not activate drawing mode
        if (drawing.drawingState.isDrawingMode) {
          drawing.setIsDrawingMode(false);
        }
      } else if (tool === 'shapes') {
        // Set drawing type to shape
        drawing.setDrawingType('shape');
        if (!drawing.drawingState.isDrawingMode) {
          drawing.setIsDrawingMode(true);
        }
      }
    },
    [drawing]
  );

  // Handle drawing type change
  const handleDrawingTypeChange = useCallback(
    (type: 'freehand' | 'text' | 'shape') => {
      drawing.setDrawingType(type);
      if (type === 'text') {
        setActiveTool('type');
      } else if (type === 'shape') {
        setActiveTool('shapes');
      } else {
        setActiveTool('draw');
      }
    },
    [drawing]
  );

  // Handle shape type change
  const handleShapeTypeChange = useCallback(
    (type: 'rectangle' | 'circle' | 'line' | 'arrow') => {
      drawing.setShapeType(type);
    },
    [drawing]
  );

  // Handle color change
  const handleColorChange = useCallback(
    (color: string) => {
      drawing.setStrokeColor(color);
      drawing.setTextColor(color);
      drawing.setShapeColor(color);
      if (drawing.setShapeStrokeColor) {
        drawing.setShapeStrokeColor(color);
      }
    },
    [drawing]
  );

  // Wrappers for drawing functions that update history
  const handleStopDrawing = useCallback(() => {
    // Add to history before stopping (captures current state)
    addToHistory(nodes, edges, drawing.drawings);
    drawing.stopDrawing();
  }, [drawing, nodes, edges, addToHistory]);

  const handleDeleteSelectedDrawings = useCallback(() => {
    if (drawing.selectedDrawingIds.size > 0) {
      addToHistory(nodes, edges, drawing.drawings);
      drawing.deleteSelectedDrawings();
    }
  }, [drawing, nodes, edges, addToHistory]);

  const handleUpdateDrawingText = useCallback(
    (id: string, newText: string) => {
      // Only add to history if text actually changed
      const drawingToUpdate = drawing.drawings.find((d) => d.id === id);
      if (drawingToUpdate && drawingToUpdate.text !== newText) {
        addToHistory(nodes, edges, drawing.drawings);
      }
      drawing.updateDrawingText(id, newText);
    },
    [drawing, nodes, edges, addToHistory]
  );

  // Handle Delete key for drawings
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingTarget =
        !!target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        drawing.selectedDrawingIds.size > 0 &&
        !isTypingTarget
      ) {
        e.preventDefault();
        handleDeleteSelectedDrawings();
      }
      // Escape key to stop editing text
      if (e.key === 'Escape' && drawing.editingDrawingId) {
        drawing.stopEditingText();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [drawing, handleDeleteSelectedDrawings]);

  // Stop editing when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (drawing.editingDrawingId) {
        const target = e.target as HTMLElement;
        // Check if click is outside the text editor
        if (!target.closest('textarea, .drawing-text-editor')) {
          drawing.stopEditingText();
        }
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [drawing.editingDrawingId, drawing]);

  const nodeCreators = useCanvasNodeCreation(
    reactFlowInstance,
    nodes,
    edges,
    setNodes,
    addToHistory,
    handleView,
    handleEdit,
    handleDelete,
    handleDuplicate,
    handlersRef,
    subscriptionStatus,
    nodesRef,
    updateNodeData,
    saveImmediately,
    projectId,
    canvasHeader.linkedGuideline
  );

  const {
    addMergeNode,
    addPromptNode,
    addVideoNode,
    addBrandNode,
    addEditNode,
    addUpscaleNode,
    addUpscaleBicubicNode,
    addMockupNode,
    addAngleNode,
    addTextureNode,
    addAmbienceNode,
    addLuminanceNode,
    addShaderNode,
    addTextureFilterNode,
    addStudio3DNode,
    addColorExtractorNode,
    addImageNode,
    addOutputNode,
    handlePasteImage,
    addBrandKitNodes,
    addLogoNode,
    addPDFNode,
    addVideoInputNode,
    addStrategyNode,
    addBrandCoreNode,
    addTextNode,
    addVariablesNode,
    addDataNode,
    addBatchRunnerNode,
    addBrandBatchNode,
    addChatNode,
    addDirectorNode,
    addNodeBuilderNode,
  } = nodeCreators;

  const handleImportCommunityPreset = useCallback(
    (preset: CommunityPrompt, type: string) => {
      if (!reactFlowInstance) return;

      // Brand assets → create ImageNode with the URL already set
      if (type === 'brand-asset' && (preset as any).url) {
        const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        const nodeId = addImageNode(center);
        if (nodeId) {
          const assetUrl = (preset as any).url as string;
          const assetType = (preset as any).type as string;
          updateNodeData(nodeId, {
            mockup: {
              _id: `brand-${Date.now()}`,
              imageUrl: assetUrl,
              imageBase64: '',
              prompt: assetType === 'logo' ? 'Brand Logo' : 'Brand Asset',
              designType: assetType === 'logo' ? 'logo' : 'brand-asset',
              tags: [],
              brandingTags: [],
              aspectRatio: '1:1',
            },
          });
          setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === nodeId })));
          toast.success(t('canvas.brand_asset_added_to_canvas'));
        }
        return;
      }

      // Determine target category/type
      const targetCategory = type === 'all' ? preset.category || 'presets' : type;
      const presetType =
        preset.presetType || (targetCategory !== 'presets' ? targetCategory : null);

      // Use shared utility for smart selection/update
      const updated = applyPresetDataToNodes(nodesRef.current as any, preset, updateNodeData);

      if (updated) {
        toast.success(t('communityPresets.messages.presetApplied'));
        return;
      }

      // Default Fallback: Create new node at center of viewport if no compatible node is selected
      const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let nodeId: string | undefined;
      const nodeType =
        PRESET_TYPE_TO_NODE_TYPE[presetType || ''] ||
        PRESET_TYPE_TO_NODE_TYPE[targetCategory || ''] ||
        'prompt';

      if (nodeType === 'mockup') {
        nodeId = addMockupNode(center);
        if (nodeId) {
          updateNodeData(nodeId, {
            selectedPreset: preset.id,
            customPrompt: '', // Keep consistent with MockupNode behavior
          });
        }
      } else {
        // Default to PromptNode for other categories (3d, aesthetics, themes, prompts, etc.)
        nodeId = addPromptNode(center, {
          prompt: preset.prompt,
          model: preset.model || GEMINI_MODELS.FLASH,
        });
      }

      if (nodeId) {
        toast.success(t('communityPresets.messages.presetImported'));
        // Select the new node
        setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === nodeId })));
      }
    },
    [
      reactFlowInstance,
      addMockupNode,
      addAngleNode,
      addTextureNode,
      addAmbienceNode,
      addLuminanceNode,
      addPromptNode,
      addImageNode,
      updateNodeData,
      setNodes,
      t,
    ]
  );

  // Register handleSavePrompt in handlersRef for new nodes
  useEffect(() => {
    if (handlersRef.current) {
      handlersRef.current.handleSavePrompt = handleSavePrompt;
    }
  }, [handleSavePrompt, handlersRef]);

  // Inject handleSavePrompt into existing nodes (e.g. on load)
  useEffect(() => {
    const hasPromptNodes = nodes.some((n) => n.type === 'prompt');
    if (!hasPromptNodes) return;

    let needsUpdate = false;
    const updatedNodes = nodes.map((node) => {
      if (node.type === 'prompt') {
        const promptData = node.data as PromptNodeData;
        if (promptData.onSavePrompt !== handleSavePrompt) {
          needsUpdate = true;
          return {
            ...node,
            data: {
              ...promptData,
              onSavePrompt: handleSavePrompt,
            },
          };
        }
      }
      return node;
    });

    if (needsUpdate) {
      setNodes(updatedNodes);
    }
  }, [nodes, handleSavePrompt, setNodes]);

  const {
    onConnect,
    onConnectStart,
    onConnectEnd,
    onNodeDragStop: onNodeDragStopOriginal,
    onPaneContextMenu,
    onNodeContextMenu,
    onEdgeClick,
    onEdgeContextMenu,
    handleRemoveEdge,
  } = useCanvasEvents(
    nodes,
    edges,
    setNodes,
    setEdges,
    reactFlowWrapper,
    setContextMenu,
    setEdgeContextMenu,
    setImageContextMenu,
    setNodeContextMenu,
    addToHistory,
    reactFlowInstance,
    {
      addPromptNode,
      addTextNode,
      addStrategyNode,
      addImageNode,
    }
  );

  const handlePipelineAsset = useCallback(
    (asset: PipelineAsset) => {
      const nodeId = addImageNode();
      if (!nodeId) return;
      // Update the freshly created node with the pipeline asset's image
      setNodes((nds) =>
        nds.map((n) => {
          if (n.id !== nodeId) return n;
          return {
            ...n,
            data: {
              ...n.data,
              mockup: {
                ...(n.data as any).mockup,
                imageUrl: asset.imageUrl,
                imageBase64: asset.imageBase64,
              },
            },
          };
        })
      );
    },
    [addImageNode, setNodes]
  );

  const toolbarActions = useCanvasToolbarActions({
    nodes,
    onConnect,
    reactFlowInstance,
    creators: {
      addMergeNode,
      addPromptNode,
      addEditNode,
      addUpscaleNode,
      addMockupNode,
      addAngleNode,
      addTextureNode,
      addAmbienceNode,
      addLuminanceNode,
      addShaderNode,
      addBrandKitNodes,
      addLogoNode,
      addPDFNode,
      addStrategyNode,
      addBrandCoreNode,
      addChatNode,
      addColorExtractorNode,
      addDirectorNode,
      addTextureFilterNode,
      addStudio3DNode,
    },
  });

  const { handleAddNode } = useCanvasContextMenu({
    reactFlowWrapper,
    reactFlowInstance,
    contextMenu,
    setContextMenu,
    onConnect,
  });

  // Callback for when drag starts - set ref to prevent useEffect execution
  // Alt+drag duplicates the node in place before moving
  const onNodeDragStart = useCallback(
    (event: React.MouseEvent, node: Node<FlowNodeData>) => {
      isDraggingRef.current = true;
      if (event.altKey && node) {
        addToHistory(nodes, edges, drawing.drawings);
        const cloneId = generateNodeId(node.type || 'node');
        const clone: Node<FlowNodeData> = {
          ...node,
          id: cloneId,
          selected: false,
          data: {
            ...node.data,
            isLoading: false,
            isGenerating: false,
            isDescribing: false,
            isAnalyzing: false,
            isGeneratingPrompt: false,
            isSuggestingPrompts: false,
            resultImageBase64: undefined,
            resultImageUrl: undefined,
          } as FlowNodeData,
        };
        setNodes((nds) => [...nds, clone]);
      }
    },
    [setNodes, nodes, edges, drawing.drawings, addToHistory]
  );

  // Wrapper for onNodeDragStop - reset ref and call original handler
  const onNodeDragStop = useCallback(() => {
    isDraggingRef.current = false;
    onNodeDragStopOriginal();
  }, [onNodeDragStopOriginal]);

  // Duplicate multiple nodes deleted from here since it was moved up

  useCanvasKeyboard(
    nodes,
    edges,
    setNodes,
    setEdges,
    setContextMenu,
    handleUndo,
    handleRedo,
    addToHistory,
    handlersRef,
    drawing.drawings,
    reactFlowInstance,
    reactFlowWrapper,
    handleDuplicateNodes,
    addMockupNode,
    addPromptNode,
    addUpscaleNode,
    drawing.deleteSelectedDrawings,
    drawing.selectedDrawingIds,
    drawing.setSelectedDrawingIds,
    saveNow
  );

  usePasteImage(handlePasteImage, isAuthenticated === true);

  // Workflow handlers
  const handleSaveWorkflow = useCallback(
    async (metadata: {
      name: string;
      description: string;
      category: string;
      tags: string[];
      isPublic: boolean;
    }) => {
      try {
        await workflowApi.create({
          ...metadata,
          nodes,
          edges,
          drawings: drawing.drawings,
        });

        toast.success(t('workflows.messages.saved'));
      } catch (error: any) {
        console.error('Error saving workflow:', error);
        toast.error(error.message || t('workflows.errors.failedToSave'));
        throw error;
      }
    },
    [nodes, edges, drawing.drawings, t]
  );

  const handleLoadWorkflow = useCallback(
    (workflow: CanvasWorkflow) => {
      // Add to history before clearing
      addToHistory(nodes, edges, drawing.drawings);

      // Clear current canvas
      setNodes([]);
      setEdges([]);
      drawing.setDrawings([]);

      // Load workflow nodes, edges, and drawings
      const workflowDrawings = Array.isArray(workflow.drawings) ? workflow.drawings : [];
      setTimeout(() => {
        setNodes(workflow.nodes as Node<FlowNodeData>[]);
        setEdges(workflow.edges as Edge[]);
        drawing.setDrawings(workflowDrawings);

        // Add to history after loading
        setTimeout(() => {
          addToHistory(
            workflow.nodes as Node<FlowNodeData>[],
            workflow.edges as Edge[],
            workflowDrawings
          );
        }, 100);
      }, 50);

      // Increment usage count
      workflowApi.incrementUsage(workflow._id);

      toast.success(t('workflows.messages.loaded', { name: workflow.name }));
    },
    [nodes, edges, drawing, setNodes, setEdges, addToHistory, t]
  );

  // Expose workflow functions to header context
  const setOnSaveWorkflow = canvasHeader.setOnSaveWorkflow;
  const setOnLoadWorkflow = canvasHeader.setOnLoadWorkflow;

  useEffect(() => {
    if (setOnSaveWorkflow) {
      setOnSaveWorkflow(() => () => setShowSaveWorkflow(true));
    }
  }, [setOnSaveWorkflow]);

  // Register import handler
  const setOnImportCommunityPreset = canvasHeader.setOnImportCommunityPreset;
  useEffect(() => {
    setOnImportCommunityPreset(() => handleImportCommunityPreset);
  }, [handleImportCommunityPreset, setOnImportCommunityPreset]);

  // ── JSON Export ────────────────────────────────────────────────────────────
  const importJsonInputRef = useRef<HTMLInputElement>(null);

  const handleExportJson = useCallback(() => {
    const data = exportCanvasToJson(projectName || 'canvas', nodes, edges, drawing.drawings ?? []);
    downloadJsonFile(data, projectName || 'canvas');
    toast.success(`Exportado: ${data.meta.nodeCount} nodes, ${data.meta.edgeCount} edges`, {
      duration: 3000,
    });
  }, [projectName, nodes, edges, drawing.drawings]);

  const handleImportJson = useCallback(() => {
    importJsonInputRef.current?.click();
  }, []);

  const handleImportFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = ''; // allow reimporting same file

      try {
        const raw = await readJsonFile(file);
        if (!validateVisantJson(raw)) {
          toast.error('Arquivo inválido. Use um export .json gerado pelo Visant Canvas.', {
            duration: 5000,
          });
          return;
        }

        const newProject = await canvasApi.save(
          raw.name || file.name.replace(/\.json$/i, ''),
          raw.nodes as any,
          raw.edges as any,
          undefined,
          raw.drawings ?? []
        );

        toast.success(
          t('canvas.imported', {
            name: raw.name,
            nodes: raw.meta.nodeCount,
            edges: raw.meta.edgeCount,
          }),
          { duration: 4000 }
        );
        navigate(`/canvas/${newProject._id}`);
      } catch (err: any) {
        console.error('[CanvasPage] JSON import failed:', err);
        toast.error(
          t('canvas.import_failed', { error: err?.message ?? t('canvas.unknown_error') }),
          {
            duration: 5000,
          }
        );
      }
    },
    [navigate]
  );

  // Wire JSON export/import into header context
  useEffect(() => {
    canvasHeader.setOnExportJson(() => handleExportJson);
    canvasHeader.setOnImportJson(() => handleImportJson);
    return () => {
      canvasHeader.setOnExportJson(undefined);
      canvasHeader.setOnImportJson(undefined);
    };
  }, [
    handleExportJson,
    handleImportJson,
    canvasHeader.setOnExportJson,
    canvasHeader.setOnImportJson,
  ]);
  // ── end JSON Export ────────────────────────────────────────────────────────

  // Handle drop of images onto canvas
  const handleDropImage = useCallback(
    (image: UploadedImage, position: { x: number; y: number }) => {
      if (!reactFlowInstance) return;

      const tempMockup: Mockup = {
        _id: `temp-${Date.now()}`,
        imageBase64: image.base64,
        imageUrl: image.url,
        prompt: t('canvas.droppedImagePrompt'),
        designType: 'blank',
        tags: [],
        brandingTags: [],
        aspectRatio: '16:9',
      };

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('image'),
        type: 'image',
        position,
        data: {
          type: 'image',
          mockup: tempMockup,
          onView: handleView,
          onEdit: handleEdit,
          onDelete: handleDelete,
          onDuplicate: handleDuplicate,
          onUpload: handlersRef.current?.handleUploadImage || (() => {}),
          onResize: handlersRef.current?.handleImageNodeResize || (() => {}),
          addTextNode: addTextNode,
        } as ImageNodeData,
      };

      addToHistory(nodes, edges, drawing.drawings);

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges, drawing.drawings);
        }, 0);
        return newNodes;
      });

      // Upload para R2 será feito automaticamente pelo hook useImmediateR2Upload
      toast.success(t('canvas.imageDropped'), { duration: 2000 });
    },
    [
      reactFlowInstance,
      handleView,
      handleEdit,
      handleDelete,
      handleDuplicate,
      nodes,
      edges,
      addToHistory,
      setNodes,
      handlersRef,
      addTextNode,
      t,
    ]
  );

  // Handle Paste from Context Menu
  const handlePaste = useCallback(async () => {
    try {
      // Try to read image from clipboard
      // Use standard clipboard API which works in most modern browsers (except Firefox sometimes without user action)
      // But since this is triggered by a user click (context menu), it should work.
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          if (item.types.some((type) => type.startsWith('image/'))) {
            const blob = await item.getType(item.types.find((type) => type.startsWith('image/'))!);
            const reader = new FileReader();
            reader.onload = (e) => {
              const base64 = e.target?.result as string;
              if (reactFlowInstance) {
                const viewport = reactFlowInstance.getViewport();
                // Paste at center of viewport
                const x = (window.innerWidth / 2 - viewport.x) / viewport.zoom;
                const y = (window.innerHeight / 2 - viewport.y) / viewport.zoom;
                handleDropImage({ base64, mimeType: blob.type }, { x: x - 250, y: y - 250 }); // Offset slightly
              }
            };
            reader.readAsDataURL(blob);
            return;
          }
        }
      } catch (e) {
        // Fallback or permission error, try text
        console.log('Clipboard read failed or not supported, trying text fallback', e);
      }

      // Try to read text
      const text = await navigator.clipboard.readText();
      if (text) {
        if (reactFlowInstance) {
          const viewport = reactFlowInstance.getViewport();
          const x = (window.innerWidth / 2 - viewport.x) / viewport.zoom;
          const y = (window.innerHeight / 2 - viewport.y) / viewport.zoom;

          // Use addTextNode
          addTextNode({ x, y }, text);
          toast.success(t('canvas.textPasted'));
        }
      }
    } catch (err) {
      console.error('Paste failed:', err);
      toast.error(t('canvas.pasteFailed'));
    }
  }, [handleDropImage, addTextNode, reactFlowInstance, t]);

  // Handle drop of toolbar nodes onto canvas.
  // Keyed by `DroppableNodeType` (the toolbar item ids): a toolbar item with no
  // creator here fails tsc. Gating mirrors the toolbar's `gated(...)` props.
  const handleDropNode = useCallback(
    (nodeType: string, position: { x: number; y: number }) => {
      if (!reactFlowInstance) return;

      // CanvasFlow hands us FLOW coordinates; the creators expect client
      // (screen) coordinates and convert back with screenToFlowPosition.
      const screenPos = reactFlowInstance.flowToScreenPosition?.(position) ?? {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };
      const premium = <T,>(fn: T): T | undefined => (hasAccess ? fn : undefined);

      const creators: Record<
        DroppableNodeType,
        ((pos: { x: number; y: number }) => unknown) | undefined
      > = {
        prompt: (p) => addPromptNode(p),
        mockup: premium((p) => addMockupNode(p)),
        director: premium((p) => addDirectorNode(p)),
        merge: premium((p) => addMergeNode(p)),
        upscale: premium((p) => addUpscaleNode(p)),
        angle: premium((p) => addAngleNode(p)),
        studio3d: premium((p) => addStudio3DNode(p)),
        shader: (p) => addShaderNode(p),
        brandBatch: (p) => addBrandBatchNode(p),
        chat: premium((p) => addChatNode(p)),
        ambience: premium((p) => addAmbienceNode(p)),
        luminance: premium((p) => addLuminanceNode(p)),
        texture: premium((p) => addTextureNode(p)),
        textureFilter: premium((p) => addTextureFilterNode(p)),
        nodeBuilder: premium((p) => addNodeBuilderNode(p)),
        brandCore: premium((p) => addBrandCoreNode(p)),
        brandkit: premium((p) => addBrandKitNodes(p)),
        colorExtractor: (p) => addColorExtractorNode(p),
        pdf: premium((p) => addPDFNode(p)),
        strategy: premium((p) => addStrategyNode(p)),
      };

      const create = isValidDroppableNodeType(nodeType) ? creators[nodeType] : undefined;
      if (create) {
        create(screenPos);
      } else {
        console.warn(`Unknown or unavailable node type: ${nodeType}`);
      }
    },
    [
      reactFlowInstance,
      hasAccess,
      addPromptNode,
      addMockupNode,
      addDirectorNode,
      addMergeNode,
      addUpscaleNode,
      addAngleNode,
      addStudio3DNode,
      addShaderNode,
      addBrandBatchNode,
      addChatNode,
      addAmbienceNode,
      addLuminanceNode,
      addTextureNode,
      addTextureFilterNode,
      addNodeBuilderNode,
      addBrandCoreNode,
      addBrandKitNodes,
      addColorExtractorNode,
      addPDFNode,
      addStrategyNode,
    ]
  );

  /**
   * Resets all context menu states to null.
   */
  const closeAllMenus = useCallback(() => {
    setContextMenu(null);
    setEdgeContextMenu(null);
    setImageContextMenu(null);
    setNodeContextMenu(null);
  }, [setContextMenu, setEdgeContextMenu, setImageContextMenu, setNodeContextMenu]);

  // Effect to close context menus when clicking outside or pressing Escape
  useEffect(() => {
    const isAnyMenuOpen = !!(contextMenu || edgeContextMenu || imageContextMenu || nodeContextMenu);
    if (!isAnyMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      // Don't close if clicking on a context menu or its children
      if (!target.closest('[data-context-menu]')) {
        closeAllMenus();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeAllMenus();
      }
    };

    // Use mousedown for immediate response and to avoid conflicts with menu button clicks
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu, edgeContextMenu, imageContextMenu, nodeContextMenu, closeAllMenus]);

  // Wrapper for onNodesChange - onNodeDragStop handles history for drag operations
  // This wrapper is kept simple to avoid duplicate history entries
  const handleNodesChange = useCallback(
    (changes: any[]) => {
      // Apply changes immediately - history is handled by onNodeDragStop for drag operations
      onNodesChange(changes);
    },
    [onNodesChange]
  );

  // Handler to update MergeNode data
  const handleMergeNodeDataUpdate = useCallback(
    (nodeId: string, newData: Partial<MergeNodeData>) => {
      setNodes((nds: Node<FlowNodeData>[]) =>
        nds.map((n: Node<FlowNodeData>) =>
          n.id === nodeId && n.type === 'merge'
            ? ({
                ...n,
                data: {
                  ...(n.data as MergeNodeData),
                  ...newData,
                } as MergeNodeData,
              } as Node<FlowNodeData>)
            : n
        )
      );
    },
    [setNodes]
  );

  // Handler to update ImageNode data
  const handleImageNodeDataUpdate = useCallback(
    (nodeId: string, newData: Partial<ImageNodeData>) => {
      setNodes((nds: Node<FlowNodeData>[]) =>
        nds.map((n: Node<FlowNodeData>) =>
          n.id === nodeId && n.type === 'image'
            ? ({
                ...n,
                data: {
                  ...(n.data as ImageNodeData),
                  ...newData,
                } as ImageNodeData,
              } as Node<FlowNodeData>)
            : n
        )
      );
    },
    [setNodes]
  );

  // Unified handlers for ImageNode and OutputNode
  const {
    handleDownload,
    handleExport: handleImageExport,
    handleFullscreen,
    handleCopy,
    handleCopyPNG,
    handleEditWithPrompt,
    handleDelete: handleImageNodeDelete,
    handleDuplicate: handleImageNodeDuplicate,
    handleImageLike,
    handleImageDescribe,
    handleOutputLike,
  } = useImageNodeHandlers({
    imageContextMenu,
    nodes,
    edges,
    setNodes,
    setEdges,
    setExportPanel,
    reactFlowInstance,
    reactFlowWrapper,
    addToHistory,
    addPromptNode,
    onConnect,
    onNodesChange,
    isAuthenticated,
    handleImageNodeDataUpdate,
    handleView,
    handleEdit,
    onDeleteMockup: handleDelete,
    handlersRef,
    t,
  });

  // Handler for Brand Kit feature - creates MockupNodes and generates images
  const handleBrandKit = useCallback(
    async (nodeId: string, presetIds: string[]) => {
      if (isLocalDevelopment()) {
        console.log('[handleBrandKit] Called with:', { nodeId, presetIds });
      }

      if (!reactFlowInstance || presetIds.length === 0) {
        if (isLocalDevelopment()) {
          console.warn('[handleBrandKit] Missing reactFlowInstance or no presetIds');
        }
        return;
      }

      const sourceNode = nodes.find((n) => n.id === nodeId);
      if (!sourceNode || (sourceNode.type !== 'image' && sourceNode.type !== 'output')) {
        if (isLocalDevelopment()) {
          console.error('[handleBrandKit] Source node not found or invalid type:', {
            nodeId,
            sourceNode,
          });
        }
        toast.error(t('canvas.sourceNodeNotFound'), { duration: 3000 });
        return;
      }

      if (isLocalDevelopment()) {
        console.log('[handleBrandKit] Source node found:', {
          nodeId,
          position: sourceNode.position,
          type: sourceNode.type,
        });
      }

      // Get image base64 from ImageNode or OutputNode
      let imageBase64: string | undefined;

      if (sourceNode.type === 'image') {
        const imageData = sourceNode.data as ImageNodeData;
        if (imageData.mockup?.imageBase64) {
          const base64 = imageData.mockup.imageBase64.trim();
          imageBase64 = base64.startsWith('data:') ? base64.split(',')[1] || base64 : base64;
        } else {
          // Try to get from URL
          const imageUrl = getImageUrl(imageData.mockup);
          if (imageUrl) {
            try {
              const { normalizeImageToBase64 } = await import('../services/reactFlowService');
              // Use base64 fallback if available (from mockup.imageBase64)
              const base64Fallback = imageData.mockup.imageBase64;
              imageBase64 = await normalizeImageToBase64(imageUrl, base64Fallback);
            } catch (error: any) {
              if (isLocalDevelopment()) {
                console.error('[handleBrandKit] Failed to load image from URL:', error);
              }
              toast.error(error?.message || t('canvas.failedToLoadImage'), { duration: 3000 });
              return;
            }
          }
        }
      } else if (sourceNode.type === 'output') {
        const outputData = sourceNode.data as OutputNodeData;
        // Get base64 from OutputNode
        if (outputData.resultImageBase64) {
          const base64 = outputData.resultImageBase64.trim();
          imageBase64 = base64.startsWith('data:') ? base64.split(',')[1] || base64 : base64;
        } else if (outputData.resultImageUrl) {
          // Try to get from URL
          try {
            const { normalizeImageToBase64 } = await import('../services/reactFlowService');
            imageBase64 = await normalizeImageToBase64(
              outputData.resultImageUrl,
              outputData.resultImageBase64
            );
          } catch (error: any) {
            if (isLocalDevelopment()) {
              console.error('[handleBrandKit] Failed to load image from URL:', error);
            }
            toast.error(error?.message || t('canvas.failedToLoadImage'), { duration: 3000 });
            return;
          }
        }
      }

      if (!imageBase64) {
        if (isLocalDevelopment()) {
          console.error('[handleBrandKit] No image data available');
        }
        toast.error(t('canvas.noImageDataAvailable'), { duration: 3000 });
        return;
      }

      if (isLocalDevelopment()) {
        console.log('[handleBrandKit] Image data loaded, length:', imageBase64.length);
      }

      // Prepare image as base64 string for generation
      const imageInput = imageBase64.startsWith('data:')
        ? imageBase64
        : `data:image/png;base64,${imageBase64}`;

      // Create MockupNodes in a horizontal grid
      const mockupNodeIds: { id: string; presetId: string }[] = [];
      const gridOffsetX = 320; // Horizontal spacing between nodes
      const startX = sourceNode.position.x + gridOffsetX;
      const startY = sourceNode.position.y;

      if (isLocalDevelopment()) {
        console.log('[handleBrandKit] Starting node creation at:', {
          startX,
          startY,
          count: presetIds.length,
        });
      }

      // Add to history before making changes
      addToHistory(nodes, edges, drawing.drawings);

      // Create nodes directly with flow coordinates - build all nodes first
      const newNodes: Node<FlowNodeData>[] = [];

      for (let i = 0; i < presetIds.length; i++) {
        const presetId = presetIds[i];
        const nodePosition = {
          x: startX + i * gridOffsetX,
          y: startY,
        };

        if (isLocalDevelopment()) {
          console.log(
            `[handleBrandKit] Preparing node ${i + 1}/${presetIds.length} for preset:`,
            presetId,
            'at position:',
            nodePosition
          );
        }

        // Create MockupNode directly with flow coordinates
        const newNodeId = generateNodeId('mockup');
        const newNode: Node<FlowNodeData> = {
          id: newNodeId,
          type: 'mockup',
          position: nodePosition,
          draggable: true,
          connectable: true,
          selectable: true,
          data: {
            type: 'mockup',
            selectedPreset: presetId,
            userMockups: userMockups,
            onGenerate: handlersRef.current?.handleMockupGenerate || (() => Promise.resolve()),
            onUpdateData: handlersRef.current?.handleMockupNodeDataUpdate || (() => {}),
            onAddMockupNode: () => {
              // This will be set by CanvasPage when node is updated
            },
          } as MockupNodeData,
        };

        mockupNodeIds.push({ id: newNodeId, presetId });
        newNodes.push(newNode);
      }

      // Add all nodes at once
      setNodes((nds: Node<FlowNodeData>[]) => {
        if (isLocalDevelopment()) {
          console.log(`[handleBrandKit] Adding ${newNodes.length} nodes to canvas`);
        }
        return [...nds, ...newNodes];
      });

      // Create edges after nodes are added
      setTimeout(() => {
        for (const { id: mockupNodeId } of mockupNodeIds) {
          if (isLocalDevelopment()) {
            console.log(`[handleBrandKit] Creating edge from ${nodeId} to ${mockupNodeId}`);
          }
          onConnect({
            source: nodeId,
            target: mockupNodeId,
            sourceHandle: 'output-1',
            targetHandle: 'input-1',
          } as any);
        }
      }, 200);

      if (isLocalDevelopment()) {
        console.log(
          '[handleBrandKit] Created nodes:',
          mockupNodeIds.map((m) => m.id)
        );
      }

      // Wait for edges to be created and nodes to be updated, then trigger generation
      setTimeout(
        async () => {
          if (isLocalDevelopment()) {
            console.log('[handleBrandKit] Starting generation for', mockupNodeIds.length, 'nodes');
          }

          // Use functional update to get latest nodes state
          setNodes((currentNodes: Node<FlowNodeData>[]) => {
            for (const { id: mockupNodeId, presetId } of mockupNodeIds) {
              const mockupNode = currentNodes.find((n) => n.id === mockupNodeId);

              if (
                mockupNode &&
                mockupNode.type === 'mockup' &&
                handlersRef.current?.handleMockupGenerate
              ) {
                if (isLocalDevelopment()) {
                  console.log(
                    `[handleBrandKit] Triggering generation for node ${mockupNodeId} with preset ${presetId}`
                  );
                }

                // Trigger generation asynchronously
                Promise.resolve().then(async () => {
                  try {
                    await handlersRef.current.handleMockupGenerate(
                      mockupNodeId,
                      imageInput,
                      presetId,
                      undefined, // selectedColors
                      false, // withHuman
                      undefined // customPrompt
                    );
                    if (isLocalDevelopment()) {
                      console.log(`[handleBrandKit] Generation completed for node ${mockupNodeId}`);
                    }
                  } catch (error: any) {
                    if (isLocalDevelopment()) {
                      console.error(
                        `[handleBrandKit] Failed to generate mockup for node ${mockupNodeId}:`,
                        error
                      );
                    }
                    toast.error(t('canvas.failedToGenerateMockup', { presetId }), {
                      duration: 3000,
                    });
                  }
                });
              } else {
                if (isLocalDevelopment()) {
                  console.warn(`[handleBrandKit] Cannot generate for node ${mockupNodeId}:`, {
                    nodeExists: !!mockupNode,
                    nodeType: mockupNode?.type,
                    hasHandler: !!handlersRef.current?.handleMockupGenerate,
                  });
                }
              }
            }
            return currentNodes; // Return unchanged nodes (we're just using this to access latest state)
          });
        },
        600 + presetIds.length * 100
      ); // Wait longer for all nodes and edges to be created

      toast.success(
        t('canvas.creatingMockups', {
          count: presetIds.length,
          plural: presetIds.length > 1 ? 's' : '',
        }),
        { duration: 2000 }
      );
    },
    [reactFlowInstance, nodes, edges, addMockupNode, onConnect, handlersRef, addToHistory, setNodes]
  );

  // Handler to remove edge from PromptNode
  const handlePromptRemoveEdge = useCallback(
    (nodeId: string, targetHandle: 'input-1' | 'input-2' | 'input-3' | 'input-4') => {
      addToHistory(nodes, edges, drawing.drawings);

      setEdges((eds: Edge[]) => {
        const edgeToRemove = eds.find(
          (e) => e.target === nodeId && e.targetHandle === targetHandle
        );

        if (!edgeToRemove) {
          return eds;
        }

        const newEdges = eds.filter((e) => e.id !== edgeToRemove.id);

        setTimeout(() => {
          addToHistory(nodes, newEdges, drawing.drawings);
        }, 0);

        return newEdges;
      });
    },
    [nodes, edges, setEdges, addToHistory]
  );

  // Handler to open ChatNode sidebar
  const handleChatOpenSidebar = useCallback((nodeId: string) => {
    setOpenChatNodeId(nodeId);
  }, []);

  // Handler to open DirectorNode sidebar
  const handleDirectorOpenSidebar = useCallback((nodeId: string) => {
    setOpenDirectorNodeId(nodeId);
  }, []);

  // Perform actual node deletion
  const performNodeDeletion = useCallback(
    async (nodeId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;

      trackCanvasEvent('node_deleted', node.type, projectId);
      addToHistory(nodes, edges);

      // If it's a ChatNode, clear history before deleting
      if (node.type === 'chat') {
        const chatData = node.data as ChatNodeData;
        if (chatData.onClearHistory && chatData.messages && chatData.messages.length > 0) {
          chatData.onClearHistory(nodeId);
        }
      }

      // Check if the image is liked (should be preserved in R2 for MyOutputsPage)
      const nodeData = node.data as any;
      const isLiked = nodeData.isLiked === true || nodeData.mockup?.isLiked === true;

      // Coletar todas as URLs do R2 que precisam ser deletadas
      const urlsToDelete = collectR2UrlsForDeletion(node, isLiked);

      // Deletar todas as URLs do R2
      if (urlsToDelete.length > 0) {
        await Promise.allSettled(urlsToDelete.map((url) => canvasApi.deleteImageFromR2(url))).catch(
          (error) => {
            if (isLocalDevelopment()) {
              console.error('Failed to delete some files from R2:', error);
            }
          }
        );
      }

      const nodeIdsToRemove = new Set([nodeId]);
      const newNodes = nodes.filter((n) => !nodeIdsToRemove.has(n.id));
      const newEdges = edges.filter(
        (e) => !nodeIdsToRemove.has(e.source) && !nodeIdsToRemove.has(e.target)
      );

      // Clear openChatNodeId if the deleted node was the open one
      if (openChatNodeId === nodeId) {
        setOpenChatNodeId(null);
      }

      // Clear openDirectorNodeId if the deleted node was the open one
      if (openDirectorNodeId === nodeId) {
        setOpenDirectorNodeId(null);
      }

      setNodes(newNodes);
      setEdges(newEdges);

      setTimeout(() => {
        addToHistory(newNodes, newEdges, drawing.drawings);
      }, 0);

      toast.success(t('canvas.nodeDeleted'), { duration: 2000 });
    },
    [nodes, edges, setNodes, setEdges, addToHistory, openChatNodeId, setOpenChatNodeId, t]
  );

  // Handler to delete node by ID (used by NodeContainer delete button)
  const handleDeleteNodeById = useCallback(
    async (nodeId: string) => {
      const node = nodes.find((n) => n.id === nodeId);
      if (!node) return;

      // If it's a ChatNode, show confirmation modal first
      if (node.type === 'chat') {
        setChatNodeToDelete(nodeId);
        setShowDeleteChatNodeModal(true);
        return;
      }

      // For other node types, delete directly
      await performNodeDeletion(nodeId);
    },
    [nodes, performNodeDeletion]
  );

  // Update node data with handlers - always ensure handlers are attached
  const lastSubscriptionStatusRef = useRef(subscriptionStatus);
  const isUpdatingRef = useRef(false);
  const previousNodesRef = useRef<Node<FlowNodeData>[]>(nodes);
  const previousEdgesRef = useRef<Edge[]>(edges);
  const isDraggingRef = useRef(false);
  const draggingNodeIdRef = useRef<string | null>(null);
  const lastPresenceUpdateRef = useRef<{ nodeId: string; x: number; y: number } | null>(null);

  useEffect(() => {
    // Guard against infinite loops - prevent concurrent updates
    if (isUpdatingRef.current) {
      return;
    }

    // Skip execution during drag - will run once when drag ends
    if (isDraggingRef.current) {
      return;
    }

    // Check if nodes/edges actually changed by comparing references
    // This helps prevent unnecessary updates when the array reference changes but content is the same
    const nodesChanged = previousNodesRef.current !== nodes;
    const edgesChanged = previousEdgesRef.current !== edges;

    // Ignore changes that are only slider property updates (to prevent loops during shader editing)
    if (
      nodesChanged &&
      previousNodesRef.current &&
      nodes.length === previousNodesRef.current.length
    ) {
      const sliderProperties = [
        'ditherIntensity',
        'threshold',
        'ditherPixelSize',
        'dotSize',
        'angle',
        'contrast',
        'spacing',
        'halftoneThreshold',
        'tapeWaveIntensity',
        'tapeCreaseIntensity',
        'switchingNoiseIntensity',
        'bloomIntensity',
        'acBeatIntensity',
        'matrixSize',
        'bias',
      ];

      let onlySliderChanges = true;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const prevNode = previousNodesRef.current[i];

        if (!prevNode || node.id !== prevNode.id || node.type !== prevNode.type) {
          onlySliderChanges = false;
          break;
        }

        // Check if only slider properties changed
        if (node.type === 'shader') {
          const nodeData = node.data as any;
          const prevNodeData = prevNode.data as any;

          // Compare all properties except slider properties
          const allKeys = new Set([...Object.keys(nodeData), ...Object.keys(prevNodeData)]);
          for (const key of allKeys) {
            if (!sliderProperties.includes(key) && nodeData[key] !== prevNodeData[key]) {
              onlySliderChanges = false;
              break;
            }
          }
          if (!onlySliderChanges) break;
        } else {
          // For non-shader nodes, check if data actually changed
          if (JSON.stringify(node.data) !== JSON.stringify(prevNode.data)) {
            onlySliderChanges = false;
            break;
          }
        }

        // Check position changes
        if (node.position.x !== prevNode.position.x || node.position.y !== prevNode.position.y) {
          onlySliderChanges = false;
          break;
        }
      }

      // If only slider properties changed, skip the update to prevent loops
      if (onlySliderChanges && !edgesChanged) {
        previousNodesRef.current = nodes;
        return;
      }
    }

    // Check if any node is currently loading/generating
    const hasNodesLoading = nodes.some((n) => (n.data as any)?.isLoading === true);

    // Check if loading just finished (transition from loading to not loading)
    let loadingJustFinished = false;
    if (
      nodesChanged &&
      previousNodesRef.current &&
      nodes.length === previousNodesRef.current.length
    ) {
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const prevNode = previousNodesRef.current[i];

        if (prevNode && node.id === prevNode.id) {
          const prevLoading = (prevNode.data as any)?.isLoading ?? false;
          const currLoading = (node.data as any)?.isLoading ?? false;

          // Detect loading finished: true -> false
          if (prevLoading === true && currLoading === false) {
            loadingJustFinished = true;
            break;
          }
        }
      }
    }

    // Skip updates during active loading/generation
    // Only allow updates when:
    // 1. Loading just finished (to process final state), OR
    // 2. No nodes are loading AND edges changed (structural changes), OR
    // 3. No nodes are loading AND node count/structure changed (new/removed nodes)
    if (hasNodesLoading && !loadingJustFinished) {
      // During loading, only process if there are structural changes
      const structuralChange =
        edgesChanged || // Edges changed
        !previousNodesRef.current || // No previous state
        nodes.length !== previousNodesRef.current.length || // Node count changed
        nodes.some((node, index) => {
          const prevNode = previousNodesRef.current[index];
          return !prevNode || node.id !== prevNode.id || node.type !== prevNode.type;
        }); // Node structure changed

      if (!structuralChange) {
        // No structural changes during loading - skip update
        // Update refs to prevent future triggers
        if (nodesChanged) {
          previousNodesRef.current = nodes;
        }
        return;
      }
    }

    if (import.meta.env.DEV && isLocalDevelopment()) {
      console.log('[CanvasPage] useEffect triggered - updating nodes', {
        nodesCount: nodes.length,
        edgesCount: edges.length,
        hasNodesLoading,
        loadingJustFinished,
      });
    }

    if (lastSubscriptionStatusRef.current !== subscriptionStatus) {
      lastSubscriptionStatusRef.current = subscriptionStatus;
    }

    // Always check and update handlers for all nodes
    setNodes((nds: Node<FlowNodeData>[]) => {
      // Check if any nodes need handlers to be attached
      const hasNodesNeedingHandlers = nds.some(
        (n) =>
          (n.type === 'merge' &&
            (!(n.data as MergeNodeData).onGenerate ||
              !(n.data as MergeNodeData).onGeneratePrompt ||
              !(n.data as MergeNodeData).onUpdateData ||
              !handlersRef.current?.handleMergeGenerate ||
              !handlersRef.current?.handleMergeGeneratePrompt)) ||
          (n.type === 'prompt' &&
            (!(n.data as PromptNodeData).onGenerate ||
              !(n.data as PromptNodeData).onUpdateData ||
              !handlersRef.current?.handlePromptGenerate)) ||
          (n.type === 'edit' &&
            (!(n.data as EditNodeData).onApply ||
              !(n.data as EditNodeData).onUpdateData ||
              !handlersRef.current?.handleEditApply ||
              (n.data as EditNodeData).subscriptionStatus !== subscriptionStatus)) ||
          (n.type === 'upscale' &&
            (!(n.data as UpscaleNodeData).onUpscale ||
              !(n.data as UpscaleNodeData).onUpdateData ||
              !handlersRef.current?.handleUpscale)) ||
          (n.type === 'mockup' &&
            (!(n.data as any).onGenerate ||
              !(n.data as any).onUpdateData ||
              !handlersRef.current?.handleMockupGenerate ||
              !mockupArraysEqual((n.data as any).userMockups, userMockups))) ||
          (n.type === 'image' &&
            (!(n.data as ImageNodeData).onUpload ||
              !(n.data as ImageNodeData).onView ||
              !(n.data as ImageNodeData).addTextNode ||
              !handlersRef.current?.handleUploadImage)) ||
          (n.type === 'brand' &&
            (!(n.data as BrandNodeData).onAnalyze ||
              !(n.data as BrandNodeData).onUploadLogo ||
              !(n.data as BrandNodeData).onUpdateData ||
              !handlersRef.current?.handleBrandAnalyze)) ||
          (n.type === 'strategy' &&
            (!(n.data as StrategyNodeData).onOpenProjectModal ||
              !(n.data as StrategyNodeData).onGenerate ||
              !(n.data as StrategyNodeData).onGenerateSection ||
              !(n.data as StrategyNodeData).onGenerateAll ||
              !(n.data as StrategyNodeData).onInitialAnalysis ||
              !(n.data as StrategyNodeData).onCancelGeneration ||
              !(n.data as StrategyNodeData).onGeneratePDF ||
              !(n.data as StrategyNodeData).onSave ||
              !(n.data as StrategyNodeData).onUpdateData ||
              !handlersRef.current?.handleStrategyNodeGenerate ||
              !handlersRef.current?.handleStrategyNodeDataUpdate)) ||
          (n.type === 'brandCore' &&
            (!(n.data as BrandCoreData).onAnalyze ||
              !(n.data as BrandCoreData).onUpdateData ||
              !(n.data as BrandCoreData).onUploadPdfToR2 ||
              !(n.data as BrandCoreData).onCancelAnalyze ||
              !handlersRef.current?.handleBrandCoreAnalyze ||
              !handlersRef.current?.handleBrandCoreDataUpdate ||
              !handlersRef.current?.handleBrandCoreUploadPdfToR2 ||
              !handlersRef.current?.handleBrandCoreCancelAnalyze)) ||
          (n.type === 'chat' &&
            (!(n.data as ChatNodeData).onSendMessage ||
              !(n.data as ChatNodeData).onUpdateData ||
              !(n.data as ChatNodeData).onClearHistory ||
              !(n.data as ChatNodeData).onAddPromptNode ||
              !(n.data as ChatNodeData).onCreateNode ||
              !(n.data as ChatNodeData).onOpenSidebar ||
              !handlersRef.current?.handleChatSendMessage ||
              !handlersRef.current?.handleChatUpdateData)) ||
          (n.type === 'director' &&
            (!(n.data as DirectorNodeData).onAnalyze ||
              !(n.data as DirectorNodeData).onGeneratePrompt ||
              !(n.data as DirectorNodeData).onUpdateData ||
              !(n.data as DirectorNodeData).onOpenSidePanel)) ||
          (n.type === 'nodeBuilder' &&
            (!(n.data as NodeBuilderData).onSendMessage ||
              !(n.data as NodeBuilderData).onSpawnCustomNode ||
              !(n.data as NodeBuilderData).onUpdateData))
      );

      // Check if there are edges connected to nodes that need image synchronization
      // This ensures we always sync images when edges change, even if handlers are already present
      const nodeTypesNeedingImageSync = [
        'edit',
        'mockup',
        'prompt',
        'upscale',
        'upscaleBicubic',
        'merge',
        'director',
      ] as const;
      const hasEdgesNeedingImageSync = edges.some((edge) => {
        const targetNode = nds.find((n) => n.id === edge.target);
        return (
          targetNode &&
          nodeTypesNeedingImageSync.includes(
            targetNode.type as (typeof nodeTypesNeedingImageSync)[number]
          )
        );
      });

      // Only return early if:
      // 1. No nodes need handlers, AND
      // 2. No edges need image synchronization, AND
      // 3. Handlers are available
      // This ensures image sync always happens when edges change
      if (!hasNodesNeedingHandlers && !hasEdgesNeedingImageSync && handlersRef.current) {
        return nds;
      }

      // Only update if handlers are available
      if (!handlersRef.current) {
        return nds;
      }

      let hasChanges = false;
      const updatedNodes = nds.map((n: Node<FlowNodeData>) => {
        if (n.type === 'merge') {
          const mergeData = n.data as MergeNodeData;
          // Calculate connected images - prioritize base64 for better thumbnail display
          const connectedImages = edges
            .filter((e) => e.target === n.id)
            .map((e) => {
              const sourceNode = nds.find((node) => node.id === e.source);
              return sourceNode ? getImageFromSourceNode(sourceNode) : null;
            })
            .filter(
              (img): img is string => img !== null && typeof img === 'string' && img.length > 0
            );

          const needsUpdate =
            !mergeData.onGenerate ||
            !mergeData.onGeneratePrompt ||
            !mergeData.onUpdateData ||
            !arraysEqual(mergeData.connectedImages, connectedImages) ||
            !handlersRef.current?.handleMergeGenerate ||
            !handlersRef.current?.handleMergeGeneratePrompt;

          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...mergeData,
                onGenerate: handlersRef.current.handleMergeGenerate,
                onGeneratePrompt: handlersRef.current.handleMergeGeneratePrompt,
                onUpdateData: handleMergeNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImages,
                model: mergeData.model || GEMINI_MODELS.FLASH,
              } as MergeNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'prompt') {
          const promptData = n.data as PromptNodeData;

          // Get images by handle (input-1, input-2, input-3, input-4)
          const image1Edge = edges.find((e) => e.target === n.id && e.targetHandle === 'input-1');
          const image2Edge = edges.find((e) => e.target === n.id && e.targetHandle === 'input-2');
          const image3Edge = edges.find((e) => e.target === n.id && e.targetHandle === 'input-3');
          const image4Edge = edges.find((e) => e.target === n.id && e.targetHandle === 'input-4');

          // Determine max handles based on model
          const model = promptData.model || GEMINI_MODELS.FLASH;
          const maxHandles = model === GEMINI_MODELS.PRO ? 4 : 2;

          // Helper function to get image from edge
          const getImageFromEdge = (edge: Edge | undefined) => {
            if (!edge) return null;
            const sourceNode = nds.find((node) => node.id === edge.source);
            return sourceNode ? getImageFromSourceNode(sourceNode) : null;
          };

          const connectedImage1 = getImageFromEdge(image1Edge);
          const connectedImage2 = getImageFromEdge(image2Edge);
          const connectedImage3 = maxHandles >= 3 ? getImageFromEdge(image3Edge) : null;
          const connectedImage4 = maxHandles >= 4 ? getImageFromEdge(image4Edge) : null;

          // Check if images changed - always update if edges exist or images changed
          // Use explicit undefined for comparison to properly detect when edges are removed
          const currentImage1 = promptData.connectedImage1 ?? undefined;
          const currentImage2 = promptData.connectedImage2 ?? undefined;
          const currentImage3 = promptData.connectedImage3 ?? undefined;
          const currentImage4 = promptData.connectedImage4 ?? undefined;

          const newImage1 = connectedImage1 ?? undefined;
          const newImage2 = connectedImage2 ?? undefined;
          const newImage3 = connectedImage3 ?? undefined;
          const newImage4 = connectedImage4 ?? undefined;

          // Detect changes: compare current vs new, handling undefined cases
          const imagesChanged =
            currentImage1 !== newImage1 ||
            currentImage2 !== newImage2 ||
            currentImage3 !== newImage3 ||
            currentImage4 !== newImage4;

          const hasConnectedEdges = !!image1Edge || !!image2Edge || !!image3Edge || !!image4Edge;
          const hasImagesToClear =
            !hasConnectedEdges &&
            (currentImage1 !== undefined ||
              currentImage2 !== undefined ||
              currentImage3 !== undefined ||
              currentImage4 !== undefined);

          // Always update if:
          // 1. Images changed (connected or disconnected)
          // 2. Edges exist but images aren't set
          // 3. Edges removed but images still present (needs cleanup)
          // 4. Handlers missing
          const hasAnyConnectedImage = newImage1 || newImage2 || newImage3 || newImage4;

          // Check for connected BrandNode or BrandCore and extract brand identity
          let connectedBrandIdentity = getConnectedBrandIdentity(n.id, nds, edges);

          // Also check for BrandCore connections (smart handle)
          const brandCoreEdge = edges.find(
            (e) => e.target === n.id && e.sourceHandle === 'prompt-output'
          );
          if (brandCoreEdge && !connectedBrandIdentity) {
            const brandCoreNode = nds.find((node) => node.id === brandCoreEdge.source);
            if (brandCoreNode?.type === 'brandCore') {
              const brandCoreData = brandCoreNode.data as any;
              if (brandCoreData.brandIdentity) {
                connectedBrandIdentity = brandCoreData.brandIdentity;
              }
            }
          }

          const brandIdentityChanged =
            JSON.stringify(promptData.connectedBrandIdentity) !==
            JSON.stringify(connectedBrandIdentity);

          // Check if connected BrandNode or BrandCore has PDF
          let hasPdfIdentity = false;
          const brandEdges = edges.filter((e) => e.target === n.id);
          for (const edge of brandEdges) {
            const sourceNode = nds.find((node) => node.id === edge.source);
            if (sourceNode?.type === 'brand') {
              const brandData = sourceNode.data as BrandNodeData;
              if (
                brandData.identityFileType === 'pdf' &&
                (brandData.identityPdfBase64 || brandData.identityPdfUrl)
              ) {
                hasPdfIdentity = true;
                break;
              }
            } else if (sourceNode?.type === 'brandCore' && edge.sourceHandle === 'prompt-output') {
              const brandCoreData = sourceNode.data as any;
              // BrandCore can have PDF identity
              if (brandCoreData.connectedPdf || brandCoreData.uploadedIdentityType === 'pdf') {
                hasPdfIdentity = true;
                break;
              }
            }
          }

          const needsUpdate =
            !promptData.onGenerate ||
            !promptData.onUpdateData ||
            imagesChanged ||
            hasImagesToClear ||
            brandIdentityChanged ||
            !handlersRef.current?.handlePromptGenerate ||
            (hasConnectedEdges && !hasAnyConnectedImage);

          if (needsUpdate) {
            if (imagesChanged && isLocalDevelopment()) {
              console.log('[CanvasPage] PromptNode images updated:', {
                nodeId: n.id,
                model,
                maxHandles,
                previousImage1: currentImage1 ? 'present' : 'none',
                previousImage2: currentImage2 ? 'present' : 'none',
                previousImage3: currentImage3 ? 'present' : 'none',
                previousImage4: currentImage4 ? 'present' : 'none',
                newImage1: newImage1 ? 'present' : 'none',
                newImage2: newImage2 ? 'present' : 'none',
                newImage3: newImage3 ? 'present' : 'none',
                newImage4: newImage4 ? 'present' : 'none',
              });
            }
            hasChanges = true;

            // Build update object with only defined images
            const imageUpdates: Partial<PromptNodeData> = {
              connectedImage1: connectedImage1 || undefined,
              connectedImage2: connectedImage2 || undefined,
              connectedBrandIdentity: connectedBrandIdentity || undefined,
            };

            // Only show PDF reference input if BrandNode has PDF
            if (!hasPdfIdentity && promptData.pdfPageReference) {
              imageUpdates.pdfPageReference = undefined;
            }

            // Only include image3 and image4 if model supports them (4K)
            if (maxHandles >= 3) {
              imageUpdates.connectedImage3 = connectedImage3 || undefined;
            } else {
              imageUpdates.connectedImage3 = undefined;
            }

            if (maxHandles >= 4) {
              imageUpdates.connectedImage4 = connectedImage4 || undefined;
            } else {
              imageUpdates.connectedImage4 = undefined;
            }

            return {
              ...n,
              data: {
                ...promptData,
                ...imageUpdates,
                onGenerate: handlersRef.current.handlePromptGenerate,
                onUpdateData: handlePromptNodeDataUpdate,
                onRemoveEdge: handlePromptRemoveEdge,
                onDeleteNode: handleDeleteNodeById,
                model: promptData.model || GEMINI_MODELS.FLASH,
                prompt: promptData.prompt || '',
              } as PromptNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'edit') {
          const editData = n.data as EditNodeData;

          // Check for connected ImageNode, LogoNode, BrandNode, or OutputNode and sync uploadedImage
          const connectedEdge = edges.find((e) => e.target === n.id);
          const sourceNode = connectedEdge
            ? nds.find((node) => node.id === connectedEdge.source)
            : null;
          const hasConnectedImage =
            sourceNode?.type === 'image' ||
            sourceNode?.type === 'logo' ||
            sourceNode?.type === 'brand' ||
            sourceNode?.type === 'output';

          // Determine new uploadedImage based on edge connection state
          let newUploadedImage: { base64: string; mimeType: string } | null = null;

          if (hasConnectedImage && sourceNode) {
            // Get image from source node
            const imageData = getImageFromSourceNode(sourceNode);
            if (imageData) {
              // Extract base64 (remove data: prefix if present)
              const base64 = imageData.startsWith('data:')
                ? imageData.split(',')[1] || imageData
                : imageData;
              newUploadedImage = {
                base64: base64,
                mimeType: 'image/png',
              };
            }
            // If edge exists but no imageBase64, keep newUploadedImage as null (clear)
          }
          // If no edge connected (!hasConnectedImage), newUploadedImage stays null (clear)

          // Detect change: compare current vs new, handling null cases
          const currentUploadedImage = editData.uploadedImage || null;
          const uploadedImageChanged =
            currentUploadedImage?.base64 !== newUploadedImage?.base64 ||
            (currentUploadedImage === null && newUploadedImage !== null) ||
            (currentUploadedImage !== null && newUploadedImage === null);

          const needsUpdate =
            !editData.onApply ||
            !editData.onUpdateData ||
            !handlersRef.current?.handleEditApply ||
            editData.subscriptionStatus !== subscriptionStatus ||
            uploadedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...editData,
                onApply: handlersRef.current.handleEditApply,
                onUpdateData: handlersRef.current.handleEditNodeDataUpdate,
                onGenerateSmartPrompt: handlersRef.current.handleEditNodeGenerateSmartPrompt,
                onSuggestPrompts: handlersRef.current.handleEditNodeSuggestPrompts,
                subscriptionStatus: subscriptionStatus,
                uploadedImage: newUploadedImage,
              } as EditNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'upscale') {
          const upscaleData = n.data as UpscaleNodeData;

          // Sync connected image using helper (handles all source types)
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = (upscaleData as any).connectedImage ?? undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;

          const needsUpdate =
            !upscaleData.onUpscale ||
            !upscaleData.onUpdateData ||
            !handlersRef.current?.handleUpscale ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...upscaleData,
                onUpscale: handlersRef.current.handleUpscale,
                onUpdateData: handlersRef.current.handleUpscaleNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
              } as any,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'mockup') {
          const mockupData = n.data as any;

          // Sync connected image using helper
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = mockupData.connectedImage || undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;

          const needsUpdate =
            !mockupData.onGenerate ||
            !mockupData.onUpdateData ||
            !mockupData.onAddMockupNode ||
            !handlersRef.current?.handleMockupGenerate ||
            !mockupArraysEqual(mockupData.userMockups, userMockups) ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...mockupData,
                onGenerate: handlersRef.current.handleMockupGenerate,
                onUpdateData: handlersRef.current.handleMockupNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                onAddMockupNode: () => {
                  if (reactFlowInstance) {
                    try {
                      // Position new node to the right of current node with slight vertical offset
                      const nodeWidth = 320; // MockupNode width
                      const horizontalOffset = nodeWidth + 50; // Space between nodes
                      const verticalOffset = 30; // Slight vertical offset for visual separation
                      const newPosition = {
                        x: n.position.x + horizontalOffset,
                        y: n.position.y + verticalOffset,
                      };
                      addMockupNode(newPosition, true); // true = isFlowPosition
                    } catch (error) {
                      if (isLocalDevelopment()) {
                        console.error('Error creating new mockup node:', error);
                      }
                    }
                  }
                },
                userMockups: userMockups,
                connectedImage: newConnectedImage,
              } as any,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'angle') {
          const angleData = n.data as any;

          // Sync connected image using helper
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = angleData.connectedImage || undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;
          const needsUpdate =
            !angleData.onGenerate ||
            !angleData.onUpdateData ||
            !handlersRef.current?.handleAngleGenerate ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...angleData,
                onGenerate: handlersRef.current.handleAngleGenerate,
                onUpdateData: handlersRef.current.handleAngleNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
              } as any,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'texture') {
          const textureData = n.data as any;
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = textureData.connectedImage || undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;
          const needsUpdate =
            !textureData.onGenerate ||
            !textureData.onUpdateData ||
            !handlersRef.current?.handleTextureGenerate ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...textureData,
                onGenerate: handlersRef.current.handleTextureGenerate,
                onUpdateData: handlersRef.current.handleTextureNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
              } as any,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'ambience') {
          const ambienceData = n.data as any;
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = ambienceData.connectedImage || undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;
          const needsUpdate =
            !ambienceData.onGenerate ||
            !ambienceData.onUpdateData ||
            !handlersRef.current?.handleAmbienceGenerate ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...ambienceData,
                onGenerate: handlersRef.current.handleAmbienceGenerate,
                onUpdateData: handlersRef.current.handleAmbienceNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
              } as any,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'luminance') {
          const luminanceData = n.data as any;
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = luminanceData.connectedImage || undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;
          const needsUpdate =
            !luminanceData.onGenerate ||
            !luminanceData.onUpdateData ||
            !handlersRef.current?.handleLuminanceGenerate ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...luminanceData,
                onGenerate: handlersRef.current.handleLuminanceGenerate,
                onUpdateData: handlersRef.current.handleLuminanceNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
              } as any,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'shader') {
          const shaderData = n.data as ShaderNodeData;
          // Sync connected image using helper (supports all source types including video)
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const connectedImageChanged = shaderData.connectedImage !== newConnectedImage;
          const needsUpdate =
            !shaderData.onApply ||
            !shaderData.onUpdateData ||
            !shaderData.onViewFullscreen ||
            !handlersRef.current?.handleShaderApply ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...shaderData,
                onApply: handlersRef.current.handleShaderApply,
                onUpdateData: handlersRef.current.handleShaderNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
                onViewFullscreen: (
                  imageUrl: string | null,
                  imageBase64?: string | null,
                  sliders?: Array<{
                    label: string;
                    value: number;
                    min: number;
                    max: number;
                    step?: number;
                    onChange: (value: number) => void;
                    formatValue?: (value: number) => string;
                  }>
                ) => {
                  setImageFullscreenModal({
                    imageUrl,
                    imageBase64,
                    title: t('canvas.shaderEffect'),
                    sliders,
                  });
                },
              } as ShaderNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'upscaleBicubic') {
          const upscaleBicubicData = n.data as UpscaleBicubicNodeData;
          // Sync connected image using helper
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const connectedImageChanged = upscaleBicubicData.connectedImage !== newConnectedImage;
          const needsUpdate =
            !upscaleBicubicData.onApply ||
            !upscaleBicubicData.onUpdateData ||
            !handlersRef.current?.handleUpscaleBicubicApply ||
            connectedImageChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...upscaleBicubicData,
                onApply: handlersRef.current.handleUpscaleBicubicApply,
                onUpdateData: handlersRef.current.handleUpscaleBicubicNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
                connectedImage: newConnectedImage,
              } as UpscaleBicubicNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'image') {
          const data = n.data as ImageNodeData;
          const userMockupsChanged = !mockupArraysEqual(data.userMockups, userMockups);
          const needsUpdate =
            !data.onUpload ||
            !data.onView ||
            !data.onUpdateData ||
            !data.onBrandKit ||
            !data.addTextNode ||
            !handlersRef.current?.handleUploadImage ||
            userMockupsChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...data,
                userMockups: userMockups,
                onView: handleView,
                onEdit: handleEdit,
                onDelete: handleDelete,
                onUpload: handlersRef.current.handleUploadImage,
                onUpdateData: handleImageNodeDataUpdate,
                onBrandKit: handleBrandKit,
                addTextNode: addTextNode,
                onDeleteNode: handleDeleteNodeById,
              } as ImageNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'output') {
          const outputData = n.data as OutputNodeData;
          const userMockupsChanged = !arraysEqual(outputData.userMockups || [], userMockups);
          // Update if handlers are missing or userMockups changed
          const needsUpdate =
            !outputData.onView ||
            !outputData.onEdit ||
            !outputData.onDelete ||
            !outputData.onBrandKit ||
            userMockupsChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...outputData,
                onView: handleViewOutput,
                onEdit: handleEditOutput,
                onDelete: handleDelete,
                onBrandKit: handleBrandKit,
                userMockups: userMockups,
                onDeleteNode: handleDeleteNodeById,
              } as OutputNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'text') {
          const textData = n.data as TextNodeData;
          const needsUpdate =
            !textData.onUpdateData || !handlersRef.current?.handleTextNodeDataUpdate;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...textData,
                onUpdateData: handleTextNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
              } as TextNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'batchRunner') {
          const bData = n.data as BatchRunnerNodeData;
          const needsUpdate = !bData.onRun || !handlersRef.current?.handleBatchRun;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...bData,
                onRun: handleBatchRun,
                onCancel: handleBatchCancel,
                onUpdateData: handleBatchNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
              } as BatchRunnerNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'brandBatch') {
          const bbData = n.data as BrandBatchNodeData;
          const needsUpdate = !bbData.onRun || !handlersRef.current?.handleBrandBatchRun;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...bbData,
                onRun: handleBrandBatchRun,
                onCancel: handleBrandBatchCancel,
                onUpdateData: handleBrandBatchNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
              } as BrandBatchNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'data') {
          const dData = n.data as DataNodeData;
          const needsUpdate = !dData.onUpdateData || !handlersRef.current?.handleDataNodeDataUpdate;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...dData,
                onUpdateData: handleDataNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
              } as DataNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'variables') {
          const varData = n.data as VariablesNodeData;
          const needsUpdate =
            !varData.onUpdateData || !handlersRef.current?.handleVariablesNodeDataUpdate;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...varData,
                onUpdateData: handleVariablesNodeDataUpdate,
                onDeleteNode: handleDeleteNodeById,
              } as VariablesNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'chat') {
          const chatData = n.data as ChatNodeData;
          const needsUpdate =
            !chatData.onSendMessage ||
            !chatData.onUpdateData ||
            !chatData.onClearHistory ||
            !chatData.onAddPromptNode ||
            !chatData.onCreateNode ||
            !chatData.onOpenSidebar ||
            !handlersRef.current?.handleChatSendMessage ||
            !handlersRef.current?.handleChatUpdateData;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...chatData,
                // Preserve existing messages and other data
                messages: chatData.messages || [],
                userMessageCount: chatData.userMessageCount || 0,
                model: chatData.model || GEMINI_MODELS.TEXT,
                isLoading: chatData.isLoading || false,
                // Inject callbacks
                onSendMessage:
                  handlersRef.current?.handleChatSendMessage || (() => Promise.resolve()),
                onUpdateData: handlersRef.current?.handleChatUpdateData || (() => {}),
                onClearHistory: handlersRef.current?.handleChatClearHistory || (() => {}),
                onAddPromptNode: handlersRef.current?.handleChatAddPromptNode || (() => {}),
                onCreateNode: handlersRef.current?.handleChatCreateNode || (() => undefined),
                onEditConnectedNode: handlersRef.current?.handleChatEditConnectedNode || (() => {}),
                onAttachMedia: handlersRef.current?.handleChatAttachMedia || (() => undefined),
                onOpenSidebar: handleChatOpenSidebar,
                connectedNodeIds: [],
                onDeleteNode: handleDeleteNodeById,
              } as ChatNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'nodeBuilder') {
          const d = n.data as NodeBuilderData;
          if (!d.onSendMessage || !d.onSpawnCustomNode || !d.onUpdateData) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...d,
                onSendMessage: (nid: string, msg: string) =>
                  handlersRef.current?.handleNodeBuilderSendMessage?.(nid, msg) ??
                  Promise.resolve(),
                onSpawnCustomNode: (nid: string, def: CustomNodeDefinition) =>
                  handlersRef.current?.handleNodeBuilderSpawn?.(nid, def),
                onUpdateData: handleNodeBuilderUpdateData,
              } as NodeBuilderData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'custom') {
          const d = n.data as CustomNodeData;
          // Sync connected images from edges
          const imageHandleCount = (() => {
            const cfg = d.definition?.behaviorConfig;
            if (!cfg) return 0;
            if (cfg.renderCategory === 'multi-input') return (cfg as any).inputCount ?? 1;
            if (cfg.renderCategory === 'transform') return 1;
            if (cfg.renderCategory === 'multi-output' && (cfg as MultiOutputConfig).acceptsImage)
              return 1;
            return 0;
          })();
          const syncedImages: string[] = [];
          for (let i = 0; i < imageHandleCount; i++) {
            const edge = edges.find((e) => e.target === n.id && e.targetHandle === `input-${i}`);
            if (edge) {
              const srcNode = nds.find((nd) => nd.id === edge.source);
              const img = srcNode
                ? (srcNode.data as any)?.resultImageBase64 ||
                  (srcNode.data as any)?.resultImageUrl ||
                  (srcNode.data as any)?.mockup?.imageUrl
                : undefined;
              if (img) syncedImages.push(img);
            }
          }
          const imagesChanged =
            JSON.stringify(syncedImages) !== JSON.stringify(d.connectedImages ?? []);
          if (!d.onExecute || !d.onUpdateData || imagesChanged) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...d,
                connectedImages: syncedImages.length > 0 ? syncedImages : d.connectedImages,
                onExecute: (nid: string) =>
                  handlersRef.current?.handleCustomNodeExecute?.(nid) ?? Promise.resolve(),
                onUpdateData: handlePromptNodeDataUpdate,
              } as CustomNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'director') {
          const directorData = n.data as DirectorNodeData;

          // Sync connected image using helper
          const newConnectedImage = syncConnectedImage(n.id, edges, nds);
          const currentConnectedImage = directorData.connectedImage || undefined;
          const connectedImageChanged = currentConnectedImage !== newConnectedImage;

          // Find source image node ID for auto-connect
          const sourceEdge = edges.find(
            (e) => e.target === n.id && e.targetHandle === 'image-input'
          );
          const sourceImageNodeId = sourceEdge?.source;
          const sourceNodeChanged = directorData.sourceImageNodeId !== sourceImageNodeId;

          const needsUpdate =
            !directorData.onAnalyze ||
            !directorData.onGeneratePrompt ||
            !directorData.onGenerateMockup ||
            !directorData.onUpdateData ||
            !directorData.onOpenSidePanel ||
            connectedImageChanged ||
            sourceNodeChanged;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...directorData,
                onAnalyze: handleDirectorAnalyze,
                onGeneratePrompt: handleDirectorGeneratePrompt,
                onGenerateMockup: handleDirectorGenerateMockup,
                onUpdateData: handleDirectorNodeDataUpdate,
                onOpenSidePanel: handleDirectorOpenSidebar,
                onDelete: handleDeleteNodeById,
                connectedImage: newConnectedImage,
                sourceImageNodeId: sourceImageNodeId,
              } as DirectorNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'brand') {
          const brandData = n.data as BrandNodeData;
          const needsHandlerUpdate =
            !brandData.onAnalyze ||
            !brandData.onUploadLogo ||
            !brandData.onUpdateData ||
            !handlersRef.current?.handleBrandAnalyze;

          // Sync connected data from edges
          const updates: Partial<BrandNodeData> = {};
          let brandHasChanges = false;

          // Helper para extrair imagem de um Node (prioriza URL do R2, fallback para base64)
          const getImageFromNode = (
            sourceNode: Node<FlowNodeData>
          ): { url?: string; base64?: string } => {
            if (sourceNode.type === 'image') {
              const imageData = sourceNode.data as ImageNodeData;
              // Priorizar URL do R2 se disponível
              if (imageData.mockup) {
                const imageUrl = getImageUrl(imageData.mockup);
                if (
                  imageUrl &&
                  (imageUrl.startsWith('http://') || imageUrl.startsWith('https://'))
                ) {
                  return { url: imageUrl };
                }
                // Fallback para base64
                const base64 = imageData.mockup.imageBase64;
                if (base64) {
                  const cleanBase64 = base64.startsWith('data:')
                    ? base64.split(',')[1] || base64
                    : base64;
                  return { base64: cleanBase64 };
                }
              }
            } else if (sourceNode.type === 'logo') {
              const logoData = sourceNode.data as LogoNodeData;
              // LogoNode pode ter logoImageUrl ou logoBase64
              if (
                logoData.logoImageUrl &&
                (logoData.logoImageUrl.startsWith('http://') ||
                  logoData.logoImageUrl.startsWith('https://'))
              ) {
                return { url: logoData.logoImageUrl };
              }
              const base64 = logoData.logoBase64;
              if (base64) {
                const cleanBase64 = base64.startsWith('data:')
                  ? base64.split(',')[1] || base64
                  : base64;
                return { base64: cleanBase64 };
              }
            } else if (sourceNode.type === 'output') {
              const outputData = sourceNode.data as OutputNodeData;
              // Priorizar URL do R2 se disponível
              if (
                outputData.resultImageUrl &&
                (outputData.resultImageUrl.startsWith('http://') ||
                  outputData.resultImageUrl.startsWith('https://'))
              ) {
                return { url: outputData.resultImageUrl };
              }
              // Fallback para base64
              if (outputData.resultImageBase64) {
                const cleanBase64 = outputData.resultImageBase64.startsWith('data:')
                  ? outputData.resultImageBase64.split(',')[1] || outputData.resultImageBase64
                  : outputData.resultImageBase64;
                return { base64: cleanBase64 };
              }
            }
            return {};
          };

          // Logo connection (logo-input handle)
          const logoEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'logo-input');
          if (logoEdge) {
            const logoNode = nds.find((node) => node.id === logoEdge.source);
            if (
              logoNode &&
              (logoNode.type === 'image' || logoNode.type === 'logo' || logoNode.type === 'output')
            ) {
              const imageData = getImageFromNode(logoNode);
              // Armazenar URL ou base64 (prioriza URL para preview, mas mantém base64 para análise)
              const logoValue = imageData.url || imageData.base64;
              if (logoValue && brandData.connectedLogo !== logoValue) {
                updates.connectedLogo = logoValue;
                brandHasChanges = true;
              }
            }
          } else {
            if (brandData.connectedLogo) {
              updates.connectedLogo = undefined;
              brandHasChanges = true;
            }
          }

          // Identity connection (identity-input handle)
          const identityEdge = edges.find(
            (e) => e.target === n.id && e.targetHandle === 'identity-input'
          );
          if (identityEdge) {
            const identityNode = nds.find((node) => node.id === identityEdge.source);
            if (identityNode?.type === 'pdf') {
              const pdfData = identityNode.data as PDFNodeData;
              if (
                pdfData.pdfBase64 &&
                (brandData.connectedIdentity !== pdfData.pdfBase64 ||
                  brandData.connectedIdentityType !== 'pdf')
              ) {
                updates.connectedIdentity = pdfData.pdfBase64;
                updates.connectedIdentityType = 'pdf';
                brandHasChanges = true;
              }
            } else if (
              identityNode &&
              (identityNode.type === 'image' || identityNode.type === 'output')
            ) {
              // Identity guide PNG pode ser conectado via identity-input
              const imageData = getImageFromNode(identityNode);
              const imageValue = imageData.url || imageData.base64;
              if (
                imageValue &&
                (brandData.connectedIdentity !== imageValue ||
                  brandData.connectedIdentityType !== 'png')
              ) {
                updates.connectedIdentity = imageValue;
                updates.connectedIdentityType = 'png';
                brandHasChanges = true;
              }
            }
          } else {
            if (brandData.connectedIdentity) {
              updates.connectedIdentity = undefined;
              brandHasChanges = true;
            }
            if (brandData.connectedIdentityType) {
              updates.connectedIdentityType = undefined;
              brandHasChanges = true;
            }
          }

          if (needsHandlerUpdate || brandHasChanges) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...brandData,
                ...updates,
                onAnalyze: handlersRef.current?.handleBrandAnalyze || (() => Promise.resolve()),
                onUploadLogo: handlersRef.current?.handleBrandLogoUpload || (() => {}),
                onUploadPdf: handlersRef.current?.handleBrandPdfUpload || (() => {}),
                onUpdateData: handlersRef.current?.handleBrandNodeDataUpdate || (() => {}),
                onDeleteNode: handleDeleteNodeById,
              } as BrandNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'strategy') {
          const strategyData = n.data as StrategyNodeData;
          const needsUpdate =
            !strategyData.onOpenProjectModal ||
            !strategyData.onGenerate ||
            !strategyData.onGenerateSection ||
            !strategyData.onGenerateAll ||
            !strategyData.onInitialAnalysis ||
            !strategyData.onCancelGeneration ||
            !strategyData.onGeneratePDF ||
            !strategyData.onSave ||
            !strategyData.onUpdateData ||
            !handlersRef.current?.handleStrategyNodeGenerate ||
            !handlersRef.current?.handleStrategyNodeDataUpdate;
          if (needsUpdate) {
            hasChanges = true;
            return {
              ...n,
              data: {
                ...strategyData,
                onOpenProjectModal: (nodeId: string) => {
                  setProjectModalNodeId(nodeId);
                  setShowProjectModal(true);
                },
                onGenerate:
                  handlersRef.current?.handleStrategyNodeGenerate || (() => Promise.resolve()),
                onGenerateSection:
                  handlersRef.current?.handleStrategyNodeGenerateSection ||
                  (() => Promise.resolve()),
                onGenerateAll:
                  handlersRef.current?.handleStrategyNodeGenerateAll || (() => Promise.resolve()),
                onInitialAnalysis:
                  handlersRef.current?.handleStrategyNodeInitialAnalysis ||
                  (() => Promise.resolve()),
                onCancelGeneration:
                  handlersRef.current?.handleStrategyNodeCancelGeneration || (() => {}),
                onGeneratePDF: handlersRef.current?.handleStrategyNodeGeneratePDF || (() => {}),
                onSave:
                  handlersRef.current?.handleStrategyNodeSave || (() => Promise.resolve(undefined)),
                onUpdateData: handlersRef.current?.handleStrategyNodeDataUpdate || (() => {}),
                onDeleteNode: handleDeleteNodeById,
              } as StrategyNodeData,
            } as Node<FlowNodeData>;
          }
        }
        if (n.type === 'brandCore') {
          const brandCoreData = n.data as BrandCoreData;
          const updates: Partial<BrandCoreData> = {};
          let brandCoreHasChanges = false;

          // Helper para extrair imagem de um Node (prioriza URL do R2, fallback para base64)
          // Retorna URL quando disponível (para preview), ou base64 para análise
          const getImageFromNode = (
            sourceNode: Node<FlowNodeData>
          ): { url?: string; base64?: string } => {
            if (sourceNode.type === 'image') {
              const imageData = sourceNode.data as ImageNodeData;
              // Priorizar URL do R2 se disponível
              if (imageData.mockup) {
                const imageUrl = getImageUrl(imageData.mockup);
                if (
                  imageUrl &&
                  (imageUrl.startsWith('http://') || imageUrl.startsWith('https://'))
                ) {
                  return { url: imageUrl };
                }
                // Fallback para base64
                const base64 = imageData.mockup.imageBase64;
                if (base64) {
                  const cleanBase64 = base64.startsWith('data:')
                    ? base64.split(',')[1] || base64
                    : base64;
                  return { base64: cleanBase64 };
                }
              }
            } else if (sourceNode.type === 'logo') {
              const logoData = sourceNode.data as LogoNodeData;
              // LogoNode pode ter logoImageUrl ou logoBase64
              if (
                logoData.logoImageUrl &&
                (logoData.logoImageUrl.startsWith('http://') ||
                  logoData.logoImageUrl.startsWith('https://'))
              ) {
                return { url: logoData.logoImageUrl };
              }
              const base64 = logoData.logoBase64;
              if (base64) {
                const cleanBase64 = base64.startsWith('data:')
                  ? base64.split(',')[1] || base64
                  : base64;
                return { base64: cleanBase64 };
              }
            } else if (sourceNode.type === 'output') {
              const outputData = sourceNode.data as OutputNodeData;
              // Priorizar URL do R2 se disponível
              if (
                outputData.resultImageUrl &&
                (outputData.resultImageUrl.startsWith('http://') ||
                  outputData.resultImageUrl.startsWith('https://'))
              ) {
                return { url: outputData.resultImageUrl };
              }
              // Fallback para base64
              if (outputData.resultImageBase64) {
                const cleanBase64 = outputData.resultImageBase64.startsWith('data:')
                  ? outputData.resultImageBase64.split(',')[1] || outputData.resultImageBase64
                  : outputData.resultImageBase64;
                return { base64: cleanBase64 };
              }
            }
            return {};
          };

          // Logo connection (image-input handle) - prioriza logo, logoNode, output
          const logoEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'image-input');
          if (logoEdge) {
            const logoNode = nds.find((node) => node.id === logoEdge.source);
            if (
              logoNode &&
              (logoNode.type === 'logo' || logoNode.type === 'image' || logoNode.type === 'output')
            ) {
              const imageData = getImageFromNode(logoNode);
              // Armazenar URL ou base64 (prioriza URL para preview, mas mantém base64 para análise)
              // Para compatibilidade, armazenamos URL se disponível, senão base64
              const logoValue = imageData.url || imageData.base64;
              if (logoValue && brandCoreData.connectedLogo !== logoValue) {
                updates.connectedLogo = logoValue;
                brandCoreHasChanges = true;
              }
            }
          } else if (brandCoreData.connectedLogo) {
            updates.connectedLogo = undefined;
            brandCoreHasChanges = true;
          }

          // PDF connection (pdf-input handle)
          const pdfEdge = edges.find((e) => e.target === n.id && e.targetHandle === 'pdf-input');
          if (pdfEdge) {
            const pdfNode = nds.find((node) => node.id === pdfEdge.source);
            if (pdfNode?.type === 'pdf') {
              const pdfData = pdfNode.data as PDFNodeData;
              if (pdfData.pdfBase64 && brandCoreData.connectedPdf !== pdfData.pdfBase64) {
                updates.connectedPdf = pdfData.pdfBase64;
                brandCoreHasChanges = true;
              }
            } else if (pdfNode && (pdfNode.type === 'image' || pdfNode.type === 'output')) {
              // Identity guide PNG pode ser conectado via pdf-input também
              const imageData = getImageFromNode(pdfNode);
              const imageValue = imageData.url || imageData.base64;
              if (imageValue && brandCoreData.connectedImage !== imageValue) {
                updates.connectedImage = imageValue;
                brandCoreHasChanges = true;
              }
            }
          } else {
            if (brandCoreData.connectedPdf) {
              updates.connectedPdf = undefined;
              brandCoreHasChanges = true;
            }
            // Verificar se connectedImage deve ser limpo também
            const imageEdgeForIdentity = edges.find(
              (e) => e.target === n.id && e.targetHandle === 'pdf-input'
            );
            if (!imageEdgeForIdentity && brandCoreData.connectedImage) {
              updates.connectedImage = undefined;
              brandCoreHasChanges = true;
            }
          }

          // Strategy connections
          const strategyEdges = edges.filter(
            (e) => e.target === n.id && e.targetHandle === 'strategy-input'
          );
          const connectedStrategies: any[] = [];
          strategyEdges.forEach((edge) => {
            const strategyNode = nds.find((node) => node.id === edge.source);
            if (strategyNode?.type === 'strategy') {
              const strategyData = strategyNode.data as StrategyNodeData;
              if (strategyData.strategyData) {
                connectedStrategies.push({
                  nodeId: strategyNode.id,
                  strategyType: strategyData.strategyType || 'all',
                  data: strategyData.strategyData,
                });
              }
            }
          });

          const strategiesChanged =
            JSON.stringify(connectedStrategies) !==
            JSON.stringify(brandCoreData.connectedStrategies || []);
          if (strategiesChanged) {
            updates.connectedStrategies = connectedStrategies;
            brandCoreHasChanges = true;
          }

          // Verificar se precisa atualizar handlers ou dados
          const needsUpdate =
            brandCoreHasChanges ||
            !brandCoreData.onAnalyze ||
            !brandCoreData.onUpdateData ||
            !brandCoreData.onUploadPdfToR2 ||
            !brandCoreData.onCancelAnalyze ||
            !brandCoreData.onGenerateVisualPrompts ||
            !brandCoreData.onGenerateStrategicPrompts ||
            !handlersRef.current?.handleBrandCoreAnalyze ||
            !handlersRef.current?.handleBrandCoreDataUpdate ||
            !handlersRef.current?.handleBrandCoreUploadPdfToR2 ||
            !handlersRef.current?.handleBrandCoreCancelAnalyze ||
            !handlersRef.current?.handleBrandCoreGenerateVisualPrompts ||
            !handlersRef.current?.handleBrandCoreGenerateStrategicPrompts;

          if (needsUpdate) {
            // Handlers will be attached on next render cycle if not available yet
            // Fallback handlers are provided below to prevent errors
            hasChanges = true;
            return {
              ...n,
              data: {
                ...brandCoreData,
                ...updates,
                onAnalyze: handlersRef.current?.handleBrandCoreAnalyze || (() => Promise.resolve()),
                onCancelAnalyze: handlersRef.current?.handleBrandCoreCancelAnalyze || (() => {}),
                onGenerateVisualPrompts:
                  handlersRef.current?.handleBrandCoreGenerateVisualPrompts ||
                  (() => Promise.resolve()),
                onGenerateStrategicPrompts:
                  handlersRef.current?.handleBrandCoreGenerateStrategicPrompts ||
                  (() => Promise.resolve()),
                onUpdateData: handlersRef.current?.handleBrandCoreDataUpdate || (() => {}),
                onUploadPdfToR2:
                  handlersRef.current?.handleBrandCoreUploadPdfToR2 || (() => Promise.resolve('')),
                onDeleteNode: handleDeleteNodeById,
              } as BrandCoreData,
            } as Node<FlowNodeData>;
          }
        }

        return n;
      });

      // Only update if there are actual changes
      if (hasChanges) {
        isUpdatingRef.current = true;
        // Update previous refs after state update completes
        setTimeout(() => {
          previousNodesRef.current = updatedNodes;
          previousEdgesRef.current = edges;
          isUpdatingRef.current = false;
        }, 0);
        return updatedNodes;
      }

      // Update refs even if no changes to track current state
      previousNodesRef.current = nds;
      previousEdgesRef.current = edges;
      return nds;
    });
  }, [
    nodes,
    edges,
    setNodes,
    handleView,
    handleEdit,
    handleEditOutput,
    handleDelete,
    subscriptionStatus,
    handlersRef,
    handleMergeNodeDataUpdate,
    handlePromptNodeDataUpdate,
    handlePromptRemoveEdge,
    userMockups,
    handleBrandKit,
    handleDeleteNodeById,
    handleChatOpenSidebar,
    handleDirectorOpenSidebar,
    handleDirectorAnalyze,
    handleDirectorGeneratePrompt,
    handleDirectorGenerateMockup,
    handleDirectorNodeDataUpdate,
  ]);

  // Validate and fix node positions to prevent NaN errors
  useEffect(() => {
    const hasInvalidPositions = nodes.some(
      (node) => !node.position || isNaN(node.position.x) || isNaN(node.position.y)
    );

    if (hasInvalidPositions) {
      setNodes((nds: Node<FlowNodeData>[]) =>
        nds.map((node) => {
          if (!node.position || isNaN(node.position.x) || isNaN(node.position.y)) {
            return {
              ...node,
              position: { x: 0, y: 0 },
            };
          }
          return node;
        })
      );
    }
  }, [nodes, setNodes]);

  // Validate and fix edges to prevent React Flow errors
  useEffect(() => {
    const nodeIds = new Set(nodes.map((n) => n.id));

    // Check for invalid edges or edges with null/"null" handles
    const hasInvalidEdges = edges.some((edge) => {
      if (!edge.source || !edge.target) return true;
      if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return true;
      if (edge.sourceHandle === null || edge.sourceHandle === 'null') return true;
      if (edge.targetHandle === null || edge.targetHandle === 'null') return true;
      return false;
    });

    if (hasInvalidEdges) {
      setEdges((eds: Edge[]) => {
        const validEdges = eds
          .filter((edge) => {
            // Filter out edges with invalid source or target
            if (!edge.source || !edge.target) return false;
            if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return false;
            return true;
          })
          .map((edge) => {
            // Clean sourceHandle and targetHandle: convert null or "null" string to undefined
            return cleanEdgeHandles(edge);
          });
        return validEdges;
      });
    }
  }, [nodes, edges, setEdges]);

  // Import mockup from localStorage if available
  useEffect(() => {
    if (!reactFlowInstance || !isAuthenticated) return;

    try {
      const importMockupData = localStorage.getItem('import-mockup');
      if (importMockupData) {
        let mockup: Mockup;
        try {
          mockup = JSON.parse(importMockupData);
        } catch (parseError) {
          if (isLocalDevelopment()) {
            console.error('Failed to parse imported mockup data:', parseError);
          }
          toast.error(t('canvas.invalidMockupDataFormat'), { duration: 3000 });
          localStorage.removeItem('import-mockup');
          return;
        }

        // Validate mockup has required fields
        if (!mockup || typeof mockup !== 'object') {
          if (isLocalDevelopment()) {
            console.error('Invalid mockup object:', mockup);
          }
          toast.error(t('canvas.invalidMockupData'), { duration: 3000 });
          localStorage.removeItem('import-mockup');
          return;
        }

        // Validate mockup has at least imageUrl or imageBase64
        if (!mockup.imageUrl && !mockup.imageBase64) {
          if (isLocalDevelopment()) {
            console.error('Mockup missing image data:', mockup);
          }
          toast.error(t('canvas.mockupMissingImageData'), { duration: 3000 });
          localStorage.removeItem('import-mockup');
          return;
        }

        // Remove from localStorage after validation
        try {
          localStorage.removeItem('import-mockup');
        } catch (storageError: any) {
          // Quota errors can occur, but we can continue with import
          if (isLocalDevelopment()) {
            console.warn('Failed to remove import-mockup from localStorage:', storageError);
          }
        }

        // Wait a bit for React Flow to be ready
        setTimeout(() => {
          if (!reactFlowInstance) return;

          const screenPos = {
            x: window.innerWidth / 2,
            y: window.innerHeight / 2,
          };

          let position;
          try {
            position = reactFlowInstance.screenToFlowPosition(screenPos);
            if (!position || isNaN(position.x) || isNaN(position.y)) {
              position = { x: 0, y: 0 };
            }
          } catch (error) {
            if (isLocalDevelopment()) {
              console.error('Error converting screen position to flow position:', error);
            }
            position = { x: 0, y: 0 };
          }

          addToHistory(nodes, edges, drawing.drawings);

          const newNode: Node<FlowNodeData> = {
            id: `image-${Date.now()}`,
            type: 'image',
            position,
            data: {
              type: 'image',
              mockup: mockup,
              onView: handleView,
              onEdit: handleEdit,
              onDelete: handleDelete,
              onUpload: handlersRef.current?.handleUploadImage || (() => {}),
              addTextNode: addTextNode,
            } as ImageNodeData,
          };

          setNodes((nds: Node<FlowNodeData>[]) => {
            const newNodes = [...nds, newNode];
            setTimeout(() => {
              addToHistory(newNodes, edges);
            }, 0);
            return newNodes;
          });

          // Show success message
          toast.success(t('canvas.mockupImportedToCanvas'), { duration: 3000 });
        }, 500);
      }
    } catch (error: any) {
      if (isLocalDevelopment()) {
        console.error('Failed to import mockup:', error);
      }

      // Handle specific error types
      let errorMessage = t('canvas.failedToDeleteMockup');
      if (error?.name === 'QuotaExceededError' || error?.code === 22) {
        errorMessage = t('canvas.storageQuotaExceeded');
      } else if (error?.message) {
        errorMessage = error.message;
      }

      toast.error(errorMessage, { duration: 5000 });

      // Try to remove item even if there was an error
      try {
        localStorage.removeItem('import-mockup');
      } catch {
        // Ignore errors when trying to clean up
      }
    }
  }, [
    reactFlowInstance,
    isAuthenticated,
    nodes,
    edges,
    setNodes,
    addToHistory,
    handleView,
    handleEdit,
    handleDelete,
    handlersRef,
  ]);

  // Load user mockups when authenticated
  useEffect(() => {
    const loadUserMockups = async () => {
      if (isAuthenticated === true) {
        try {
          const mockups = await mockupApi.getAll();
          // Filter only blank mockups
          const blankMockups = mockups.filter(
            (m) => m.designType === 'blank' && (m.imageUrl || m.imageBase64)
          );
          setUserMockups(blankMockups);
        } catch (error) {
          if (isLocalDevelopment()) {
            console.error('Failed to load user mockups:', error);
          }
          setUserMockups([]);
        }
      } else {
        setUserMockups([]);
      }
    };

    loadUserMockups();
  }, [isAuthenticated]);

  // Manage openChatNodeId - clear when deleted
  useEffect(() => {
    // Clear openChatNodeId if the node was deleted
    if (openChatNodeId && !nodes.find((n) => n.id === openChatNodeId)) {
      setOpenChatNodeId(null);
    }
  }, [nodes, openChatNodeId]);

  // Manage openDirectorNodeId - clear when deleted or deselected
  useEffect(() => {
    // Clear openDirectorNodeId if the node was deleted
    if (openDirectorNodeId && !nodes.find((n) => n.id === openDirectorNodeId)) {
      setOpenDirectorNodeId(null);
      return;
    }

    // Clear openDirectorNodeId if the node is not selected
    if (openDirectorNodeId) {
      const directorNode = nodes.find((n) => n.id === openDirectorNodeId);
      if (directorNode && !directorNode.selected) {
        setOpenDirectorNodeId(null);
      }
    }
  }, [nodes, openDirectorNodeId]);

  // Auto-analyze Director nodes when image is connected
  const autoAnalyzeRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const directorNodes = nodes.filter((n) => n.type === 'director');
    const timeoutIds: TimerRef[] = [];

    directorNodes.forEach((node) => {
      const directorData = node.data as DirectorNodeData;
      const hasImage = !!directorData.connectedImage;
      const notAnalyzing = !directorData.isAnalyzing;
      const notAnalyzed = !directorData.hasAnalyzed;
      const alreadyTriggered = autoAnalyzeRef.current.has(node.id);

      // Auto-analyze if image is connected and hasn't been analyzed yet
      if (hasImage && notAnalyzing && notAnalyzed && !alreadyTriggered && handleDirectorAnalyze) {
        // Mark as triggered to prevent duplicate calls
        autoAnalyzeRef.current.add(node.id);

        // Small delay to ensure node data is fully updated
        const timeoutId = setTimeout(() => {
          handleDirectorAnalyze(node.id);
        }, 200);

        timeoutIds.push(timeoutId);
      }

      // Remove from ref if image is disconnected or already analyzed
      if ((!hasImage || directorData.hasAnalyzed) && alreadyTriggered) {
        autoAnalyzeRef.current.delete(node.id);
      }
    });

    return () => {
      timeoutIds.forEach((id) => clearTimeout(id));
    };
  }, [nodes, handleDirectorAnalyze]);

  // Disable page scroll permanently on this page
  useEffect(() => {
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Generic node handlers for NodeContextMenu
  const handleNodeDuplicate = useCallback(() => {
    if (!nodeContextMenu?.nodeId || !reactFlowInstance) return;

    const node = nodes.find((n) => n.id === nodeContextMenu.nodeId);
    if (!node) return;

    addToHistory(nodes, edges, drawing.drawings);

    const newPosition = {
      x: node.position.x + 50,
      y: node.position.y + 50,
    };

    // Create duplicate based on node type
    const duplicatedNode: Node<FlowNodeData> = {
      ...node,
      id: generateNodeId(node.type || 'node'),
      position: newPosition,
      selected: false,
      data: {
        ...node.data,
        // Reset loading states
        isLoading: false,
        isGenerating: false,
        isDescribing: false,
        isAnalyzing: false,
        isGeneratingPrompt: false,
        isSuggestingPrompts: false,
        // Clear result images for flow nodes
        resultImageBase64: undefined,
        resultImageUrl: undefined,
      } as FlowNodeData,
    };

    setNodes((nds: Node<FlowNodeData>[]) => {
      const newNodes = [...nds, duplicatedNode];
      setTimeout(() => {
        addToHistory(newNodes, edges, drawing.drawings);
      }, 0);
      return newNodes;
    });

    toast.success(t('canvas.nodeDuplicatedSingular'), { duration: 2000 });
  }, [nodeContextMenu, nodes, edges, reactFlowInstance, setNodes, addToHistory, t]);

  // Global mouse handlers for drawing outside the canvas
  const handleGlobalMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (drawing.isDrawing) {
        drawing.draw(e);
      }
    },
    [drawing]
  );

  const handleGlobalMouseUp = useCallback(
    (e: React.MouseEvent) => {
      // Only stop drawing if the mouseUp happened OUTSIDE the canvas wrapper.
      // Events inside CanvasFlow already call stopDrawing via onMouseUp — letting
      // this fire too would call stopDrawing twice and duplicate the stroke.
      if (drawing.isDrawing && !reactFlowWrapper.current?.contains(e.target as Element)) {
        drawing.stopDrawing();
      }
    },
    [drawing, reactFlowWrapper]
  );

  // Handle drag and drop onto canvas
  const handleCanvasDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      if (!reactFlowInstance) return;

      const type = event.dataTransfer.getData('application/reactflow');
      const dataString = event.dataTransfer.getData('application/nodeData');

      // check if the dropped element is valid
      if (typeof type === 'undefined' || !type) {
        return;
      }

      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const nodeId = generateNodeId(type);
      let nodeData: any = { label: `${type} node` };

      if (dataString) {
        try {
          nodeData = JSON.parse(dataString);
        } catch (e) {
          console.error('Failed to parse node data', e);
        }
      }

      const newNode = {
        id: nodeId,
        type,
        position,
        data: nodeData,
      };

      setNodes((nds) => nds.concat(newNode as any));
      addToHistory([...nodes, newNode as any], edges, drawing.drawings);
    },
    [reactFlowInstance, setNodes, addToHistory, nodes, edges, drawing.drawings]
  );

  // Show loading state while loading project
  // Show loading state while checking access
  if (isLoadingAccess) {
    return (
      <div className="dark min-h-screen bg-background text-muted-foreground flex items-center justify-center">
        <GlitchLoader />
      </div>
    );
  }

  // Redirect to auth if not logged in
  if (!isAuthenticated) {
    return null;
  }

  // Free users only get core nodes; premium users get everything
  const gated = <T,>(fn: T): T | undefined => (hasAccess ? fn : undefined);

  // Show loading screen only if we're actually loading a project from backend
  // Allow visual rendering of canvas even during authentication
  if (isLoadingProject) {
    return (
      <div className="dark min-h-screen bg-background text-muted-foreground pt-12 md:pt-14">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-8">
          <div className="flex items-center justify-center min-h-[60vh]">
            <div className="text-center">
              <GlitchLoader size={24} className="mx-auto mb-4" />
              <p className="text-muted-foreground text-sm">{t('canvas.loadingProject')}</p>
            </div>
          </div>
        </div>
        {showAuthModal && (
          <AuthModal
            isOpen={showAuthModal}
            onClose={() => {
              // Don't allow closing without authentication
              if (!isAuthenticated) {
                return;
              }
              setShowAuthModal(false);
            }}
            onSuccess={() => {
              setShowAuthModal(false);
              // Project will reload automatically when isAuthenticated becomes true
            }}
            isSignUp={false}
          />
        )}

        {/* Save Prompt Modal (Moved outside ReactFlow) */}
        <SavePromptModal
          isOpen={savePromptModalState.isOpen}
          onClose={() => setSavePromptModalState((prev) => ({ ...prev, isOpen: false }))}
          prompt={savePromptModalState.prompt}
          initialData={savePromptModalState.initialData}
        />
      </div>
    );
  }

  return (
    <PageShell
      pageId="canvas-editor"
      title={canvasHeader.projectName || t('canvas.seoTitle')}
      width="full"
      noBackground
      seoTitle={canvasHeader.projectName || t('canvas.seoTitle')}
      seoDescription={t('canvas.seoDescription')}
      hideHeader
      // `dark`: o canvas é sempre escuro; escopa os tokens escuros na subárvore.
      contentClassName="p-0 sm:p-0 lg:p-0 dark text-foreground"
    >
      <div
        className="flex flex-col h-screen relative overflow-hidden select-none bg-background"
        onMouseMove={handleGlobalMouseMove}
        onMouseUp={handleGlobalMouseUp}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={handleCanvasDrop}
      >
        <div className="flex-1 relative flex overflow-hidden">
          {/* Main Canvas Area */}
          <div className="flex-1 relative order-2 overflow-hidden flex flex-col">
            <ErrorBoundary>
              {isCollaborative && projectId && isAuthenticated && authService.getToken() ? (
                <RoomProvider
                  id={`canvas-${projectId}`}
                  initialPresence={
                    {
                      cursor: null,
                      selectedNodeId: null,
                      nodePosition: null,
                      isMoving: false,
                      activeSection: '',
                    } as any
                  }
                  initialStorage={{
                    nodes: new LiveList([]) as any,
                    edges: new LiveList([]) as any,
                    guideline: null as any,
                  }}
                >
                  <CollaborativeCanvas
                    nodes={nodes}
                    edges={edges}
                    handleNodesChange={handleNodesChange}
                    onEdgesChange={onEdgesChange}
                    onConnect={onConnect}
                    onConnectStart={onConnectStart}
                    onConnectEnd={onConnectEnd}
                    onNodeDragStart={onNodeDragStart}
                    onNodeDragStop={onNodeDragStop}
                    onPaneContextMenu={onPaneContextMenu}
                    onNodeContextMenu={onNodeContextMenu}
                    onEdgeClick={onEdgeClick}
                    onEdgeContextMenu={onEdgeContextMenu}
                    nodeTypes={nodeTypes}
                    setReactFlowInstance={setReactFlowInstance}
                    reactFlowWrapper={reactFlowWrapper}
                    projectId={projectId}
                    isCollaborative={isCollaborative}
                    setNodes={setNodes}
                    setEdges={setEdges}
                    saveImmediately={saveImmediately}
                    onOthersCountChange={setOthersCount}
                    onDropImage={handleDropImage}
                    onDropNode={handleDropNode}
                    onAddColorExtractor={addColorExtractorNode}
                    strokeColor={drawing.drawingState.strokeColor}
                    strokeSize={drawing.drawingState.strokeSize}
                    isDrawingMode={drawing.drawingState.isDrawingMode}
                    drawingType={drawing.drawingState.drawingType}
                    onDrawingStart={drawing.startDrawing}
                    onDrawingMove={drawing.draw}
                    onDrawingEnd={handleStopDrawing}
                    currentPathData={drawing.currentPathData}
                    isDrawing={drawing.isDrawing}
                    drawings={drawing.drawings}
                    selectedDrawingIds={drawing.selectedDrawingIds}
                    selectionBox={drawing.selectionBox}
                    activeTool={activeTool}
                    onSelectionBoxStart={drawing.startSelectionBox}
                    onSelectionBoxUpdate={drawing.updateSelectionBox}
                    onSelectionBoxEnd={drawing.endSelectionBox}
                    onDrawingClick={(id: string) => {
                      drawing.setSelectedDrawingId(id);
                    }}
                    editingDrawingId={drawing.editingDrawingId}
                    onStartEditingText={drawing.startEditingText}
                    onUpdateDrawingText={handleUpdateDrawingText}
                    onStopEditingText={drawing.stopEditingText}
                    onCreateTextDrawing={(position) => {
                      addToHistory(nodes, edges, drawing.drawings);
                      drawing.createTextDrawing?.(position);
                    }}
                    onUpdateDrawingBounds={(id, bounds) => {
                      addToHistory(nodes, edges, drawing.drawings);
                      drawing.updateDrawingBounds?.(id, bounds);
                    }}
                    onMoveDrawings={(ids, delta) => {
                      drawing.moveDrawings?.(ids, delta);
                    }}
                    onInteractionEnd={() => {
                      addToHistory(nodes, edges, drawing.drawings);
                    }}
                    shapePreview={
                      drawing.drawingState.drawingType === 'shape' &&
                      drawing.isDrawing &&
                      drawing.startPosition &&
                      drawing.currentPosition
                        ? {
                            startPosition: drawing.startPosition,
                            currentPosition: drawing.currentPosition,
                            shapeType: drawing.drawingState.shapeType,
                            shapeColor: drawing.drawingState.shapeColor,
                            shapeStrokeColor: drawing.drawingState.shapeStrokeColor,
                            shapeStrokeWidth: drawing.drawingState.shapeStrokeWidth,
                            shapeFill: drawing.drawingState.shapeFill,
                          }
                        : null
                    }
                  />
                </RoomProvider>
              ) : (
                <CanvasFlow
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={handleNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  onConnectStart={onConnectStart}
                  onConnectEnd={onConnectEnd}
                  onNodeDragStart={onNodeDragStart}
                  onNodeDragStop={onNodeDragStop}
                  onPaneContextMenu={onPaneContextMenu}
                  onNodeContextMenu={onNodeContextMenu}
                  onEdgeClick={onEdgeClick}
                  onEdgeContextMenu={onEdgeContextMenu}
                  nodeTypes={nodeTypes}
                  onInit={setReactFlowInstance}
                  reactFlowWrapper={reactFlowWrapper}
                  backgroundColor={backgroundColor}
                  gridColor={gridColor}
                  showGrid={showGrid}
                  showMinimap={showMinimap}
                  showControls={showControls}
                  cursorColor={cursorColor}
                  onDropImage={handleDropImage}
                  onDropNode={handleDropNode}
                  reactFlowInstance={reactFlowInstance}
                  experimentalMode={experimentalMode}
                  edgeStyle={edgeStyle}
                  edgeStrokeWidth={edgeStrokeWidth}
                  onAddColorExtractor={addColorExtractorNode}
                  strokeColor={drawing.drawingState.strokeColor}
                  strokeSize={drawing.drawingState.strokeSize}
                  isDrawingMode={drawing.drawingState.isDrawingMode}
                  drawingType={drawing.drawingState.drawingType}
                  onDrawingStart={drawing.startDrawing}
                  onDrawingMove={drawing.draw}
                  onDrawingEnd={handleStopDrawing}
                  currentPathData={drawing.currentPathData}
                  isDrawing={drawing.isDrawing}
                  drawings={drawing.drawings}
                  selectedDrawingIds={drawing.selectedDrawingIds}
                  onDrawingClick={(id: string) => {
                    drawing.setSelectedDrawingId(id);
                  }}
                  selectionBox={drawing.selectionBox}
                  activeTool={activeTool}
                  onSelectionBoxStart={drawing.startSelectionBox}
                  onSelectionBoxUpdate={drawing.updateSelectionBox}
                  onSelectionBoxEnd={drawing.endSelectionBox}
                  editingDrawingId={drawing.editingDrawingId}
                  onStartEditingText={drawing.startEditingText}
                  onUpdateDrawingText={handleUpdateDrawingText}
                  onStopEditingText={drawing.stopEditingText}
                  onCreateTextDrawing={(position) => {
                    addToHistory(nodes, edges, drawing.drawings);
                    drawing.createTextDrawing?.(position);
                  }}
                  onUpdateDrawingBounds={(id, bounds) => {
                    drawing.updateDrawingBounds?.(id, bounds);
                  }}
                  onMoveDrawings={(ids, delta) => {
                    drawing.moveDrawings?.(ids, delta);
                  }}
                  onInteractionEnd={() => {
                    addToHistory(nodes, edges, drawing.drawings);
                  }}
                  shapePreview={
                    drawing.drawingState.drawingType === 'shape' &&
                    drawing.isDrawing &&
                    drawing.startPosition &&
                    drawing.currentPosition
                      ? {
                          startPosition: drawing.startPosition,
                          currentPosition: drawing.currentPosition,
                          shapeType: drawing.drawingState.shapeType,
                          shapeColor: drawing.drawingState.shapeColor,
                          shapeStrokeColor: drawing.drawingState.shapeStrokeColor,
                          shapeStrokeWidth: drawing.drawingState.shapeStrokeWidth,
                          shapeFill: drawing.drawingState.shapeFill,
                        }
                      : null
                  }
                />
              )}
            </ErrorBoundary>
          </div>
        </div>

        {/* Bottom Toolbar */}
        <CanvasBottomToolbar
          activeTool={activeTool}
          onToolChange={handleToolChange}
          onToggleDrawing={() => {
            drawing.setIsDrawingMode(!drawing.drawingState.isDrawingMode);
            if (!drawing.drawingState.isDrawingMode) {
              setActiveTool('draw');
            } else {
              setActiveTool('select');
            }
          }}
          isDrawingMode={drawing.drawingState.isDrawingMode}
          drawingType={drawing.drawingState.drawingType}
          onDrawingTypeChange={handleDrawingTypeChange}
          strokeColor={drawing.drawingState.strokeColor}
          onColorChange={handleColorChange}
          onShapeTypeChange={handleShapeTypeChange}
          shapeType={drawing.drawingState.shapeType}
          fontFamily={drawing.drawingState.fontFamily}
          onFontFamilyChange={(fontFamily) => {
            drawing.setFontFamily(fontFamily);
          }}
          onToggleToolbar={() => setIsToolbarCollapsed(!isToolbarCollapsed)}
          isToolbarCollapsed={isToolbarCollapsed}
          backgroundColor={backgroundColor}
        />

        {/* Full Screen Viewer */}
        {selectedMockup && getImageUrl(selectedMockup) && (
          <FullScreenViewer
            base64Image={selectedMockup.imageBase64 || undefined}
            imageUrl={selectedMockup.imageUrl || undefined}
            isLoading={false}
            onClose={handleCloseViewer}
            onOpenInEditor={(imageBase64: string) => {
              navigate(`/editor?image=${encodeURIComponent(imageBase64)}`);
            }}
            mockup={selectedMockup}
            onDelete={
              isAuthenticated && selectedMockup._id
                ? () => handleDelete(selectedMockup._id)
                : undefined
            }
            isDeleting={false}
            isAuthenticated={isAuthenticated === true}
          />
        )}

        {/* Image Fullscreen Modal */}
        {imageFullscreenModal && (
          <ImageFullscreenModal
            imageUrl={imageFullscreenModal.imageUrl}
            imageBase64={imageFullscreenModal.imageBase64}
            onClose={() => setImageFullscreenModal(null)}
            title={imageFullscreenModal.title}
            sliders={imageFullscreenModal.sliders}
          />
        )}

        {/* Context Menu */}
        {contextMenu && (
          <ContextMenu
            x={contextMenu.x}
            y={contextMenu.y}
            sourceNodeId={contextMenu.sourceNodeId}
            nodes={nodes}
            onClose={() => setContextMenu(null)}
            onExport={handleExport}
            onAddImage={gated(() => handleAddNode(addImageNode))}
            onAddText={gated(() => handleAddNode(addTextNode))}
            onAddMerge={gated(() => handleAddNode(addMergeNode))}
            onAddPrompt={() => handleAddNode(addPromptNode, { targetHandle: 'input-1' })}
            onAddVideo={gated(() => handleAddNode(addVideoNode, { targetHandle: 'input-1' }))}
            onAddBrand={gated(() => handleAddNode(addBrandNode))}
            onAddUpscale={gated(() => handleAddNode(addUpscaleNode))}
            onAddUpscaleBicubic={() => handleAddNode(addUpscaleBicubicNode)}
            onAddMockup={gated(() => handleAddNode(addMockupNode))}
            onAddAngle={gated(() => handleAddNode(addAngleNode))}
            onAddTexture={gated(() => handleAddNode(addTextureNode))}
            onAddAmbience={gated(() => handleAddNode(addAmbienceNode))}
            onAddLuminance={gated(() => handleAddNode(addLuminanceNode))}
            onAddShader={() => handleAddNode(addShaderNode)}
            onAddTextureFilter={gated(() => handleAddNode(addTextureFilterNode))}
            onAddStudio3D={gated(() => handleAddNode(addStudio3DNode))}
            onAddColorExtractor={() =>
              handleAddNode(addColorExtractorNode, { targetHandle: 'image-input' })
            }
            onAddBrandKit={gated(() => handleAddNode((pos) => addBrandKitNodes(pos)[0]))}
            onAddPDF={gated(() => handleAddNode(addPDFNode))}
            onAddVideoInput={gated(() => handleAddNode(addVideoInputNode))}
            onAddStrategy={gated(() => handleAddNode(addStrategyNode))}
            onAddBrandCore={gated(() => handleAddNode(addBrandCoreNode))}
            onAddBrandBatch={() => handleAddNode(addBrandBatchNode)}
            onAddChat={gated(() => handleAddNode(addChatNode))}
            onAddNodeBuilder={gated(() => handleAddNode(addNodeBuilderNode))}
            experimentalMode={experimentalMode}
            onPaste={handlePaste}
            onToggleUI={() => canvasHeader.setShowControls(!canvasHeader.showControls)}
          />
        )}

        {/* Edge Context Menu */}
        {edgeContextMenu && (
          <EdgeContextMenu
            x={edgeContextMenu.x}
            y={edgeContextMenu.y}
            onClose={() => setEdgeContextMenu(null)}
            onRemove={() => handleRemoveEdge(edgeContextMenu.edgeId)}
          />
        )}

        {/* Image Context Menu */}
        {imageContextMenu &&
          (() => {
            const node = nodes.find((n) => n.id === imageContextMenu.nodeId);
            if (!node) return null;

            const media = getMediaFromNodeForCopy(node);
            if (!media) return null;

            const imageUrl = media.mediaUrl;
            const isLiked =
              (node.data as any).isLiked || (node.data as any).mockup?.isLiked || false;

            const isOutputNode = node.type === 'output';

            const onLike = isOutputNode ? handleOutputLike : handleImageLike;
            const onDownload = handleDownload;
            const onExport = handleImageExport;
            const onFullscreen = handleFullscreen;
            const onCopy = handleCopy;
            const onCopyPNG = handleCopyPNG;
            const onEditWithPrompt = handleEditWithPrompt;
            const onDelete = handleImageNodeDelete;
            const onDuplicate = () => handleDuplicate(imageContextMenu.nodeId);
            const onDescribe = isOutputNode ? undefined : handleImageDescribe;

            return (
              <ImageContextMenu
                x={imageContextMenu.x}
                y={imageContextMenu.y}
                onClose={() => setImageContextMenu(null)}
                onLike={onLike}
                onDownload={onDownload}
                onExport={onExport}
                onFullscreen={onFullscreen}
                onCopy={onCopy}
                onCopyPNG={onCopyPNG}
                onDescribe={onDescribe}
                onEditWithPrompt={onEditWithPrompt}
                onDelete={onDelete}
                onDuplicate={onDuplicate}
                imageUrl={imageUrl}
                isLiked={isLiked}
              />
            );
          })()}

        {/* Node Context Menu */}
        {nodeContextMenu && (
          <NodeContextMenu
            x={nodeContextMenu.x}
            y={nodeContextMenu.y}
            onClose={() => setNodeContextMenu(null)}
            onDuplicate={handleNodeDuplicate}
            onDelete={() => nodeContextMenu?.nodeId && handleDeleteNodeById(nodeContextMenu.nodeId)}
          />
        )}

        {/* Migration Modal */}
        <ConfirmationModal
          isOpen={showMigrationModal}
          onClose={handleMigrationDiscard}
          onConfirm={handleMigrationSave}
          title={t('canvas.saveCanvasProject')}
          message={t('canvas.unsavedCanvasProject')}
          confirmText={t('canvas.saveProject')}
          cancelText={t('canvas.discard')}
          variant="info"
        />

        {/* Delete ChatNode Confirmation Modal */}
        <ConfirmationModal
          isOpen={showDeleteChatNodeModal}
          onClose={() => {
            setShowDeleteChatNodeModal(false);
            setChatNodeToDelete(null);
          }}
          onConfirm={async () => {
            if (chatNodeToDelete) {
              await performNodeDeletion(chatNodeToDelete);
            }
            setShowDeleteChatNodeModal(false);
            setChatNodeToDelete(null);
          }}
          title={t('canvas.deleteChatNode')}
          message={t('canvas.deleteChatNodeMessage')}
          confirmText={t('canvas.delete')}
          cancelText={t('canvas.cancel')}
          variant="danger"
        />

        {/* Export Modal */}
        <ExportModal
          isOpen={!!exportPanel}
          onClose={() => {
            setExportPanel(null);
            setExportCanvas(null);
          }}
          canvasRef={exportCanvasRef}
          filenamePrefix={exportPanel?.nodeName || 'canvas-node'}
        />

        {/* JSON Import — hidden file input */}
        <Input
          ref={importJsonInputRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={handleImportFileChange}
        />

        {/* Workflow Modals */}
        <SaveWorkflowDialog
          isOpen={showSaveWorkflow}
          onClose={() => setShowSaveWorkflow(false)}
          onSave={handleSaveWorkflow}
          nodes={nodes}
          edges={edges}
          t={t}
        />

        <StorageLimitModal
          isOpen={storageLimitModal.isOpen}
          onClose={() => setStorageLimitModal({ ...storageLimitModal, isOpen: false })}
          usedMB={storageLimitModal.usedMB}
          limitMB={storageLimitModal.limitMB}
        />

        <MultiExportModal
          isOpen={showMultiExportModal}
          onClose={() => setShowMultiExportModal(false)}
          nodes={nodes}
          projectName={projectName}
        />
      </div>

      {/* Branding Project Selection Modal */}
      {projectModalNodeId && (
        <BrandingProjectSelectModal
          isOpen={showProjectModal}
          onClose={() => {
            setShowProjectModal(false);
            setProjectModalNodeId(null);
          }}
          onSelectProject={async (projectId: string) => {
            if (projectModalNodeId) {
              const node = nodes.find((n) => n.id === projectModalNodeId);
              if (node && node.type === 'strategy') {
                const strategyData = node.data as StrategyNodeData;
                try {
                  const { brandingApi } = await import('../services/brandingApi');
                  const project = await brandingApi.getById(projectId);

                  const convertedStrategyData: any = {};
                  if (
                    typeof project.data.marketResearch === 'string' &&
                    project.data.marketResearch.trim()
                  ) {
                    convertedStrategyData.marketResearch = project.data.marketResearch;
                  } else if (
                    typeof project.data.marketResearch === 'object' &&
                    project.data.marketResearch !== null
                  ) {
                    convertedStrategyData.marketResearch = project.data.marketResearch;
                  } else if (
                    project.data.mercadoNicho ||
                    project.data.publicoAlvo ||
                    project.data.posicionamento ||
                    project.data.insights
                  ) {
                    convertedStrategyData.marketResearch = {
                      mercadoNicho: project.data.mercadoNicho || '',
                      publicoAlvo: project.data.publicoAlvo || '',
                      posicionamento: project.data.posicionamento || '',
                      insights: project.data.insights || '',
                    };
                  }

                  if (project.data.persona) {
                    if (typeof project.data.persona === 'object' && project.data.persona !== null) {
                      convertedStrategyData.persona = project.data.persona;
                    }
                  }

                  if (project.data.archetypes) {
                    if (
                      typeof project.data.archetypes === 'object' &&
                      project.data.archetypes !== null
                    ) {
                      convertedStrategyData.archetypes = project.data.archetypes;
                    }
                  }

                  const arraySections = [
                    'competitors',
                    'references',
                    'colorPalettes',
                    'visualElements',
                    'mockupIdeas',
                  ] as const;
                  arraySections.forEach((key) => {
                    if (project.data[key] !== undefined && project.data[key] !== null) {
                      if (Array.isArray(project.data[key]) && project.data[key].length > 0) {
                        convertedStrategyData[key] = project.data[key];
                      }
                    }
                  });

                  const objectSections = ['swot', 'moodboard'] as const;
                  objectSections.forEach((key) => {
                    if (project.data[key] !== undefined && project.data[key] !== null) {
                      if (typeof project.data[key] === 'object') {
                        convertedStrategyData[key] = project.data[key];
                      }
                    }
                  });

                  if (strategyData.onUpdateData) {
                    strategyData.onUpdateData(projectModalNodeId, {
                      prompt: project.prompt || '',
                      name: project.name || '',
                      strategyData: convertedStrategyData,
                      projectId: project._id || (project as any).id,
                    });
                  }

                  toast.success(t('canvas.projectLoadedSuccessfully'));
                } catch (error: any) {
                  toast.error(error?.message || t('canvas.failedToLoadProject'), {
                    duration: 3000,
                  });
                }
              }
            }
            setShowProjectModal(false);
            setProjectModalNodeId(null);
          }}
          onCreateNew={() => {
            if (projectModalNodeId) {
              setNodes((nds) => {
                return nds.map((n) => {
                  if (n.id === projectModalNodeId && n.type === 'strategy') {
                    const strategyData = n.data as StrategyNodeData;
                    if (strategyData.onUpdateData) {
                      setTimeout(() => {
                        strategyData.onUpdateData?.(projectModalNodeId, {
                          prompt: '',
                          strategyData: undefined,
                          projectId: undefined,
                        });
                      }, 0);
                    }
                    return {
                      ...n,
                      data: {
                        ...strategyData,
                        prompt: '',
                        strategyData: undefined,
                        projectId: undefined,
                      } as StrategyNodeData,
                    };
                  }
                  return n;
                });
              });
            }
            setShowProjectModal(false);
            setProjectModalNodeId(null);
          }}
        />
      )}

      {/* Auth Modal - shown when user is not authenticated, overlaid on canvas */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center">
          <AuthModal
            isOpen={showAuthModal}
            onClose={() => {
              navigate('/canvas');
            }}
            onSuccess={() => {
              setShowAuthModal(false);
            }}
            isSignUp={false}
          />
        </div>
      )}

      {/* Universal Side Panel */}
      <UniversalSidePanel
        selectedNodes={(() => {
          const selected = nodes.filter((n) => n.selected);
          const chatNode = nodes.find((n) => n.type === 'chat');
          if (chatNode && !selected.find((n) => n.id === chatNode.id)) {
            return [chatNode, ...selected];
          }
          return selected;
        })()}
        isOpen={isUniversalPanelOpen}
        activeSidePanel={canvasHeader.activeSidePanel}
        onImportCommunityPreset={canvasHeader.onImportCommunityPreset}
        onClose={() => {
          setIsUniversalPanelOpen(false);
          canvasHeader.setActiveSidePanel(null);
          setExportPanel(null);
        }}
        onUpdateNode={updateNodeData}
        backgroundColor={backgroundColor}
      />

      {/* Director Side Panel */}
      {openDirectorNodeId &&
        (() => {
          const directorNode = nodes.find(
            (n) => n.id === openDirectorNodeId && n.type === 'director'
          );
          if (!directorNode) return null;
          const directorData = directorNode.data as DirectorNodeData;
          return (
            <DirectorSidePanel
              isOpen={true}
              onClose={() => setOpenDirectorNodeId(null)}
              nodeData={directorData}
              nodeId={openDirectorNodeId}
              onAnalyze={() => handleDirectorAnalyze(openDirectorNodeId)}
              onGeneratePrompt={() => handleDirectorGeneratePrompt(openDirectorNodeId)}
              onUpdateData={handleDirectorNodeDataUpdate}
            />
          );
        })()}

      {/* Save Prompt Modal */}
      <SavePromptModal
        isOpen={savePromptModalState.isOpen}
        onClose={() => setSavePromptModalState((prev) => ({ ...prev, isOpen: false }))}
        prompt={savePromptModalState.prompt}
        initialData={savePromptModalState.initialData}
      />

      {/* Pipeline Inbox — floating above the toolbar (z-50 so its dropdown
          opens over the toolbar, which sits right below at top-[105px]) */}
      <div className="fixed left-4 top-[65px] z-50">
        <PipelineInbox onUseAsset={handlePipelineAsset} />
      </div>

      {/* Canvas Toolbar - Always visible, independent from ShaderControlsSidebar */}
      <div className="fixed left-4 top-[105px] z-40">
        <CanvasToolbar
          variant="stacked"
          position="left"
          selectedNodesCount={nodes.filter((n) => n.selected).length}
          experimentalMode={experimentalMode}
          onAddMerge={gated(toolbarActions.onAddMerge)}
          onAddUpscale={gated(toolbarActions.onAddUpscale)}
          onAddMockup={gated(toolbarActions.onAddMockup)}
          onAddAngle={gated(toolbarActions.onAddAngle)}
          onAddTexture={gated(toolbarActions.onAddTexture)}
          onAddAmbience={gated(toolbarActions.onAddAmbience)}
          onAddLuminance={gated(toolbarActions.onAddLuminance)}
          onAddBrandKit={gated(toolbarActions.onAddBrandKit)}
          onAddPDF={gated(toolbarActions.onAddPDF)}
          onAddStrategy={gated(toolbarActions.onAddStrategy)}
          onAddBrandCore={gated(toolbarActions.onAddBrandCore)}
          onAddChat={gated(toolbarActions.onAddChat)}
          onAddNodeBuilder={gated(() => addNodeBuilderNode())}
          onAddPrompt={toolbarActions.onAddPrompt}
          onAddColorExtractor={toolbarActions.onAddColorExtractor}
          onAddShader={toolbarActions.onAddShader}
          onAddTextureFilter={gated(toolbarActions.onAddTextureFilter)}
          onAddStudio3D={gated(toolbarActions.onAddStudio3D)}
          onAddBrandBatch={() => addBrandBatchNode()}
          onAddDirector={gated(toolbarActions.onAddDirector)}
          onToggleDrawing={() => {
            drawing.setIsDrawingMode(!drawing.drawingState.isDrawingMode);
          }}
          isDrawingMode={drawing.drawingState.isDrawingMode}
          isCollapsed={isToolbarCollapsed}
          onCollapseChange={setIsToolbarCollapsed}
          backgroundColor={backgroundColor}
          onToggleToolbar={() => setIsToolbarCollapsed(!isToolbarCollapsed)}
        />
      </div>
    </PageShell>
  );
};

export default CanvasPage;
