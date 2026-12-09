/**
 * Aplicações — the brand set on real pieces, rendered live from this book's
 * own tokens (built-in layouts + the brand's Figma [Template] frames), large,
 * two-up. Owners can also reveal the experimental Design Library layouts.
 */
import React, { useMemo, useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { Masonry } from '@/components/ui/Masonry';
import { useSyncedTemplates } from '@/hooks/queries/useBrandGuidelines';
import type { MockTokens } from '@/components/brand/guidelines/preview/mockTokens';
import {
  InstagramFeedMock,
  LinkedInPostMock,
  StoriesMock,
  WebsiteHeroMock,
  EmailHeaderMock,
  PosterMock,
  BusinessCardMock,
  EditorialStoryMock,
  CardScatterMock,
  EditorialHeroMock,
  BrandPatternMock,
} from '@/components/brand/guidelines/preview/BrandMocks';
import {
  TemplateRenderer,
  type TemplateSchema,
} from '@/components/brand/guidelines/preview/TemplateRenderer';
import cardScatterSchema from '@/components/brand/guidelines/preview/schemas/card-scatter.json';
import editorialLayoutSchema from '@/components/brand/guidelines/preview/schemas/editorial-layout-01.json';
import designLibrarySchemas from '@/components/brand/guidelines/preview/schemas/design-library.json';
import { PreviewTile, type TileItem } from '@/components/brand/guidelines/preview/PreviewTile';
import { Chapter, ChapterBody, QUIET_BUTTON, type ChapterAction } from './Chapter';
import type { BrandEditorSection, VisibleChapter } from './chapters';

type MockComponent = TileItem['Component'];

const SyncedCardScatterMock: MockComponent = (props) => (
  <TemplateRenderer schema={cardScatterSchema as unknown as TemplateSchema} {...props} />
);
const RawEditorialMock: MockComponent = (props) => (
  <TemplateRenderer
    schema={editorialLayoutSchema as unknown as TemplateSchema}
    autoTokenize
    {...props}
  />
);

/** label = i18n key under brandbook.apps.* */
const BUILTIN: Array<{ id: string; labelKey: string; Component: MockComponent }> = [
  { id: 'hero', labelKey: 'editorialHero', Component: EditorialHeroMock },
  { id: 'website', labelKey: 'website', Component: WebsiteHeroMock },
  { id: 'instagram', labelKey: 'instagram', Component: InstagramFeedMock },
  { id: 'stories', labelKey: 'stories', Component: StoriesMock },
  { id: 'poster', labelKey: 'poster', Component: PosterMock },
  { id: 'card', labelKey: 'businessCard', Component: BusinessCardMock },
  { id: 'linkedin', labelKey: 'linkedin', Component: LinkedInPostMock },
  { id: 'email', labelKey: 'email', Component: EmailHeaderMock },
  { id: 'story', labelKey: 'editorialStory', Component: EditorialStoryMock },
  { id: 'scatter', labelKey: 'cardShowcase', Component: CardScatterMock },
  { id: 'pattern', labelKey: 'pattern', Component: BrandPatternMock },
];

export const ApplicationsChapter: React.FC<{
  guideline: BrandGuideline;
  tokens: MockTokens;
  chapter: VisibleChapter;
  editing: boolean;
  canEdit: boolean;
  onEdit: (section: BrandEditorSection) => void;
  actions?: ChapterAction[];
}> = ({ guideline, tokens, chapter, editing, canEdit, onEdit, actions }) => {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  // Figma-synced templates need the owner's session; visitors get the built-ins.
  const synced = useSyncedTemplates(canEdit ? guideline.id : undefined);
  const brandName = guideline.identity?.name || guideline.name || '';

  const items = useMemo<TileItem[]>(() => {
    const builtins: TileItem[] = BUILTIN.map((b) => ({
      id: b.id,
      label: t(`brandbook.apps.${b.labelKey}`),
      Component: b.Component,
    }));
    const syncedItems: TileItem[] = (synced.data ?? []).map((s, i) => ({
      id: `synced-${s.id || i}`,
      label: s.name.replace(/^\[Template\]\s*/, ''),
      Component: (props) => <TemplateRenderer schema={s} {...props} />,
    }));
    return [...syncedItems, ...builtins];
  }, [synced.data, t]);

  const experimental = useMemo<TileItem[]>(
    () => [
      {
        id: 'scatter-sync',
        label: t('brandbook.apps.cardScatterFigma'),
        Component: SyncedCardScatterMock,
      },
      { id: 'ed-layout', label: t('brandbook.apps.editorialLayout'), Component: RawEditorialMock },
      ...(designLibrarySchemas as unknown as TemplateSchema[]).map((s) => ({
        id: `lib-${s.id}`,
        label: s.name,
        Component: ((props) => (
          <TemplateRenderer schema={s} autoTokenize {...props} />
        )) as MockComponent,
      })),
    ],
    [t]
  );

  const list = showAll ? [...items, ...experimental] : items;

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.applications')}
      rule={t('brandbook.apps.rule')}
      editing={editing}
      onEdit={onEdit}
      actions={actions}
    >
      <ChapterBody bleed>
        <Masonry
          items={list}
          breakpoints={{ base: 1, sm: 1, lg: 2, xl: 2 }}
          gap={40}
          getKey={(item) => item.id}
          renderItem={(item) => <PreviewTile item={item} tokens={tokens} brandName={brandName} />}
        />
        {canEdit && (
          <div className="mt-12">
            <button
              type="button"
              className={QUIET_BUTTON}
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
            >
              {showAll
                ? t('brandbook.apps.showLess')
                : t('brandbook.apps.showAll', { count: experimental.length })}
            </button>
          </div>
        )}
      </ChapterBody>
    </Chapter>
  );
};
