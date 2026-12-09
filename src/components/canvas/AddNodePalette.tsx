import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Command } from 'cmdk';
import {
  Clipboard,
  FileDown,
  LayoutTemplate,
  Search,
  CornerDownLeft,
  ArrowUp,
  ArrowDown,
} from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { Node } from '@xyflow/react';
import type { FlowNodeData } from '@/types/reactFlow';
import { CATEGORY_ORDER, formatShortcut, type RegistryItem } from './nodeRegistry';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Dragging an edge out of an image: adding another image/text/video makes no sense. */
const HIDE_WHEN_SOURCE_IS_IMAGE = new Set<string>(['image', 'text', 'video']);

interface AddNodePaletteProps {
  /** Anchor, relative to the ReactFlow pane (same contract as the old context menu). */
  x: number;
  y: number;
  /** Registry entries the user may add (already filtered by access). */
  items: RegistryItem[];
  onSelect: (item: RegistryItem) => void;
  onClose: () => void;
  /** Set when an edge was dropped on the pane: the new node is wired to it. */
  sourceNodeId?: string;
  nodes?: Node<FlowNodeData>[];
  onPaste?: () => void;
  onToggleUI?: () => void;
  onExport?: () => void;
}

interface ActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  action: () => void;
  shortcut?: string;
}

/**
 * The ONE add-node surface: opened by Cmd/Ctrl+K and by right-click on the
 * pane. Lists node-registry entries by category, with search and shortcut hints.
 */
export const AddNodePalette: React.FC<AddNodePaletteProps> = ({
  x,
  y,
  items,
  onSelect,
  onClose,
  sourceNodeId,
  nodes,
  onPaste,
  onToggleUI,
  onExport,
}) => {
  const { t } = useTranslation();
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuStyle, setMenuStyle] = React.useState<React.CSSProperties>({
    left: `${x}px`,
    top: `${y}px`,
  });

  // Keep the panel on screen: flip above the anchor in the lower half.
  useLayoutEffect(() => {
    if (!menuRef.current) return;
    const wH = window.innerHeight;
    const wW = window.innerWidth;
    const bottom = y > wH / 2;
    const tid = setTimeout(() => {
      const r = menuRef.current?.getBoundingClientRect();
      if (!r) return;
      let fx = x;
      let fy = bottom ? y - r.height - 8 : y + 8;
      if (fy < 56) fy = 56; // never over the 48px canvas header
      if (fy + r.height > wH - 8) fy = Math.max(56, wH - r.height - 8);
      if (fx + r.width > wW - 8) fx = wW - r.width - 8;
      if (fx < 8) fx = 8;
      setMenuStyle({ left: `${fx}px`, top: `${fy}px` });
    }, 0);
    return () => clearTimeout(tid);
  }, [x, y]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as HTMLElement)) onClose();
    };
    const tid = setTimeout(() => document.addEventListener('mousedown', handler), 100);
    return () => {
      clearTimeout(tid);
      document.removeEventListener('mousedown', handler);
    };
  }, [onClose]);

  const sourceNode = sourceNodeId && nodes ? nodes.find((n) => n.id === sourceNodeId) : null;
  const isSourceImage = sourceNode?.type === 'image';

  const groups = useMemo(() => {
    const visible = items.filter(
      (item) => !(isSourceImage && HIDE_WHEN_SOURCE_IS_IMAGE.has(item.type))
    );
    return CATEGORY_ORDER.map((category) => ({
      category,
      entries: visible.filter((item) => item.category === category),
    })).filter((g) => g.entries.length > 0);
  }, [items, isSourceImage]);

  const actions: ActionItem[] = [
    ...(onExport && sourceNodeId
      ? [
          {
            id: 'export',
            label: t('canvasPalette.actions.export'),
            icon: <FileDown size={14} />,
            action: onExport,
          },
        ]
      : []),
    ...(onPaste
      ? [
          {
            id: 'paste',
            label: t('canvasPalette.actions.paste'),
            icon: <Clipboard size={14} />,
            action: onPaste,
            shortcut: 'mod+V',
          },
        ]
      : []),
    ...(onToggleUI
      ? [
          {
            id: 'toggle-ui',
            label: t('canvasPalette.actions.toggleUI'),
            icon: <LayoutTemplate size={14} />,
            action: onToggleUI,
          },
        ]
      : []),
  ];

  const itemClass =
    'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground transition-colors duration-100 data-[selected=true]:bg-accent data-[selected=true]:text-foreground';

  const Hint: React.FC<{ shortcut?: string }> = ({ shortcut }) =>
    shortcut ? (
      <kbd className="ml-auto shrink-0 rounded border border-border bg-muted px-1 py-px font-mono text-3xs text-muted-foreground">
        {formatShortcut(shortcut, IS_MAC)}
      </kbd>
    ) : null;

  return (
    <div
      ref={menuRef}
      data-context-menu
      role="dialog"
      aria-label={t('canvasPalette.title')}
      className="fixed z-50 w-[300px] overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl"
      style={menuStyle}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Command loop label={t('canvasPalette.title')}>
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <Command.Input
            placeholder={t('canvasPalette.searchPlaceholder')}
            autoFocus
            className="flex-1 bg-transparent py-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
              }
            }}
          />
          <kbd className="shrink-0 rounded border border-border bg-muted px-1 py-px font-mono text-3xs text-muted-foreground">
            Esc
          </kbd>
        </div>

        <Command.List className="max-h-[min(60vh,420px)] overflow-y-auto overscroll-contain p-1.5">
          <Command.Empty className="px-3 py-6 text-center text-xs text-muted-foreground">
            {t('canvasPalette.empty')}
          </Command.Empty>

          {groups.map(({ category, entries }) => (
            <Command.Group
              key={category}
              heading={t(`canvasPalette.categories.${category}`)}
              className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:text-muted-foreground"
            >
              {entries.map((item) => {
                const Icon = item.icon;
                const label = t(item.labelKey);
                const description = t(item.descriptionKey);
                return (
                  <Command.Item
                    key={item.type}
                    value={`${label} ${description} ${item.type}`}
                    onSelect={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className={itemClass}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium text-foreground">{label}</span>
                      <span className="truncate text-2xs text-muted-foreground">
                        {description}
                      </span>
                    </span>
                    <Hint shortcut={item.shortcut} />
                  </Command.Item>
                );
              })}
            </Command.Group>
          ))}

          {actions.length > 0 && (
            <Command.Group
              heading={t('canvasPalette.categories.actions')}
              className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:text-muted-foreground"
            >
              {actions.map((a) => (
                <Command.Item
                  key={a.id}
                  value={`${a.label} ${a.id}`}
                  onSelect={() => {
                    a.action();
                    onClose();
                  }}
                  className={itemClass}
                >
                  <span className="shrink-0">{a.icon}</span>
                  <span className="truncate">{a.label}</span>
                  <Hint shortcut={a.shortcut} />
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>

        <div className="flex items-center gap-3 border-t border-border px-3 py-1.5 text-3xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <ArrowUp className="h-3 w-3" />
            <ArrowDown className="h-3 w-3" />
            {t('canvasPalette.footer.navigate')}
          </span>
          <span className="flex items-center gap-1">
            <CornerDownLeft className="h-3 w-3" />
            {t('canvasPalette.footer.insert')}
          </span>
          <span className="ml-auto font-mono">{formatShortcut('mod+K', IS_MAC)}</span>
        </div>
      </Command>
    </div>
  );
};
