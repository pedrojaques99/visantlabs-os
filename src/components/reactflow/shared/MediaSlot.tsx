import React, { useRef } from 'react';
import { RefreshCw, X, type LucideIcon } from '@/lib/ui/icons';
import { Dropzone, matchesAccept } from '@/components/ui/Dropzone';
import { GeneratingImageCard } from '@/components/ui/GeneratingImageCard';
import { useTranslation } from '@/hooks/useTranslation';
import { cn } from '@/lib/utils';
import { NodeHeaderIconButton } from './node-header';

export interface MediaSlotProps {
  /** Current media (url or data url). Empty → upload zone. */
  value?: string | null;
  onFiles: (files: File[]) => void;
  /** Removes the current media. Omit to hide the remove action. */
  onRemove?: () => void;
  accept?: string;
  multiple?: boolean;
  kind?: 'image' | 'video';
  /** Upload-zone text when empty. */
  label?: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  /** `md` = tall empty zone, `sm` = one-line row. */
  size?: 'sm' | 'md';
  disabled?: boolean;
  /** Shows the shared generating/uploading card. */
  isLoading?: boolean;
  /** Preview box class (e.g. `aspect-square`, `h-32`). */
  previewClassName?: string;
  alt?: string;
  className?: string;
}

/**
 * The one upload/drop/preview slot of the canvas. Empty = DS Dropzone (click, Tab,
 * Enter/Space, drop). Filled = preview with Replace and Remove. Replaces the
 * hand-rolled hidden `<input type="file">` copies in each node.
 */
export const MediaSlot: React.FC<MediaSlotProps> = ({
  value,
  onFiles,
  onRemove,
  accept = 'image/*',
  multiple = false,
  kind = 'image',
  label,
  hint,
  icon,
  size = 'md',
  disabled = false,
  isLoading = false,
  previewClassName,
  alt = '',
  className,
}) => {
  const { t } = useTranslation();
  const replaceRef = useRef<HTMLInputElement>(null);

  if (isLoading) {
    return (
      <div className={cn('nodrag nopan w-full overflow-hidden rounded-md', className)}>
        <GeneratingImageCard isLoading variant="inline" />
      </div>
    );
  }

  if (!value) {
    return (
      <div
        className={cn('nodrag nopan w-full', className)}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <Dropzone
          onFiles={onFiles}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          label={label}
          hint={hint}
          icon={icon}
          size={size}
          className={size === 'md' ? 'h-32' : undefined}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group/media nodrag nopan relative w-full overflow-hidden rounded-md border-node border-border bg-muted/30',
        className
      )}
    >
      {kind === 'video' ? (
        <video
          src={value}
          className={cn('block h-full w-full object-contain', previewClassName)}
          muted
          playsInline
          controls
        />
      ) : (
        <img
          src={value}
          alt={alt}
          draggable={false}
          className={cn('block h-full w-full object-contain', previewClassName)}
        />
      )}

      {!disabled && (
        <div className="absolute right-1.5 top-1.5 flex gap-1 rounded-md bg-background/80 p-0.5 opacity-0 transition-opacity duration-[var(--dur-fast)] ease-[var(--ease-out)] focus-within:opacity-100 group-hover/media:opacity-100">
          <NodeHeaderIconButton
            aria-label={t('canvasNodes.shared.replaceMedia')}
            title={t('canvasNodes.shared.replaceMedia')}
            onClick={(e) => {
              e.stopPropagation();
              replaceRef.current?.click();
            }}
          >
            <RefreshCw size={14} />
          </NodeHeaderIconButton>
          {onRemove && (
            <NodeHeaderIconButton
              aria-label={t('canvasNodes.shared.removeMedia')}
              title={t('canvasNodes.shared.removeMedia')}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
            >
              <X size={14} />
            </NodeHeaderIconButton>
          )}
          <input
            ref={replaceRef}
            type="file"
            accept={accept}
            multiple={multiple}
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []).filter((f) =>
                matchesAccept(f, accept)
              );
              if (files.length) onFiles(multiple ? files : files.slice(0, 1));
              e.target.value = '';
            }}
          />
        </div>
      )}
    </div>
  );
};
