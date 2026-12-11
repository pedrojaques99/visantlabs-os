/**
 * Imagem e arquivos — the imagery rule in the brand's words, its graphic
 * system, the photo library large and unframed, and the download list
 * (documents + every logo file).
 */
import React, { useState } from 'react';
import { Download } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import { Masonry } from '@/components/ui/Masonry';
import { Thumb } from '@/components/ui/Thumb';
import { FullScreenViewer } from '@/components/FullScreenViewer';
import {
  extFromUrl,
  safeFileName,
  triggerAssetDownload,
} from '@/components/brand/brand-shared-config';
import { Chapter, ChapterBody, FOCUS_RING, SubBlock } from './Chapter';
import { sectionHasData, type BrandEditorSection, type VisibleChapter } from './chapters';

type Media = NonNullable<BrandGuideline['media']>[number];

const fileName = (label: string | undefined, url: string, fallback: string) =>
  `${safeFileName(label, fallback)}.${extFromUrl(url)}`;

export const ImageryChapter: React.FC<{
  guideline: BrandGuideline;
  chapter: VisibleChapter;
  editing: boolean;
  onEdit: (section: BrandEditorSection) => void;
}> = ({ guideline, chapter, editing, onEdit }) => {
  const { t } = useTranslation();
  const [viewer, setViewer] = useState<number | null>(null);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const images = (guideline.media || []).filter(
    (m) => m.type === 'image' && m.url && m.role !== 'application' && !failed.has(m.id)
  );
  const docs = (guideline.media || []).filter((m) => m.type === 'pdf' && m.url);
  const logos = (guideline.logos || []).filter((l) => l.url);
  const files: Array<{ id: string; name: string; kind: string; url: string }> = [
    ...docs.map((d) => ({
      id: d.id,
      name: d.label || t('brandbook.imagery.document'),
      kind: 'PDF',
      url: d.url,
    })),
    ...logos.map((l) => ({
      id: l.id,
      name: l.label || t('brandView.logo'),
      kind: `${t('brandView.logo')} · ${extFromUrl(l.url).toUpperCase()}`,
      url: l.url,
    })),
  ];
  const gs = guideline.strategy?.graphicSystem;
  const gsLists = (
    [
      ['patterns', gs?.patterns],
      ['grafisms', gs?.grafisms],
      ['imageRules', gs?.imageRules],
    ] as const
  ).filter(([, v]) => !!v?.length);

  const ratioOf = (m: Media) => {
    const r = m.analysis?.placement?.aspectRatio;
    return r && r > 0.2 && r < 5 ? r : 4 / 3;
  };

  return (
    <Chapter
      chapter={chapter}
      title={t('brandbook.chapter.imagery')}
      rule={guideline.guidelines?.imagery || t('brandbook.imagery.rule')}
      editing={editing}
      onEdit={onEdit}
    >
      <ChapterBody>
        <SubBlock
          title={t('brandEditor.graphicSystem')}
          section="graphicSystem"
          hasData={sectionHasData('graphicSystem', guideline)}
          editing={editing}
          onEdit={onEdit}
          className="mb-20"
        >
          {gs?.editorialGrid && (
            <p className="mb-10 max-w-[68ch] text-lg leading-relaxed text-[var(--brand-text)]/80">
              {gs.editorialGrid}
            </p>
          )}
          <dl className="grid gap-x-10 gap-y-10 md:grid-cols-3">
            {gsLists.map(([k, list]) => (
              <div key={k}>
                <dt className="mb-3 text-sm text-[var(--brand-text)]/60">
                  {t(`brandbook.imagery.gs.${k}`)}
                </dt>
                <dd>
                  <ul className="grid gap-2 leading-relaxed text-[var(--brand-text)]/85">
                    {list?.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </SubBlock>
      </ChapterBody>

      {images.length > 0 ? (
        <ChapterBody>
          <Masonry
            items={images}
            breakpoints={{ base: 1, sm: 2, lg: 2, xl: 3 }}
            gap={24}
            getKey={(m) => m.id}
            renderItem={(m, i) => (
              <button
                type="button"
                onClick={() => setViewer(i)}
                aria-label={m.label || t('brandView.media')}
                className={cn('block w-full cursor-zoom-in overflow-hidden rounded-md', FOCUS_RING)}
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
            )}
          />
        </ChapterBody>
      ) : (
        editing && (
          <ChapterBody>
            <SubBlock section="media" hasData={false} editing={editing} onEdit={onEdit} />
          </ChapterBody>
        )
      )}

      <ChapterBody className="mt-20 md:mt-24">
        <SubBlock
          title={t('brandbook.imagery.files')}
          hasData={files.length > 0}
          editing={false}
          onEdit={onEdit}
        >
          <ul className="-mx-2 grid max-w-[calc(68ch+1rem)] gap-1">
            {files.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => triggerAssetDownload(f.url, fileName(f.name, f.url, 'file'))}
                  className={cn(
                    'group flex w-full cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-3 text-left transition-colors duration-150 ease-out hover:bg-[var(--brand-text)]/[0.05]',
                    FOCUS_RING
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate">{f.name}</span>
                    <span className="block text-sm text-[var(--brand-text)]/60">{f.kind}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-sm text-[var(--brand-text)]/70">
                    <Download size={14} aria-hidden />
                    {t('brandView.download')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </SubBlock>
      </ChapterBody>

      {viewer !== null && images[viewer] && (
        <FullScreenViewer
          imageUrl={images[viewer].url}
          isLoading={false}
          onClose={() => setViewer(null)}
          onNavigatePrevious={viewer > 0 ? () => setViewer(viewer - 1) : undefined}
          onNavigateNext={viewer < images.length - 1 ? () => setViewer(viewer + 1) : undefined}
          hasPrevious={viewer > 0}
          hasNext={viewer < images.length - 1}
        />
      )}
    </Chapter>
  );
};
