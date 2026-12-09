/**
 * Tipografia — a live specimen per family, then the scale: the sizes the brand
 * declares when it has them, otherwise a suggested scale set in its own faces
 * (labelled as a suggestion, never passed off as the brand's).
 */
import React from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline, BrandGuidelineTypography } from '@/lib/figma-types';
import { fontFamilyOf, fontStack } from '@/components/brand/brand-shared-config';
import { Chapter, ChapterBody, SubBlock } from './Chapter';
import { TypeSpecimen, fontRoleLabel, weightOfStyle } from './TypeSpecimen';
import type { BrandEditorSection, VisibleChapter } from './chapters';

const SUGGESTED: Array<{ key: string; size: number; heading: boolean }> = [
  { key: 'display', size: 64, heading: true },
  { key: 'h1', size: 40, heading: true },
  { key: 'h2', size: 28, heading: true },
  { key: 'lead', size: 20, heading: false },
  { key: 'body', size: 16, heading: false },
  { key: 'caption', size: 13, heading: false },
];

const isHeadingRole = (role?: string) => /head|title|display|t[ií]tulo/i.test(role || '');

export const TypeChapter: React.FC<{
  guideline: BrandGuideline;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
}> = ({ guideline, chapter, editing, onEdit }) => {
  const { t, tOr } = useTranslation();
  const fonts = (guideline.typography || []).filter((f) => fontFamilyOf(f));
  const headingFont = fonts.find((f) => isHeadingRole(f.role)) || fonts[0];
  const bodyFont = fonts.find((f) => !isHeadingRole(f.role)) || fonts[fonts.length - 1];
  const declared = fonts.filter((f) => f.size);
  const sample = t('brandbook.type.sample');

  const rows: Array<{
    label: string;
    size: number;
    font?: BrandGuidelineTypography;
    lineHeight?: number;
  }> = declared.length
    ? [...declared]
        .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
        .map((f) => ({
          label: fontRoleLabel(f.role, tOr),
          size: f.size as number,
          font: f,
          lineHeight: f.lineHeight,
        }))
    : SUGGESTED.map((s) => ({
        label: t(`brandbook.type.scale.${s.key}`),
        size: s.size,
        font: s.heading ? headingFont : bodyFont,
      }));

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.typography')}
      rule={t('brandbook.type.rule')}
      editing={editing}
      onEdit={onEdit}
    >
      <ChapterBody>
        <div className="flex flex-col gap-20 md:gap-28">
          {fonts.map((f, i) => (
            <TypeSpecimen key={`${fontFamilyOf(f)}-${i}`} font={f} />
          ))}
        </div>
      </ChapterBody>

      <ChapterBody className="mt-20 md:mt-28">
        <SubBlock
          title={
            declared.length ? t('brandbook.type.scaleBrand') : t('brandbook.type.scaleSuggested')
          }
          hasData={fonts.length > 0}
          editing={false}
          onEdit={onEdit}
        >
          <ul className="flex flex-col">
            {rows.map((r, i) => (
              <li
                key={`${r.label}-${i}`}
                className="grid grid-cols-[7rem_1fr] items-baseline gap-x-6 py-4 md:grid-cols-[10rem_1fr]"
              >
                <span className="text-xs leading-snug text-[var(--brand-text)]/60">
                  {r.label}
                  <span className="block tabular-nums">
                    {r.size}px
                    {r.lineHeight ? ` / ${r.lineHeight}` : ''}
                  </span>
                </span>
                <span
                  className="block min-w-0 text-balance"
                  style={{
                    fontFamily: fontStack(fontFamilyOf(r.font)),
                    fontWeight: weightOfStyle(r.font?.style),
                    fontSize: `clamp(${Math.min(r.size, 14)}px, ${(r.size / 14).toFixed(2)}vw, ${r.size}px)`,
                    lineHeight: r.lineHeight ?? 1.15,
                  }}
                >
                  {sample}
                </span>
              </li>
            ))}
          </ul>
        </SubBlock>
      </ChapterBody>
    </Chapter>
  );
};
