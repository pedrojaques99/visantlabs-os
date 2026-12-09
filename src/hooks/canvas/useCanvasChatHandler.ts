import { useCallback } from 'react';
import type { Node, Edge } from '@xyflow/react';
import type {
  FlowNodeData,
  ChatNodeData,
  StrategyNodeData,
  PromptNodeData,
  MockupNodeData,
  TextNodeData,
  FlowNodeType,
} from '@/types/reactFlow';
import { trackCanvasEvent } from '@/utils/canvasAnalytics';
import { toast } from 'sonner';
import { sendChatMessage, parseCanvasCommand } from '@/services/chatService';
import { getChatMessageCreditsRequired } from '@/utils/creditCalculator';
import { getBrandContextForNode, buildEnhancement } from '@/hooks/canvas/useBrandContext';
import type { BrandGuideline } from '@/lib/figma-types';

import type { ImageNodeData } from '@/types/reactFlow';
import { translate } from '@/utils/localeUtils';

// Node creation functions type
type NodeCreationFunctions = {
  addPromptNode?: (
    customPosition?: { x: number; y: number },
    initialData?: Partial<PromptNodeData>
  ) => string | undefined;
  addMockupNode?: (customPosition?: { x: number; y: number }) => string | undefined;
  addStrategyNode?: (customPosition?: { x: number; y: number }) => string | undefined;
  addTextNode?: (
    customPosition?: { x: number; y: number },
    initialText?: string
  ) => string | undefined;
  addMergeNode?: (customPosition?: { x: number; y: number }) => string | undefined;
  addImageNode?: (customPosition?: { x: number; y: number }) => string | undefined;
  addImageNodeWithMedia?: (
    customPosition?: { x: number; y: number },
    imageBase64?: string,
    mimeType?: string
  ) => string | undefined;
};

interface UseChatNodeHandlerParams {
  nodesRef: React.MutableRefObject<Node<FlowNodeData>[]>;
  edgesRef?: React.MutableRefObject<Edge[]>;
  updateNodeData: <T extends FlowNodeData>(
    nodeId: string,
    newData: Partial<T>,
    nodeType?: string
  ) => void;
  userId?: string;
  saveImmediately?: () => Promise<void>;
  nodeCreators?: NodeCreationFunctions;
  setNodes?: (
    nodes: Node<FlowNodeData>[] | ((prev: Node<FlowNodeData>[]) => Node<FlowNodeData>[])
  ) => void;
  setEdges?: (edges: Edge[] | ((prev: Edge[]) => Edge[])) => void;
  // Legacy support
  addPromptNode?: (
    customPosition?: { x: number; y: number },
    initialData?: Partial<PromptNodeData>
  ) => string | undefined;
  linkedGuideline?: BrandGuideline | null;
}

export const useCanvasChatHandler = ({
  nodesRef,
  edgesRef,
  updateNodeData,
  userId,
  saveImmediately,
  nodeCreators,
  setNodes,
  setEdges,
  addPromptNode,
  linkedGuideline,
}: UseChatNodeHandlerParams) => {
  // Merge legacy addPromptNode with nodeCreators
  const creators: NodeCreationFunctions = {
    ...nodeCreators,
    addPromptNode: nodeCreators?.addPromptNode || addPromptNode,
  };

  /**
   * Remove a node by ID from the canvas (used by canvas commands).
   */
  const handleChatRemoveNode = useCallback(
    (targetNodeId: string): boolean => {
      if (!setNodes) {
        toast.error(translate('canvas.canvasStateUnavailable'));
        return false;
      }
      setNodes((nds: Node<FlowNodeData>[]) => nds.filter((n) => n.id !== targetNodeId));
      if (setEdges) {
        setEdges((eds: Edge[]) =>
          eds.filter((e) => e.source !== targetNodeId && e.target !== targetNodeId)
        );
      }
      return true;
    },
    [setNodes, setEdges]
  );

  /**
   * Generic handler to create any type of node from the chat
   * Supports: prompt, mockup, strategy, text, merge, edit, image
   */
  const handleChatCreateNode = useCallback(
    (
      chatNodeId: string,
      nodeType: FlowNodeType,
      initialData?: Partial<FlowNodeData>,
      connectToChat?: boolean
    ): string | undefined => {
      const chatNode = nodesRef.current.find((n) => n.id === chatNodeId);
      if (!chatNode) {
        toast.error(translate('canvas.chatNodeNotFound'));
        return undefined;
      }

      let newNodeId: string | undefined;
      const nodeTypeLabels: Record<string, string> = {
        prompt: 'Prompt',
        mockup: 'Mockup',
        strategy: 'Strategy',
        text: 'Text',
        merge: 'Merge',
        edit: 'Prompt',
        image: 'Image',
      };

      switch (nodeType) {
        case 'prompt':
          if (creators.addPromptNode) {
            const promptData = initialData as Partial<PromptNodeData> | undefined;
            newNodeId = creators.addPromptNode(undefined, promptData);
          }
          break;
        case 'mockup':
          if (creators.addMockupNode) {
            newNodeId = creators.addMockupNode(undefined);
            // Update mockup data after creation if initialData provided
            if (newNodeId && initialData) {
              setTimeout(() => {
                updateNodeData<MockupNodeData>(
                  newNodeId!,
                  initialData as Partial<MockupNodeData>,
                  'mockup'
                );
              }, 50);
            }
          }
          break;
        case 'strategy':
          if (creators.addStrategyNode) {
            newNodeId = creators.addStrategyNode(undefined);
          }
          break;
        case 'text':
          if (creators.addTextNode) {
            const textData = initialData as Partial<TextNodeData> | undefined;
            newNodeId = creators.addTextNode(undefined, textData?.text);
          }
          break;
        case 'merge':
          if (creators.addMergeNode) {
            newNodeId = creators.addMergeNode(undefined);
          }
          break;
        case 'edit':
          // The Edit node is gone: editing an image = a Prompt node with the
          // image wired into its first input (connected below via input-1).
          if (creators.addPromptNode) {
            newNodeId = creators.addPromptNode(
              undefined,
              initialData as Partial<PromptNodeData> | undefined
            );
          }
          break;
        case 'image':
          if (creators.addImageNode) {
            newNodeId = creators.addImageNode(undefined);
          }
          break;
        default:
          toast.error(translate('canvas.nodeTypeNotSupported', undefined, { type: nodeType }));
          return undefined;
      }

      if (newNodeId) {
        const label = nodeTypeLabels[nodeType] || nodeType;
        toast.success(translate('canvas.nodeCreated', undefined, { label }), { duration: 2000 });

        // Auto-connect from chat node output to the new node if requested
        if (connectToChat && setEdges && edgesRef) {
          setTimeout(() => {
            // Determine the correct target handle based on node type
            // Each node type has different input handles
            // null = use default (single input), undefined = skip connection
            const targetHandleMap: Record<string, string | null | undefined> = {
              prompt: 'input-1', // PromptNode has multiple image inputs (input-1 to input-4)
              mockup: null, // MockupNode has a single default image input
              strategy: undefined, // StrategyNode doesn't need output connections
              text: undefined, // TextNode doesn't need output connections
              merge: 'input-1', // MergeNode has multiple inputs
              edit: 'input-1', // 'edit' creates a Prompt node (image goes to input-1)
              image: undefined, // ImageNode doesn't need input connections from chat output
            };

            const targetHandle = targetHandleMap[nodeType];

            // Only create edge if the target node type supports connections
            if (targetHandle !== undefined) {
              const newEdge: Edge = {
                id: `edge-${chatNodeId}-to-${newNodeId}`,
                source: chatNodeId,
                target: newNodeId!,
                sourceHandle: null, // ChatNode's default output (bottom handle)
                targetHandle: targetHandle,
              };
              setEdges((eds: Edge[]) => [...eds, newEdge]);
            }
          }, 100);
        }
      } else {
        toast.error(translate('canvas.nodeCreateFailed', undefined, { type: nodeType }));
      }

      return newNodeId;
    },
    [nodesRef, creators, updateNodeData, setEdges, edgesRef]
  );

  const handleChatSendMessage = useCallback(
    async (
      nodeId: string,
      message: string,
      context: {
        images?: string[];
        text?: string;
        strategyData?: StrategyNodeData['strategyData'];
      }
    ) => {
      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (!node || node.type !== 'chat') return;

      const chatData = node.data as ChatNodeData;

      // Validate message
      if (!message || message.trim().length === 0) {
        toast.error(translate('canvas.messageEmpty'), { duration: 3000 });
        return;
      }

      // ── Canvas command intercept ──────────────────────────────────────────
      const canvasCmd = parseCanvasCommand(message);
      if (canvasCmd) {
        const userMsg = {
          id: `msg-${Date.now()}-user`,
          role: 'user' as const,
          content: message.trim(),
          timestamp: Date.now(),
          contextUsed: { hasImages: false, hasStrategyData: false, hasTextContext: false },
        };

        if (canvasCmd.action === 'clear-chat') {
          updateNodeData<ChatNodeData>(nodeId, { messages: [], userMessageCount: 0 }, 'chat');
          toast.success(translate('canvas.chatCleared'), { duration: 2000 });
          return;
        }

        let systemReply = '';

        if (canvasCmd.action === 'remove-connected') {
          const connected = edgesRef
            ? edgesRef.current.filter((e) => e.source === nodeId).map((e) => e.target)
            : [];
          const removed = connected.filter((id) => handleChatRemoveNode(id));
          systemReply =
            removed.length > 0
              ? `Removed ${removed.length} connected node(s).`
              : 'No connected nodes to remove.';
        }

        if (canvasCmd.action === 'create' && canvasCmd.nodeType && canvasCmd.count) {
          const createdIds: string[] = [];
          for (let i = 0; i < canvasCmd.count; i++) {
            const id = handleChatCreateNode(
              nodeId,
              canvasCmd.nodeType as FlowNodeType,
              undefined,
              false
            );
            if (id) createdIds.push(id);
          }
          const typeLabel =
            canvasCmd.nodeType.charAt(0).toUpperCase() + canvasCmd.nodeType.slice(1);
          systemReply =
            createdIds.length > 0
              ? `Created ${createdIds.length} ${typeLabel} node${createdIds.length > 1 ? 's' : ''}.`
              : `Could not create ${canvasCmd.nodeType} nodes. Feature may not be available.`;
        }

        if (canvasCmd.action === 'generate-campaign') {
          // Fire campaign generation in the background — update chat with progress
          const campaignCount = canvasCmd.campaignCount ?? 10;
          const campaignFormats = canvasCmd.campaignFormats ?? ['square', 'story'];
          const brief = canvasCmd.campaignBrief || message.trim();

          // Find product image from connected images
          const productImageUrl = context.images?.[0];
          if (!productImageUrl) {
            systemReply =
              'Connect a product image to the Chat node first, then ask me to generate ads.';
          } else {
            // Resolve brand guideline id from linked guideline
            const brandGuidelineId = (linkedGuideline as any)?._id || (linkedGuideline as any)?.id;
            systemReply = `Starting campaign generation: ${campaignCount} ads across ${campaignFormats.join(
              ', '
            )} formats. I'll update you when done.`;

            // Kick off async campaign — update chat node when complete
            (async () => {
              try {
                const resp = await fetch('/api/canvas/generate-campaign', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    productImageUrl,
                    brandGuidelineId,
                    brief,
                    count: campaignCount,
                    formats: campaignFormats,
                    model: 'gpt-image-1',
                  }),
                  credentials: 'include',
                });
                const { jobId } = await resp.json();

                // Poll until done
                let job: any = null;
                for (let attempt = 0; attempt < 120; attempt++) {
                  await new Promise((r) => setTimeout(r, 5000));
                  const poll = await fetch(`/api/canvas/generate-campaign/${jobId}`, {
                    credentials: 'include',
                  });
                  job = await poll.json();
                  if (job.status === 'done' || job.status === 'error') break;
                }

                const done = job?.results?.filter((r: any) => r.status === 'done') ?? [];
                const summary =
                  done.length > 0
                    ? `Campaign complete! Generated ${done.length}/${campaignCount} ads.\n\n${done
                        .slice(0, 5)
                        .map(
                          (r: any, i: number) =>
                            `${i + 1}. **${r.adAngle}** (${r.format}) — [View](${r.imageUrl})`
                        )
                        .join('\n')}${done.length > 5 ? `\n…and ${done.length - 5} more.` : ''}`
                    : `Campaign finished with errors. ${job?.error || ''}`;

                const currentNode = nodesRef.current.find((n) => n.id === nodeId);
                const currentMsgs = (currentNode?.data as ChatNodeData)?.messages || [];
                const completionMsg = {
                  id: `msg-${Date.now()}-assistant`,
                  role: 'assistant' as const,
                  content: summary,
                  timestamp: Date.now(),
                };
                updateNodeData<ChatNodeData>(
                  nodeId,
                  { messages: [...currentMsgs, completionMsg] },
                  'chat'
                );
                toast.success(translate('canvas.campaignDone', undefined, { count: done.length }));
              } catch (err: any) {
                const currentNode = nodesRef.current.find((n) => n.id === nodeId);
                const currentMsgs = (currentNode?.data as ChatNodeData)?.messages || [];
                updateNodeData<ChatNodeData>(
                  nodeId,
                  {
                    messages: [
                      ...currentMsgs,
                      {
                        id: `msg-${Date.now()}-err`,
                        role: 'assistant' as const,
                        content: `Campaign failed: ${err.message}`,
                        timestamp: Date.now(),
                      },
                    ],
                  },
                  'chat'
                );
              }
            })();
          }
        }

        const sysMsg = {
          id: `msg-${Date.now()}-system`,
          role: 'assistant' as const,
          content: systemReply,
          timestamp: Date.now(),
        };
        const currentMessages =
          (nodesRef.current.find((n) => n.id === nodeId)?.data as ChatNodeData)?.messages || [];
        updateNodeData<ChatNodeData>(
          nodeId,
          {
            messages: [...currentMessages, userMsg, sysMsg],
            userMessageCount: (chatData.userMessageCount || 0) + 1,
          },
          'chat'
        );
        return;
      }
      // ─────────────────────────────────────────────────────────────────────

      // Apply brand context to the message if available
      const { tokens: chatBrandTokens } = getBrandContextForNode(
        nodeId,
        nodesRef.current,
        edgesRef?.current ?? [],
        linkedGuideline
      );
      const enhancedMessage = chatBrandTokens
        ? buildEnhancement(message.trim(), chatBrandTokens)
        : message.trim();

      // Increment user message count
      const currentMessageCount = (chatData.userMessageCount || 0) + 1;

      // Calculate credits required (1 credit every 4 messages)
      const creditsToDeduct = getChatMessageCreditsRequired(currentMessageCount);

      // Update node with user message and increment count
      const userMessage = {
        id: `msg-${Date.now()}-user`,
        role: 'user' as const,
        content: message.trim(),
        timestamp: Date.now(),
        contextUsed: {
          hasImages: !!(context.images && context.images.length > 0),
          hasStrategyData: !!context.strategyData,
          hasTextContext: !!context.text,
        },
      };

      const updatedMessages = [...(chatData.messages || []), userMessage];

      trackCanvasEvent('generation_started', 'chat');
      // Update node with user message and set loading state
      updateNodeData<ChatNodeData>(
        nodeId,
        {
          messages: updatedMessages,
          userMessageCount: currentMessageCount,
          isLoading: true,
        },
        'chat'
      );

      // Credit deduction is handled on the backend by /api/chat/canvas-generate,
      // which charges based on userMessageCount (1 credit every 4 messages) and
      // refunds automatically if the generation fails.

      try {
        // Prepare messages for API (convert to ChatMessage format)
        // Replace the last user message with the brand-enhanced version (if context was added)
        const apiMessages = updatedMessages.map((msg, idx) => ({
          role: msg.role,
          content:
            idx === updatedMessages.length - 1 && msg.role === 'user'
              ? enhancedMessage
              : msg.content,
        }));

        // Call chat service with custom system prompt if available.
        // The browser builds the request; the backend proxy holds the API key
        // and calls Gemini (CSP-safe). userMessageCount drives credit metering.
        const response = await sendChatMessage(
          apiMessages,
          context,
          undefined,
          chatData.systemPrompt,
          currentMessageCount
        );

        // Add assistant response with a client-side generationId for local
        // feedback/tracking (the proxy returns plain text, not a server id).
        const assistantMessage = {
          id: `msg-${Date.now()}-assistant`,
          role: 'assistant' as const,
          content: response,
          timestamp: Date.now(),
          generationId:
            globalThis.crypto?.randomUUID?.() ??
            `gen-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        };

        // Limit history to last 20 messages to prevent payload issues
        const allMessages = [...updatedMessages, assistantMessage];
        const limitedMessages = allMessages.slice(-20);

        // Update node with response
        updateNodeData<ChatNodeData>(
          nodeId,
          {
            messages: limitedMessages,
            userMessageCount: currentMessageCount,
            isLoading: false,
          },
          'chat'
        );

        trackCanvasEvent('generation_completed', 'chat');
        if (saveImmediately) {
          setTimeout(() => saveImmediately(), 100);
        }
      } catch (error: any) {
        trackCanvasEvent('generation_failed', 'chat', undefined, { error: error?.message });
        console.error('[ChatHandler] Error sending message:', error);

        // On error, remove user message and reset count
        updateNodeData<ChatNodeData>(
          nodeId,
          {
            messages: chatData.messages, // Revert to previous messages
            userMessageCount: chatData.userMessageCount || 0, // Revert count
            isLoading: false,
          },
          'chat'
        );

        toast.error(error?.message || translate('canvas.sendMessageFailed'), {
          duration: 5000,
        });
      }
    },
    [
      nodesRef,
      edgesRef,
      updateNodeData,
      userId,
      saveImmediately,
      linkedGuideline,
      handleChatCreateNode,
      handleChatRemoveNode,
    ]
  );

  const handleChatUpdateData = useCallback(
    (nodeId: string, newData: Partial<ChatNodeData>) => {
      updateNodeData<ChatNodeData>(nodeId, newData, 'chat');
    },
    [updateNodeData]
  );

  const handleChatClearHistory = useCallback(
    (nodeId: string) => {
      updateNodeData<ChatNodeData>(
        nodeId,
        {
          messages: [],
          userMessageCount: 0,
        },
        'chat'
      );
      toast.success(translate('canvas.chatHistoryCleared'), { duration: 2000 });
    },
    [updateNodeData]
  );

  const handleChatAddPromptNode = useCallback(
    (nodeId: string, prompt: string) => {
      if (!creators.addPromptNode) {
        toast.error(translate('canvas.promptNodeCreateFailed'));
        return;
      }

      const node = nodesRef.current.find((n) => n.id === nodeId);
      if (!node) return;

      creators.addPromptNode(undefined, { prompt });
      toast.success(translate('canvas.promptNodeCreated'), { duration: 2000 });
    },
    [creators, nodesRef]
  );

  /**
   * Handler to edit a connected node's data
   */
  const handleChatEditConnectedNode = useCallback(
    (targetNodeId: string, updates: Partial<FlowNodeData>): boolean => {
      const targetNode = nodesRef.current.find((n) => n.id === targetNodeId);
      if (!targetNode) {
        toast.error(translate('canvas.targetNodeNotFound'));
        return false;
      }

      const nodeType = targetNode.type;
      if (!nodeType) {
        toast.error(translate('canvas.unknownNodeType'));
        return false;
      }

      try {
        updateNodeData(targetNodeId, updates, nodeType);
        toast.success(translate('canvas.nodeUpdated'), { duration: 2000 });

        if (saveImmediately) {
          setTimeout(() => saveImmediately(), 100);
        }
        return true;
      } catch (error) {
        console.error('[ChatHandler] Error editing node:', error);
        toast.error(translate('canvas.nodeUpdateFailed'));
        return false;
      }
    },
    [nodesRef, updateNodeData, saveImmediately]
  );

  /**
   * Get IDs of nodes connected to the chat node
   */
  const getConnectedNodeIds = useCallback(
    (chatNodeId: string): string[] => {
      if (!edgesRef) return [];

      const connectedIds: string[] = [];
      edgesRef.current.forEach((edge) => {
        if (edge.source === chatNodeId && edge.target) {
          connectedIds.push(edge.target);
        }
        if (edge.target === chatNodeId && edge.source) {
          connectedIds.push(edge.source);
        }
      });

      return [...new Set(connectedIds)];
    },
    [edgesRef]
  );

  /**
   * Handler to attach media (create ImageNode with uploaded image)
   */
  const handleChatAttachMedia = useCallback(
    (chatNodeId: string, imageBase64: string, mimeType: string): string | undefined => {
      const chatNode = nodesRef.current.find((n) => n.id === chatNodeId);
      if (!chatNode) {
        toast.error(translate('canvas.chatNodeNotFound'));
        return undefined;
      }

      // Use dedicated function if available
      if (creators.addImageNodeWithMedia) {
        const newNodeId = creators.addImageNodeWithMedia(undefined, imageBase64, mimeType);
        if (newNodeId) {
          // Connect image to chat node's input handle
          if (setEdges && edgesRef) {
            setTimeout(() => {
              // Find the first available input handle
              const existingEdges = edgesRef.current.filter((e) => e.target === chatNodeId);
              const usedHandles = existingEdges.map((e) => e.targetHandle).filter(Boolean);
              const availableHandles = ['input-1', 'input-2', 'input-3', 'input-4'];
              const targetHandle = availableHandles.find((h) => !usedHandles.includes(h));

              if (targetHandle) {
                const newEdge: Edge = {
                  id: `edge-${newNodeId}-${chatNodeId}`,
                  source: newNodeId!,
                  target: chatNodeId,
                  sourceHandle: null,
                  targetHandle: targetHandle,
                };
                setEdges((eds: Edge[]) => [...eds, newEdge]);
              }
            }, 100);
          }
          return newNodeId;
        }
      }

      // Fallback to regular addImageNode and update data
      if (creators.addImageNode) {
        const newNodeId = creators.addImageNode(undefined);
        if (newNodeId) {
          // Update the node with the image data after creation
          setTimeout(() => {
            updateNodeData<ImageNodeData>(
              newNodeId!,
              {
                mockup: {
                  _id: '',
                  imageBase64: imageBase64,
                  mimeType: mimeType,
                } as any,
              },
              'image'
            );

            // Connect to chat node
            if (setEdges && edgesRef) {
              const existingEdges = edgesRef.current.filter((e) => e.target === chatNodeId);
              const usedHandles = existingEdges.map((e) => e.targetHandle).filter(Boolean);
              const availableHandles = ['input-1', 'input-2', 'input-3', 'input-4'];
              const targetHandle = availableHandles.find((h) => !usedHandles.includes(h));

              if (targetHandle) {
                const newEdge: Edge = {
                  id: `edge-${newNodeId}-${chatNodeId}`,
                  source: newNodeId!,
                  target: chatNodeId,
                  sourceHandle: null,
                  targetHandle: targetHandle,
                };
                setEdges((eds: Edge[]) => [...eds, newEdge]);
              }
            }
          }, 50);
          return newNodeId;
        }
      }

      toast.error(translate('canvas.imageNodeCreateFailed'));
      return undefined;
    },
    [nodesRef, creators, updateNodeData, setEdges, edgesRef]
  );

  return {
    handleChatSendMessage,
    handleChatUpdateData,
    handleChatClearHistory,
    handleChatAddPromptNode,
    handleChatCreateNode,
    handleChatEditConnectedNode,
    handleChatRemoveNode,
    getConnectedNodeIds,
    handleChatAttachMedia,
  };
};
