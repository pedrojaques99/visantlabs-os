import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { brandGuidelineApi, type CodedError, type HttpError } from '@/services/brandGuidelineApi';
import { toast } from 'sonner';
import { translate } from '@/utils/localeUtils';
import type { BrandGuideline } from '@/lib/figma-types';

export const BRAND_GUIDELINE_KEYS = {
  all: ['brand-guidelines'] as const,
  detail: (id: string) => ['brand-guidelines', id] as const,
  syncedTemplates: (id: string) => ['brand-guidelines', id, 'synced-templates'] as const,
  mockupSuggestions: (id: string) => ['brand-guidelines', id, 'mockup-suggestions'] as const,
  publicMeta: (slug: string) => ['brand-guidelines', 'public', slug] as const,
  quota: ['brand-quota'] as const,
};
const KEYS = BRAND_GUIDELINE_KEYS;

export function useBrandGuidelines(enabled = true) {
  return useQuery({
    queryKey: KEYS.all,
    queryFn: () => brandGuidelineApi.getAll(),
    enabled,
  });
}

export function useBrandGuideline(id: string | null | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: KEYS.detail(id ?? ''),
    queryFn: () => brandGuidelineApi.getById(id as string),
    enabled: !!id,
    placeholderData: () => {
      const list = qc.getQueryData<BrandGuideline[]>(KEYS.all);
      return list?.find((g) => g.id === id);
    },
  });
}

/** Layout schemas synced from the brand's Figma [Template] frames — the sync bridge. */
export function useSyncedTemplates(brandId: string | null | undefined) {
  return useQuery({
    queryKey: KEYS.syncedTemplates(brandId ?? ''),
    queryFn: () => brandGuidelineApi.getSyncedTemplates(brandId as string),
    enabled: !!brandId,
    staleTime: 60_000,
  });
}

/**
 * Free "surprise-me" mockup suggestions for the active brand. Returns render
 * recipes (scene + face + asset), rendered client-side (zero credits). Cached a
 * few minutes since the ranking is deterministic for a given asset set.
 */
export function useMockupSuggestions(id: string | null | undefined, count = 12) {
  return useQuery({
    queryKey: KEYS.mockupSuggestions(id ?? ''),
    queryFn: () => brandGuidelineApi.getMockupSuggestions(id as string, { count }),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
}

export function useUpdateGuideline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<BrandGuideline> }) =>
      brandGuidelineApi.update(id, data),
    onMutate: async ({ id, data }) => {
      await qc.cancelQueries({ queryKey: KEYS.detail(id) });
      await qc.cancelQueries({ queryKey: KEYS.all });

      const previousDetail = qc.getQueryData<BrandGuideline>(KEYS.detail(id));
      const previousList = qc.getQueryData<BrandGuideline[]>(KEYS.all);

      if (previousDetail) {
        qc.setQueryData(KEYS.detail(id), { ...previousDetail, ...data });
      }
      if (previousList) {
        qc.setQueryData(
          KEYS.all,
          previousList.map((g) => (g.id === id ? { ...g, ...data } : g))
        );
      }
      return { previousDetail, previousList };
    },
    onError: (_err, { id }, context) => {
      if (context?.previousDetail) qc.setQueryData(KEYS.detail(id), context.previousDetail);
      if (context?.previousList) qc.setQueryData(KEYS.all, context.previousList);
      qc.invalidateQueries({ queryKey: KEYS.detail(id) });
    },
    // The PUT answers with the full saved guideline — write it into the cache
    // instead of refetching after every (debounced) save. Every screen reading
    // the detail key (brand page hero, cockpit, dialogs) updates at once.
    onSuccess: (updated, { id }) => {
      if (updated) qc.setQueryData(KEYS.detail(id), updated);
    },
    onSettled: () => {
      // `exact`: the list only — a prefix match would refetch the detail we just wrote.
      qc.invalidateQueries({ queryKey: KEYS.all, exact: true });
    },
  });
}

export function useDeleteGuideline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => brandGuidelineApi.delete(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: KEYS.all });
      const previousList = qc.getQueryData<BrandGuideline[]>(KEYS.all);
      if (previousList) {
        qc.setQueryData(
          KEYS.all,
          previousList.filter((g) => g.id !== id)
        );
      }
      return { previousList };
    },
    onError: (_err, _id, context) => {
      if (context?.previousList) qc.setQueryData(KEYS.all, context.previousList);
    },
    // Toasts live in the caller (localized, with the brand name). The detail
    // cache is dropped by the caller AFTER it navigates away — removing it while
    // the brand page still observes it would refetch → 404 → flash "not found".
    onSettled: () => qc.invalidateQueries({ queryKey: KEYS.all }),
  });
}

export interface BrandIngestPayload {
  source: 'pdf' | 'images' | 'url' | string;
  url?: string;
  data?: string;
  images?: string[];
  filename?: string;
}

export function useIngestGuideline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: BrandIngestPayload }) =>
      brandGuidelineApi.ingest(id, payload),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: KEYS.detail(id) });
      qc.invalidateQueries({ queryKey: KEYS.all });
      toast.success(translate('brandEditor.reingestDone'));
    },
    onError: () => {
      toast.error(translate('brandEditor.reingestFailed'));
    },
  });
}

/** Retry transient failures only: 4xx (private/missing/forbidden) won't change on retry. */
function retryTransient(failureCount: number, err: unknown): boolean {
  const status = (err as HttpError | undefined)?.status;
  if (status && status >= 400 && status < 500) return false;
  return failureCount < 2;
}

/**
 * The brand page's single source of truth. Owners load by id; the public page
 * loads by slug — and the slug fetch SEEDS the detail cache, so both paths read
 * the guideline from `KEYS.detail(id)`. Any mutation that writes that key
 * (logo change, AI populate, inline edit, share) shows up immediately, instead
 * of the page holding a stale local copy.
 */
/**
 * Slugs already counted as a view in this page session. Refetches (focus,
 * stale, after a save) must not count again — one visit, one view.
 */
const viewedSlugs = new Set<string>();

export function useBrandGuidelineView({ id, slug }: { id?: string; slug?: string }) {
  const qc = useQueryClient();
  const publicQuery = useQuery({
    queryKey: KEYS.publicMeta(slug ?? ''),
    queryFn: async () => {
      const first = !viewedSlugs.has(slug as string);
      const r = await brandGuidelineApi.getPublic(slug as string, first);
      viewedSlugs.add(slug as string);
      const gid = (r.guideline.id ?? (r.guideline as { _id?: string })._id) as string;
      qc.setQueryData(KEYS.detail(gid), { ...r.guideline, id: gid });
      return { id: gid, canEdit: r.canEdit, isOwner: r.isOwner };
    },
    enabled: !id && !!slug,
    retry: retryTransient,
    staleTime: 60_000,
  });

  const guidelineId = id ?? publicQuery.data?.id;
  const detailQuery = useQuery({
    queryKey: KEYS.detail(guidelineId ?? ''),
    // Collaborators can't GET /:id (owner-only), so the slug path refetches by slug.
    queryFn: id
      ? () => brandGuidelineApi.getById(id)
      : async () => {
          const r = await brandGuidelineApi.getPublic(slug as string);
          return { ...r.guideline, id: guidelineId } as BrandGuideline;
        },
    enabled: !!guidelineId,
    retry: retryTransient,
    staleTime: 30_000,
  });

  const error = (id ? detailQuery.error : publicQuery.error || detailQuery.error) as
    | HttpError
    | null;
  return {
    guideline: detailQuery.data ?? null,
    canEdit: id ? !!detailQuery.data : !!publicQuery.data?.canEdit,
    // GET /:id is owner-only, so the id path is always the owner.
    isOwner: id ? !!detailQuery.data : !!publicQuery.data?.isOwner,
    isLoading: id ? detailQuery.isLoading : publicQuery.isLoading || detailQuery.isLoading,
    error: detailQuery.data ? null : error,
    refetch: () => (id ? detailQuery.refetch() : publicQuery.refetch()),
  };
}

/** Quota de marcas ativas do plano (used/max/tier) — `max: null` = ilimitado. */
export function useBrandQuota(enabled = true) {
  return useQuery({
    queryKey: KEYS.quota,
    queryFn: () => brandGuidelineApi.getBrandQuota(),
    enabled,
    staleTime: 30_000,
  });
}

/** Muda `status` da marca com optimistic update na lista (padrão do useUpdateGuideline). */
function useSetGuidelineStatus(status: 'active' | 'archived') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      status === 'archived' ? brandGuidelineApi.archive(id) : brandGuidelineApi.unarchive(id),
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: KEYS.all });
      const previousList = qc.getQueryData<BrandGuideline[]>(KEYS.all);
      if (previousList) {
        qc.setQueryData(
          KEYS.all,
          previousList.map((g) =>
            g.id === id
              ? {
                  ...g,
                  status,
                  archivedAt: status === 'archived' ? new Date().toISOString() : undefined,
                }
              : g
          )
        );
      }
      return { previousList };
    },
    onError: (_err, _id, context) => {
      if (context?.previousList) qc.setQueryData(KEYS.all, context.previousList);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: KEYS.all });
      qc.invalidateQueries({ queryKey: KEYS.quota });
    },
  });
}

export function useArchiveGuideline() {
  return useSetGuidelineStatus('archived');
}

/**
 * Reativar pode estourar a quota (402 `brand_limit`) — o caller passa `onBrandLimit`
 * pra abrir o paywall com contexto em vez do toast genérico.
 */
export function useUnarchiveGuideline() {
  return useSetGuidelineStatus('active');
}

/** True quando o erro é o 402 de limite de marcas do backend. */
export function isBrandLimitError(err: unknown): err is CodedError {
  return err instanceof Error && (err as CodedError).code === 'brand_limit';
}

/** True quando o erro é o 402 de limite de seats (editores) por marca (Fase 4). */
export function isSeatLimitError(err: unknown): err is CodedError {
  return err instanceof Error && (err as CodedError).code === 'seat_limit';
}

/**
 * True quando a lista tem ao menos uma marca real ativa (não-demo, não-arquivada).
 * Predicado compartilhado por DemoBrandBanner e BrandFunnelBanner — ambos
 * escondem seu CTA de "conecte sua marca" quando isso já é verdade.
 */
export function hasRealBrand(guidelines: BrandGuideline[]): boolean {
  return guidelines.some((g) => !g.isDemo && g.status !== 'archived');
}

export function useDuplicateGuideline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => brandGuidelineApi.duplicate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEYS.all });
      toast.success('Guideline duplicated');
    },
    onError: () => {
      toast.error('Failed to duplicate guideline');
    },
  });
}
