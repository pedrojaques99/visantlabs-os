import React, { useState } from 'react';
import type { AspectRatio } from '@/types/types';
import { cn } from '@/lib/utils';
import { MoreHorizontal } from '@/lib/ui/icons';
import { useTranslation } from '@/hooks/useTranslation';

interface AspectRatioSelectorProps {
  value: AspectRatio;
  onChange: (ratio: AspectRatio) => void;
  disabled?: boolean;
  /** Compact mode for canvas nodes (smaller tiles). */
  compact?: boolean;
  /**
   * Explicit ratio list. When provided, the selector renders exactly these
   * (no "More" expander) — this is how each surface (mockup dialog, mockup
   * machine) picks its own set while sharing ONE component (SSoT). When omitted
   * it falls back to the canvas-node behaviour: MAIN set + a "More" expander.
   */
  ratios?: AspectRatio[];
}

const MAIN_ASPECT_RATIOS: AspectRatio[] = ['16:9', '1:1', '4:3', '9:16'];
const OTHER_ASPECT_RATIOS: AspectRatio[] = ['21:9', '2:3', '3:2', '3:4', '4:5', '5:4'];

/** True-proportion shape dimensions (longest side = `box` px). Drives a real
 *  rectangle per ratio instead of a fixed square/blob — the reason surfaces used
 *  to fork this component. */
function shapeDims(ratio: AspectRatio, box: number): { width: number; height: number } {
  const [w, h] = ratio.split(':').map(Number);
  if (!w || !h) return { width: box, height: box };
  return {
    width: w >= h ? box : Math.round((w / h) * box),
    height: h >= w ? box : Math.round((h / w) * box),
  };
}

const RatioTile: React.FC<{
  ratio: AspectRatio;
  selected: boolean;
  disabled?: boolean;
  compact: boolean;
  onSelect: () => void;
}> = ({ ratio, selected, disabled, compact, onSelect }) => {
  const box = compact ? 16 : 20;
  const { width, height } = shapeDims(ratio, box);
  return (
    <button
      type="button"
      onClick={() => !disabled && onSelect()}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={ratio}
      // Nodes need mousedown-stop so the click doesn't drag the node.
      onMouseDown={compact ? (e) => e.stopPropagation() : undefined}
      className={cn(
        'group nodrag nopan flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border-node transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        compact ? 'w-11 py-2' : 'flex-1 py-3',
        selected
          ? 'border-brand-cyan/40 bg-brand-cyan/[0.08]'
          : 'border-neutral-800 bg-muted hover:border-neutral-700',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
    >
      <span className="flex items-center justify-center" style={{ width: box, height: box }}>
        <span
          style={{ width, height }}
          className={cn(
            // Icon stroke, not node chrome: fixed 1px even when the canvas sets node borders to 0.
            'rounded-[3px] border-[1px] transition-colors',
            selected
              ? 'border-brand-cyan bg-brand-cyan/25'
              : 'border-neutral-500 group-hover:border-neutral-400'
          )}
        />
      </span>
      <span
        className={cn(
          'text-2xs font-mono tabular-nums leading-none transition-colors',
          selected ? 'text-brand-cyan' : 'text-neutral-500'
        )}
      >
        {ratio}
      </span>
    </button>
  );
};

/**
 * Single source of truth for aspect-ratio selection across the app (mockup
 * dialog, mockup machine, canvas nodes). Renders a real proportioned rectangle
 * per ratio, all always visible, with a brand-cyan selected state.
 */
export const AspectRatioSelector: React.FC<AspectRatioSelectorProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
  ratios,
}) => {
  const { t } = useTranslation();
  const [showOther, setShowOther] = useState(false);

  // Explicit list (surfaces that pass their own set) → flat render, no expander.
  if (ratios) {
    return (
      <div className={cn('flex min-w-0 gap-2', compact && 'flex-wrap')}>
        {ratios.map((r) => (
          <RatioTile
            key={r}
            ratio={r}
            selected={value === r}
            disabled={disabled}
            compact={compact}
            onSelect={() => onChange(r)}
          />
        ))}
      </div>
    );
  }

  // Default (canvas nodes): MAIN set + a "More" expander for the long tail.
  const isOtherSelected = !MAIN_ASPECT_RATIOS.includes(value);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap gap-2">
        {MAIN_ASPECT_RATIOS.map((r) => (
          <RatioTile
            key={r}
            ratio={r}
            selected={value === r}
            disabled={disabled}
            compact={compact}
            onSelect={() => onChange(r)}
          />
        ))}
        <button
          type="button"
          onClick={() => !disabled && setShowOther((v) => !v)}
          disabled={disabled}
          aria-expanded={showOther}
          aria-label={t('canvasNodes.promptNode.moreRatios')}
          title={t('canvasNodes.promptNode.moreRatios')}
          onMouseDown={(e) => e.stopPropagation()}
          className={cn(
            'nodrag nopan flex w-11 cursor-pointer flex-col items-center justify-center rounded-md border-node py-2 transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isOtherSelected
              ? 'border-brand-cyan/40 bg-brand-cyan/[0.08] text-brand-cyan'
              : 'border-neutral-800 bg-muted text-neutral-500 hover:border-neutral-700',
            disabled && 'opacity-50 cursor-not-allowed'
          )}
        >
          <MoreHorizontal size={14} aria-hidden="true" />
          {isOtherSelected && (
            <span className="mt-1 text-2xs font-mono tabular-nums leading-none">{value}</span>
          )}
        </button>
      </div>

      {showOther && (
        <div className="flex flex-wrap gap-2 border-t border-neutral-800/50 pt-2">
          {OTHER_ASPECT_RATIOS.map((r) => (
            <RatioTile
              key={r}
              ratio={r}
              selected={value === r}
              disabled={disabled}
              compact={compact}
              onSelect={() => {
                onChange(r);
                setShowOther(false);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
