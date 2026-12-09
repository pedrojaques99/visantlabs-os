import React, { memo, useState, useEffect, useCallback } from 'react';
import { useCanvasActions } from '@/components/canvas/CanvasActionsContext';
import { Handle, Position, NodeResizer, type NodeProps } from '@xyflow/react';
import { FileText, UploadCloud } from '@/lib/ui/icons';
import type { PDFNodeData } from '@/types/reactFlow';
import { pdfToBase64 } from '@/utils/pdfUtils';
import { toast } from 'sonner';
import { NodeContainer } from './shared/NodeContainer';
import { NodeHeader } from './shared/node-header';
import { MediaSlot } from './shared/MediaSlot';
import { useTranslation } from '@/hooks/useTranslation';
import { useNodeResize } from '@/hooks/canvas/useNodeResize';
import { validateFile } from '@/utils/fileUtils';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const PDFNode = memo(({ data, selected, id, dragging }: NodeProps<any>) => {
  const actions = useCanvasActions();
  const { t } = useTranslation();
  const { handleResize: handleResizeWithDebounce, fitToContent } = useNodeResize();
  const nodeData = data as PDFNodeData;
  const [PdfThumbnailComponent, setPdfThumbnailComponent] = useState<React.ComponentType<{
    pdfBase64?: string;
    pdfUrl?: string;
    fileName?: string;
    onRemove?: () => void;
    className?: string;
  }> | null>(null);

  const pdfBase64 = nodeData.pdfBase64;
  const fileName = nodeData.fileName;

  // Dynamically import PdfThumbnail to avoid SSR issues
  useEffect(() => {
    import('@/components/ui/PdfThumbnail')
      .then((module) => {
        setPdfThumbnailComponent(() => module.PdfThumbnail);
      })
      .catch((error) => {
        console.error('Failed to load PdfThumbnail:', error);
      });
  }, []);

  const handlePdfFile = async (file: File | undefined) => {
    if (!file || !actions.pdf.uploadPdf) return;

    const error = validateFile(file, 'pdf');
    if (error) {
      toast.error(error, { duration: 5000 });
      return;
    }

    try {
      const base64 = await pdfToBase64(file);
      actions.pdf.uploadPdf(id, base64);

      // Update node with file name
      if (actions.pdf.updateData) {
        actions.pdf.updateData(id, { fileName: file.name });
      }

      toast.success(t('canvasNodes.pdfNode.pdfUploadedSuccessfully'), { duration: 2000 });
    } catch (error: any) {
      toast.error(error?.message || t('canvasNodes.shared.failedToProcessPdf'), { duration: 5000 });
      console.error('Failed to process PDF:', error);
    }
  };

  const handleRemovePdf = () => {
    if (actions.pdf.updateData) {
      actions.pdf.updateData(id, { pdfBase64: undefined, pdfUrl: undefined, fileName: undefined });
    }
  };

  const handleResize = useCallback(
    (_: any, params: { width: number }) => {
      handleResizeWithDebounce(id, params.width, 'auto');
    },
    [id, handleResizeWithDebounce]
  );

  const handleFitToContent = useCallback(() => {
    fitToContent(id, 'auto', 'auto');
  }, [id, fitToContent]);

  return (
    <NodeContainer
      selected={selected}
      dragging={dragging}
      onFitToContent={handleFitToContent}
      minWidth={240}
    >
      {selected && !dragging && (
        <NodeResizer
          color="var(--brand-cyan)"
          isVisible={selected}
          minWidth={240}
          minHeight={200}
          maxWidth={2000}
          maxHeight={2000}
          onResize={handleResize}
        />
      )}
      {/* Output Handle */}
      <Handle
        type="source"
        position={Position.Right}
        id="pdf-output"
        className="node-handle handle-generic"
      />

      <NodeHeader icon={FileText} title={t('canvasNodes.pdfNode.title')} selected={selected} />

      {/* PDF Upload Section */}
      <div className="node-margin flex-1 flex flex-col gap-[var(--node-gap)]">
        {pdfBase64 || nodeData.pdfUrl ? (
          <div className="space-y-3">
            <div className="relative group/pdf">
              {PdfThumbnailComponent ? (
                <PdfThumbnailComponent
                  pdfBase64={pdfBase64}
                  pdfUrl={nodeData.pdfUrl}
                  fileName={fileName}
                  onRemove={handleRemovePdf}
                  className="w-full h-32 rounded-md border-node border-neutral-700/30 overflow-hidden"
                />
              ) : (
                <div className="w-full h-32 bg-neutral-900/50 border-node border-neutral-700/30 rounded-md flex items-center justify-center">
                  <FileText size={16} className="text-neutral-600" />
                </div>
              )}
            </div>
            {fileName && (
              <div className="text-2xs font-mono truncate text-foreground px-1">{fileName}</div>
            )}
          </div>
        ) : (
          <MediaSlot
            accept="application/pdf"
            icon={UploadCloud}
            label={t('canvasNodes.pdfNode.uploadPdf')}
            onFiles={(files) => handlePdfFile(files[0])}
          />
        )}
      </div>
    </NodeContainer>
  );
});

PDFNode.displayName = 'PDFNode';
