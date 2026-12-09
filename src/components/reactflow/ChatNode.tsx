import React, { useState, useEffect, useRef, memo, useCallback, useMemo } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  MessageSquare,
  CheckCircle2,
  Diamond,
  Settings2,
  PanelRight,
  Copy,
  Trash2,
} from '@/lib/ui/icons';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import type { ChatNodeData } from '@/types/reactFlow';
import { NodeShell, type NodeMenuItem } from './shared/NodeShell';
import { NodeHeaderIconButton } from './shared/node-header';
import { NodeLabel } from './shared/node-label';
import { PromptField } from './shared/PromptField';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/Tooltip';
import { LabeledHandle } from './shared/LabeledHandle';
import { useTranslation } from '@/hooks/useTranslation';
import { toast } from 'sonner';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';

import { ChatMessage } from '../shared/chat/ChatMessage';
import { ChatInput } from '../shared/chat/ChatInput';
import { useIsChatInPanel } from '../canvas/chatPanelPresence';
import { ModelSelector } from '../shared/ModelSelector';
import { GEMINI_MODELS } from '@/constants/geminiModels';

export const ChatNode = memo(({ data, selected, id, dragging, width }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const nodeId = id as string;
  const isSelected = selected as boolean;
  const isDragging = dragging as boolean;
  const { t } = useTranslation();
  const { handleResize: handleResizeWithDebounce } = useNodeResize();
  const nodeData = data as ChatNodeData;
  // Same conversation open in the side panel: type there, one composer per chat.
  const isInPanel = useIsChatInPanel(nodeId);
  const [inputMessage, setInputMessage] = useState('');
  const messagesAreaRef = useRef<HTMLDivElement>(null);
  const [showSystemPromptEditor, setShowSystemPromptEditor] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState(nodeData.systemPrompt || '');
  const isLoading = nodeData.isLoading || false;
  const messages = nodeData.messages || [];
  const userMessageCount = nodeData.userMessageCount || 0;

  const connectedImages = [
    nodeData.connectedImage1,
    nodeData.connectedImage2,
    nodeData.connectedImage3,
    nodeData.connectedImage4,
  ].filter((img): img is string => !!img);

  const hasContext =
    connectedImages.length > 0 || !!nodeData.connectedText || !!nodeData.connectedStrategyData;

  useEffect(() => {
    setSystemPrompt(nodeData.systemPrompt || '');
  }, [nodeData.systemPrompt]);

  const handleSaveSystemPrompt = useCallback(() => {
    if (actions.chat.updateData) {
      actions.chat.updateData(nodeId, { systemPrompt: systemPrompt.trim() || undefined });
      setShowSystemPromptEditor(false);
      toast.success(t('canvasNodes.chatNode.systemPromptSaved'));
    }
  }, [nodeId, nodeData, systemPrompt, t]);

  const handleResetSystemPrompt = useCallback(() => {
    if (actions.chat.updateData) {
      actions.chat.updateData(nodeId, { systemPrompt: undefined });
      setSystemPrompt('');
      setShowSystemPromptEditor(false);
      toast.success(t('canvasNodes.chatNode.systemPromptReset'));
    }
  }, [nodeId, nodeData, t]);

  useEffect(() => {
    if (messagesAreaRef.current) {
      messagesAreaRef.current.scrollTop = messagesAreaRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const handleSend = async () => {
    if (!inputMessage.trim() || isLoading || !actions.chat.sendMessage) return;
    const message = inputMessage.trim();
    setInputMessage('');
    await actions.chat.sendMessage(nodeId, message, {
      images: connectedImages.length > 0 ? connectedImages : undefined,
      text: nodeData.connectedText,
      strategyData: nodeData.connectedStrategyData,
    });
  };

  const handleSuggestMockups = useCallback(() => {
    if (isLoading || !actions.chat.sendMessage) return;
    const msg = 'Suggest 5 creative mockups based on the context. Use **[ACTION:prompt]** status.';
    actions.chat.sendMessage(nodeId, msg, {
      images: connectedImages.length > 0 ? connectedImages : undefined,
      text: nodeData.connectedText,
      strategyData: nodeData.connectedStrategyData,
    });
  }, [isLoading, nodeData, nodeId, connectedImages]);

  const handleModelChange = useCallback(
    (model: string) => {
      if (actions.chat.updateData) {
        actions.chat.updateData(nodeId, { model: model as any });
      }
    },
    [nodeId, nodeData]
  );

  const menu: NodeMenuItem[] = [
    ...(actions.chat.openSidebar
      ? [
          {
            label: t('canvasNodes.chatNode.openAsPanel'),
            icon: PanelRight,
            onSelect: () => actions.chat.openSidebar!(nodeId),
          },
        ]
      : []),
    ...(actions.node.duplicate
      ? [
          {
            label: t('canvasNodes.shared.duplicate'),
            icon: Copy,
            onSelect: () => actions.node.duplicate(nodeId),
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
            onSelect: () => actions.node.remove(nodeId),
          },
        ]
      : []),
  ];

  return (
    <NodeShell
      type="chat"
      selected={isSelected}
      dragging={isDragging}
      width={width}
      icon={MessageSquare}
      title={t('canvasNodes.chatNode.title')}
      className="h-full overflow-hidden"
      onResize={(w) => handleResizeWithDebounce(nodeId, w, 'auto')}
      menu={menu}
      headerActions={
        <>
          <ModelSelector
            selectedModel={nodeData.model || GEMINI_MODELS.TEXT}
            onModelChange={handleModelChange}
            className="w-[120px]"
          />
          <Tooltip content={t('canvasNodes.chatNode.systemPromptSettings')} position="top">
            <NodeHeaderIconButton
              pressed={showSystemPromptEditor}
              aria-label={t('canvasNodes.chatNode.systemPromptSettings')}
              onClick={() => setShowSystemPromptEditor(!showSystemPromptEditor)}
            >
              <Settings2 size={14} />
            </NodeHeaderIconButton>
          </Tooltip>
        </>
      }
    >
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="text-input"
        label={t('canvasNodes.chatNode.textContext')}
        handleType="text"
        style={{ top: 60 }}
      />
      <LabeledHandle
        type="target"
        position={Position.Left}
        id="strategy-input"
        label={t('canvasNodes.chatNode.strategyData')}
        handleType="strategy"
        style={{ top: 100 }}
      />
      {[1, 2, 3, 4].map((idx) => (
        <LabeledHandle
          key={idx}
          type="target"
          position={Position.Left}
          id={`input-${idx}`}
          label={`${t('canvasNodes.chatNode.image')} ${idx}`}
          handleType="image"
          style={{ top: 120 + idx * 60 }}
        />
      ))}
      <Handle
        type="source"
        position={Position.Bottom}
        className="node-handle handle-generic"
        style={{ left: '50%', marginLeft: -3 }}
      />

      <div className="flex flex-col h-full w-full min-h-[480px] overflow-hidden">
        {/* System Prompt Editor */}
        {showSystemPromptEditor && (
          <div className="mb-4 rounded-md border border-border bg-muted/30 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <NodeLabel className="mb-0">{t('canvasNodes.chatNode.systemPrompt')}</NodeLabel>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleResetSystemPrompt}
                  className="nodrag h-7 cursor-pointer px-2 text-2xs"
                >
                  {t('common.reset')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveSystemPrompt}
                  className="nodrag h-7 cursor-pointer px-2 text-2xs"
                >
                  {t('common.save')}
                </Button>
              </div>
            </div>
            <PromptField
              value={systemPrompt}
              onChange={setSystemPrompt}
              placeholder={t('canvasNodes.chatNode.systemPromptPlaceholder')}
              minHeight={100}
              className="text-xs"
            />
          </div>
        )}

        {/* Messages */}
        <div ref={messagesAreaRef} className="nowheel flex-1 overflow-y-auto space-y-8 pb-6">
          {messages.length === 0 ? (
            <div className="text-center py-12 text-neutral-500">
              <MessageSquare size={32} className="mx-auto mb-4 opacity-40" />
              <p className="text-sm font-medium">
                {t('canvasNodes.chatNode.startConversationWithAI')}
              </p>
            </div>
          ) : (
            messages.map((msg: any) => (
              <ChatMessage
                key={msg.id}
                role={msg.role}
                content={msg.content}
                nodeId={nodeId}
                onAddPrompt={actions.chat.addPromptNode}
                onCreateNode={actions.chat.createNode}
                t={t}
                showAvatar={false}
                generationId={msg.generationId}
                feature="chat"
              />
            ))
          )}
          {isLoading && (
            <div className="flex justify-start">
              <GlitchLoader size={16} />
            </div>
          )}
        </div>

        {/* Context & Input */}
        <div className="pt-5 border-t border-neutral-700/30 space-y-5">
          {hasContext && (
            <div className="flex items-center justify-between pb-3 border-b border-neutral-700/20">
              <div className="flex gap-2">
                <span className="text-2xs text-neutral-400 flex items-center gap-1 font-medium">
                  <CheckCircle2 size={10} /> {t('canvasNodes.chatNode.context')}
                </span>
                {connectedImages.length > 0 && (
                  <span className="text-2xs bg-neutral-800 text-neutral-300 px-2 rounded-full border-node border-neutral-800">
                    {t('canvasNodes.chatNode.images')}: {connectedImages.length}
                  </span>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleSuggestMockups}
                disabled={isLoading}
                className="nodrag h-7 cursor-pointer px-2 text-2xs"
              >
                <Diamond size={11} aria-hidden="true" /> {t('canvasNodes.chatNode.suggestMockups')}
              </Button>
            </div>
          )}
          {isInPanel ? (
            <p className="text-xs text-muted-foreground">
              {t('canvasNodes.chatNode.replyingInPanel')}
            </p>
          ) : (
            // EXCEÇÃO ao ruido-scan/porta-repetida: o mesmo chat no painel lateral (ChatSidebar)
            // registra presença e este campo some (useIsChatInPanel); nunca há dois na tela.
            <ChatInput
              value={inputMessage}
              onChange={setInputMessage}
              onSend={handleSend}
              isLoading={isLoading}
              placeholder={t('canvasNodes.chatNode.typeYourMessage')}
            />
          )}
        </div>
      </div>

    </NodeShell>
  );
});

ChatNode.displayName = 'ChatNode';
