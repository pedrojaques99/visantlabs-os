import { useTranslation } from '@/hooks/useTranslation';
import React from 'react';
import { Maximize2 } from '@/lib/ui/icons';
import { GeneratingImageCard } from '@/components/ui/GeneratingImageCard';

interface NodePlaceholderProps {
  isLoading?: boolean;
  uploadButton?: React.ReactNode;
  emptyIcon?: React.ReactNode;
  emptyMessage?: string;
  emptySubmessage?: string;
  /** kept for API compatibility; the unified loader owns its own timer */
  elapsedTime?: number;
}

export const NodePlaceholder: React.FC<NodePlaceholderProps> = ({
  isLoading = false,
  uploadButton,
  emptyIcon = <Maximize2 size={32} className="text-neutral-600" />,
  emptyMessage,
  emptySubmessage: emptySubmessageProp,
}) => {
  const { t } = useTranslation();
  const message = emptyMessage ?? t('canvasNodes.outputNode.noOutput');
  const emptySubmessage = emptySubmessageProp ?? t('canvasNodes.outputNode.connectNodeToSeeResult');
  return (
    <div
      className="flex flex-col items-center justify-center gap-3 p-5 text-neutral-500 min-h-[75px] relative"
      style={{ width: '100%', minWidth: isLoading ? '200px' : '150px' }}
    >
      {isLoading ? (
        <GeneratingImageCard isLoading variant="inline" />
      ) : (
        <>
          {uploadButton || (
            <>
              {emptyIcon}
              <span className="text-xs text-neutral-500 text-center">{message}</span>
              {emptySubmessage && (
                <span className="text-xs text-neutral-600 text-center">{emptySubmessage}</span>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
