/**
 * BrandbookTopBar — solid 56px bar: brand mark + name · current chapter, and
 * one door per gesture (Editar · Compartilhar · ⋯). Below lg the chapter is a
 * button that opens the index. Visitors get the mark and the ⋯ (download +
 * display) only.
 */
import React from 'react';
import {
  ArrowLeft,
  Braces,
  Check,
  Download,
  Eye,
  FileInput,
  Figma,
  Image as ImageIcon,
  List,
  Moon,
  MoreHorizontal,
  Palette,
  Pencil,
  Settings2,
  Share2,
  Sun,
  Trash2,
  Zap,
} from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { BrandAvatar } from '@/components/brand/BrandAvatar';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu';
import { FOCUS_RING, QUIET_BUTTON } from './Chapter';
import {
  EDITOR_SECTION_LABEL_KEYS,
  SETTINGS_SECTIONS,
  type BrandEditorSection,
  type VisibleChapter,
} from './chapters';
import type { ExportFormat } from './exporters';

export type PageTheme = 'brand' | 'light' | 'dark';

const ICON_BUTTON = cn(
  'inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--brand-text)]/70 transition-colors duration-150 ease-out hover:bg-[var(--brand-text)]/[0.06] hover:text-[var(--brand-text)]',
  FOCUS_RING
);

const EXPORTS: Array<{ id: ExportFormat; label: string }> = [
  { id: 'json', label: 'JSON' },
  { id: 'css', label: 'CSS' },
  { id: 'tailwind', label: 'Tailwind' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'design-md', label: 'DESIGN.md' },
];

interface TopBarProps {
  guideline: BrandGuideline;
  current: VisibleChapter | null;
  onOpenIndex: () => void;
  onBack?: () => void;
  canEdit: boolean;
  isOwner: boolean;
  editing: boolean;
  onToggleEdit: () => void;
  onShare: () => void;
  /**
   * Portal target for the edit-mode cluster (save status, gaps, collaborators):
   * that cluster lives inside the editor room, which wraps only edit pieces.
   */
  editorSlotRef?: (el: HTMLElement | null) => void;
  // ⋯ menu
  theme: PageTheme;
  onTheme: (t: PageTheme) => void;
  canSaveDefaultTheme: boolean;
  onSaveDefaultTheme: () => void;
  onExport: (f: ExportFormat) => void;
  onAiPopulate: () => void;
  onIngest: () => void;
  onMockup: () => void;
  onCopyId: () => void;
  idCopied: boolean;
  onOpenSection: (s: BrandEditorSection) => void;
  onDelete: () => void;
}

export const BrandbookTopBar: React.FC<TopBarProps> = (p) => {
  const { t } = useTranslation();
  const g = p.guideline;
  const name = g.identity?.name || g.name || '';

  return (
    <header
      className="sticky top-0 z-40 h-14 border-b border-[var(--brand-text)]/10"
      style={{ backgroundColor: 'var(--brand-bg)' }}
    >
      <div className="flex h-full items-center gap-2 px-3 md:gap-3 md:px-6">
        {p.onBack && (
          <button
            type="button"
            onClick={p.onBack}
            className={ICON_BUTTON}
            aria-label={t('common.back')}
            title={t('common.back')}
          >
            <ArrowLeft size={16} aria-hidden />
          </button>
        )}
        <BrandAvatar brand={g} size={28} rounded="sm" className="border-[var(--brand-text)]/10" />
        <span className="hidden min-w-0 truncate text-sm font-medium sm:inline lg:max-w-[28ch]">
          {name}
        </span>
        {p.current && (
          <>
            <span aria-hidden className="hidden text-sm text-[var(--brand-text)]/40 lg:inline">
              ·
            </span>
            <span className="hidden min-w-0 truncate text-sm text-[var(--brand-text)]/60 lg:inline">
              <span className="tabular-nums">{p.current.number}</span> {t(p.current.labelKey)}
            </span>
            {/* <lg: the current chapter IS the index trigger. */}
            <button
              type="button"
              onClick={p.onOpenIndex}
              className={cn(
                'inline-flex h-9 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-[var(--brand-text)]/80 transition-colors duration-150 ease-out hover:bg-[var(--brand-text)]/[0.06] lg:hidden',
                FOCUS_RING
              )}
              aria-label={t('brandbook.openIndex')}
            >
              <List size={15} aria-hidden className="shrink-0" />
              <span className="truncate">
                <span className="tabular-nums">{p.current.number}</span> {t(p.current.labelKey)}
              </span>
            </button>
          </>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1.5 md:gap-2">
          <span ref={p.editorSlotRef} className="contents" />
          {p.canEdit && (
            <button
              type="button"
              onClick={p.onToggleEdit}
              aria-pressed={p.editing}
              className={cn(QUIET_BUTTON, 'max-sm:w-9 max-sm:justify-center max-sm:px-0')}
            >
              {p.editing ? <Eye size={13} aria-hidden /> : <Pencil size={13} aria-hidden />}
              <span className="max-sm:sr-only">
                {p.editing ? t('brandbook.doneEditing') : t('brandbook.edit')}
              </span>
            </button>
          )}
          {p.isOwner && (
            <button
              type="button"
              onClick={p.onShare}
              className={cn(QUIET_BUTTON, 'hidden md:inline-flex')}
            >
              <Share2 size={13} aria-hidden />
              {t('publicBrand.share')}
            </button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={ICON_BUTTON}
                aria-label={p.canEdit ? t('common.moreOptions') : t('brandbook.downloadMenu')}
              >
                {p.canEdit ? (
                  <MoreHorizontal size={16} aria-hidden />
                ) : (
                  <Download size={16} aria-hidden />
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {p.canEdit && (
                <>
                  <DropdownMenuLabel className="text-2xs font-medium text-muted-foreground">
                    {t('publicBrand.menu.create')}
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onSelect={p.onAiPopulate}
                    className="cursor-pointer gap-2 text-xs"
                  >
                    <Zap size={13} aria-hidden /> {t('brandbook.menu.aiPopulate')}
                  </DropdownMenuItem>
                  {g.id && (
                    <DropdownMenuItem
                      onSelect={p.onIngest}
                      className="cursor-pointer gap-2 text-xs"
                    >
                      <FileInput size={13} aria-hidden /> {t('publicBrand.menu.ingest')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={p.onMockup} className="cursor-pointer gap-2 text-xs">
                    <ImageIcon size={13} aria-hidden /> {t('brandbook.menu.mockup')}
                  </DropdownMenuItem>
                  {p.isOwner && (
                    <DropdownMenuItem
                      onSelect={p.onShare}
                      className="cursor-pointer gap-2 text-xs md:hidden"
                    >
                      <Share2 size={13} aria-hidden /> {t('publicBrand.share')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                </>
              )}

              <DropdownMenuLabel className="text-2xs font-medium text-muted-foreground">
                {t('common.export')}
              </DropdownMenuLabel>
              {EXPORTS.map((e) => (
                <DropdownMenuItem
                  key={e.id}
                  onSelect={() => p.onExport(e.id)}
                  className="cursor-pointer gap-2 text-xs"
                >
                  {e.id === 'json' || e.id === 'tailwind' ? (
                    <Braces size={13} aria-hidden />
                  ) : (
                    <Download size={13} aria-hidden />
                  )}
                  {e.label}
                </DropdownMenuItem>
              ))}
              {p.canEdit && g.id && (
                <DropdownMenuItem
                  onSelect={(ev) => {
                    ev.preventDefault();
                    p.onCopyId();
                  }}
                  className="cursor-pointer gap-2 text-xs"
                >
                  {p.idCopied ? (
                    <Check size={13} aria-hidden className="text-success" />
                  ) : (
                    <Figma size={13} aria-hidden />
                  )}
                  {p.idCopied ? t('publicBrand.menu.copied') : t('publicBrand.menu.useInFigma')}
                </DropdownMenuItem>
              )}

              <DropdownMenuSeparator />
              <div className="flex items-center gap-1 px-2 py-1.5">
                <span className="mr-auto text-2xs font-medium text-muted-foreground">
                  {t('publicBrand.theme.label')}
                </span>
                {(
                  [
                    { k: 'brand', Icon: Palette, label: t('publicBrand.theme.brand') },
                    { k: 'light', Icon: Sun, label: t('publicBrand.theme.light') },
                    { k: 'dark', Icon: Moon, label: t('publicBrand.theme.dark') },
                  ] as const
                ).map(({ k, Icon, label }) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => p.onTheme(k)}
                    title={label}
                    aria-label={label}
                    aria-pressed={p.theme === k}
                    className={cn(
                      'flex h-8 w-8 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      p.theme === k
                        ? 'bg-accent text-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                  >
                    <Icon size={13} aria-hidden />
                  </button>
                ))}
              </div>
              {p.canSaveDefaultTheme && (
                <DropdownMenuItem
                  onSelect={p.onSaveDefaultTheme}
                  className="cursor-pointer gap-2 text-xs"
                >
                  <Check size={13} aria-hidden /> {t('publicBrand.theme.saveDefault')}
                </DropdownMenuItem>
              )}

              {p.canEdit && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className="cursor-pointer gap-2 text-xs">
                      <Settings2 size={13} aria-hidden /> {t('brandbook.menu.moreSettings')}
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-56">
                      {SETTINGS_SECTIONS.map((s) => (
                        <DropdownMenuItem
                          key={s}
                          onSelect={() => p.onOpenSection(s)}
                          className="cursor-pointer text-xs"
                        >
                          {t(EDITOR_SECTION_LABEL_KEYS[s])}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                </>
              )}
              {p.isOwner && g.id && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={p.onDelete}
                    className="cursor-pointer gap-2 text-xs text-destructive focus:text-destructive"
                  >
                    <Trash2 size={13} aria-hidden /> {t('brandEditor.deleteGuideline')}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
