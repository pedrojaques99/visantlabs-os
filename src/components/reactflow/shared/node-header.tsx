import * as React from 'react';
import { LucideIcon, LayoutGrid, Palette, MoreHorizontal } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/Tooltip';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTranslation } from '@/hooks/useTranslation';

export interface NodeMenuItem {
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Draw a separator above this item. */
  separated?: boolean;
}

export interface NodeHeaderProps {
  icon: LucideIcon;
  title: string;
  className?: string;
  isBrandActive?: boolean;
  selected?: boolean;
  onToggleBrand?: (active: boolean) => void;
  onOpenMediaLibrary?: () => void;
  /** Overflow (⋯) menu items. The trigger only renders when there is at least one. */
  menu?: NodeMenuItem[];
  children?: React.ReactNode;
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Square icon button used in every node header (same size, focus ring and hover). */
export const NodeHeaderIconButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { pressed?: boolean }
>(({ className, pressed, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    onMouseDown={stop}
    aria-pressed={pressed}
    className={cn(
      'nodrag nopan inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground',
      'transition-[color,background-color] duration-[var(--dur-fast)] ease-[var(--ease-out)]',
      'hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      'disabled:cursor-not-allowed disabled:opacity-50',
      pressed && 'bg-accent text-foreground',
      className
    )}
    {...props}
  >
    {children}
  </button>
));
NodeHeaderIconButton.displayName = 'NodeHeaderIconButton';

/**
 * The one node header: icon · title · (brand chip, media library, extra actions) · ⋯ menu.
 */
const NodeHeader = React.forwardRef<HTMLDivElement, NodeHeaderProps>(
  (
    {
      icon: Icon,
      title,
      className,
      isBrandActive,
      selected,
      onToggleBrand,
      onOpenMediaLibrary,
      menu,
      children,
    },
    ref
  ) => {
    const { t } = useTranslation();
    const hasMenu = !!menu && menu.length > 0;
    return (
      <div
        ref={ref}
        className={cn('flex min-w-0 items-center justify-between gap-3 node-margin-lg', className)}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Icon
            size={16}
            aria-hidden="true"
            className={cn(
              'shrink-0 transition-colors duration-[var(--dur-fast)]',
              selected ? 'text-brand-cyan' : 'text-neutral-500'
            )}
          />
          <h3 className="truncate text-sm font-semibold tracking-tight node-text-primary">
            {title}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1 nodrag nopan">
          {children}

          {onOpenMediaLibrary && (
            <Tooltip content={t('canvasNodes.shared.brandMediaLibrary')} position="top">
              <NodeHeaderIconButton
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenMediaLibrary();
                }}
                aria-label={t('canvasNodes.shared.brandMediaLibrary')}
              >
                <LayoutGrid size={14} />
              </NodeHeaderIconButton>
            </Tooltip>
          )}

          {onToggleBrand !== undefined && (
            <Tooltip
              content={
                isBrandActive
                  ? t('canvasNodes.shared.brandCoreActive')
                  : t('canvasNodes.shared.brandCoreInactive')
              }
              position="top"
            >
              <NodeHeaderIconButton
                pressed={!!isBrandActive}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleBrand(!isBrandActive);
                }}
                aria-label={t('canvasNodes.shared.brandCoreToggle')}
                className={cn(isBrandActive && 'text-brand-cyan')}
              >
                <Palette size={14} />
              </NodeHeaderIconButton>
            </Tooltip>
          )}

          {hasMenu && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <NodeHeaderIconButton aria-label={t('canvasNodes.shared.moreActions')}>
                  <MoreHorizontal size={14} />
                </NodeHeaderIconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onMouseDown={stop} onClick={stop}>
                {menu!.map((item, i) => {
                  const ItemIcon = item.icon;
                  return (
                    <React.Fragment key={`${item.label}-${i}`}>
                      {item.separated && i > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuItem
                        disabled={item.disabled}
                        onSelect={() => item.onSelect()}
                        className={cn(
                          'cursor-pointer gap-2',
                          item.destructive && 'text-destructive focus:text-destructive'
                        )}
                      >
                        {ItemIcon && <ItemIcon size={14} aria-hidden="true" />}
                        {item.label}
                      </DropdownMenuItem>
                    </React.Fragment>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    );
  }
);
NodeHeader.displayName = 'NodeHeader';

export { NodeHeader };
