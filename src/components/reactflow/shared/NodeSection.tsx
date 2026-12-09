import React, { useId } from 'react';
import { ChevronDown } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';

export interface NodeSectionProps {
  title: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Actions on the right of the title (copy, refine…). Clicks don't toggle. */
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Collapsible block inside a node: one accessible toggle (button + aria-expanded),
 * chevron rotates, content mounts only when open. Shared by Brand/BrandCore.
 */
export const NodeSection: React.FC<NodeSectionProps> = ({
  title,
  open,
  onOpenChange,
  actions,
  children,
  className,
}) => {
  const contentId = useId();
  return (
    <div className={cn('border-t border-neutral-700/30 pt-3', className)}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onOpenChange(!open);
          }}
          className={cn(
            'nodrag nopan flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-1 text-left text-xs font-medium text-neutral-400',
            'transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)] hover:text-neutral-200',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
          )}
        >
          <span className="truncate">{title}</span>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={cn(
              'shrink-0 transition-transform duration-[var(--dur-fast)] ease-[var(--ease-out)]',
              open && 'rotate-180'
            )}
          />
        </button>
        {actions && <div className="flex shrink-0 items-center gap-1 nodrag nopan">{actions}</div>}
      </div>
      {open && (
        <div id={contentId} className="mt-3">
          {children}
        </div>
      )}
    </div>
  );
};
