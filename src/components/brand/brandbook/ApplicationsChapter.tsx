/**
 * Aplicações — the brand's REAL work, curated by the owner: mockups and pieces
 * saved as media with `role: 'application'`, in the order the owner set.
 * Nothing curated yet → four live-rendered sketches from this book's tokens,
 * plus (owner, editing) a prompt to add real work. Visitors and the owner read
 * the same book; curation controls only appear in edit mode.
 */
import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, X } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { Masonry } from '@/components/ui/Masonry';
import { Thumb } from '@/components/ui/Thumb';
import { FullScreenViewer } from '@/components/FullScreenViewer';
import { useUpdateGuideline } from '@/hooks/queries/useBrandGuidelines';
import type { MockTokens } from '@/components/brand/guidelines/preview/mockTokens';
import {
  WebsiteHeroMock,
  PosterMock,
  BusinessCardMock,
  EditorialHeroMock,
} from '@/components/brand/guidelines/preview/BrandMocks';
import { PreviewTile, type TileItem } from '@/components/brand/guidelines/preview/PreviewTile';
import { Chapter, ChapterBody, FOCUS_RING, QUIET_BUTTON, type ChapterAction } from './Chapter';
import { AddApplicationsSheet } from './AddApplicationsSheet';
import { brandApplications, type BrandEditorSection, type VisibleChapter } from './chapters';

type Media = NonNullable<BrandGuideline['media']>[number];

const ICON_BTN = cn(
  'flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[var(--brand-text)]/60 transition-colors duration-150 ease-out hover:bg-[var(--brand-text)]/[0.06] hover:text-[var(--brand-text)] disabled:cursor-default disabled:opacity-30',
  FOCUS_RING
);

const ratioOf = (m: Media) => {
  const r = m.analysis?.placement?.aspectRatio;
  return r && r > 0.2 && r < 5 ? r : 4 / 3;
};

export const ApplicationsChapter: React.FC<{
  guideline: BrandGuideline;
  tokens: MockTokens;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
  /** Extra owner actions (e.g. Mockup → saves into this chapter). */
  actions?: ChapterAction[];
}> = ({ guideline, tokens, chapter, editing, onEdit, actions }) => {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const updateGuideline = useUpdateGuideline();
  const brandName = guideline.identity?.name || guideline.name || '';
  const apps = brandApplications(guideline).filter((m) => !failed.has(m.id));
  const curated = apps.length > 0;

  const addAction: ChapterAction = {
    label: t('brandbook.apps.add'),
    onSelect: () => setAdding(true),
  };
  const ownerActions = [addAction, ...(actions ?? [])];

  /** Rewrites the media list: order of applications = order in the array. */
  const saveMedia = (media: Media[]) => {
    if (!guideline.id) return;
    updateGuideline.mutate({ id: guideline.id, data: { media } });
  };

  const move = (index: number, dir: -1 | 1) => {
    const a = apps[index];
    const b = apps[index + dir];
    if (!a || !b) return;
    const media = [...(guideline.media || [])];
    const ia = media.findIndex((m) => m.id === a.id);
    const ib = media.findIndex((m) => m.id === b.id);
    [media[ia], media[ib]] = [media[ib], media[ia]];
    saveMedia(media);
  };

  /** Takes it out of the chapter; the file stays in the brand's library (06). */
  const remove = (id: string) =>
    saveMedia(
      (guideline.media || []).map((m) => {
        if (m.id !== id) return m;
        const { role: _role, ...rest } = m;
        return rest;
      })
    );

  // Fallback sketches — the four that read best across brands.
  const sketches: TileItem[] = [
    { id: 'hero', label: t('brandbook.apps.editorialHero'), Component: EditorialHeroMock },
    { id: 'website', label: t('brandbook.apps.website'), Component: WebsiteHeroMock },
    { id: 'poster', label: t('brandbook.apps.poster'), Component: PosterMock },
    { id: 'card', label: t('brandbook.apps.businessCard'), Component: BusinessCardMock },
  ];

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.applications')}
      rule={curated ? t('brandbook.apps.rule') : t('brandbook.apps.ruleSketch')}
      editing={editing}
      onEdit={onEdit}
      actions={editing ? ownerActions : undefined}
    >
      {!curated && editing && (
        <ChapterBody className="mb-12">
          <p className="mb-5 max-w-[60ch] text-sm text-[var(--brand-text)]/70">
            {t('brandbook.apps.ownerPrompt')}
          </p>
          <div className="flex flex-wrap gap-2">
            {ownerActions.map((a) => (
              <button key={a.label} type="button" className={QUIET_BUTTON} onClick={a.onSelect}>
                <Plus size={12} aria-hidden />
                {a.label}
              </button>
            ))}
          </div>
        </ChapterBody>
      )}

      <ChapterBody>
        {curated ? (
          <Masonry
            items={apps}
            breakpoints={{ base: 1, sm: 1, lg: 2, xl: 2 }}
            gap={40}
            getKey={(m) => m.id}
            renderItem={(m, i) => (
              <figure className="m-0">
                <button
                  type="button"
                  onClick={() => setViewer(i)}
                  aria-label={t('brandbook.apps.open', { name: m.label || brandName })}
                  className={cn(
                    'block w-full cursor-zoom-in overflow-hidden rounded-md',
                    FOCUS_RING
                  )}
                >
                  <Thumb
                    src={m.url}
                    alt={m.label || ''}
                    aspectRatio={ratioOf(m)}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    onError={() => setFailed((prev) => new Set(prev).add(m.id))}
                  />
                </button>
                {(m.label || editing) && (
                  <figcaption className="mt-3 flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-sm text-[var(--brand-text)]/80">
                      {m.label}
                    </span>
                    {editing && (
                      <span className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          className={ICON_BTN}
                          disabled={i === 0}
                          title={t('brandbook.apps.moveEarlier')}
                          aria-label={t('brandbook.apps.moveEarlier')}
                          onClick={() => move(i, -1)}
                        >
                          <ArrowLeft size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className={ICON_BTN}
                          disabled={i === apps.length - 1}
                          title={t('brandbook.apps.moveLater')}
                          aria-label={t('brandbook.apps.moveLater')}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowRight size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          className={ICON_BTN}
                          title={t('brandbook.apps.remove')}
                          aria-label={t('brandbook.apps.remove')}
                          onClick={() => remove(m.id)}
                        >
                          <X size={14} aria-hidden />
                        </button>
                      </span>
                    )}
                  </figcaption>
                )}
              </figure>
            )}
          />
        ) : (
          <Masonry
            items={sketches}
            breakpoints={{ base: 1, sm: 1, lg: 2, xl: 2 }}
            gap={40}
            getKey={(item) => item.id}
            renderItem={(item) => <PreviewTile item={item} tokens={tokens} brandName={brandName} />}
          />
        )}
        {curated && editing && (
          <div className="mt-12">
            <button type="button" className={QUIET_BUTTON} onClick={() => setAdding(true)}>
              <Plus size={12} aria-hidden />
              {t('brandbook.apps.add')}
            </button>
          </div>
        )}
      </ChapterBody>

      {viewer !== null && apps[viewer] && (
        <FullScreenViewer
          imageUrl={apps[viewer].url}
          isLoading={false}
          onClose={() => setViewer(null)}
          onNavigatePrevious={viewer > 0 ? () => setViewer(viewer - 1) : undefined}
          onNavigateNext={viewer < apps.length - 1 ? () => setViewer(viewer + 1) : undefined}
          hasPrevious={viewer > 0}
          hasNext={viewer < apps.length - 1}
        />
      )}

      {adding && (
        <AddApplicationsSheet
          guideline={guideline}
          tokens={tokens}
          open={adding}
          onOpenChange={setAdding}
        />
      )}
    </Chapter>
  );
};
