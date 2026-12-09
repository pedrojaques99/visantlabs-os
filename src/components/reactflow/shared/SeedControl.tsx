import React, { useState, useCallback, useEffect } from 'react';
import { Dices, Lock, LockOpen, Copy } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { NodeLabel } from './node-label';
import { Tooltip } from '@/components/ui/Tooltip';
import { toast } from 'sonner';
import { copyToClipboard } from '@/utils/clipboard';
import { useTranslation } from '@/hooks/useTranslation';

interface SeedControlProps {
  seed?: number;
  seedLocked?: boolean;
  onSeedChange: (seed: number | undefined) => void;
  onSeedLockedChange: (locked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Compact seed control for generation nodes.
 * Shows a numeric input + randomize + lock + copy.
 * Clean, inline, follows node design system.
 */
export const SeedControl: React.FC<SeedControlProps> = ({
  seed,
  seedLocked = false,
  onSeedChange,
  onSeedLockedChange,
  disabled = false,
  className,
}) => {
  const { t } = useTranslation();
  const [localSeed, setLocalSeed] = useState<string>(seed?.toString() || '');

  // Sync from parent
  useEffect(() => {
    setLocalSeed(seed?.toString() || '');
  }, [seed]);

  const handleRandomize = useCallback(() => {
    const newSeed = Math.floor(Math.random() * 2_147_483_647);
    setLocalSeed(newSeed.toString());
    onSeedChange(newSeed);
  }, [onSeedChange]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = e.target.value.replace(/\D/g, ''); // Only digits
      setLocalSeed(val);

      if (val === '') {
        onSeedChange(undefined);
      } else {
        const num = parseInt(val, 10);
        if (num >= 0 && num <= 2_147_483_647) {
          onSeedChange(num);
        }
      }
    },
    [onSeedChange]
  );

  const handleCopy = useCallback(() => {
    if (seed !== undefined) {
      copyToClipboard(seed.toString());
      toast.success(t('canvasNodes.seed.copied'));
    }
  }, [seed, t]);

  const toggleLock = useCallback(() => {
    const newLocked = !seedLocked;
    onSeedLockedChange(newLocked);

    // If locking and no seed yet, generate one
    if (newLocked && seed === undefined) {
      const newSeed = Math.floor(Math.random() * 2_147_483_647);
      setLocalSeed(newSeed.toString());
      onSeedChange(newSeed);
    }
  }, [seedLocked, seed, onSeedLockedChange, onSeedChange]);

  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <NodeLabel className="mb-1 text-2xs">{t('canvasNodes.seed.label')}</NodeLabel>
      <div className="flex items-center gap-1.5">
        {/* Seed Input */}
        <input
          type="text"
          inputMode="numeric"
          value={localSeed}
          onChange={handleInputChange}
          placeholder={seedLocked ? '' : t('canvasNodes.seed.random')}
          aria-label={t('canvasNodes.seed.label')}
          disabled={disabled}
          className={cn(
            'flex-1 min-w-0 h-7 px-2 rounded-md text-xs font-mono bg-neutral-900/60 border-node border-neutral-700/40 text-neutral-300',
            'placeholder:font-sans placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors',
            'nodrag nopan',
            disabled && 'opacity-50 cursor-not-allowed'
          )}
        />

        {/* Randomize */}
        <Tooltip content={t('canvasNodes.seed.randomize')}>
          <button
            type="button"
            onClick={handleRandomize}
            aria-label={t('canvasNodes.seed.randomize')}
            disabled={disabled}
            className={cn(
              'shrink-0 h-7 w-7 flex cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              'bg-neutral-900/60 border-node border-neutral-700/40 text-neutral-500',
              'hover:text-neutral-300 hover:border-neutral-600 transition-colors',
              'nodrag nopan',
              disabled && 'opacity-50 cursor-not-allowed'
            )}
          >
            <Dices size={13} />
          </button>
        </Tooltip>

        {/* Lock Toggle */}
        <Tooltip content={seedLocked ? t('canvasNodes.seed.unlock') : t('canvasNodes.seed.lock')}>
          <button
            type="button"
            onClick={toggleLock}
            aria-label={seedLocked ? t('canvasNodes.seed.unlock') : t('canvasNodes.seed.lock')}
            aria-pressed={seedLocked}
            disabled={disabled}
            className={cn(
              'shrink-0 h-7 w-7 flex cursor-pointer items-center justify-center rounded-md transition-colors nodrag nopan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              seedLocked
                ? 'bg-accent border-node border-neutral-800 text-foreground'
                : 'bg-neutral-900/60 border-node border-neutral-700/40 text-neutral-500 hover:text-neutral-300 hover:border-neutral-600',
              disabled && 'opacity-50 cursor-not-allowed'
            )}
          >
            {seedLocked ? <Lock size={13} /> : <LockOpen size={13} />}
          </button>
        </Tooltip>

        {/* Copy */}
        {seed !== undefined && (
          <Tooltip content={t('canvasNodes.seed.copy')}>
            <button
              type="button"
              onClick={handleCopy}
              aria-label={t('canvasNodes.seed.copy')}
              disabled={disabled}
              className={cn(
                'shrink-0 h-7 w-7 flex cursor-pointer items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'bg-neutral-900/60 border-node border-neutral-700/40 text-neutral-500',
                'hover:text-neutral-300 hover:border-neutral-600 transition-colors',
                'nodrag nopan',
                disabled && 'opacity-50 cursor-not-allowed'
              )}
            >
              <Copy size={13} />
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
};
