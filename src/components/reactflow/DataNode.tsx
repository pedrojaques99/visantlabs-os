import React, { memo, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { ChevronLeft, ChevronRight, Table2, AlertCircle } from '@/lib/ui/icons';
import type { DataNodeData } from '@/types/reactFlow';
import { NodeContainer } from './shared/NodeContainer';
import { MediaSlot } from './shared/MediaSlot';
import { parseDataFile } from '@/utils/canvas/parseDataFile';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/useTranslation';

const MAX_PREVIEW_COLS = 4;

export const DataNode = memo(({ data, selected, id, dragging }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const nodeData = data as DataNodeData;

  const { rows = [], columns = [], selectedRowIndex = 0, fileName } = nodeData;
  const totalRows = rows.length;
  const currentRow = rows[selectedRowIndex] ?? {};
  const previewCols = columns.slice(0, MAX_PREVIEW_COLS);
  const hiddenCols = columns.length - MAX_PREVIEW_COLS;

  const update = useCallback(
    (patch: Partial<DataNodeData>) => actions.data.updateData?.(id, patch),
    [id, nodeData]
  );

  const handleFileChange = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      const result = await parseDataFile(file);
      if (result.error) {
        toast.error(t('canvasNodes.dataNode.parseError', { error: result.error }));
        return;
      }
      if (!result.rows.length) {
        toast.error(t('canvasNodes.dataNode.noRows'));
        return;
      }
      update({
        fileName: file.name,
        rows: result.rows,
        columns: result.columns,
        selectedRowIndex: 0,
      });
      toast.success(
        t('canvasNodes.dataNode.loaded', {
          rows: result.rows.length,
          columns: result.columns.length,
        })
      );
    },
    [update, t]
  );

  const handlePrev = useCallback(() => {
    if (selectedRowIndex > 0) update({ selectedRowIndex: selectedRowIndex - 1 });
  }, [selectedRowIndex, update]);

  const handleNext = useCallback(() => {
    if (selectedRowIndex < totalRows - 1) update({ selectedRowIndex: selectedRowIndex + 1 });
  }, [selectedRowIndex, totalRows, update]);

  return (
    <NodeContainer selected={selected} dragging={dragging} minWidth={280} className="max-w-[340px]">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
        <Table2 size={13} className="text-foreground shrink-0" />
        <span className="text-xs font-medium text-muted-foreground">
          {t('canvasNodes.dataNode.title')}
        </span>
        {fileName && (
          <span className="ml-auto text-2xs text-muted-foreground truncate max-w-[120px]">
            {fileName}
          </span>
        )}
      </div>

      {/* Upload zone */}
      {!totalRows ? (
        <MediaSlot
          className="px-3 py-3"
          accept=".csv,.json"
          size="md"
          label={t('canvasNodes.dataNode.upload')}
          onFiles={(files) => handleFileChange(files[0])}
        />
      ) : (
        <>
          {/* Row preview table */}
          <div className="px-3 pt-2 pb-1 overflow-x-auto">
            <table className="w-full text-2xs">
              <thead>
                <tr>
                  {previewCols.map((col) => (
                    <th
                      key={col}
                      className="text-left text-muted-foreground font-medium pb-1 pr-2 truncate max-w-[60px]"
                    >
                      {col}
                    </th>
                  ))}
                  {hiddenCols > 0 && (
                    <th className="text-left text-muted-foreground pb-1">+{hiddenCols}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {previewCols.map((col) => (
                    <td
                      key={col}
                      className="text-muted-foreground pr-2 truncate max-w-[60px] pb-0.5"
                    >
                      {currentRow[col] ?? ''}
                    </td>
                  ))}
                  {hiddenCols > 0 && <td className="text-muted-foreground">…</td>}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Row navigator */}
          <div className="flex items-center gap-2 px-3 pb-2">
            <button
              onClick={handlePrev}
              aria-label={t('canvasNodes.dataNode.prevRow')}
              disabled={selectedRowIndex === 0}
              className="text-muted-foreground hover:text-foreground disabled:opacity-20 transition-colors"
            >
              <ChevronLeft size={13} />
            </button>
            <span className="text-2xs text-muted-foreground flex-1 text-center">
              {t('canvasNodes.dataNode.rowOf', { n: selectedRowIndex + 1, total: totalRows })}
            </span>
            <button
              onClick={handleNext}
              aria-label={t('canvasNodes.dataNode.nextRow')}
              disabled={selectedRowIndex >= totalRows - 1}
              className="text-muted-foreground hover:text-foreground disabled:opacity-20 transition-colors"
            >
              <ChevronRight size={13} />
            </button>
          </div>

          {/* Hint */}
          <div className="px-3 pb-2 flex items-start gap-1">
            <AlertCircle size={9} className="text-muted-foreground mt-0.5 shrink-0" />
            <p className="text-2xs text-muted-foreground leading-tight">
              {t('canvasNodes.dataNode.hint')}{' '}
              <span className="font-mono text-muted-foreground">{`{{variables}}`}</span>
            </p>
          </div>
          <MediaSlot
            className="px-3 pb-3"
            accept=".csv,.json"
            size="sm"
            label={t('canvasNodes.dataNode.replace')}
            onFiles={(files) => handleFileChange(files[0])}
          />
        </>
      )}


      {/* Output handle */}
      <Handle
        type="source"
        position={Position.Right}
        id="data-out"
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

DataNode.displayName = 'DataNode';
