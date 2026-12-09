/**
 * Chapter — one "spread" of the brandbook: number + title in the brand's
 * heading face, a short rule of use, then the content. Chapters are separated
 * by a single hairline; nothing inside gets a box.
 *
 * The continuity thread of the whole book is the accent tick before every
 * chapter number (cover → back cover).
 */
import React from 'react';
import { Pencil, Plus } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';
import {
  chapterDomId,
  EDITOR_SECTION_LABEL_KEYS,
  type BrandEditorSection,
  type VisibleChapter,
} from './chapters';

export const HEADING_FONT: React.CSSProperties = { fontFamily: 'var(--bb-heading)' };
export const BODY_FONT: React.CSSProperties = { fontFamily: 'var(--bb-body)' };

export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--brand-bg)]';

/** Quiet outline control in the brand's own ink (edit buttons, chapter actions). */
export const QUIET_BUTTON = cn(
  'inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--brand-text)]/20 px-3 text-xs font-medium text-[var(--brand-text)] transition-colors duration-150 ease-out hover:bg-[var(--brand-text)]/[0.06] disabled:cursor-default disabled:opacity-50',
  FOCUS_RING
);

export interface ChapterAction {
  label: string;
  onSelect: () => void;
}

export const ChapterNumber: React.FC<{ number: string; className?: string }> = ({
  number,
  className,
}) => (
  <span className={cn('flex items-center gap-3', className)}>
    <span aria-hidden className="h-px w-6 bg-[var(--accent)]" />
    <span className="text-sm tabular-nums text-[var(--brand-text)]/60">{number}</span>
  </span>
);

/** "Editar" — one section opens straight; several open a short menu. */
export const ChapterEditControl: React.FC<{
  sections: BrandEditorSection[];
  actions?: ChapterAction[];
  onEdit: (section: BrandEditorSection) => void;
  label?: string;
}> = ({ sections, actions = [], onEdit, label }) => {
  const { t } = useTranslation();
  const text = label ?? t('brandbook.edit');
  const total = sections.length + actions.length;
  if (total === 0) return null;
  if (total === 1) {
    const only = sections[0];
    return (
      <button
        type="button"
        className={QUIET_BUTTON}
        onClick={() => (only ? onEdit(only) : actions[0].onSelect())}
      >
        <Pencil size={12} aria-hidden />
        {only ? text : actions[0].label}
      </button>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={QUIET_BUTTON}>
          <Pencil size={12} aria-hidden />
          {text}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[200px]">
        {sections.map((s) => (
          <DropdownMenuItem key={s} onSelect={() => onEdit(s)} className="cursor-pointer text-xs">
            {t(EDITOR_SECTION_LABEL_KEYS[s])}
          </DropdownMenuItem>
        ))}
        {actions.map((a) => (
          <DropdownMenuItem key={a.label} onSelect={a.onSelect} className="cursor-pointer text-xs">
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export const AddSlot: React.FC<{ section: BrandEditorSection; onAdd: () => void }> = ({
  section,
  onAdd,
}) => {
  const { t, tOr } = useTranslation();
  return (
    <button type="button" className={QUIET_BUTTON} onClick={onAdd}>
      <Plus size={12} aria-hidden />
      {tOr(
        `brandView.emptySection.add.${section}`,
        `${t('brandbook.add')} ${t(EDITOR_SECTION_LABEL_KEYS[section]).toLowerCase()}`
      )}
    </button>
  );
};

interface ChapterProps {
  chapter: VisibleChapter;
  title: string;
  /** One or two lines: how to use what follows. */
  rule?: React.ReactNode;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
  actions?: ChapterAction[];
  children?: React.ReactNode;
  className?: string;
}

export const Chapter: React.FC<ChapterProps> = ({
  chapter,
  title,
  rule,
  editing,
  onEdit,
  actions,
  children,
  className,
}) => {
  const { t } = useTranslation();
  const headingId = `${chapterDomId(chapter.id)}-title`;
  return (
    <section
      id={chapterDomId(chapter.id)}
      data-chapter={chapter.id}
      aria-labelledby={headingId}
      className={cn(
        'scroll-mt-14 border-t border-[var(--brand-text)]/10 py-20 md:py-28',
        className
      )}
    >
      <header className="mb-12 grid grid-cols-12 gap-x-6 gap-y-4 md:mb-16">
        <ChapterNumber
          number={chapter.number}
          className="col-span-12 self-start md:col-span-2 md:pt-5"
        />
        <div className="col-span-12 md:col-span-10">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <h2
              id={headingId}
              className="min-w-0 text-4xl leading-[1.02] tracking-tight md:text-6xl"
              style={HEADING_FONT}
            >
              {title}
            </h2>
            {editing && !chapter.empty && (
              <ChapterEditControl sections={chapter.sections} actions={actions} onEdit={onEdit} />
            )}
          </div>
          {rule && !chapter.empty && (
            <p className="mt-5 max-w-[68ch] text-base leading-relaxed text-[var(--brand-text)]/70 md:text-lg">
              {rule}
            </p>
          )}
        </div>
      </header>
      {chapter.empty ? (
        <ChapterBody>
          <p className="mb-5 text-sm text-[var(--brand-text)]/60">
            {t('brandView.emptySection.body')}
          </p>
          <div className="flex flex-wrap gap-2">
            {chapter.sections.map((s) => (
              <AddSlot key={s} section={s} onAdd={() => onEdit(s)} />
            ))}
            {actions?.map((a) => (
              <button key={a.label} type="button" className={QUIET_BUTTON} onClick={a.onSelect}>
                <Plus size={12} aria-hidden />
                {a.label}
              </button>
            ))}
          </div>
        </ChapterBody>
      ) : (
        children
      )}
    </section>
  );
};

/** Content column aligned with the chapter title; `bleed` spans the full grid. */
export const ChapterBody: React.FC<{
  bleed?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ bleed, className, children }) => (
  <div className="grid grid-cols-12 gap-x-6">
    <div className={cn('col-span-12', !bleed && 'md:col-span-10 md:col-start-3', className)}>
      {children}
    </div>
  </div>
);

/**
 * A titled block inside a chapter (Manifesto, Pilares, Faça / Não faça…). In
 * edit mode an empty block shows its "+ Adicionar"; a filled one renders as-is
 * (the chapter's Editar reaches it).
 */
export const SubBlock: React.FC<{
  title?: string;
  section?: BrandEditorSection;
  hasData: boolean;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
  className?: string;
  children?: React.ReactNode;
}> = ({ title, section, hasData, editing, onEdit, className, children }) => {
  if (!hasData && !(editing && section)) return null;
  return (
    <div className={cn('mt-16 first:mt-0 md:mt-20', className)}>
      {title && <h3 className="mb-6 text-sm text-[var(--brand-text)]/60">{title}</h3>}
      {hasData ? children : section && <AddSlot section={section} onAdd={() => onEdit(section)} />}
    </div>
  );
};
