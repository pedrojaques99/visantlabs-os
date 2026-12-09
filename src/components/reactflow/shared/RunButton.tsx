import React from 'react';
import { Diamond, type LucideIcon } from '@/lib/ui/icons';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/Tooltip';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { cn } from '@/lib/utils';

export interface RunButtonProps {
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
  /** Shows the spinner and the loading label; the button is disabled meanwhile. */
  isLoading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  /** Why the button is disabled. Shown as tooltip so a dead button never stays silent. */
  disabledReason?: string;
  /** Credit cost shown inside the button. */
  credits?: number;
  /** Tooltip when enabled (e.g. cost explanation). */
  hint?: string;
  className?: string;
}

/**
 * The one run/generate button of a node: DS Button (`primary`), full width,
 * icon · label · credits. Disabled always explains itself through `disabledReason`.
 */
export const RunButton: React.FC<RunButtonProps> = ({
  label,
  onClick,
  icon: Icon,
  isLoading = false,
  loadingLabel,
  disabled = false,
  disabledReason,
  credits,
  hint,
  className,
}) => {
  const isDisabled = disabled || isLoading;
  const button = (
    <Button
      type="button"
      variant="primary"
      onClick={(e) => {
        e.stopPropagation();
        if (!isDisabled) onClick();
      }}
      onMouseDown={(e) => e.stopPropagation()}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={cn(
        'nodrag nopan h-10 w-full cursor-pointer opacity-100!',
        // index.css node rules force opacity .7 + cyan on any brand-cyan class:
        // without these overrides a disabled run button looks clickable.
        'disabled:cursor-not-allowed disabled:opacity-40! disabled:text-muted-foreground!',
        className
      )}
    >
      {isLoading ? (
        <>
          <GlitchLoader size={14} />
          <span>{loadingLabel ?? label}</span>
        </>
      ) : (
        <>
          {Icon && <Icon size={14} aria-hidden="true" />}
          <span className="truncate">{label}</span>
          {typeof credits === 'number' && credits > 0 && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-background/50 px-1.5 py-0.5 text-2xs tabular-nums text-muted-foreground">
              <Diamond size={10} aria-hidden="true" className="fill-current" />
              {credits}
            </span>
          )}
        </>
      )}
    </Button>
  );

  const tip = isDisabled && !isLoading ? disabledReason : hint;
  if (!tip) return button;
  // Disabled buttons swallow pointer events: the span keeps the tooltip reachable.
  return (
    // Tooltip's trigger is inline-block; `[&>div]:block` lets the button keep full width.
    <div className="w-full [&>div]:block">
      <Tooltip content={tip} delay={300}>
        <span className="block w-full" tabIndex={isDisabled ? 0 : undefined}>
          {button}
        </span>
      </Tooltip>
    </div>
  );
};
