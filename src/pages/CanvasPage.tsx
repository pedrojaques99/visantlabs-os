import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNodesState, useEdgesState, type Node, type Edge } from '@xyflow/react';
import { useLayout } from '@/hooks/useLayout';
import { usePremiumAccess } from '@/hooks/usePremiumAccess';
import { getImageUrl } from '@/utils/imageUtils';
import { trackCanvasEvent } from '@/utils/canvasAnalytics';
import { isValidDroppableNodeType } from '@/utils/canvasConstants';
import { BrandingProjectSelectModal } from '../components/reactflow/BrandingProjectSelectModal';
import { SavePromptModal } from '../components/reactflow/SavePromptModal';
import { CanvasBottomToolbar, type CanvasTool } from '../components/canvas/CanvasBottomToolbar';
import { AddNodePalette } from '../components/canvas/AddNodePalette';
import { nodeTypes } from '../components/canvas/nodeTypes';
import {
  getMenuItems,
  getRailItems,
  getRegistryEntry,
  getExportableMedia,
  type NodeCreatorName,
  type RegistryItem,
} from '../components/canvas/nodeRegistry';
import { EdgeContextMenu } from '../components/reactflow/contextmenu/EdgeContextMenu';
import { ImageContextMenu } from '../components/reactflow/contextmenu/ImageContextMenu';
import { NodeContextMenu } from '../components/reactflow/contextmenu/NodeContextMenu';
import { usePasteImage } from '@/hooks/usePasteImage';
import type {
  FlowNodeData,
  ImageNodeData,
  MergeNodeData,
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
import { useCanvasEvents } from '@/hooks/canvas/useCanvasEvents';
import { useCanvasContextMenu } from '@/hooks/canvas/useCanvasContextMenu';
import { useCanvasKeyboard } from '@/hooks/canvas/useCanvasKeyboard';
import { CanvasToolbar } from '../components/canvas/CanvasNodeToolbar';
import { PipelineInbox } from '../components/canvas/PipelineInbox';
import type { PipelineAsset } from '@/services/pipelineApi';
import {
  useCanvasHeader,
  useRegisterCanvasHeaderActions,
} from '../components/canvas/CanvasHeaderContext';
import { CanvasFlow } from '../components/canvas/CanvasFlow';
import {
  CanvasActionsProvider,
  useStableCanvasActions,
} from '../components/canvas/CanvasActionsContext';
import { CollaborativeCanvas } from '../components/canvas/CollaborativeCanvas';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { UniversalSidePanel } from '../components/canvas/UniversalSidePanel';
import { DirectorSidePanel } from '../components/canvas/DirectorSidePanel';
import { CANVAS_OPEN_SIDE_PANEL_EVENT } from '../components/canvas/sidePanelEvents';
import { setCanvasSaveStatus } from '../components/canvas/canvasSaveStatus';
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

  // Handle node creation from URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const type = params.get('type');
    const presetId = params.get('presetId');

    if (action === 'createNode' && type && presetId) {
      const validTypes = ['mockup', 'angle', 'texture', 'ambience', 'luminance'];

      if (validTypes.includes(type)) {
        // Every preset category (angle/texture/ambience/luminance) is served by
        // the mockup node now; the per-category nodes are legacy (render only).
        const newNode: Node<FlowNodeData> = {
          id: generateNodeId('mockup'),
          type: 'mockup',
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
  // Node pinned to the side panel by an explicit "open in panel" (chat, shader).
  const [openChatNodeId, setOpenChatNodeId] = useState<string | null>(null);
  const [openDirectorNodeId, setOpenDirectorNodeId] = useState<string | null>(null);
  const [showDeleteChatNodeModal, setShowDeleteChatNodeModal] = useState(false);
  const [chatNodeToDelete, setChatNodeToDelete] = useState<string | null>(null);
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
  const openSaveWorkflow = useCallback(() => setShowSaveWorkflow(true), []);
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

  // Load user settings from backend once per session. Always ends "loaded"
  // (even with no saved settings or an error) so it neither retries on every
  // render nor blocks the persist effect below.
  const {
    setBackgroundColor,
    setGridColor,
    setShowGrid,
    setShowMinimap,
    setShowControls,
    setCursorColor,
    setBrandCyan,
    setExperimentalMode,
  } = canvasHeader;
  useEffect(() => {
    if (isAuthenticated !== true || isSettingsLoaded) return;
    let cancelled = false;
    (async () => {
      try {
        const settings = await getCanvasSettings();
        if (cancelled || !settings) return;
        if (settings.backgroundColor) setBackgroundColor(settings.backgroundColor);
        if (settings.gridColor) setGridColor(settings.gridColor);
        if (settings.showGrid !== undefined) setShowGrid(settings.showGrid);
        if (settings.showMinimap !== undefined) setShowMinimap(settings.showMinimap);
        if (settings.showControls !== undefined) setShowControls(settings.showControls);
        if (settings.cursorColor) setCursorColor(settings.cursorColor);
        if (settings.brandCyan) setBrandCyan(settings.brandCyan);
        if (settings.experimentalMode !== undefined) setExperimentalMode(settings.experimentalMode);
      } catch (error) {
        console.error('Failed to load canvas settings:', error);
      } finally {
        if (!cancelled) setIsSettingsLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isAuthenticated,
    isSettingsLoaded,
    setBackgroundColor,
    setGridColor,
    setShowGrid,
    setShowMinimap,
    setShowControls,
    setCursorColor,
    setBrandCyan,
    setExperimentalMode,
  ]);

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

  // Node asked to show its controls in the side panel (shader, chat).
  useEffect(() => {
    const onOpen = (e: Event) => {
      const nodeId = (e as CustomEvent<{ nodeId?: string }>).detail?.nodeId;
      if (!nodeId) return;
      setOpenChatNodeId(nodeId);
      setIsUniversalPanelOpen(true);
    };
    window.addEventListener(CANVAS_OPEN_SIDE_PANEL_EVENT, onOpen);
    return () => window.removeEventListener(CANVAS_OPEN_SIDE_PANEL_EVENT, onOpen);
  }, []);

  // Effect to auto-open the panel when activeSidePanel is set externally (e.g. from header button)
  useEffect(() => {
    if (canvasHeader.activeSidePanel) {
      setIsUniversalPanelOpen(true);
    }
  }, [canvasHeader.activeSidePanel]);

  // Persist settings to the backend only when the user changes one. The first
  // settled value after load is the baseline (opening a canvas writes nothing);
  // localStorage is handled by the context.
  const settingsBaselineRef = useRef<string | null>(null);
  useEffect(() => {
    if (isAuthenticated !== true || !isSettingsLoaded) return;
    const settings = {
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
    };
    const signature = JSON.stringify(settings);
    if (settingsBaselineRef.current === null || settingsBaselineRef.current === signature) {
      settingsBaselineRef.current = signature;
      return;
    }
    settingsBaselineRef.current = signature;
    debouncedUpdateSettings(settings);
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
    isSettingsLoaded,
    debouncedUpdateSettings,
  ]);

  // Drawing hook - initialize before history so we can pass drawings to it
  const drawing = useCanvasDrawing(reactFlowInstance, setNodes);

  // Hooks - initialize history first so it can be used in handlers
  const { addToHistory, handleUndo, handleRedo, resetHistory, getReferencedR2Urls } =
    useCanvasHistory(nodes, edges, setNodes, setEdges, drawing.drawings, drawing.setDrawings);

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

  /**
   * Removes the image node(s) of a mockup from the canvas. Undoable: the saved
   * mockup stays on the server, so Ctrl+Z brings back a node whose image still
   * exists. Deleting the mockup itself is `handleDeleteMockupPermanently`.
   */
  const handleDelete = useCallback(
    async (id: string) => {
      if (!id) return;
      const newNodes = nodes.filter(
        (n) => n.id !== id && !(n.type === 'image' && (n.data as ImageNodeData).mockup?._id === id)
      );
      if (newNodes.length === nodes.length) return;
      const kept = new Set(newNodes.map((n) => n.id));
      const newEdges = edges.filter((e) => kept.has(e.source) && kept.has(e.target));
      setNodes(newNodes);
      if (newEdges.length !== edges.length) setEdges(newEdges);
      setTimeout(() => {
        addToHistory(newNodes, newEdges, drawing.drawings);
      }, 0);
    },
    [nodes, setNodes, edges, setEdges, addToHistory, drawing.drawings]
  );

  /** Explicit "delete" of a saved mockup (viewer): server first, then the canvas node. */
  const handleDeleteMockupPermanently = useCallback(
    async (id: string) => {
      if (!id || !isAuthenticated) return;
      try {
        await mockupApi.delete(id);
        await handleDelete(id);
      } catch (err: any) {
        const errorMessage = err?.message || t('canvas.failedToDeleteMockup');
        toast.error(errorMessage, { duration: 5000 });
        if (isLocalDevelopment()) {
          console.error('Failed to delete mockup:', err);
        }
      }
    },
    [isAuthenticated, handleDelete, t]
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

  // Latest instance for the save path (the hook may read it from a stale closure).
  const reactFlowInstanceRef = useRef<ReactFlowInstance | null>(null);
  reactFlowInstanceRef.current = reactFlowInstance;
  // Only after the opening view settled (restored or fitted): before that the
  // instance reports {0,0,1}, and saving it would reopen the canvas empty.
  const viewportReadyRef = useRef(false);
  const handleViewportReady = useCallback(() => {
    viewportReadyRef.current = true;
  }, []);
  const getCurrentViewport = useCallback(
    () =>
      viewportReadyRef.current ? (reactFlowInstanceRef.current?.getViewport?.() ?? null) : null,
    []
  );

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
    initialViewport,
    persistViewport,
    saveStatus,
    lastSavedAt,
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
    getReferencedR2Urls,
    getCurrentViewport
  );

  // A (re)load remounts the flow: its opening view must settle again.
  useEffect(() => {
    if (isLoadingProject) viewportReadyRef.current = false;
  }, [isLoadingProject]);

  // Publish the real save status to the header (Salvando… / Salvo / Não salvo).
  useEffect(() => {
    setCanvasSaveStatus({ status: saveStatus, lastSavedAt });
  }, [saveStatus, lastSavedAt]);
  useEffect(() => () => setCanvasSaveStatus({ status: 'idle', lastSavedAt: null }), []);

  // Seed undo history with the LOADED project (it was seeded with the empty
  // pre-load canvas, so the first Ctrl+Z used to wipe everything).
  useEffect(() => {
    if (!loadedProjectId) {
      viewportReadyRef.current = false; // project switch: wait for the new view
      return;
    }
    resetHistory(nodes, edges, drawing.drawings);
    // Only on load completion — not on every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedProjectId, resetHistory]);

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

  // Handle multi-export requests
  const handleExportImagesRequest = useCallback(() => {
    setShowMultiExportModal(true);
  }, []);

  const handleExportAllImagesRequest = useCallback(async () => {
    // Collect every image/video result. Which types count comes from the node
    // registry (`exportable`), so new result types are never silently skipped.
    const imagesToExport: Array<{ url: string; name: string; kind: 'image' | 'video' }> = [];

    nodes.forEach((node) => {
      const media = getExportableMedia(node);
      if (!media) return;
      const name = (node.data as any)?.label || `${node.type}-${node.id.substring(0, 4)}`;
      imagesToExport.push({ url: media.url, name, kind: media.kind });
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
            const baseFilename = safeName || img.kind;
            const ext = img.kind === 'video' ? 'mp4' : 'png';
            let filename = `${baseFilename}.${ext}`;

            // Handle duplicates
            let counter = 1;
            while (usedNames.has(filename)) {
              filename = `${baseFilename}_${counter}.${ext}`;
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
          toast.success(t('canvas.exportSaved', { count: savedCount }));
        }
        if (errorCount > 0) {
          toast.warning(t('canvas.exportSomeFailed', { count: errorCount }));
        }
      } catch (err: any) {
        // User cancelled or API error
        if (err.name !== 'AbortError') {
          console.error('Directory selection failed:', err);
          toast.error(t('canvas.exportFailed'));
        }
      }
    } else {
      // No folder picker (Firefox/Safari): one .zip instead of N downloads.
      const toastId = toast.loading(`${t('canvas.exportingImages')} (${imagesToExport.length})`);
      try {
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        const usedNames = new Set<string>();
        let added = 0;
        let failed = 0;
        for (const img of imagesToExport) {
          try {
            const response = await fetch(img.url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const blob = await response.blob();
            const base = img.name.replace(/[^a-z0-9]/gi, '_').toLowerCase() || img.kind;
            const ext = img.kind === 'video' ? 'mp4' : blob.type.split('/')[1] || 'png';
            let filename = `${base}.${ext}`;
            for (let n = 1; usedNames.has(filename); n++) filename = `${base}_${n}.${ext}`;
            usedNames.add(filename);
            zip.file(filename, blob);
            added++;
          } catch (err) {
            console.error(`Failed to export ${img.name}:`, err);
            failed++;
          }
        }
        if (added === 0) {
          toast.error(t('canvas.exportFailed'), { id: toastId });
          return;
        }
        const archive = await zip.generateAsync({ type: 'blob' });
        const href = URL.createObjectURL(archive);
        const a = document.createElement('a');
        a.href = href;
        a.download = `${(projectName || 'canvas').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.zip`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 10_000);
        toast.success(t('canvas.exportSaved', { count: added }), { id: toastId });
        if (failed > 0) toast.warning(t('canvas.exportSomeFailed', { count: failed }));
      } catch (err) {
        console.error('Zip export failed:', err);
        toast.error(t('canvas.exportFailed'), { id: toastId });
      }
    }
  }, [nodes, t, projectName]);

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

  const nodeHandlers = useCanvasNodeHandlers(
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
  } = nodeHandlers;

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
    strategyHandlers,
    chatHandlers,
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

  const { handleAddNode } = useCanvasContextMenu({
    reactFlowWrapper,
    reactFlowInstance,
    contextMenu,
    setContextMenu,
    onConnect,
  });

  // ── Node registry: the one door for adding nodes ──
  // Keyed by every creator the registry may name; a missing one fails tsc.
  type RegistryCreator = (pos: { x: number; y: number }) => string | string[] | void | undefined;
  const registryCreators: Record<NodeCreatorName, RegistryCreator> = {
    addPromptNode: (p) => addPromptNode(p),
    addImageNode: (p) => addImageNode(p),
    addMockupNode: (p) => addMockupNode(p),
    addVideoNode: (p) => addVideoNode(p),
    addTextNode: (p) => addTextNode(p),
    addMergeNode: (p) => addMergeNode(p),
    addChatNode: (p) => addChatNode(p),
    addBrandCoreNode: (p) => addBrandCoreNode(p),
    addBrandNode: (p) => addBrandNode(p),
    addStrategyNode: (p) => addStrategyNode(p),
    addBrandBatchNode: (p) => addBrandBatchNode(p),
    addBrandKitNodes: (p) => addBrandKitNodes(p),
    addShaderNode: (p) => addShaderNode(p),
    addUpscaleNode: (p) => addUpscaleNode(p),
    addUpscaleBicubicNode: (p) => addUpscaleBicubicNode(p),
    addDirectorNode: (p) => addDirectorNode(p),
    addVideoInputNode: (p) => addVideoInputNode(p),
    addAngleNode: (p) => addAngleNode(p),
    addTextureNode: (p) => addTextureNode(p),
    addAmbienceNode: (p) => addAmbienceNode(p),
    addLuminanceNode: (p) => addLuminanceNode(p),
    addLogoNode: (p) => addLogoNode(p),
    addTextureFilterNode: (p) => addTextureFilterNode(p),
    addStudio3DNode: (p) => addStudio3DNode(p),
    addColorExtractorNode: (p) => addColorExtractorNode(p),
    addPDFNode: (p) => addPDFNode(p),
    addNodeBuilderNode: (p) => addNodeBuilderNode(p),
    addVariablesNode: (p) => addVariablesNode(p),
    addDataNode: (p) => addDataNode(p),
    addBatchRunnerNode: (p) => addBatchRunnerNode(p),
    addOutputNode: (p) => addOutputNode(p),
  };
  const registryCreatorsRef = useRef(registryCreators);
  registryCreatorsRef.current = registryCreators;

  const toIds = (result: string | string[] | void | undefined): string[] =>
    !result ? [] : Array.isArray(result) ? result : [result];

  /** Create a registry entry at a screen position. Returns the new node ids. */
  const createFromRegistry = useCallback(
    (item: RegistryItem, screenPos: { x: number; y: number }): string[] => {
      if (!item.create) return [];
      if (item.premium && !hasAccess) return [];
      return toIds(registryCreatorsRef.current[item.create](screenPos));
    },
    [hasAccess]
  );

  /** Rail click: viewport center; wires the selected node in, as the old toolbar did. */
  const addFromRail = useCallback(
    (item: RegistryItem) => {
      if (!reactFlowInstance) return;
      const selectedIds = nodesRef.current.filter((n) => n.selected).map((n) => n.id);
      const ids = createFromRegistry(item, {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      });
      if (ids.length > 0 && item.connectsFromSelection && selectedIds.length > 0) {
        setTimeout(() => {
          ids.forEach((target) => onConnect({ source: selectedIds[0], target } as any));
        }, 100);
      }
    },
    [reactFlowInstance, createFromRegistry, onConnect]
  );

  /** Palette pick: at the right-click / Cmd+K anchor; wires the dragged edge's source. */
  const addFromPalette = useCallback(
    (item: RegistryItem) => {
      handleAddNode((pos) => createFromRegistry(item, pos)[0], {
        targetHandle: item.connectTargetHandle,
      });
    },
    [handleAddNode, createFromRegistry]
  );

  const menuItems = React.useMemo(() => getMenuItems(hasAccess), [hasAccess]);
  const railItems = React.useMemo(() => getRailItems(hasAccess), [hasAccess]);

  const openPaletteAtCenter = useCallback(() => {
    const pane = reactFlowWrapper.current?.querySelector('.react-flow__pane');
    const rect = pane?.getBoundingClientRect();
    setContextMenu({
      x: window.innerWidth / 2 - (rect?.left ?? 0),
      y: window.innerHeight / 2 - (rect?.top ?? 0),
    });
  }, []);

  // Alt+drag duplicates the node in place before moving
  const onNodeDragStart = useCallback(
    (event: React.MouseEvent, node: Node<FlowNodeData>) => {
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

  const onNodeDragStop = onNodeDragStopOriginal;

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

  // Header menu (rename, brand link, export, JSON, workflows, presets).
  useRegisterCanvasHeaderActions({
    onProjectNameChange: handleProjectNameChange,
    onLinkedGuidelineChange: handleLinkedGuidelineChange,
    onImportCommunityPreset: handleImportCommunityPreset,
    onSaveWorkflow: openSaveWorkflow,
    onExportImagesRequest: handleExportImagesRequest,
    onExportAllImagesRequest: handleExportAllImagesRequest,
    onExportJson: handleExportJson,
    onImportJson: handleImportJson,
  });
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

  // Handle drop of rail items onto the canvas. Ids are registry keys
  // (`DroppableNodeType`); gating and creator come from the registry.
  const handleDropNode = useCallback(
    (nodeType: string, position: { x: number; y: number }) => {
      if (!reactFlowInstance) return;

      // CanvasFlow hands us FLOW coordinates; the creators expect client
      // (screen) coordinates and convert back with screenToFlowPosition.
      const screenPos = reactFlowInstance.flowToScreenPosition?.(position) ?? {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };
      const item = isValidDroppableNodeType(nodeType) ? getRegistryEntry(nodeType) : undefined;
      if (!item || createFromRegistry(item, screenPos).length === 0) {
        console.warn(`Unknown or unavailable node type: ${nodeType}`);
      }
    },
    [reactFlowInstance, createFromRegistry]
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
    handleViewOutput,
    handleEdit,
    onDeleteMockup: handleDelete,
    handlersRef,
    t,
  });

  // Handler for Brand Kit feature - creates MockupNodes and generates images
  const handleBrandKit = useCallback(
    async (nodeId: string, presetIds: string[]) => {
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

      // Prepare image as base64 string for generation
      const imageInput = imageBase64.startsWith('data:')
        ? imageBase64
        : `data:image/png;base64,${imageBase64}`;

      // Create MockupNodes in a horizontal grid
      const mockupNodeIds: { id: string; presetId: string }[] = [];
      const gridOffsetX = 320; // Horizontal spacing between nodes
      const startX = sourceNode.position.x + gridOffsetX;
      const startY = sourceNode.position.y;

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
          } as MockupNodeData,
        };

        mockupNodeIds.push({ id: newNodeId, presetId });
        newNodes.push(newNode);
      }

      // Add all nodes at once
      setNodes((nds: Node<FlowNodeData>[]) => {
        return [...nds, ...newNodes];
      });

      // Create edges after nodes are added
      setTimeout(() => {
        for (const { id: mockupNodeId } of mockupNodeIds) {
          onConnect({
            source: nodeId,
            target: mockupNodeId,
            sourceHandle: 'output-1',
            targetHandle: 'input-1',
          } as any);
        }
      }, 200);

      // Wait for edges to be created and nodes to be updated, then trigger generation
      setTimeout(
        async () => {
          // Use functional update to get latest nodes state
          setNodes((currentNodes: Node<FlowNodeData>[]) => {
            for (const { id: mockupNodeId, presetId } of mockupNodeIds) {
              const mockupNode = currentNodes.find((n) => n.id === mockupNodeId);

              if (
                mockupNode &&
                mockupNode.type === 'mockup' &&
                handlersRef.current?.handleMockupGenerate
              ) {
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
    setIsUniversalPanelOpen(true);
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
        if (chatData.messages && chatData.messages.length > 0) {
          chatHandlers.handleChatClearHistory(nodeId);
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
    [
      nodes,
      edges,
      setNodes,
      setEdges,
      addToHistory,
      openChatNodeId,
      setOpenChatNodeId,
      chatHandlers,
      t,
    ]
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

  // What nodes can do. Nodes read these from CanvasActionsContext by node id;
  // `node.data` stays plain JSON (nothing to strip from history, nothing to
  // re-inject after a load, undo or collaborative sync).
  const canvasActions = useStableCanvasActions({
    node: {
      remove: handleDelete,
      deleteWithConfirm: handleDeleteNodeById,
      duplicate: handleDuplicate,
      updateData: updateNodeData,
      addTextNode,
      brandKit: handleBrandKit,
      viewFullscreen: (imageUrl, imageBase64, sliders) =>
        setImageFullscreenModal({
          imageUrl,
          imageBase64,
          title: sliders ? t('canvas.shaderEffect') : undefined,
          sliders,
        }),
    },
    image: {
      view: handleView,
      edit: handleEdit,
      upload: nodeHandlers.handleUploadImage,
      resize: nodeHandlers.handleImageNodeResize,
      updateData: handleImageNodeDataUpdate,
    },
    output: { view: handleViewOutput, edit: handleEditOutput, updateData: updateNodeData },
    logo: {
      upload: nodeHandlers.handleLogoNodeUpload,
      updateData: nodeHandlers.handleLogoNodeDataUpdate,
    },
    merge: { updateData: handleMergeNodeDataUpdate },
    prompt: {
      generate: nodeHandlers.handlePromptGenerate,
      suggestPrompts: nodeHandlers.handlePromptSuggestPrompts,
      savePrompt: handleSavePrompt,
      updateData: handlePromptNodeDataUpdate,
      removeEdge: handlePromptRemoveEdge,
    },
    mockup: {
      generate: nodeHandlers.handleMockupGenerate,
      updateData: nodeHandlers.handleMockupNodeDataUpdate,
      addMockupNode: (nodeId) => {
        const source = nodesRef.current.find((n) => n.id === nodeId);
        if (!source) return;
        // Right of the source node, slightly lower so the two read as a pair.
        addMockupNode({ x: source.position.x + 370, y: source.position.y + 30 }, true);
      },
    },
    angle: {
      generate: nodeHandlers.handleAngleGenerate,
      updateData: nodeHandlers.handleAngleNodeDataUpdate,
    },
    texture: {
      generate: nodeHandlers.handleTextureGenerate,
      updateData: nodeHandlers.handleTextureNodeDataUpdate,
    },
    ambience: {
      generate: nodeHandlers.handleAmbienceGenerate,
      updateData: nodeHandlers.handleAmbienceNodeDataUpdate,
    },
    luminance: {
      generate: nodeHandlers.handleLuminanceGenerate,
      updateData: nodeHandlers.handleLuminanceNodeDataUpdate,
    },
    shader: {
      apply: nodeHandlers.handleShaderApply,
      updateData: nodeHandlers.handleShaderNodeDataUpdate,
    },
    textureFilter: {
      apply: nodeHandlers.handleTextureFilterApply,
      updateData: nodeHandlers.handleTextureFilterNodeDataUpdate,
    },
    studio3d: {
      apply: nodeHandlers.handleStudio3DApply,
      updateData: nodeHandlers.handleStudio3DNodeDataUpdate,
    },
    upscaleBicubic: {
      apply: nodeHandlers.handleUpscaleBicubicApply,
      updateData: nodeHandlers.handleUpscaleBicubicNodeDataUpdate,
    },
    upscale: { upscale: handleUpscale, updateData: handleUpscaleNodeDataUpdate },
    video: {
      generate: nodeHandlers.handleVideoNodeGenerate,
      updateData: nodeHandlers.handleVideoNodeDataUpdate,
    },
    videoInput: {
      uploadVideo: nodeHandlers.handleVideoInputNodeUpload,
      updateData: nodeHandlers.handleVideoInputNodeDataUpdate,
    },
    brand: {
      analyze: nodeHandlers.handleBrandAnalyze,
      uploadLogo: nodeHandlers.handleBrandLogoUpload,
      uploadPdf: nodeHandlers.handleBrandPdfUpload,
      updateData: nodeHandlers.handleBrandNodeDataUpdate,
    },
    pdf: {
      uploadPdf: nodeHandlers.handlePDFNodeUpload,
      updateData: nodeHandlers.handlePDFNodeDataUpdate,
    },
    colorExtractor: {
      extract: nodeHandlers.handleColorExtractorExtract,
      regenerateOne: nodeHandlers.handleColorExtractorRegenerateOne,
      upload: nodeHandlers.handleColorExtractorUpload,
      updateData: nodeHandlers.handleColorExtractorNodeDataUpdate,
    },
    strategy: {
      generate: strategyHandlers.handleStrategyNodeGenerate,
      generateSection: strategyHandlers.handleStrategyNodeGenerateSection,
      generateAll: strategyHandlers.handleStrategyNodeGenerateAll,
      initialAnalysis: strategyHandlers.handleStrategyNodeInitialAnalysis,
      cancelGeneration: strategyHandlers.handleStrategyNodeCancelGeneration,
      generatePDF: strategyHandlers.handleStrategyNodeGeneratePDF,
      save: strategyHandlers.handleStrategyNodeSave,
      updateData: strategyHandlers.handleStrategyNodeDataUpdate,
      openProjectModal: (nodeId) => {
        setProjectModalNodeId(nodeId);
        setShowProjectModal(true);
      },
    },
    brandCore: {
      analyze: nodeHandlers.handleBrandCoreAnalyze,
      cancelAnalyze: nodeHandlers.handleBrandCoreCancelAnalyze,
      generateVisualPrompts: nodeHandlers.handleBrandCoreGenerateVisualPrompts,
      generateStrategicPrompts: nodeHandlers.handleBrandCoreGenerateStrategicPrompts,
      updateData: nodeHandlers.handleBrandCoreDataUpdate,
      uploadPdfToR2: nodeHandlers.handleBrandCoreUploadPdfToR2,
    },
    text: { updateData: handleTextNodeDataUpdate },
    data: { updateData: handleDataNodeDataUpdate },
    variables: { updateData: handleVariablesNodeDataUpdate },
    chat: {
      sendMessage: chatHandlers.handleChatSendMessage,
      updateData: chatHandlers.handleChatUpdateData,
      clearHistory: chatHandlers.handleChatClearHistory,
      addPromptNode: chatHandlers.handleChatAddPromptNode,
      createNode: chatHandlers.handleChatCreateNode,
      editConnectedNode: chatHandlers.handleChatEditConnectedNode,
      attachMedia: chatHandlers.handleChatAttachMedia,
      openSidebar: handleChatOpenSidebar,
      removeEdge: handlePromptRemoveEdge,
    },
    director: {
      analyze: handleDirectorAnalyze,
      generatePrompt: handleDirectorGeneratePrompt,
      generateMockup: handleDirectorGenerateMockup,
      updateData: handleDirectorNodeDataUpdate,
      openSidePanel: handleDirectorOpenSidebar,
    },
    nodeBuilder: {
      sendMessage: handleNodeBuilderSendMessage,
      spawnCustomNode: handleNodeBuilderSpawn,
      updateData: handleNodeBuilderUpdateData,
    },
    custom: {
      execute: handleCustomNodeExecute,
      // Was wired to the prompt updater, which filters by type: every write was dropped.
      updateData: updateNodeData,
    },
    batchRunner: {
      run: handleBatchRun,
      cancel: handleBatchCancel,
      updateData: handleBatchNodeDataUpdate,
    },
    brandBatch: {
      run: handleBrandBatchRun,
      cancel: handleBrandBatchCancel,
      updateData: handleBrandBatchNodeDataUpdate,
      addReferences: nodeHandlers.handleBrandBatchAddReferences,
    },
  });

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

  // Close the Director panel when its node is deleted (never on deselection:
  // the user opened it, the user closes it).
  useEffect(() => {
    if (openDirectorNodeId && !nodes.find((n) => n.id === openDirectorNodeId)) {
      setOpenDirectorNodeId(null);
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

  // One prop set for both canvases (solo and collaborative); each adds only what is its own.
  const sharedFlowProps = {
    nodes,
    edges,
    onEdgesChange,
    onConnect,
    onConnectStart,
    onConnectEnd,
    onNodeDragStart,
    onNodeDragStop,
    onPaneContextMenu,
    onNodeContextMenu,
    onEdgeClick,
    onEdgeContextMenu,
    nodeTypes,
    reactFlowWrapper,
    initialViewport,
    onViewportChangeEnd: persistViewport,
    onViewportReady: handleViewportReady,
    onDropImage: handleDropImage,
    onDropNode: handleDropNode,
    onAddColorExtractor: addColorExtractorNode,
    strokeColor: drawing.drawingState.strokeColor,
    strokeSize: drawing.drawingState.strokeSize,
    isDrawingMode: drawing.drawingState.isDrawingMode,
    drawingType: drawing.drawingState.drawingType,
    onDrawingStart: drawing.startDrawing,
    onDrawingMove: drawing.draw,
    onDrawingEnd: handleStopDrawing,
    currentPathData: drawing.currentPathData,
    isDrawing: drawing.isDrawing,
    drawings: drawing.drawings,
    selectedDrawingIds: drawing.selectedDrawingIds,
    selectionBox: drawing.selectionBox,
    activeTool,
    onSelectionBoxStart: drawing.startSelectionBox,
    onSelectionBoxUpdate: drawing.updateSelectionBox,
    onSelectionBoxEnd: drawing.endSelectionBox,
    onDrawingClick: (id: string) => drawing.setSelectedDrawingId(id),
    editingDrawingId: drawing.editingDrawingId,
    onStartEditingText: drawing.startEditingText,
    onUpdateDrawingText: handleUpdateDrawingText,
    onStopEditingText: drawing.stopEditingText,
    onCreateTextDrawing: (position: { x: number; y: number }) => {
      addToHistory(nodes, edges, drawing.drawings);
      drawing.createTextDrawing?.(position);
    },
    onMoveDrawings: (ids: Set<string>, delta: { x: number; y: number }) => {
      drawing.moveDrawings?.(ids, delta);
    },
    onInteractionEnd: () => {
      addToHistory(nodes, edges, drawing.drawings);
    },
    shapePreview:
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
        : null,
  };

  return (
    <CanvasActionsProvider actions={canvasActions} userMockups={userMockups}>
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
                      {...sharedFlowProps}
                      handleNodesChange={handleNodesChange}
                      setReactFlowInstance={setReactFlowInstance}
                      projectId={projectId}
                      isCollaborative={isCollaborative}
                      setNodes={setNodes}
                      setEdges={setEdges}
                      saveImmediately={saveImmediately}
                      onOthersCountChange={setOthersCount}
                      onUpdateDrawingBounds={(id, bounds) => {
                        addToHistory(nodes, edges, drawing.drawings);
                        drawing.updateDrawingBounds?.(id, bounds);
                      }}
                    />
                  </RoomProvider>
                ) : (
                  <CanvasFlow
                    {...sharedFlowProps}
                    onNodesChange={handleNodesChange}
                    onInit={setReactFlowInstance}
                    backgroundColor={backgroundColor}
                    gridColor={gridColor}
                    showGrid={showGrid}
                    showMinimap={showMinimap}
                    showControls={showControls}
                    cursorColor={cursorColor}
                    reactFlowInstance={reactFlowInstance}
                    experimentalMode={experimentalMode}
                    edgeStyle={edgeStyle}
                    edgeStrokeWidth={edgeStrokeWidth}
                    onUpdateDrawingBounds={(id, bounds) => {
                      drawing.updateDrawingBounds?.(id, bounds);
                    }}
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
                  ? () => handleDeleteMockupPermanently(selectedMockup._id)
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
            <AddNodePalette
              x={contextMenu.x}
              y={contextMenu.y}
              items={menuItems}
              onSelect={addFromPalette}
              sourceNodeId={contextMenu.sourceNodeId}
              nodes={nodes}
              onClose={() => setContextMenu(null)}
              onExport={handleExport}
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
              onDelete={() =>
                nodeContextMenu?.nodeId && handleDeleteNodeById(nodeContextMenu.nodeId)
              }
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
                      if (
                        typeof project.data.persona === 'object' &&
                        project.data.persona !== null
                      ) {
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

                    strategyHandlers.handleStrategyNodeDataUpdate(projectModalNodeId, {
                      prompt: project.prompt || '',
                      name: project.name || '',
                      strategyData: convertedStrategyData,
                      projectId: project._id || (project as any).id,
                    });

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
            // The node the user explicitly opened stays in the panel.
            const pinned = openChatNodeId ? nodes.find((n) => n.id === openChatNodeId) : undefined;
            if (pinned && !selected.find((n) => n.id === pinned.id)) {
              return [pinned, ...selected];
            }
            return selected;
          })()}
          isOpen={isUniversalPanelOpen}
          activeSidePanel={canvasHeader.activeSidePanel}
          onImportCommunityPreset={handleImportCommunityPreset}
          onClose={() => {
            setIsUniversalPanelOpen(false);
            setOpenChatNodeId(null);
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
            items={railItems}
            onAdd={addFromRail}
            onOpenPalette={openPaletteAtCenter}
            isCollapsed={isToolbarCollapsed}
            backgroundColor={backgroundColor}
          />
        </div>
      </PageShell>
    </CanvasActionsProvider>
  );
};

export default CanvasPage;
