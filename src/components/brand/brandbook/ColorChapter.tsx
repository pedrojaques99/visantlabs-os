/**
 * Cor — big swatches with name, role and HEX/RGB/CMYK (each copyable), the
 * usage proportion when the analyzer measured it, and the contrast pairs the
 * palette actually supports (computed, WCAG).
 */
import React, { useMemo } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline, BrandGuidelineColor } from '@/lib/figma-types';
import { Chapter, ChapterBody, SubBlock } from './Chapter';
import { Swatch } from './Swatch';
import { bestContrastPairs, normalizeHex, type ContrastGrade } from './colorSpec';
import type { BrandEditorSection, VisibleChapter } from './chapters';

const ROLE_ORDER = ['primary', 'secondary', 'accent', 'background', 'text'];

/** Primary first, then by role, then by measured usage. Exact duplicates collapse. */
export function sortColors(colors: BrandGuidelineColor[]): BrandGuidelineColor[] {
  const seen = new Set<string>();
  const unique = colors.filter((c) => {
    const key = `${normalizeHex(c.hex)}|${(c.name || '').toLowerCase()}`;
    if (!normalizeHex(c.hex) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const rank = (c: BrandGuidelineColor) => {
    const r = ROLE_ORDER.indexOf((c.role || '').toLowerCase());
    return r === -1 ? ROLE_ORDER.length : r;
  };
  return unique
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) => rank(a.c) - rank(b.c) || (a.c.usageRank ?? 99) - (b.c.usageRank ?? 99) || a.i - b.i
    )
    .map(({ c }) => c);
}

const GRADE_KEY: Record<ContrastGrade, string> = {
  AAA: 'brandbook.colors.gradeAAA',
  AA: 'brandbook.colors.gradeAA',
  AA18: 'brandbook.colors.gradeLarge',
  fail: 'brandbook.colors.gradeFail',
};

export const ColorChapter: React.FC<{
  guideline: BrandGuideline;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
}> = ({ guideline, chapter, editing, onEdit }) => {
  const { t } = useTranslation();
  const colors = useMemo(() => sortColors(guideline.colors || []), [guideline.colors]);
  const withUsage = colors.filter((c) => (c.usage ?? 0) > 0);
  const usageTotal = withUsage.reduce((s, c) => s + (c.usage ?? 0), 0);
  const pairs = useMemo(
    () =>
      bestContrastPairs(colors, {
        black: t('brandbook.colors.black'),
        white: t('brandbook.colors.white'),
      }),
    [colors, t]
  );

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.colors')}
      rule={t(usageTotal > 0 ? 'brandbook.colors.rule' : 'brandbook.colors.ruleNoUsage')}
      editing={editing}
      onEdit={onEdit}
    >
      <ChapterBody bleed>
        <div className="grid grid-cols-1 gap-x-6 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
          {colors.map((c, i) => (
            <Swatch key={`${c.hex}-${i}`} color={c} variant="spec" />
          ))}
        </div>
      </ChapterBody>

      <ChapterBody className="mt-20 md:mt-24">
        <SubBlock
          title={t('brandbook.colors.usage')}
          hasData={usageTotal > 0}
          editing={false}
          onEdit={onEdit}
        >
          <div
            className="flex h-10 overflow-hidden rounded-md outline outline-1 -outline-offset-1 outline-[var(--brand-text)]/10"
            aria-hidden
          >
            {withUsage.map((c, i) => (
              <span
                key={`${c.hex}-${i}`}
                style={{ flexGrow: c.usage, flexBasis: 0, backgroundColor: c.hex }}
              />
            ))}
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-2">
            {withUsage.map((c, i) => (
              <li key={`${c.hex}-${i}`} className="flex items-center gap-2 text-sm">
                <Swatch color={c} variant="dot" size={10} />
                <span>{c.name || c.hex}</span>
                <span className="tabular-nums text-[var(--brand-text)]/60">
                  {Math.round(((c.usage ?? 0) / usageTotal) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </SubBlock>

        <SubBlock
          title={t('brandbook.colors.contrast')}
          hasData={pairs.length > 0}
          editing={false}
          onEdit={onEdit}
        >
          <ul className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {pairs.map((p) => (
              <li key={p.bg.hex}>
                <div
                  className="flex aspect-[5/2] items-end rounded-md px-5 py-4 ring-1 ring-inset ring-[var(--brand-text)]/10"
                  style={{ backgroundColor: p.bg.hex, color: p.fg.hex }}
                >
                  <span
                    className="text-4xl leading-none"
                    style={{ fontFamily: 'var(--bb-heading)' }}
                  >
                    Aa
                  </span>
                  <span className="ml-3 pb-1 text-sm" style={{ fontFamily: 'var(--bb-body)' }}>
                    {t('brandbook.colors.sample')}
                  </span>
                </div>
                <p className="mt-3 text-sm">
                  {t('brandbook.colors.pair', {
                    fg: p.fg.name || p.fg.hex,
                    bg: p.bg.name || p.bg.hex,
                  })}
                </p>
                <p className="mt-0.5 text-sm text-[var(--brand-text)]/60">
                  <span className="tabular-nums">{p.ratio.toFixed(1)}:1</span> ·{' '}
                  {t(GRADE_KEY[p.grade])}
                </p>
              </li>
            ))}
          </ul>
        </SubBlock>
      </ChapterBody>
    </Chapter>
  );
};
