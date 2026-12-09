import { useCallback, useEffect, useRef } from 'react';
import type { Node, Edge } from '@xyflow/react';
import type {
  FlowNodeData,
  ImageNodeData,
  MergeNodeData,
  EditNodeData,
  UpscaleNodeData,
  UpscaleBicubicNodeData,
  MockupNodeData,
  PromptNodeData,
  OutputNodeData,
  BrandNodeData,
  AngleNodeData,
  LogoNodeData,
  PDFNodeData,
  StrategyNodeData,
  BrandCoreData,
  VideoNodeData,
  TextureNodeData,
  AmbienceNodeData,
  LuminanceNodeData,
  ShaderNodeData,
  TextNodeData,
  ChatNodeData,
  VariablesNodeData,
  DataNodeData,
  BatchRunnerNodeData,
  TextureFilterNodeData,
  Studio3DNodeData,
} from '@/types/reactFlow';
import type { UploadedImage } from '@/types/types';
import type { Mockup } from '@/services/mockupApi';
import type { ReactFlowInstance } from '@/types/reactflow-instance';
import type { MockupPresetType } from '@/types/mockupPresets';
import { generateNodeId } from '@/utils/canvas/canvasNodeUtils';
import { trackCanvasEvent } from '@/utils/canvasAnalytics';
import { toast } from 'sonner';
import { useCanvasStrategyHandler } from './useCanvasStrategyHandler';
import { useCanvasChatHandler } from './useCanvasChatHandler';
import { canvasApi } from '@/services/canvasApi';
import type { BrandGuideline } from '@/lib/figma-types';
import { isLocalDevelopment } from '@/utils/env';
import { DEFAULT_MODEL, DEFAULT_ASPECT_RATIO } from '@/constants/geminiModels';
import { GEMINI_MODELS } from '@/constants/geminiModels';
import { translate } from '@/utils/localeUtils';

export const useCanvasNodeCreation = (
  reactFlowInstance: ReactFlowInstance | null,
  nodes: Node<FlowNodeData>[],
  edges: Edge[],
  setNodes: (
    nodes: Node<FlowNodeData>[] | ((prev: Node<FlowNodeData>[]) => Node<FlowNodeData>[])
  ) => void,
  addToHistory: (nodes: Node<FlowNodeData>[], edges: Edge[]) => void,
  handleView: (mockup: Mockup) => void,
  handleEdit: (mockup: Mockup) => void,
  handleDelete: (id: string) => Promise<void>,
  handleDuplicate: (id: string) => void,
  handlersRef: React.MutableRefObject<any>,
  subscriptionStatus: any,
  nodesRef: React.MutableRefObject<Node<FlowNodeData>[]>,
  updateNodeData: <T extends FlowNodeData>(
    nodeId: string,
    newData: Partial<T>,
    nodeType?: string
  ) => void,
  saveImmediately?: () => Promise<void>,
  canvasId?: string,
  linkedGuideline?: BrandGuideline | null
) => {
  // ========== STRATEGY NODE HANDLERS ==========
  // Handlers para gerenciar operações de node de estratégia
  // Utiliza hook separado useCanvasStrategyHandler

  const {
    handleStrategyNodeGenerate,
    handleStrategyNodeDataUpdate,
    handleStrategyNodeGenerateSection,
    handleStrategyNodeGenerateAll,
    handleStrategyNodeInitialAnalysis,
    handleStrategyNodeCancelGeneration,
    handleStrategyNodeGeneratePDF,
    handleStrategyNodeSave,
  } = useCanvasStrategyHandler({
    nodesRef,
    updateNodeData,
    saveImmediately,
  });

  // ========== REFS FOR NODE CREATORS ==========
  // Refs to hold node creation functions (defined later in hook)
  const nodeCreatorsRef = useRef<{
    addPromptNode?: (pos?: { x: number; y: number }, data?: any) => string | undefined;
    addMockupNode?: (pos?: { x: number; y: number }) => string | undefined;
    addStrategyNode?: (pos?: { x: number; y: number }) => string | undefined;
    addTextNode?: (pos?: { x: number; y: number }, text?: string) => string | undefined;
    addMergeNode?: (pos?: { x: number; y: number }) => string | undefined;
    addImageNode?: (pos?: { x: number; y: number }) => string | undefined;
  }>({});

  const edgesRef = useRef<Edge[]>(edges);
  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  // ========== CHAT NODE HANDLERS ==========
  // Handlers para gerenciar operações de node de chat
  // Utiliza hook separado useCanvasChatHandler

  const {
    handleChatSendMessage,
    handleChatUpdateData,
    handleChatClearHistory,
    handleChatAddPromptNode,
    handleChatCreateNode,
    handleChatEditConnectedNode,
    getConnectedNodeIds,
    handleChatAttachMedia,
  } = useCanvasChatHandler({
    nodesRef,
    edgesRef,
    updateNodeData,
    userId: undefined, // Optional: userId can be passed for user-specific features
    saveImmediately,
    nodeCreators: nodeCreatorsRef.current,
    setEdges: undefined, // Will be passed from CanvasPage if needed
    addPromptNode: (pos, data) => nodeCreatorsRef.current.addPromptNode?.(pos, data),
    linkedGuideline,
  });

  const addMergeNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('merge'),
        type: 'merge',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'merge',
          prompt: '',
          model: DEFAULT_MODEL,
          connectedImages: [],
        } as MergeNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addPromptNode = useCallback(
    (
      customPosition?: { x: number; y: number },
      initialData?: Partial<PromptNodeData>
    ): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('prompt'),
        type: 'prompt',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'prompt',
          prompt: initialData?.prompt || '',
          model: initialData?.model || DEFAULT_MODEL,
        } as PromptNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addVideoNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('video'),
        type: 'video',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'video',
          prompt: '',
          model: 'veo-3.1-generate-preview',
        } as VideoNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addBrandNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('brand'),
        type: 'brand',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'brand',
        } as BrandNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addUpscaleNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('upscale'),
        type: 'upscale',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'upscale',
          targetResolution: '4K',
        } as UpscaleNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addMockupNode = useCallback(
    (customPosition?: { x: number; y: number }, isFlowPosition?: boolean): string | undefined => {
      if (!reactFlowInstance) return;

      let position;

      if (customPosition && isFlowPosition) {
        // Use flow coordinates directly
        position = customPosition;
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } else {
        // Convert screen coordinates to flow coordinates
        const screenPos = customPosition || {
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        };

        try {
          position = reactFlowInstance.screenToFlowPosition(screenPos);
          // Validate position
          if (!position || isNaN(position.x) || isNaN(position.y)) {
            position = { x: 0, y: 0 };
          }
        } catch (error) {
          console.error('Error converting screen position to flow position:', error);
          position = { x: 0, y: 0 };
        }
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('mockup'),
        type: 'mockup',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'mockup',
          selectedPreset: 'cap',
        } as MockupNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addAngleNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('angle'),
        type: 'angle',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'angle',
          selectedAngle: 'eye-level',
        } as AngleNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addTextureNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('texture'),
        type: 'texture',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'texture',
          selectedPreset: 'wood-grain',
        } as TextureNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addAmbienceNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('ambience'),
        type: 'ambience',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'ambience',
          selectedPreset: 'studio',
        } as AmbienceNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addLuminanceNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('luminance'),
        type: 'luminance',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'luminance',
          selectedPreset: 'natural-light',
        } as LuminanceNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addShaderNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('shader'),
        type: 'shader',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'shader',
        } as ShaderNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addTextureFilterNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('textureFilter'),
        type: 'textureFilter',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'textureFilter',
          textureSrc: '/textures/visant-grid.svg',
          textureName: 'Visant Grid',
        } as TextureFilterNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          reactFlowInstance?.fitView({ padding: 0.3, maxZoom: 1, nodes: [newNode] });
        }, 100);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addStudio3DNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('studio3d'),
        type: 'studio3d',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'studio3d',
        } as Studio3DNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          reactFlowInstance?.fitView({ padding: 0.3, maxZoom: 1, nodes: [newNode] });
        }, 100);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addUpscaleBicubicNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('upscaleBicubic'),
        type: 'upscaleBicubic',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'upscaleBicubic',
          scaleFactor: 2.0,
        } as UpscaleBicubicNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addImageNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return undefined;

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const tempMockup: Mockup = {
        _id: `temp-${Date.now()}`,
        imageBase64: '',
        prompt: 'Empty image node',
        designType: 'blank',
        tags: [],
        brandingTags: [],
        aspectRatio: DEFAULT_ASPECT_RATIO,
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

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });
      toast.success(translate('canvas.imageNodeAdded'), { duration: 3000 });
      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [
      reactFlowInstance,
      handleView,
      handleEdit,
      handleDelete,
      nodes,
      edges,
      addToHistory,
      setNodes,
      handlersRef,
      updateNodeData,
    ]
  );

  const handlePasteImage = useCallback(
    async (image: UploadedImage) => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      if (isLocalDevelopment()) {
        console.log('[handlePasteImage] Called with:', {
          hasFile: !!image.file,
          hasBase64: !!image.base64,
          base64Length: image.base64?.length,
        });
      }

      // Validate image data
      if (!image.file && !image.base64) {
        toast.error(translate('canvas.noImageFoundPaste'));
        return;
      }

      const selectedImageNodes = nodes.filter((n) => n.selected && n.type === 'image');

      // If File is available, use direct upload to R2 (bypasses 4.5MB JSON limit)
      if (image.file && canvasId) {
        try {
          // Show loading toast for large images
          const fileSizeMB = image.file.size / 1024 / 1024;
          const loadingToast =
            fileSizeMB > 2
              ? toast.loading(translate('canvas.uploadingImage'), { duration: Infinity })
              : null;

          // Validate file size before processing (very large files may cause issues)
          const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB absolute limit
          if (image.file.size > MAX_FILE_SIZE) {
            if (loadingToast) toast.dismiss(loadingToast);
            toast.error(
              translate('canvas.imageTooLargeMax', undefined, {
                size: (image.file.size / 1024 / 1024).toFixed(2),
                max: (MAX_FILE_SIZE / 1024 / 1024).toFixed(0),
              }),
              { duration: 5000 }
            );
            return;
          }

          if (selectedImageNodes.length > 0) {
            // Upload to existing nodes
            let successCount = 0;
            let errorCount = 0;

            for (const node of selectedImageNodes) {
              try {
                // Verify node still exists before uploading
                const currentNode = nodes.find((n) => n.id === node.id && n.type === 'image');
                if (!currentNode) {
                  console.warn(`Node ${node.id} no longer exists, skipping upload`);
                  errorCount++;
                  continue;
                }

                const imageUrl = await canvasApi.uploadImageToR2Direct(
                  image.file,
                  canvasId,
                  node.id
                );

                // Verify node still exists before updating (may have been deleted during upload)
                setNodes((nds: Node<FlowNodeData>[]) => {
                  const nodeExists = nds.some((n) => n.id === node.id && n.type === 'image');
                  if (!nodeExists) {
                    console.warn(`Node ${node.id} was deleted during upload`);
                    return nds;
                  }

                  return nds.map((n: Node<FlowNodeData>) => {
                    if (n.id === node.id && n.type === 'image') {
                      const data = n.data as ImageNodeData;
                      const updatedMockup: Mockup = {
                        ...data.mockup,
                        imageUrl,
                        imageBase64: undefined, // Remove base64 after successful upload
                        prompt: 'Pasted image',
                      };
                      return {
                        ...n,
                        data: {
                          ...data,
                          mockup: updatedMockup,
                        } as ImageNodeData,
                      } as Node<FlowNodeData>;
                    }
                    return n;
                  });
                });
                successCount++;
              } catch (error: any) {
                errorCount++;
                console.error(`Failed to upload image to node ${node.id}:`, error);
                // Try fallback to base64 for this specific node
                try {
                  const reader = new FileReader();
                  reader.onload = (event) => {
                    const result = event.target?.result as string;
                    if (result) {
                      const base64 = result.includes(',') ? result.split(',')[1] : result;
                      setNodes((nds: Node<FlowNodeData>[]) => {
                        return nds.map((n: Node<FlowNodeData>) => {
                          if (n.id === node.id && n.type === 'image') {
                            const data = n.data as ImageNodeData;
                            const updatedMockup: Mockup = {
                              ...data.mockup,
                              imageBase64: base64,
                              prompt: 'Pasted image',
                            };
                            return {
                              ...n,
                              data: {
                                ...data,
                                mockup: updatedMockup,
                              } as ImageNodeData,
                            } as Node<FlowNodeData>;
                          }
                          return n;
                        });
                      });
                    }
                  };
                  reader.readAsDataURL(image.file);
                } catch (fallbackError) {
                  console.error(
                    `Fallback to base64 also failed for node ${node.id}:`,
                    fallbackError
                  );
                }
              }
            }

            if (loadingToast) toast.dismiss(loadingToast);

            if (errorCount > 0 && successCount === 0) {
              toast.error(
                translate('canvas.pasteUploadFailedNodes', undefined, { count: errorCount }),
                { duration: 4000 }
              );
            } else if (errorCount > 0) {
              toast.warning(
                translate('canvas.pastePartialNodes', undefined, {
                  success: successCount,
                  failed: errorCount,
                }),
                { duration: 4000 }
              );
            } else {
              toast.success(
                translate('canvas.pastedIntoNodes', undefined, { count: successCount }),
                { duration: 2000 }
              );
            }
            return;
          }

          // Create new node and upload directly
          let position;
          try {
            position = reactFlowInstance.screenToFlowPosition({
              x: window.innerWidth / 2,
              y: window.innerHeight / 2,
            });
            if (!position || isNaN(position.x) || isNaN(position.y)) {
              position = { x: 0, y: 0 };
            }
          } catch (error) {
            console.error('Error converting screen position to flow position:', error);
            position = { x: 0, y: 0 };
          }

          const newNodeId = generateNodeId('image');
          const tempMockup: Mockup = {
            _id: `temp-${Date.now()}`,
            prompt: 'Pasted image',
            designType: 'blank',
            tags: [],
            brandingTags: [],
            aspectRatio: DEFAULT_ASPECT_RATIO,
          };

          const newNode: Node<FlowNodeData> = {
            id: newNodeId,
            type: 'image',
            position,
            data: {
              type: 'image',
              mockup: tempMockup,
            } as ImageNodeData,
          };

          addToHistory(nodes, edges);
          setNodes((nds: Node<FlowNodeData>[]) => {
            const newNodes = [...nds, newNode];
            setTimeout(() => {
              addToHistory(newNodes, edges);
            }, 0);
            return newNodes;
          });

          // Upload directly to R2
          try {
            const imageUrl = await canvasApi.uploadImageToR2Direct(image.file, canvasId, newNodeId);

            // Verify node still exists before updating (may have been deleted during upload)
            setNodes((nds: Node<FlowNodeData>[]) => {
              const nodeExists = nds.some((n) => n.id === newNodeId && n.type === 'image');
              if (!nodeExists) {
                console.warn(`Node ${newNodeId} was deleted during upload`);
                return nds;
              }

              return nds.map((n: Node<FlowNodeData>) => {
                if (n.id === newNodeId && n.type === 'image') {
                  const data = n.data as ImageNodeData;
                  const updatedMockup: Mockup = {
                    ...data.mockup,
                    imageUrl,
                    imageBase64: undefined, // Remove base64 after successful upload
                    prompt: 'Pasted image',
                  };
                  return {
                    ...n,
                    data: {
                      ...data,
                      mockup: updatedMockup,
                    } as ImageNodeData,
                  } as Node<FlowNodeData>;
                }
                return n;
              });
            });

            if (loadingToast) toast.dismiss(loadingToast);
            toast.success(translate('canvas.imagePasted'), { duration: 2000 });
          } catch (error: any) {
            console.error('Failed to upload pasted image to R2:', error);
            if (loadingToast) toast.dismiss(loadingToast);

            // Show user-friendly error message
            const errorMessage = error?.message?.includes('Failed to get upload URL')
              ? translate('canvas.uploadServerFailedFallback')
              : error?.message?.includes('Failed to upload to R2')
                ? translate('canvas.uploadFailedFallback')
                : translate('canvas.uploadFailedFallback');

            toast.warning(errorMessage, { duration: 3000 });

            // Fallback to base64 if direct upload fails
            try {
              const reader = new FileReader();
              reader.onload = (event) => {
                const result = event.target?.result as string;
                if (result) {
                  const base64 = result.includes(',') ? result.split(',')[1] : result;
                  setNodes((nds: Node<FlowNodeData>[]) => {
                    return nds.map((n: Node<FlowNodeData>) => {
                      if (n.id === newNodeId && n.type === 'image') {
                        const data = n.data as ImageNodeData;
                        const updatedMockup: Mockup = {
                          ...data.mockup,
                          imageBase64: base64,
                          prompt: 'Pasted image',
                        };
                        return {
                          ...n,
                          data: {
                            ...data,
                            mockup: updatedMockup,
                          } as ImageNodeData,
                        } as Node<FlowNodeData>;
                      }
                      return n;
                    });
                  });
                  toast.success(translate('canvas.imagePastedFallback'), { duration: 2000 });
                }
              };
              reader.onerror = () => {
                toast.error(translate('canvas.processImageFailed'), {
                  duration: 4000,
                });
              };
              reader.readAsDataURL(image.file);
            } catch (fallbackError) {
              console.error('Fallback to base64 also failed:', fallbackError);
              toast.error(translate('canvas.processImageFailed'), {
                duration: 4000,
              });
            }
          }
          return;
        } catch (error: any) {
          console.error('Error processing pasted image with direct upload:', error);
          const errorMessage = error?.message || translate('canvas.imageProcessUnknownError');
          toast.error(
            translate('canvas.pasteRetryingFallback', undefined, { error: errorMessage }),
            { duration: 3000 }
          );
          // Fall through to base64 method below
        }
      }

      // Fallback to base64 method (for compatibility or when File is not available)
      // This happens when: File is not available, canvasId is missing, or direct upload failed
      if (!canvasId) {
        toast.warning(translate('canvas.projectUnsavedUpload'), { duration: 4000 });
      }

      let processedBase64 = image.base64;
      if (!processedBase64) {
        toast.error(translate('canvas.processPastedImageFailed'));
        return;
      }

      if (selectedImageNodes.length > 0) {
        selectedImageNodes.forEach((node) => {
          handlersRef.current.handleUploadImage(node.id, processedBase64);
        });
        toast.success(
          translate('canvas.pastedIntoNodes', undefined, { count: selectedImageNodes.length }),
          { duration: 2000 }
        );
        return;
      }

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        });
        // Validate position
        if (!position || isNaN(position.x) || isNaN(position.y)) {
          position = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      const tempMockup: Mockup = {
        _id: `temp-${Date.now()}`,
        imageBase64: processedBase64,
        prompt: 'Pasted image',
        designType: 'blank',
        tags: [],
        brandingTags: [],
        aspectRatio: DEFAULT_ASPECT_RATIO,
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

      addToHistory(nodes, edges);

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      // Automatically upload to Cloudflare R2 in background
      // Use setTimeout to ensure node is added to state before upload
      setTimeout(() => {
        if (handlersRef.current?.handleUploadImage) {
          handlersRef.current.handleUploadImage(newNode.id, processedBase64);
        }
      }, 100);

      toast.success(translate('canvas.imagePasted'), { duration: 2000 });
    },
    [
      reactFlowInstance,
      handleView,
      handleEdit,
      handleDelete,
      nodes,
      edges,
      addToHistory,
      setNodes,
      handlersRef,
      canvasId,
      updateNodeData,
    ]
  );

  const addOutputNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) return;

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('output'),
        type: 'output',
        position,
        data: {
          type: 'output',
        } as OutputNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addBrandKitNodes = useCallback(
    (customPosition?: { x: number; y: number }): string[] => {
      if (!reactFlowInstance) return [];

      // 5 presets diferentes para o brand kit
      const brandKitPresets: MockupPresetType[] = ['cap', 'tshirt', 'business-card', 'mug', 'bag'];

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let basePosition;
      try {
        basePosition = reactFlowInstance.screenToFlowPosition(screenPos);
        if (!basePosition || isNaN(basePosition.x) || isNaN(basePosition.y)) {
          basePosition = { x: 0, y: 0 };
        }
      } catch (error) {
        console.error('Error converting screen position to flow position:', error);
        basePosition = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNodes: Node<FlowNodeData>[] = brandKitPresets.map((preset, index) => {
        // Organizar em coluna única: todos empilhados verticalmente
        const offsetY = index * 250; // Espaçamento vertical entre node

        return {
          id: generateNodeId('mockup'),
          type: 'mockup',
          position: {
            x: basePosition.x,
            y: basePosition.y + offsetY,
          },
          draggable: true,
          connectable: true,
          selectable: true,
          data: {
            type: 'mockup',
            selectedPreset: preset,
          } as MockupNodeData,
        };
      });

      const newNodeIds = newNodes.map((node) => node.id);

      setNodes((nds: Node<FlowNodeData>[]) => {
        const updatedNodes = [...nds, ...newNodes];
        setTimeout(() => {
          addToHistory(updatedNodes, edges);
        }, 0);
        return updatedNodes;
      });

      toast.success(translate('canvas.brandKitCreated'), { duration: 2000 });

      return newNodeIds;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addLogoNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('logo'),
        type: 'logo',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'logo',
        },
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addColorExtractorNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('colorExtractor'),
        type: 'colorExtractor',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'colorExtractor',
          extractedColors: [],
        },
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addPDFNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('pdf'),
        type: 'pdf',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'pdf',
        },
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addStrategyNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('strategy'),
        type: 'strategy',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'strategy',
          strategyType: 'all',
        },
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addBrandCoreNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('brandCore'),
        type: 'brandCore',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'brandCore',
        },
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addVideoInputNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('videoInput'),
        type: 'videoInput',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'videoInput',
        } as any,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addTextNode = useCallback(
    (
      customPosition?: { x: number; y: number },
      initialText?: string,
      isFlowPosition?: boolean
    ): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      let position;
      if (customPosition && isFlowPosition) {
        // If customPosition is already in flow coordinates, validate and use it directly
        if (
          customPosition.x !== undefined &&
          customPosition.y !== undefined &&
          !isNaN(customPosition.x) &&
          !isNaN(customPosition.y)
        ) {
          position = { x: customPosition.x, y: customPosition.y };
        } else {
          console.warn('Invalid flow position provided, using default position');
          position = { x: 0, y: 0 };
        }
      } else {
        // Otherwise, treat as screen coordinates and convert
        const screenPos = customPosition || {
          x: window.innerWidth / 2,
          y: window.innerHeight / 2,
        };

        try {
          position = reactFlowInstance.screenToFlowPosition(screenPos);
          // Validate position
          if (!position || isNaN(position.x) || isNaN(position.y)) {
            position = { x: 0, y: 0 };
          }
        } catch (error) {
          console.error('Error converting screen position to flow position:', error);
          position = { x: 0, y: 0 };
        }
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('text'),
        type: 'text',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'text',
          text: initialText || '',
        } as TextNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addVariablesNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
        x: window.innerWidth / 2,
        y: window.innerHeight / 2,
      };

      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        if (!position || isNaN(position.x) || isNaN(position.y)) position = { x: 0, y: 0 };
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('variables'),
        type: 'variables',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'variables',
          variables: [{ key: '', value: '' }],
        } as VariablesNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => addToHistory(newNodes, edges), 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addDataNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        if (!position || isNaN(position.x) || isNaN(position.y)) position = { x: 0, y: 0 };
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('data'),
        type: 'data',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'data',
          rows: [],
          columns: [],
          selectedRowIndex: 0,
        } as DataNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => addToHistory(newNodes, edges), 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addBatchRunnerNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        if (!position || isNaN(position.x) || isNaN(position.y)) position = { x: 0, y: 0 };
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const handlers = handlersRef.current as any;
      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('batchRunner'),
        type: 'batchRunner',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'batchRunner',
          status: 'idle',
          results: [],
          concurrency: 1,
        } as BatchRunnerNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => addToHistory(newNodes, edges), 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addBrandBatchNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        if (!position || isNaN(position.x) || isNaN(position.y)) position = { x: 0, y: 0 };
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const handlers = handlersRef.current as any;
      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('brandBatch'),
        type: 'brandBatch',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'brandBatch',
          status: 'idle',
          items: [],
          prompt: 'Apply my branding',
          connectedImages: [],
        } as any,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => addToHistory(newNodes, edges), 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addChatNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('chat'),
        type: 'chat',
        position,
        style: { width: 500, height: 800 },
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'chat',
          messages: [],
          userMessageCount: 0,
          model: GEMINI_MODELS.TEXT,
          isLoading: false,
          connectedNodeIds: [],
        } as ChatNodeData,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes, handlersRef]
  );

  const addDirectorNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || {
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
        console.error('Error converting screen position to flow position:', error);
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('director'),
        type: 'director',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: {
          type: 'director',
        },
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => {
          addToHistory(newNodes, edges);
        }, 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [
      reactFlowInstance,
      nodes,
      edges,
      addToHistory,
      setNodes,
      handlersRef,
      handleDelete,
      handleDuplicate,
    ]
  );

  const addNodeBuilderNode = useCallback(
    (customPosition?: { x: number; y: number }): string | undefined => {
      if (!reactFlowInstance) {
        toast.error(translate('canvas.canvasNotReady'));
        return;
      }

      const screenPos = customPosition || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
      let position;
      try {
        position = reactFlowInstance.screenToFlowPosition(screenPos);
        if (!position || isNaN(position.x) || isNaN(position.y)) position = { x: 0, y: 0 };
      } catch {
        position = { x: 0, y: 0 };
      }

      addToHistory(nodes, edges);

      const newNode: Node<FlowNodeData> = {
        id: generateNodeId('nodeBuilder'),
        type: 'nodeBuilder',
        position,
        draggable: true,
        connectable: true,
        selectable: true,
        data: { messages: [] } as any,
      };

      setNodes((nds: Node<FlowNodeData>[]) => {
        const newNodes = [...nds, newNode];
        setTimeout(() => addToHistory(newNodes, edges), 0);
        return newNodes;
      });

      trackCanvasEvent('node_created', newNode.type, canvasId);
      return newNode.id;
    },
    [reactFlowInstance, nodes, edges, addToHistory, setNodes]
  );

  // ========== UPDATE NODE CREATORS REF ==========
  // Keep nodeCreatorsRef updated with the latest node creation functions
  useEffect(() => {
    nodeCreatorsRef.current = {
      addPromptNode,
      addMockupNode,
      addStrategyNode,
      addTextNode,
      addMergeNode,
      addImageNode,
    };
  }, [addPromptNode, addMockupNode, addStrategyNode, addTextNode, addMergeNode, addImageNode]);

  return {
    addMergeNode,
    addPromptNode,
    addVideoNode,
    addBrandNode,
    addUpscaleNode,
    addMockupNode,
    addAngleNode,
    addTextureNode,
    addAmbienceNode,
    addLuminanceNode,
    addShaderNode,
    addTextureFilterNode,
    addStudio3DNode,
    addUpscaleBicubicNode,
    addImageNode,
    addOutputNode,
    handlePasteImage,
    addBrandKitNodes,
    addLogoNode,
    addPDFNode,
    addVideoInputNode,
    addStrategyNode,
    addBrandCoreNode,
    addColorExtractorNode,
    addTextNode,
    addVariablesNode,
    addDataNode,
    addBatchRunnerNode,
    addBrandBatchNode,
    addChatNode,
    addDirectorNode,
    addNodeBuilderNode,
    strategyHandlers: {
      handleStrategyNodeGenerate,
      handleStrategyNodeDataUpdate,
      handleStrategyNodeGenerateSection,
      handleStrategyNodeGenerateAll,
      handleStrategyNodeInitialAnalysis,
      handleStrategyNodeCancelGeneration,
      handleStrategyNodeGeneratePDF,
      handleStrategyNodeSave,
    },
    chatHandlers: {
      handleChatSendMessage,
      handleChatUpdateData,
      handleChatClearHistory,
      handleChatAddPromptNode,
      handleChatCreateNode,
      handleChatEditConnectedNode,
      handleChatAttachMedia,
    },
  };
};
