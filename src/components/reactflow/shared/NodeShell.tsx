import React from 'react';
import { NodeResizer, type NodeResizerProps } from '@xyflow/react';
import type { LucideIcon } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import { getNodeSize, getRegistryEntry } from '@/components/canvas/nodeRegistry';
import { NODE_LAYOUT } from '@/constants/nodeLayout';
import { NodeContainer } from './NodeContainer';
import { NodeHeader, type NodeMenuItem } from './node-header';

export type { NodeMenuItem } from './node-header';

export interface NodeShellProps {
  /** Registry key: gives the default icon, title and the width/min sizes. */
  type: string;
  selected: boolean;
  dragging: boolean;
  /** `width` from ReactFlow NodeProps. Undefined → the node opens at the registry default width. */
  width?: number;
  title?: string;
  icon?: LucideIcon;
  /** Hide the header (full-bleed media nodes). */
  hideHeader?: boolean;
  /** Extra header actions, left of the brand chip and the ⋯ menu. */
  headerActions?: React.ReactNode;
  isBrandActive?: boolean;
  onToggleBrand?: (active: boolean) => void;
  onOpenMediaLibrary?: () => void;
  menu?: NodeMenuItem[];
  /** Pinned bottom action (usually a RunButton). */
  footer?: React.ReactNode;
  /** Short caption under the body (the node's `label`). */
  caption?: string;
  /**
   * Resize control. `false` = not resizable. Otherwise min sizes come from the registry
   * so the CSS min-width and the control always agree.
   */
  resizer?: false | Omit<Partial<NodeResizerProps>, 'minWidth' | 'minHeight'>;
  onResize?: (width: number, height: number) => void;
  onFitToContent?: () => void;
  warning?: string;
  containerRef?: React.RefObject<HTMLDivElement>;
  className?: string;
  style?: React.CSSProperties;
  onContextMenu?: (e: React.MouseEvent) => void;
  children?: React.ReactNode;
}

/** Caption row under a node body (the node's own label). One style for every node. */
export const NodeCaption: React.FC<{ label?: string; className?: string }> = ({
  label,
  className,
}) => {
  if (!label) return null;
  return (
    <div
      className={cn(
        'shrink-0 truncate border-t border-neutral-700/30 px-[var(--node-padding)] py-2.5 text-xs text-neutral-400',
        className
      )}
    >
      {label}
    </div>
  );
};

/**
 * NodeShell — the one node anatomy: header (icon, title, brand chip, ⋯ menu) · body · footer action.
 * Width: the registry default until the user resizes; CSS min-width and the resizer share the
 * registry `minWidth`, so a node can never be dragged smaller than its own layout.
 */
export const NodeShell: React.FC<NodeShellProps> = ({
  type,
  selected,
  dragging,
  width,
  title,
  icon,
  hideHeader,
  headerActions,
  isBrandActive,
  onToggleBrand,
  onOpenMediaLibrary,
  menu,
  footer,
  caption,
  resizer = {},
  onResize,
  onFitToContent,
  warning,
  containerRef,
  className,
  style,
  onContextMenu,
  children,
}) => {
  const { t } = useTranslation();
  const entry = getRegistryEntry(type);
  const size = getNodeSize(type);
  const Icon = icon ?? (entry?.icon as LucideIcon | undefined);
  const heading = title ?? (entry ? t(entry.labelKey) : type);

  return (
    <NodeContainer
      containerRef={containerRef}
      selected={selected}
      dragging={dragging}
      warning={warning}
      onFitToContent={onFitToContent}
      onContextMenu={onContextMenu}
      minWidth={size.minWidth}
      className={className}
      style={{
        // Unresized node: open at the registry width. Resized: fill the ReactFlow wrapper.
        width: width ? '100%' : size.defaultWidth,
        ...style,
      }}
    >
      {resizer !== false && selected && !dragging && (
        <NodeResizer
          color="var(--brand-cyan)"
          isVisible={selected}
          maxWidth={NODE_LAYOUT.MAX_WIDTH}
          maxHeight={NODE_LAYOUT.MAX_HEIGHT}
          {...resizer}
          minWidth={size.minWidth}
          minHeight={size.minHeight}
          onResize={
            resizer.onResize ??
            (onResize ? (_e, params) => onResize(params.width, params.height) : undefined)
          }
        />
      )}

      {!hideHeader && Icon && (
        <NodeHeader
          icon={Icon}
          title={heading}
          selected={selected}
          isBrandActive={isBrandActive}
          onToggleBrand={onToggleBrand}
          onOpenMediaLibrary={onOpenMediaLibrary}
          menu={menu}
        >
          {headerActions}
        </NodeHeader>
      )}

      {children}

      {footer && <div className="mt-auto shrink-0">{footer}</div>}

      <NodeCaption label={caption} />
    </NodeContainer>
  );
};
