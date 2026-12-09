import React from 'react';
import { Plus } from '@/lib/ui/icons';
import { useTranslation } from '@/hooks/useTranslation';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/utils';
import { formatShortcut, type RegistryItem } from './nodeRegistry';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

interface CanvasToolbarProps {
  /** Primary registry entries (see `getRailItems`). */
  items: RegistryItem[];
  onAdd: (item: RegistryItem) => void;
  /** "More" opens the add-node palette. */
  onOpenPalette: () => void;
  /** Hidden from the bottom toolbar's toggle (the only toggle). */
  isCollapsed?: boolean;
  backgroundColor?: string;
}

/**
 * Left rail: the primary node types only (icon + tooltip, draggable onto the
 * canvas) plus "More", which opens the same palette as Cmd/Ctrl+K.
 */
export const CanvasToolbar: React.FC<CanvasToolbarProps> = ({
  items,
  onAdd,
  onOpenPalette,
  isCollapsed = false,
}) => {
  const { t } = useTranslation();

  if (isCollapsed) return null;

  const handleDragStart = (e: React.DragEvent, type: string) => {
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('application/vsn-toolbar-node', type);
    e.dataTransfer.setData('text/plain', type);
  };

  const buttonClass =
    'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-100 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

  return (
    <aside
      aria-label={t('canvasToolbar.title')}
      className={cn(
        // EXCEÇÃO ao blur-em-card: barra flutuante ancorada sobre o canvas.
        'z-40 flex flex-col items-center gap-0.5 rounded-xl border border-border bg-popover/90 p-1 shadow-lg backdrop-blur-md'
      )}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const label = t(item.labelKey);
        const hint = item.shortcut ? ` · ${formatShortcut(item.shortcut, IS_MAC)}` : '';
        return (
          <Tooltip key={item.type} content={`${label}${hint}`} position="right">
            <button
              type="button"
              draggable
              onDragStart={(e) => handleDragStart(e, item.type)}
              onClick={() => onAdd(item)}
              aria-label={label}
              className={cn(buttonClass, 'cursor-grab active:cursor-grabbing')}
            >
              <Icon size={16} />
            </button>
          </Tooltip>
        );
      })}

      <div className="my-0.5 h-px w-5 bg-border" />

      <Tooltip
        content={`${t('canvasToolbar.more')} · ${formatShortcut('mod+K', IS_MAC)}`}
        position="right"
      >
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label={t('canvasToolbar.more')}
          className={buttonClass}
        >
          <Plus size={16} />
        </button>
      </Tooltip>
    </aside>
  );
};
