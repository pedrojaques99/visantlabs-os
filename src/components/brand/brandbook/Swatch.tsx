/**
 * Swatch — the ONE way a brand color is drawn (cover strip, color chapter,
 * cockpit, dialogs). Ink on the color is always `readableInk` (WCAG), so a
 * name or value printed on the swatch never drops below AA.
 *
 * - `dot`  — tiny reference (lists, dialogs). Not interactive.
 * - `chip` — small square, click copies the HEX.
 * - `band` — one segment of the cover palette strip; name + HEX on the color.
 * - `spec` — the color chapter's swatch: big field + HEX/RGB/CMYK, each copyable.
 */
import React, { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { Check, Copy } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import { copyToClipboard } from '@/utils/clipboard';
import { readableInk } from '@/components/brand/brand-shared-config';
import type { BrandGuidelineColor } from '@/lib/figma-types';
import { colorSpec, normalizeHex } from './colorSpec';

type SwatchColor = Pick<BrandGuidelineColor, 'hex'> &
  Partial<Pick<BrandGuidelineColor, 'name' | 'role' | 'cmyk' | 'usage'>>;

interface SwatchProps {
  color: SwatchColor;
  variant?: 'dot' | 'chip' | 'band' | 'spec';
  /** dot/chip edge in px. */
  size?: number;
  /** band only: flex weight (e.g. the color's usage share). */
  grow?: number;
  className?: string;
}

function useCopy() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = useCallback(
    async (value: string) => {
      const ok = await copyToClipboard(value);
      if (!ok) return;
      setCopied(value);
      toast.success(t('brandView.copied', { hex: value }));
      window.setTimeout(() => setCopied((c) => (c === value ? null : c)), 1500);
    },
    [t]
  );
  return { copied, copy };
}

/**
 * Data roles are stored in English (`primary`, `background`…). Known ones get
 * the reader's language; anything custom is shown as the author wrote it.
 */
export function roleLabel(
  role: string | undefined,
  tOr: (key: string, fallback: string) => string
): string {
  const raw = role?.trim();
  if (!raw) return '';
  return tOr(`brandbook.colors.role.${raw.toLowerCase()}`, raw);
}

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--brand-bg)]';

export const Swatch: React.FC<SwatchProps> = ({
  color,
  variant = 'chip',
  size,
  grow,
  className,
}) => {
  const { t, tOr } = useTranslation();
  const { copied, copy } = useCopy();
  const hex = normalizeHex(color.hex);
  if (!hex) return null;
  const ink = readableInk(hex);
  const label = [color.name, hex].filter(Boolean).join(' ');

  if (variant === 'dot') {
    const s = size ?? 16;
    return (
      <span
        title={label}
        className={cn(
          'inline-block shrink-0 rounded-full ring-1 ring-inset ring-[var(--brand-text)]/10',
          className
        )}
        style={{ width: s, height: s, backgroundColor: hex }}
      />
    );
  }

  if (variant === 'chip') {
    const s = size ?? 32;
    return (
      <button
        type="button"
        onClick={() => copy(hex)}
        title={label}
        aria-label={[t('brandView.copyHex', { hex }), color.name].filter(Boolean).join(', ')}
        className={cn(
          'shrink-0 cursor-pointer rounded-md border border-[var(--brand-text)]/10 transition-[border-color] duration-150 ease-out hover:border-[var(--brand-text)]/40',
          focusRing,
          className
        )}
        style={{ width: s, height: s, backgroundColor: hex }}
      />
    );
  }

  if (variant === 'band') {
    return (
      <button
        type="button"
        onClick={() => copy(hex)}
        aria-label={[t('brandView.copyHex', { hex }), color.name].filter(Boolean).join(', ')}
        className={cn(
          'group/band relative flex min-w-0 cursor-pointer flex-col justify-end p-3 text-left',
          focusRing,
          className
        )}
        style={{ backgroundColor: hex, color: ink, flexGrow: grow ?? 1 }}
        title={[color.name, hex].filter(Boolean).join(' · ')}
      >
        {/* Faixa estreita (paleta com 5+ cores) cortava o nome em "Aurora ...": quebra em 2 linhas. */}
        {color.name && (
          <span className="line-clamp-2 break-words text-xs font-medium leading-tight">
            {color.name}
          </span>
        )}
        <span className="truncate font-mono text-2xs opacity-80">
          {copied === hex ? t('brandbook.copied') : hex}
        </span>
      </button>
    );
  }

  // spec
  const spec = colorSpec({ hex, cmyk: color.cmyk });
  if (!spec) return null;
  const rows: Array<[string, string]> = [
    ['HEX', spec.hex],
    ['RGB', spec.rgb],
    [spec.cmykFromData ? 'CMYK' : t('brandbook.colors.cmykApprox'), spec.cmyk],
  ];
  return (
    <figure className={cn('flex min-w-0 flex-col', className)}>
      <div
        className="flex aspect-[4/3] flex-col justify-between rounded-md p-5 ring-1 ring-inset ring-[var(--brand-text)]/10"
        style={{ backgroundColor: hex, color: ink }}
      >
        <span className="text-xs opacity-80">{roleLabel(color.role, tOr) || ' '}</span>
        <span className="text-xl font-medium leading-tight md:text-2xl">
          {color.name || spec.hex}
        </span>
      </div>
      <dl className="mt-4 flex flex-col">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-xs text-[var(--brand-text)]/60">{k}</dt>
            <dd>
              <button
                type="button"
                onClick={() => copy(v)}
                aria-label={t('brandbook.copyValue', { value: `${k} ${v}` })}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-sm font-mono text-xs tabular-nums text-[var(--brand-text)]/85 transition-colors duration-150 ease-out hover:text-[var(--brand-text)]',
                  focusRing
                )}
              >
                {v}
                {copied === v ? (
                  <Check size={12} aria-hidden className="text-[var(--brand-text)]" />
                ) : (
                  <Copy size={12} aria-hidden className="text-[var(--brand-text)]/60" />
                )}
              </button>
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
};
