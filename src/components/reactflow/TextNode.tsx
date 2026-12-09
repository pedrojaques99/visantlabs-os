import React, { useState, useEffect, memo, useRef, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Position, type NodeProps, useReactFlow } from '@xyflow/react';
import { Diamond, Copy, Check, Trash2 } from '@/lib/ui/icons';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import type { TextNodeData } from '@/types/reactFlow';
import { useTranslation } from '@/hooks/useTranslation';
import { aiApi } from '@/services/aiApi';
import { useNodeDataUpdater } from '@/hooks/canvas/useNodeDataUpdater';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { NodeButton } from './shared/node-button';
import { NodeShell } from './shared/NodeShell';
import { NodeHeaderIconButton } from './shared/node-header';
import { PromptField } from './shared/PromptField';
import { LabeledHandle } from './shared/LabeledHandle';
import { useBaseNode } from '@/hooks/canvas/useBaseNode';
import { copyToClipboard } from '@/utils/clipboard';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TextNode = memo(
  ({ data, selected, id, dragging, width }: NodeProps<any>) => {
    const actions = useCanvasActions();
    const { t } = useTranslation();
    const { setNodes } = useReactFlow();
    const nodeData = data as TextNodeData;
    const { handleResize: baseResize, handleFitToContent: baseFitToContent } = useBaseNode(
      id,
      nodeData
    );
    const [text, setText] = useState(nodeData.text || '');
    const [isImproving, setIsImproving] = useState(false);
    const [isCopied, setIsCopied] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    // Sync text with data
    useEffect(() => {
      if (nodeData.text !== undefined) {
        setText(nodeData.text);
      }
    }, [nodeData.text]);

    const { debouncedUpdate: debouncedUpdateData } = useNodeDataUpdater<TextNodeData>(
      actions.text.updateData,
      id
    );

    const handleTextChange = (value: string) => {
      setText(value);
      debouncedUpdateData({ text: value });
    };

    const handleImprovePrompt = async () => {
      if (!text.trim() || isImproving) return;

      setIsImproving(true);
      try {
        const improvedText = await aiApi.improvePrompt(text);
        setText(improvedText);
        if (actions.text.updateData) {
          actions.text.updateData(id, { text: improvedText });
        }
        toast.success(t('canvasNodes.textNode.promptImproved'));
      } catch (error: any) {
        console.error('Error improving prompt:', error);
        toast.error(error?.message || t('canvasNodes.textNode.errorImprovingPrompt'));
      } finally {
        setIsImproving(false);
      }
    };

    const handleCopyText = async () => {
      if (!text.trim()) return;
      try {
        await copyToClipboard(text);
        setIsCopied(true);
        toast.success(t('canvasNodes.textNode.copied'), { duration: 2000 });
        setTimeout(() => setIsCopied(false), 2000);
      } catch (error) {
        console.error('Failed to copy:', error);
        toast.error(t('canvasNodes.textNode.copyFailed'));
      }
    };

    // Manual resize sets the width; the field grows with the text.
    const handleResize = useCallback(
      (w: number) => {
        baseResize(w);
      },
      [baseResize]
    );

    const handleDelete = () => {
      if (actions.node.remove) actions.node.remove(id);
      else setNodes((nds) => nds.filter((n) => n.id !== id));
    };

    const handleFitToContent = useCallback(() => {
      baseFitToContent();
    }, [baseFitToContent]);

    // Character count with visual feedback
    const charCount = text.length;
    const isLongText = charCount > 500;
    const isVeryLongText = charCount > 1000;

    return (
      <NodeShell
        type="text"
        selected={selected}
        dragging={dragging}
        width={width}
        onFitToContent={handleFitToContent}
        onResize={(w) => handleResize(w)}
        className="flex flex-col overflow-hidden"
        headerActions={
          text.trim() ? (
            <NodeHeaderIconButton
              onClick={(e) => {
                e.stopPropagation();
                handleCopyText();
              }}
              aria-label={t('canvasNodes.textNode.copy')}
              title={t('canvasNodes.textNode.copy')}
            >
              {isCopied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
            </NodeHeaderIconButton>
          ) : undefined
        }
        menu={[
          ...(actions.node.duplicate
            ? [
                {
                  label: t('canvasNodes.shared.duplicate'),
                  icon: Copy,
                  onSelect: () => actions.node.duplicate?.(id),
                },
              ]
            : []),
          {
            label: t('canvasNodes.shared.delete'),
            icon: Trash2,
            destructive: true,
            separated: true,
            onSelect: handleDelete,
          },
        ]}
      >
        {/* Text Input Area */}
        <div className="node-margin flex min-w-0 flex-1 flex-col">
          <div className="relative min-w-0 flex-1">
            <PromptField
              textareaRef={textareaRef}
              value={text}
              onChange={handleTextChange}
              minHeight={120}
              maxHeight={480}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              placeholder={t('canvasNodes.textNode.placeholder')}
              aria-label={t('canvasNodes.textNode.title')}
              className="pb-8 pr-12 text-xs"
            />

            {/* Improve Prompt Button - Enhanced */}
            {text.trim() && (
              <NodeButton
                variant="ghost"
                size="xs"
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  handleImprovePrompt();
                }}
                onMouseDown={(e) => e.stopPropagation()}
                disabled={isImproving || !text.trim()}
                className={cn(
                  'absolute top-2 right-2 nodrag nopan',
                  !isImproving && text.trim() && 'text-foreground hover:bg-accent'
                )}
                aria-label={t('canvasNodes.textNode.improvePrompt')}
                title={
                  isImproving
                    ? t('canvasNodes.textNode.improvingPrompt')
                    : t('canvasNodes.textNode.improvePrompt')
                }
              >
                {isImproving ? (
                  <GlitchLoader size={14} color="currentColor" />
                ) : (
                  <Diamond size={14} strokeWidth={2} />
                )}
              </NodeButton>
            )}

            {/* Character Counter - Bottom Right */}
            <div
              className={cn(
                'pointer-events-none absolute bottom-2 right-2 text-2xs tabular-nums transition-colors duration-[var(--dur-fast)]',
                'px-2 py-0.5 rounded-full',
                isVeryLongText
                  ? 'text-warning bg-warning/10 border-node border-warning/20'
                  : isLongText
                    ? 'text-neutral-400 bg-neutral-800/50'
                    : 'text-neutral-500 bg-neutral-800/30'
              )}
            >
              {charCount.toLocaleString()} {t('canvasNodes.textNode.characters')}
            </div>
          </div>

          {/* AI Enhancement Hint */}
          {text.trim() && !isImproving && (
            <div className="mt-3 flex items-center gap-2 text-2xs text-neutral-500">
              <Diamond size={10} aria-hidden="true" className="text-neutral-500" />
              <span>{t('canvasNodes.textNode.aiHint')}</span>
            </div>
          )}
        </div>

        {/* Output Handle - Subtle styling */}
        <LabeledHandle
          type="source"
          position={Position.Right}
          handleType="text"
          label={t('canvasNodes.textNode.output')}
        />
      </NodeShell>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison - re-render if text changes
    const prevData = prevProps.data as TextNodeData;
    const nextData = nextProps.data as TextNodeData;

    if (
      prevData.text !== nextData.text ||
      prevProps.selected !== nextProps.selected ||
      prevProps.dragging !== nextProps.dragging ||
      prevProps.width !== nextProps.width
    ) {
      return false; // Re-render
    }

    return true; // Skip re-render
  }
);
