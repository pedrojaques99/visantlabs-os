/**
 * "+ Adicionar" for chapter 07 — the owner curates the brand's real work.
 * Three sources, one tap each (same pattern as ChangeLogoDialog): upload a
 * file, promote an image already in the library, or rasterize one of the
 * brand's Figma [Template] frames. Everything lands as a media item with
 * `role: 'application'`, so it shows in 07 and leaves the imagery library.
 */
import React, { useRef, useState } from 'react';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { MediaTile } from '@/components/ui/MediaTile';
import { Dropzone } from '@/components/ui/Dropzone';
import { brandGuidelineApi } from '@/services/brandGuidelineApi';
import {
  BRAND_GUIDELINE_KEYS,
  useSyncedTemplates,
  useUpdateGuideline,
} from '@/hooks/queries/useBrandGuidelines';
import { useTranslation } from '@/hooks/useTranslation';
import type { BrandGuideline } from '@/lib/figma-types';
import type { MockTokens } from '@/components/brand/guidelines/preview/mockTokens';
import {
  TemplateRenderer,
  type TemplateSchema,
} from '@/components/brand/guidelines/preview/TemplateRenderer';
import { rasterizeMockElement } from '@/components/brand/guidelines/preview/exportMock';

const fileToDataUrl = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(f);
  });

const TemplatePick: React.FC<{
  schema: TemplateSchema;
  tokens: MockTokens;
  label: string;
  disabled: boolean;
  onPick: (el: HTMLElement | null, label: string) => void;
}> = ({ schema, tokens, label, disabled, onPick }) => {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPick(ref.current, label)}
      title={label}
      className="block text-left opacity-90 transition-opacity hover:opacity-100"
    >
      <TemplateRenderer schema={schema} tokens={tokens} exportRef={ref} />
      <span className="mt-1.5 block truncate text-xs text-muted-foreground">{label}</span>
    </button>
  );
};

export const AddApplicationsSheet: React.FC<{
  guideline: BrandGuideline;
  tokens: MockTokens;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ guideline, tokens, open, onOpenChange }) => {
  const { t } = useTranslation();
  const id = guideline.id ?? '';
  // Live cache (observer only): a stale prop would PUT back an old media list.
  const { data: cached } = useQuery({
    queryKey: BRAND_GUIDELINE_KEYS.detail(id),
    queryFn: () => brandGuidelineApi.getById(id),
    enabled: false,
  });
  const live = cached ?? guideline;
  const library = (live.media ?? []).filter(
    (m) => m.type === 'image' && m.url && m.role !== 'application'
  );
  const templates = useSyncedTemplates(open ? id : undefined);
  const updateGuideline = useUpdateGuideline();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    if (busy || !id) return;
    setBusy(true);
    try {
      await fn();
      toast.success(t('brandbook.apps.added'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('brandbook.apps.addFailed'));
    } finally {
      setBusy(false);
    }
  };

  // POST /media already persisted; mirror it into the detail cache (no 2nd write).
  const syncFrom = (allMedia: BrandGuideline['media']) =>
    qc.setQueryData<BrandGuideline>(BRAND_GUIDELINE_KEYS.detail(id), (g) =>
      g ? { ...g, media: allMedia } : g
    );

  const onFiles = (files: File[]) =>
    run(async () => {
      let last: BrandGuideline['media'] | undefined;
      for (const f of files) {
        const res = await brandGuidelineApi.uploadMedia(
          id,
          await fileToDataUrl(f),
          f.name,
          f.type,
          'application'
        );
        last = res.allMedia;
      }
      if (last) syncFrom(last);
    });

  const onPickLibrary = (mediaId: string) =>
    run(async () => {
      const media = (live.media ?? []).map((m) =>
        m.id === mediaId ? { ...m, role: 'application' as const } : m
      );
      await updateGuideline.mutateAsync({ id, data: { media } });
    });

  const onPickTemplate = (el: HTMLElement | null, label: string) =>
    run(async () => {
      if (!el) throw new Error(t('brandbook.apps.addFailed'));
      const png = await rasterizeMockElement(el);
      const res = await brandGuidelineApi.uploadMedia(id, png, label, 'image/png', 'application');
      syncFrom(res.allMedia);
    });

  const labelCls = 'text-xs font-medium text-muted-foreground mb-2';
  const synced = templates.data ?? [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t('brandbook.apps.addTitle')}</SheetTitle>
        </SheetHeader>

        <div
          className={cn(
            'mx-auto w-full max-w-3xl space-y-6 px-1 py-4',
            busy && 'pointer-events-none opacity-60'
          )}
        >
          <Dropzone
            accept="image/*"
            multiple
            onFiles={onFiles}
            label={t('brandbook.apps.upload')}
            className="h-24 text-xs"
          />

          {library.length > 0 && (
            <div>
              <p className={labelCls}>{t('brandbook.apps.fromLibrary')}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {library.map((m) => (
                  <MediaTile
                    key={m.id}
                    src={m.url}
                    alt={m.label || ''}
                    aspectRatio={1}
                    layout="overlay"
                    title={m.label || undefined}
                    loading="lazy"
                    onClick={() => onPickLibrary(m.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {synced.length > 0 && (
            <div>
              <p className={labelCls}>{t('brandbook.apps.fromFigma')}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {synced.map((s, i) => (
                  <TemplatePick
                    key={s.id || i}
                    schema={s}
                    tokens={tokens}
                    label={s.name.replace(/^\[Template\]\s*/, '')}
                    disabled={busy}
                    onPick={onPickTemplate}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
