/**
 * VoiceSummary — the compact sibling of `VoiceChapter`: how the brand speaks,
 * at a glance (cockpit brandbook). Straight from the guideline data — tone line,
 * voice values, do / don't, one real line of copy. No LLM, no paraphrase: what
 * the brand wrote is what shows.
 */
import React from 'react';
import { Check, X } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { fontStack } from '@/components/brand/brand-shared-config';

const MAX_VALUES = 4;
const MAX_RULES = 3;

/** True when there is anything about the voice worth drawing. */
export function hasVoiceData(g?: BrandGuideline | null): boolean {
  if (!g) return false;
  const gl = g.guidelines || {};
  const st = g.strategy || {};
  return !!(
    gl.voice ||
    gl.dos?.length ||
    gl.donts?.length ||
    st.voiceValues?.length ||
    st.copyExamples?.some((c) => c.text)
  );
}

export const VoiceSummary: React.FC<{
  guideline: BrandGuideline;
  /** Brand display family: the tone line and the copy are set in it. */
  headingFamily?: string;
  className?: string;
}> = ({ guideline, headingFamily, className }) => {
  const { t } = useTranslation();
  const gl = guideline.guidelines || {};
  const st = guideline.strategy || {};
  const values = (st.voiceValues || []).filter((v) => v.title).slice(0, MAX_VALUES);
  const dos = (gl.dos || []).slice(0, MAX_RULES);
  const donts = (gl.donts || []).slice(0, MAX_RULES);
  // One real line: shipped copy first, else the example a voice value carries.
  const example =
    (st.copyExamples || []).find((c) => c.text)?.text ||
    (st.voiceValues || []).find((v) => v.example)?.example;
  const display = headingFamily ? { fontFamily: fontStack(headingFamily) } : undefined;

  return (
    <div className={cn('flex flex-col gap-6', className)}>
      {gl.voice && (
        <blockquote
          className="max-w-[48ch] text-xl leading-snug tracking-tight text-foreground"
          style={display}
        >
          {gl.voice}
        </blockquote>
      )}

      {values.length > 0 && (
        <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {values.map((v, i) => (
            <li key={`${v.title}-${i}`} className="min-w-0">
              <p className="text-sm font-medium text-foreground">{v.title}</p>
              {v.description && (
                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                  {v.description}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {(dos.length > 0 || donts.length > 0) && (
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {dos.length > 0 && (
            <div className="min-w-0">
              <p className="mb-2 text-xs text-muted-foreground">{t('brandView.do')}</p>
              <ul className="grid gap-1.5">
                {dos.map((d, i) => (
                  <li key={i} className="grid grid-cols-[1.25rem_1fr] text-sm leading-snug">
                    <Check size={14} aria-hidden className="mt-0.5 text-success" />
                    <span className="text-foreground/85">{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {donts.length > 0 && (
            <div className="min-w-0">
              <p className="mb-2 text-xs text-muted-foreground">{t('brandView.dont')}</p>
              <ul className="grid gap-1.5">
                {donts.map((d, i) => (
                  <li key={i} className="grid grid-cols-[1.25rem_1fr] text-sm leading-snug">
                    <X size={14} aria-hidden className="mt-0.5 text-destructive" />
                    <span className="text-foreground/85">{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {example && (
        <figure className="border-l border-border pl-4">
          <figcaption className="mb-1 text-xs text-muted-foreground">
            {t('brandView.copyExamples')}
          </figcaption>
          <p className="text-base leading-relaxed text-foreground" style={display}>
            “{example}”
          </p>
        </figure>
      )}
    </div>
  );
};
