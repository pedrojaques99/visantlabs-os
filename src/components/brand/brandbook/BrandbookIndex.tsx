/**
 * BrandbookIndex — the book's only navigation: numbered chapters, the current
 * one marked by the accent tick (the same thread as the chapter numbers).
 * Fixed on the left from lg; inside a Sheet below it.
 *
 * No search: the index never has more than seven entries and a manual's
 * colors/logos are a handful each, so a filter only added a field to read.
 */
import React, { useEffect, useState } from 'react';
import { Plus } from '@/lib/ui/icons';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/hooks/useTranslation';
import { FOCUS_RING } from './Chapter';
import { chapterDomId, type ChapterId, type VisibleChapter } from './chapters';

export const BrandbookIndex: React.FC<{
  chapters: VisibleChapter[];
  active: ChapterId | null;
  onSelect: (id: ChapterId) => void;
  className?: string;
}> = ({ chapters, active, onSelect, className }) => {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('brandbook.index')} className={className}>
      <p className="mb-5 px-2 text-xs text-[var(--brand-text)]/60">{t('brandbook.index')}</p>
      <ol className="flex flex-col gap-0.5">
        {chapters.map((c) => {
          const current = c.id === active;
          return (
            <li key={c.id}>
              <a
                href={`#${chapterDomId(c.id)}`}
                onClick={(e) => {
                  e.preventDefault();
                  onSelect(c.id);
                }}
                aria-current={current ? 'location' : undefined}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm transition-colors duration-150 ease-out',
                  current
                    ? 'text-[var(--brand-text)]'
                    : 'text-[var(--brand-text)]/60 hover:text-[var(--brand-text)]',
                  FOCUS_RING
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'h-px w-3 shrink-0 transition-colors duration-150 ease-out',
                    current ? 'bg-[var(--accent)]' : 'bg-transparent'
                  )}
                />
                <span className="w-5 shrink-0 text-xs tabular-nums">{c.number}</span>
                <span className={cn('min-w-0 truncate', current && 'font-medium')}>
                  {t(c.labelKey)}
                </span>
                {c.empty && (
                  <Plus
                    size={12}
                    aria-label={t('brandbook.emptyChapter')}
                    className="ml-auto shrink-0 text-[var(--brand-text)]/60"
                  />
                )}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

/**
 * Scroll-spy: the topmost chapter crossing a band just under the top bar.
 * Implicit root (viewport) so it works both when the window scrolls (public
 * page) and when the `?id=` overlay scrolls inside itself.
 */
export function useChapterSpy(ids: ChapterId[], enabled: boolean): ChapterId | null {
  const [active, setActive] = useState<ChapterId | null>(ids[0] ?? null);
  const key = ids.join('|');
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return;
    const visible = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.chapter;
          if (id) visible.set(id, e.isIntersecting);
        }
        const first = ids.find((id) => visible.get(id));
        if (first) setActive(first);
      },
      { rootMargin: '-72px 0px -55% 0px', threshold: 0 }
    );
    ids.forEach((id) => {
      const el = document.getElementById(chapterDomId(id));
      if (el) io.observe(el);
    });
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return active;
}
