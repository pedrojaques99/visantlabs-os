import React, { memo, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Plus, Trash2, Braces } from '@/lib/ui/icons';
import type { VariablesNodeData } from '@/types/reactFlow';
import { NodeContainer } from './shared/NodeContainer';
import { NodeButton } from './shared/node-button';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';

export const VariablesNode = memo(({ data, selected, id, dragging }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const nodeData = data as VariablesNodeData;
  const variables = nodeData.variables ?? [];

  const update = useCallback(
    (newVars: Array<{ key: string; value: string }>) => {
      if (actions.variables.updateData) {
        actions.variables.updateData(id, { variables: newVars });
      }
    },
    [id, nodeData]
  );

  const handleKeyChange = useCallback(
    (idx: number, key: string) => {
      const next = variables.map((v, i) => (i === idx ? { ...v, key } : v));
      update(next);
    },
    [variables, update]
  );

  const handleValueChange = useCallback(
    (idx: number, value: string) => {
      const next = variables.map((v, i) => (i === idx ? { ...v, value } : v));
      update(next);
    },
    [variables, update]
  );

  const handleAdd = useCallback(() => {
    update([...variables, { key: '', value: '' }]);
  }, [variables, update]);

  const handleRemove = useCallback(
    (idx: number) => {
      update(variables.filter((_, i) => i !== idx));
    },
    [variables, update]
  );

  return (
    <NodeContainer selected={selected} dragging={dragging} minWidth={260}>
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <Braces size={13} className="text-foreground" />
        <span className="text-xs font-medium text-muted-foreground">
          {t('canvasNodes.variablesNode.title')}
        </span>
      </div>

      {/* Variable rows */}
      <div className="flex flex-col gap-1 px-3 py-2">
        {variables.length === 0 && (
          <p className="text-2xs text-muted-foreground text-center py-2">
            {t('canvasNodes.variablesNode.empty')}
          </p>
        )}
        {variables.map((v, idx) => (
          <div key={idx} className="flex items-center gap-1">
            <input
              className={cn(
                'flex-1 min-w-0 bg-muted border-node rounded px-2 py-1 border-border',
                'text-2xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-neutral-600'
              )}
              placeholder={t('canvasNodes.variablesNode.name')}
              aria-label={t('canvasNodes.variablesNode.name')}
              value={v.key}
              onChange={(e) => handleKeyChange(idx, e.target.value)}
            />
            <span className="text-muted-foreground text-2xs shrink-0">=</span>
            <input
              className={cn(
                'flex-[2] min-w-0 bg-muted border-node rounded px-2 py-1 border-border',
                'text-2xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-neutral-600'
              )}
              placeholder={t('canvasNodes.variablesNode.value')}
              aria-label={t('canvasNodes.variablesNode.value')}
              value={v.value}
              onChange={(e) => handleValueChange(idx, e.target.value)}
            />
            <button
              onClick={() => handleRemove(idx)}
              aria-label={t('canvasNodes.variablesNode.remove')}
              className="shrink-0 text-muted-foreground hover:text-destructive transition-colors"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>

      {/* Add row */}
      <div className="px-3 pb-2">
        <NodeButton onClick={handleAdd} className="w-full gap-1 text-2xs">
          <Plus size={11} />
          {t('canvasNodes.variablesNode.add')}
        </NodeButton>
      </div>

      {/* Hint */}
      <div className="px-3 pb-2">
        <p className="text-2xs text-muted-foreground leading-tight">
          {t('canvasNodes.variablesNode.hint')}{' '}
          <span className="text-muted-foreground font-mono">{`{{name}}`}</span>
        </p>
      </div>

      {/* Output handle */}
      <Handle
        type="source"
        position={Position.Right}
        id="variables-out"
        style={{
          top: '50%',
          right: -6,
          width: 10,
          height: 10,
          background: 'var(--color-neutral-400)',
          border: '2px solid var(--color-neutral-950)',
        }}
      />
    </NodeContainer>
  );
});

VariablesNode.displayName = 'VariablesNode';
