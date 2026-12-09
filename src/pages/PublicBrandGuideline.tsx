import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  BRAND_GUIDELINE_KEYS,
  useBrandGuidelineView,
  useUpdateGuideline,
} from '@/hooks/queries/useBrandGuidelines';
import { SEO } from '@/components/SEO';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { GlassPanel } from '@/components/ui/GlassPanel';
import { MicroTitle } from '@/components/ui/MicroTitle';
import { Button } from '@/components/ui/button';
import { motion } from 'framer-motion';
import {
  Download,
  AlertCircle,
  Palette,
  ChevronLeft,
  Sun,
  Moon,
  Home,
  Pencil,
  Eye,
  Plug,
  SlidersHorizontal,
  Zap,
  Image as ImageIcon,
  Share2,
  Figma,
  Check,
  ShieldCheck,
  MoreHorizontal,
  Menu,
  FileInput,
  Trash2,
  LogIn,
} from '@/lib/ui/icons';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { BrandGuideline } from '@/lib/figma-types';
import {
  BrandReadOnlyView,
  extractBrandTheme,
  toCSSVariables,
  SECTION_LABEL_KEYS,
  type BrandViewSection,
} from '@/components/brand/BrandReadOnlyView';
import { useLogoPlate, LOGO_PLATE_CLASS, logoPlateStyle } from '@/components/brand/useLogoPlate';
import { useBrandFonts } from '@/components/brand/guidelines/preview/useBrandFonts';
import { DeleteBrandDialog } from '@/components/brand/DeleteBrandDialog';
import { AuthModal } from '@/components/AuthModal';
import { BrandSectionNav } from '@/components/brand/BrandSectionNav';
import {
  PUBLIC_TABS,
  TAB_SLUGS,
  SLUG_TO_TAB,
  downloadBlob,
  safeFileName,
  getBrandAvatar,
} from '@/components/brand/brand-shared-config';
import { buildMockTokens } from '@/components/brand/guidelines/preview/mockTokens';
import { BrandOverviewBento } from '@/components/brand/guidelines/preview/BrandOverviewBento';
import { BrandPreviewGallery } from '@/components/brand/guidelines/preview/BrandPreviewGallery';
import { useTranslation } from '@/hooks/useTranslation';
import { DEFAULT_SECTION_IDS } from '@/components/brand/guidelines/sections-manifest';
import { InlineEditable } from '@/components/brand/InlineEditable';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import { BrandCompletenessPill } from '@/components/brand/guidelines/BrandCompletenessPill';
import { BrandIngestButton } from '@/components/brand/guidelines/BrandIngestButton';
import { copyToClipboard } from '@/utils/clipboard';
import { useConnectBrandToAI } from '@/hooks/useConnectBrandToAI';
import { useTheme } from '@/hooks/useTheme';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Thumb } from '@/components/ui/Thumb';
import {
  BrandRoomProvider,
  BrandCollaboratorAvatars,
  SectionPresenceDot,
} from '@/components/brand/guidelines/BrandCollaborators';

// Lazy (with chunk-retry) — these are only needed by authenticated owners in edit
// mode; anonymous visitors never download them. lazyWithRetry recovers from stale
// chunks / MIME errors after a deploy.
const PublicSectionEditSheet = lazyWithRetry(
  () => import('@/components/brand/guidelines/PublicSectionEditSheet')
);

const GuidelineDetail = lazyWithRetry(() =>
  import('@/components/brand/guidelines/GuidelineDetail').then((m) => ({
    default: m.GuidelineDetail,
  }))
);

const BrandAiPopulateDialog = lazyWithRetry(() =>
  import('@/components/brand/guidelines/BrandAiPopulateDialog').then((m) => ({
    default: m.BrandAiPopulateDialog,
  }))
);
const BrandMockupDialog = lazyWithRetry(() =>
  import('@/components/brand/guidelines/BrandMockupDialog').then((m) => ({
    default: m.BrandMockupDialog,
  }))
);
const BrandInteractivePanel = lazyWithRetry(() =>
  import('@/components/brand/BrandInteractivePanel').then((m) => ({
    default: m.BrandInteractivePanel,
  }))
);
const ChangeLogoDialog = lazyWithRetry(() =>
  import('@/components/brand/ChangeLogoDialog').then((m) => ({
    default: m.ChangeLogoDialog,
  }))
);
const ShareGuidelineDialog = lazyWithRetry(() =>
  import('@/components/brand/guidelines/ShareGuidelineDialog').then((m) => ({
    default: m.ShareGuidelineDialog,
  }))
);
const DesignSystemValidation = lazyWithRetry(() =>
  import('@/components/brand/guidelines/DesignSystemValidation').then((m) => ({
    default: m.DesignSystemValidation,
  }))
);

// ─── Main page ────────────────────────────────────────────────────────────────

// `idOverride` makes this the unified owner-editor: load a brand by id (auth) and
// open straight into advanced edit. Without it, it's the public-by-slug view.
// `onBack` overrides the VOLTAR action (admin uses it to return to the dashboard).
export const PublicBrandGuideline: React.FC<{ idOverride?: string; onBack?: () => void }> = ({
  idOverride,
  onBack,
}) => {
  const { t } = useTranslation();
  const { slug, tab: tabParam } = useParams<{ slug: string; tab?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  // Single source of truth = the react-query detail cache (seeded by the slug
  // fetch on the public path). The page used to hold its own local copy, so
  // ChangeLogoDialog / AI populate / share wrote the cache and the hero never
  // noticed. Now every mutation path re-renders this page.
  const view = useBrandGuidelineView({ id: idOverride, slug });
  const guideline = view.guideline;
  const canEdit = view.canEdit;
  const isOwner = view.isOwner;
  const isLoading = view.isLoading;
  const refetchGuideline = view.refetch;
  // 404/403 = private or missing (expected); 401 = signed out (owner link);
  // anything else (5xx, offline) = transient → retry, never "doesn't exist".
  const errorKind: 'notfound' | 'auth' | 'network' | null = (() => {
    if (!view.error) return null;
    const status = view.error.status;
    if (status === 401) return 'auth';
    if (status === 403 || status === 404) return 'notfound';
    return 'network';
  })();
  const [authOpen, setAuthOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  // Tab is URL-driven: public uses the path segment (/brand/:slug/<seg>), admin
  // uses a ?tab=<seg> query param (consistent with admin's existing ?id=).
  const tabSlugFromUrl = idOverride ? searchParams.get('tab') : tabParam;
  const [activeTab, setActiveTab] = useState(
    () => (tabSlugFromUrl && SLUG_TO_TAB[tabSlugFromUrl]) || 'all'
  );
  // Nav collapses from top-bar → sidebar once the hero scrolls out of view.
  const [navCollapsed, setNavCollapsed] = useState(false);
  const heroSentinelRef = useRef<HTMLDivElement>(null);
  // In-app (owner opens by id) the portal mirrors the APP's light/dark — app in
  // dark → the brand's dark theme. The public page (opened by slug) instead
  // keeps the brand's curated presentation ('brand' or a saved default).
  // `themePinnedRef` guards against overriding an explicit/curated pick.
  const { theme: appTheme } = useTheme();
  const [theme, setTheme] = useState<'brand' | 'light' | 'dark'>(() =>
    idOverride ? appTheme : 'brand'
  );
  const themePinnedRef = useRef(false);
  // Abre SEMPRE em modo ver, inclusive pro dono. `!!idOverride` fazia o dono
  // cair direto na edição: quem clica numa marca quer OLHAR a marca, e chegar
  // num editor sem ter pedido faz cada campo parecer um convite a mexer (e um
  // clique errado vira alteração no guideline). Editar é um toque de distância,
  // no botão que já existe no topo.
  const [editMode, setEditMode] = useState(false);
  const [activeEditSection, setActiveEditSection] = useState<BrandViewSection | null>(null);
  const { connecting, connect } = useConnectBrandToAI();
  const [advancedEdit, setAdvancedEdit] = useState(false);
  // Owner action dialogs (ported from the admin editor)
  const [isAiPopulateOpen, setIsAiPopulateOpen] = useState(false);
  const [isMockupOpen, setIsMockupOpen] = useState(false);
  const [mockupPrompt, setMockupPrompt] = useState<string | undefined>(undefined);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [figmaCopied, setFigmaCopied] = useState(false);
  // Opens the (always-mounted, visually hidden) BrandIngestButton's drop-zone
  // modal from the overflow menu — keeps ingest's stream state outside the menu.
  const ingestOpenRef = useRef<(() => void) | null>(null);

  // Persist a patch (editor rooms debounce before calling this). Writes the
  // server answer into the detail cache (useUpdateGuideline), so the page
  // re-renders from the cache. Rejects on failure so the editor can show a real
  // "error · retry" status instead of a fake "Saved".
  const updateMutation = useUpdateGuideline();
  const guidelineId = guideline?.id;
  const handleSave = useCallback(
    async (patch: Partial<BrandGuideline>) => {
      if (!guidelineId) return;
      try {
        await updateMutation.mutateAsync({ id: guidelineId, data: patch });
      } catch (err) {
        toast.error(t('publicBrand.saveFailed'));
        throw err;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [guidelineId, t]
  );
  // Fire-and-forget callers (inline hero edits): the toast already reported it.
  const persist = useCallback(
    (patch: Partial<BrandGuideline>) => {
      handleSave(patch).catch(() => {});
    },
    [handleSave]
  );

  // Theme in VIEW mode is the viewer's local choice — clicking it used to
  // silently rewrite the brand's public default. Persisting the default is an
  // explicit owner action in edit mode (saveDefaultTheme below).
  const chooseTheme = useCallback((next: 'brand' | 'light' | 'dark') => {
    themePinnedRef.current = true; // explicit viewer choice — stop following the app
    setTheme(next);
  }, []);
  const saveDefaultTheme = useCallback(() => {
    persist({ defaultTheme: theme } as Partial<BrandGuideline>);
    toast.success(t('publicBrand.theme.defaultSaved'));
  }, [persist, theme, t]);

  // In-app only: follow the app's light/dark toggle until the viewer pins a
  // choice. The public page ignores the visitor's app theme (curated view).
  useEffect(() => {
    if (idOverride && !themePinnedRef.current) setTheme(appTheme);
  }, [appTheme, idOverride]);

  // Saved default: on the PUBLIC page any saved theme is the curated default and
  // pins it. In-app only an explicit 'brand' pick overrides the app-follow
  // (a saved light/dark shouldn't fight the owner's live app theme).
  useEffect(() => {
    const dt = guideline?.defaultTheme;
    const valid = dt === 'brand' || dt === 'light' || dt === 'dark';
    if (!valid) return;
    if (idOverride ? dt === 'brand' : true) {
      themePinnedRef.current = true;
      setTheme(dt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideline?.id]);

  // Advanced editor shows every section. "Hide section" was removed: it had no
  // undo and the public view never honored it (activeSections is ignored).
  const advancedVisibleSections = DEFAULT_SECTION_IDS;

  // "Criar com esta marca" — a banda interativa saiu do fluxo do brand book
  // (era ruído) e vive num dialog, aberto por este estado.
  const [createOpen, setCreateOpen] = useState(false);
  const [changeLogoOpen, setChangeLogoOpen] = useState(false);

  const handleConnect = async () => {
    // Admin context loads by id (no slug) — fall back to the brand's publicSlug.
    // Mint + redirect live in the shared hook (also powers the home cockpit).
    await connect(slug || guideline?.publicSlug, () => setIsShareOpen(true));
  };

  const handleDownloadJSON = () => {
    if (!guideline) return;
    const name = safeFileName(guideline.identity?.name, 'brand');
    downloadBlob(JSON.stringify(guideline, null, 2), `${name}-guidelines.json`, 'application/json');
    toast.success(t('public.brand.guideline.downloaded_as_json'));
  };

  const handleDownloadCSS = () => {
    if (!guideline) return;
    const name = safeFileName(guideline.identity?.name, 'brand');
    downloadBlob(toCSSVariables(guideline), `${name}-variables.css`, 'text/css');
    toast.success(t('public.brand.guideline.downloaded_as_css'));
  };

  const brandTheme = useMemo(() => extractBrandTheme(guideline, theme), [guideline, theme]);
  const tokens = useMemo(() => buildMockTokens(guideline), [guideline]);
  // Brand fonts load ONCE for the whole page (overview, typography, hero) — not
  // only inside the Preview tab. One request per family; stacks end in a generic.
  const hasBrandType = !!guideline?.typography?.length;
  useBrandFonts(
    hasBrandType ? tokens.headingFamily : undefined,
    hasBrandType ? tokens.bodyFamily : undefined
  );
  const logoPlate = useLogoPlate(getBrandAvatar(guideline).logoUrl);
  // Canonical brand mark (logo → themed initial) for the hero lockup.
  const avatar = useMemo(() => getBrandAvatar(guideline), [guideline]);
  // Brand theme CSS vars — also passed to portaled overlays (dropdown) so their
  // glass surfaces match the live page theme.
  const themeVars = useMemo(
    () =>
      ({
        '--accent': brandTheme.accent,
        '--accent-rgb': brandTheme.accentRgb,
        '--accent-text': brandTheme.accentText,
        '--brand-bg': brandTheme.bg,
        '--brand-surface': brandTheme.surface,
        '--brand-text': brandTheme.text,
      }) as React.CSSProperties,
    [brandTheme]
  );

  // Preview tab (gallery) + Overview's Mockups tile render from local mock
  // tokens — available to anyone viewing the brand once there's enough to draw.
  const hasPreviewData =
    tokens.palette.length > 0 || !!tokens.primaryLogo || !!guideline?.identity?.name;
  // Preview tab is owner/admin-only (idOverride). Hidden on the public-by-slug view.
  const canSeePreview = !!idOverride && hasPreviewData;
  const visibleTabs = useMemo(
    () => PUBLIC_TABS.filter((tab) => tab.id !== 'preview' || canSeePreview),
    [canSeePreview]
  );
  // A hidden tab reached by URL falls back to Overview — the nav and the URL
  // must agree (the Preview tab used to open from a typed URL / the bento tile).
  const effectiveTab = activeTab === 'preview' && !canSeePreview ? 'all' : activeTab;
  const currentTab = PUBLIC_TABS.find((t) => t.id === effectiveTab) || PUBLIC_TABS[0];
  const visibleSections = currentTab.sections;

  // Keep activeTab in sync with the URL (browser back/forward, deep links).
  useEffect(() => {
    const fromUrl = idOverride ? searchParams.get('tab') : tabParam;
    const next = (fromUrl && SLUG_TO_TAB[fromUrl]) || 'all';
    setActiveTab((prev) => (prev === next ? prev : next));
  }, [tabParam, searchParams, idOverride]);

  // Switch tab + reflect it in the URL. `all` (Overview) is the base route.
  const changeTab = useCallback(
    (id: string) => {
      setActiveTab(id);
      const seg = TAB_SLUGS[id] ?? id;
      if (idOverride) {
        const next = new URLSearchParams(searchParams);
        if (id === 'all') next.delete('tab');
        else next.set('tab', seg);
        setSearchParams(next);
      } else if (slug) {
        navigate(id === 'all' ? `/brand/${slug}` : `/brand/${slug}/${seg}`);
      }
    },
    [idOverride, slug, searchParams, setSearchParams, navigate]
  );

  // Hidden Preview reached by URL → rewrite the URL to Overview (replace, so
  // Back doesn't bounce into it again). Waits for the brand: before it loads
  // `canSeePreview` is false for everyone.
  useEffect(() => {
    if (!guideline || activeTab !== 'preview' || canSeePreview) return;
    setActiveTab('all');
    if (idOverride) {
      const next = new URLSearchParams(searchParams);
      next.delete('tab');
      setSearchParams(next, { replace: true });
    } else if (slug) {
      navigate(`/brand/${slug}`, { replace: true });
    }
  }, [guideline, activeTab, canSeePreview, idOverride, slug, searchParams, setSearchParams, navigate]);

  // Collapse the top nav into the sidebar once the hero sentinel leaves the top.
  useEffect(() => {
    const el = heroSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setNavCollapsed(!entry.isIntersecting), {
      threshold: 0,
      rootMargin: '-24px 0px 0px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [guideline?.id]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="relative z-10 flex flex-col items-center gap-4"
        >
          <GlitchLoader size={40} />
          <MicroTitle className="text-muted-foreground">{t('publicBrand.loading')}</MicroTitle>
        </motion.div>
      </div>
    );
  }

  if (errorKind || !guideline) {
    // A transient network/5xx failure is not the visitor's fault and is retryable —
    // don't shame it with "private or doesn't exist". A signed-out owner opening
    // their own `?id=` link gets a sign-in prompt instead of "not found".
    const kind = errorKind ?? 'notfound';
    const title =
      kind === 'network'
        ? t('publicBrand.networkTitle')
        : kind === 'auth'
          ? t('publicBrand.signInTitle')
          : t('publicBrand.notFoundTitle');
    const body =
      kind === 'network'
        ? t('publicBrand.networkBody')
        : kind === 'auth'
          ? t('publicBrand.signInBody')
          : t('publicBrand.notFoundBody');
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <GlassPanel padding="lg" className="relative z-10 max-w-md text-center">
          <AlertCircle size={32} className="mx-auto text-muted-foreground mb-4" />
          <h1 className="text-xl font-semibold text-foreground mb-2 font-manrope">{title}</h1>
          <p className="text-muted-foreground text-sm mb-6 leading-relaxed">{body}</p>
          {kind === 'network' ? (
            <Button onClick={() => refetchGuideline()} variant="outline">
              {t('common.retry')}
            </Button>
          ) : kind === 'auth' ? (
            <Button onClick={() => setAuthOpen(true)} variant="outline" className="gap-2">
              <LogIn size={14} />
              {t('auth.signIn')}
            </Button>
          ) : (
            <Link to="/">
              <Button variant="outline">{t('common.backToHome')}</Button>
            </Link>
          )}
        </GlassPanel>
        <AuthModal
          isOpen={authOpen}
          onClose={() => setAuthOpen(false)}
          onSuccess={() => {
            setAuthOpen(false);
            refetchGuideline();
          }}
          isSignUp={false}
        />
      </div>
    );
  }

  const brandName = guideline.identity?.name || 'Brand Guidelines';
  // brandTheme.text já sai com contraste AA sobre o fundo: os botões herdam dela.
  const navBtnClass =
    'bg-[var(--brand-text)]/5 border-[var(--brand-text)]/10 text-[var(--brand-text)] hover:bg-[var(--brand-text)]/10';
  // Unified top-right control pill — same design system as HOME/VOLTAR (contrast-safe hover).
  // EXCEÇÃO ao ruido-scan/blur-em-card: pílulas em toolbar `fixed` sobre o conteúdo que rola;
  // o fundo é 5% da cor da marca, sem o blur o texto da seção some atrás do botão.
  const navPillClass = cn(
    'h-9 px-4 text-xs font-medium gap-2 border backdrop-blur-md transition-[color,background-color,border-color,filter]',
    navBtnClass
  );
  const ctrlBtnClass = cn(navPillClass, 'rounded-full');
  // In admin context (idOverride) the global app Header (h-10 md:h-14) is present,
  // Admin view covers the whole viewport (incl. native header), so toolbars sit at top-5.
  const toolbarTop = 'top-5';

  // The Sheet and edit pencil buttons are placed inside the room so they can
  // access useBrandGuidelineEditor(). The room is only mounted when editMode=true
  // to avoid Liveblocks connections for anonymous visitors.
  const pageContent = (
    <div
      className={cn(
        'transition-colors duration-1000 selection:bg-[var(--accent)]/30 overflow-x-hidden',
        // Admin (idOverride): cover the whole viewport over the native app header.
        // z-50 (tie with the header) wins by DOM order — same mechanism that lets
        // portaled overlays (dialogs/menus/sheets, z-50) render above this shell.
        // Going higher (z-50) trapped every overlay behind the shell.
        idOverride ? 'fixed inset-0 z-50 overflow-y-auto' : 'min-h-screen'
      )}
      style={
        {
          '--accent': brandTheme.accent,
          '--accent-rgb': brandTheme.accentRgb,
          '--accent-text': brandTheme.accentText,
          '--brand-bg': brandTheme.bg,
          '--brand-surface': brandTheme.surface,
          '--brand-text': brandTheme.text,
          backgroundColor: 'var(--brand-bg)',
          color: 'var(--brand-text)',
        } as React.CSSProperties
      }
    >
      <SEO
        title={`${brandName} - Brand Portal`}
        description={guideline.identity?.description || guideline.identity?.tagline}
      />

      {/* Section nav (top bar + sidebar) is rendered once, lower in the tree,
          by <BrandSectionNav/> so the tab list stays single-source. */}

      {/* Top-left nav buttons */}
      <div className={cn('flex gap-2 fixed left-5 z-40', toolbarTop)}>
        <Button onClick={() => navigate('/')} variant="ghost" className={navPillClass}>
          <Home size={14} /> <span className="hidden sm:inline">{t('common.home')}</span>
        </Button>
        <Button
          onClick={() => (onBack ? onBack() : navigate(-1))}
          variant="ghost"
          className={navPillClass}
        >
          <ChevronLeft size={14} /> <span className="hidden sm:inline">{t('common.back')}</span>
        </Button>
      </div>

      {/* Top-right controls */}
      <div
        className={cn(
          'flex flex-wrap justify-end gap-2 fixed right-5 z-40 items-center max-w-[70vw]',
          toolbarTop
        )}
      >
        {/* Inline action cluster — hidden on mobile (collapses into the hamburger). */}
        <div className="hidden sm:flex flex-wrap justify-end gap-2 items-center">
          {/* Collaborator avatars — only visible in edit mode (inside room) */}
          {editMode && (
            <div className="mr-1">
              <BrandCollaboratorAvatars />
            </div>
          )}

          {/* Edit-mode primary tools: completeness status, the GENERATE CTA, and Share */}
          {canEdit && editMode && (
            <>
              <BrandCompletenessPill guideline={guideline} />
              <Button
                onClick={() => setIsAiPopulateOpen(true)}
                variant="ghost"
                className={cn(
                  ctrlBtnClass,
                  // Primary CTA — uses the brand accent so it reads as the main action.
                  'bg-[var(--accent)] text-[var(--accent-text)] border-transparent hover:bg-[var(--accent)] hover:opacity-90'
                )}
              >
                <Zap size={13} />
                <span className="hidden sm:inline">{t('publicBrand.generate')}</span>
              </Button>
              <Button onClick={() => setIsShareOpen(true)} variant="ghost" className={ctrlBtnClass}>
                <Share2 size={13} />
                <span className="hidden sm:inline">{t('publicBrand.share')}</span>
              </Button>
            </>
          )}

          {/* View / Edit toggle — owners/editors */}
          {canEdit && (
            <Button
              onClick={() => setEditMode((v) => !v)}
              variant="ghost"
              className={cn(
                ctrlBtnClass,
                editMode && 'bg-warning/20 border-warning/40 text-warning hover:bg-warning/30'
              )}
            >
              {editMode ? <Eye size={13} /> : <Pencil size={13} />}
              <span className="hidden sm:inline">
                {editMode
                  ? t('public.brand.guideline.viewing_mode')
                  : t('public.brand.guideline.edit_mode')}
              </span>
            </Button>
          )}
        </div>

        {/* Unified overflow — the single mobile hamburger; ⋯ on larger screens. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className={ctrlBtnClass} aria-label={t('common.moreOptions')}>
              <Menu size={16} className="sm:hidden" />
              <MoreHorizontal size={14} className="hidden sm:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            style={themeVars}
            className="w-auto min-w-0 p-2 rounded-xl border border-[var(--brand-text)]/10 bg-[var(--brand-bg)]/70 backdrop-blur-2xl shadow-lg text-[var(--brand-text)]"
          >
            {/* Mobile-only: primary actions that live inline on ≥sm screens. */}
            {canEdit && (
              <div className="sm:hidden">
                {editMode && (
                  <>
                    <Button variant="menuItem" onClick={() => setIsAiPopulateOpen(true)}>
                      <Zap size={13} /> {t('publicBrand.generate')}
                    </Button>
                    <Button variant="menuItem" onClick={() => setIsShareOpen(true)}>
                      <Share2 size={13} /> {t('publicBrand.share')}
                    </Button>
                  </>
                )}
                <Button variant="menuItem" onClick={() => setEditMode((v) => !v)}>
                  {editMode ? <Eye size={13} /> : <Pencil size={13} />}
                  {editMode
                    ? t('public.brand.guideline.viewing_mode')
                    : t('public.brand.guideline.edit_mode')}
                </Button>
                <DropdownMenuSeparator />
              </div>
            )}

            {/* Import / Create — edit mode only */}
            {canEdit && editMode && (
              <>
                <DropdownMenuLabel className="text-2xs font-medium text-[var(--brand-text)]/60">
                  {t('publicBrand.menu.create')}
                </DropdownMenuLabel>
                {guideline.id && (
                  <Button variant="menuItem" onClick={() => ingestOpenRef.current?.()}>
                    <FileInput size={13} /> {t('publicBrand.menu.ingest')}
                  </Button>
                )}
                <Button variant="menuItem" onClick={() => setIsMockupOpen(true)}>
                  <ImageIcon size={13} /> Mockup
                </Button>
                <DropdownMenuSeparator />
              </>
            )}

            {/* Export / Connect — always available */}
            <DropdownMenuLabel className="text-2xs font-medium text-[var(--brand-text)]/60">
              {t('publicBrand.menu.export')}
            </DropdownMenuLabel>
            <Button variant="menuItem" onClick={handleDownloadJSON}>
              <Download size={13} /> JSON
            </Button>
            <Button variant="menuItem" onClick={handleDownloadCSS}>
              <Download size={13} /> {t('public.brand.guideline.css_variables')}
            </Button>
            {canEdit && guideline.id && (
              <Button
                variant="menuItem"
                onClick={() => {
                  if (guideline.id) copyToClipboard(guideline.id);
                  setFigmaCopied(true);
                  setTimeout(() => setFigmaCopied(false), 2000);
                }}
              >
                {figmaCopied ? <Check size={13} className="text-success" /> : <Figma size={13} />}
                {figmaCopied ? t('publicBrand.menu.copied') : t('publicBrand.menu.useInFigma')}
              </Button>
            )}
            <Button variant="menuItem" onClick={handleConnect} disabled={connecting}>
              <Plug size={13} className={connecting ? 'animate-pulse' : ''} />
              {connecting
                ? t('public.brand.guideline.connecting')
                : t('public.brand.guideline.connect')}
            </Button>

            {/* Quality — edit mode only */}
            {canEdit && editMode && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-2xs font-medium text-[var(--brand-text)]/60">
                  {t('publicBrand.menu.quality')}
                </DropdownMenuLabel>
                <Button variant="menuItem" onClick={() => setIsReviewOpen(true)}>
                  <ShieldCheck size={13} /> {t('guidelineExport.review')}
                </Button>
              </>
            )}

            {/* Display — theme (always) + advanced editor (edit mode) */}
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-2xs font-medium text-[var(--brand-text)]/60">
              {t('publicBrand.menu.display')}
            </DropdownMenuLabel>
            {canEdit && editMode && (
              <Button
                variant="menuItem"
                onClick={() => setAdvancedEdit((v) => !v)}
                aria-pressed={advancedEdit}
              >
                <SlidersHorizontal size={13} /> {t('publicBrand.advancedEditor')}
                {advancedEdit && <Check size={13} className="ml-auto text-success" />}
              </Button>
            )}
            {/* Theme — compact icon row, persisted as the brand default for owners */}
            <div
              className="flex items-center gap-1.5 px-2 py-1.5"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="text-2xs font-medium text-[var(--brand-text)]/60 mr-auto">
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
                  onClick={() => chooseTheme(k)}
                  title={label}
                  aria-label={label}
                  aria-pressed={theme === k}
                  className={cn(
                    'w-9 h-9 sm:w-7 sm:h-7 rounded-xl flex items-center justify-center transition-colors',
                    theme === k
                      ? 'bg-[var(--accent)] text-[var(--accent-text)]'
                      : 'text-[var(--brand-text)]/60 hover:text-[var(--brand-text)] hover:bg-[var(--brand-text)]/10'
                  )}
                >
                  <Icon size={13} />
                </button>
              ))}
            </div>
            {/* Persisting the PUBLIC default is an explicit owner act, in edit mode. */}
            {canEdit && editMode && theme !== (guideline.defaultTheme ?? 'brand') && (
              <Button variant="menuItem" onClick={saveDefaultTheme}>
                <Check size={13} /> {t('publicBrand.theme.saveDefault')}
              </Button>
            )}

            {/* Danger zone — owner only, behind a typed confirmation. */}
            {isOwner && guideline.id && (
              <>
                <DropdownMenuSeparator />
                <Button
                  variant="menuItem"
                  onClick={() => setDeleteOpen(true)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 size={13} /> {t('brandEditor.deleteGuideline')}
                </Button>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Hidden ingest mount — its modal lives here; opened via ingestOpenRef from the menu */}
        {canEdit && editMode && guideline.id && (
          <BrandIngestButton
            guideline={guideline}
            onSuccess={() => refetchGuideline()}
            openRef={ingestOpenRef}
            className="sr-only"
          />
        )}
      </div>

      <div className="relative z-10 max-w-6xl mx-auto px-6 pt-20 md:pt-24 pb-16 md:pb-24">
        {/* Dynamic Hero Section — identity on the left, the brand mark on the
            right. Bottom-aligned so the mark sits on the wordmark's baseline like
            a brand card, killing the old empty gap below the title. */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: 'easeOut' }}
          className="relative mb-12 md:mb-16"
        >
          <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-8 md:gap-12">
            {/* Identity column */}
            <div className="space-y-5 min-w-0">
              <MicroTitle className="text-[var(--brand-text)]/60">
                <InlineEditable
                  as="span"
                  value={guideline.identity?.tagline || ''}
                  editable={canEdit && editMode}
                  placeholder={t('brandView.taglinePlaceholder')}
                  onCommit={(v) =>
                    persist({ identity: { ...(guideline.identity || {}), tagline: v } })
                  }
                />
              </MicroTitle>
              <InlineEditable
                as="h1"
                className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-semibold font-manrope tracking-tight leading-[0.95] sm:leading-[0.9] break-words max-w-full"
                style={hasBrandType ? { fontFamily: tokens.headingFamily } : undefined}
                value={guideline.identity?.name || ''}
                editable={canEdit && editMode}
                placeholder={t('publicBrand.namePlaceholder')}
                onCommit={(v) => persist({ identity: { ...(guideline.identity || {}), name: v } })}
              />

              {/* Positioning — one line, from identity.description */}
              {tokens.description && (
                <p className="max-w-xl text-base md:text-lg leading-snug text-[var(--brand-text)]/60 line-clamp-2">
                  {tokens.description}
                </p>
              )}

              {/* Color signature — thin strip, click to copy */}
              {tokens.palette.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  aria-label={t('brandView.colors')}
                >
                  {tokens.palette.slice(0, 8).map((c, i) => (
                    <button
                      key={`${c.hex}-${i}`}
                      type="button"
                      onClick={() => {
                        copyToClipboard(c.hex);
                        toast.success(t('brandView.copied', { hex: c.hex }));
                      }}
                      title={`${c.name || ''} ${c.hex}`.trim()}
                      aria-label={[t('brandView.copyHex', { hex: c.hex }), c.name]
                        .filter(Boolean)
                        .join(', ')}
                      className="w-8 h-8 rounded-xl border border-[var(--brand-text)]/10 transition-colors hover:border-[var(--brand-text)]/40 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/40"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              )}

              {/* Directed CTAs — lead with the category differentiator (Connect AI) */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleConnect}
                  disabled={connecting}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-text)] text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Plug size={15} />
                  {connecting
                    ? t('public.brand.guideline.connecting')
                    : t('public.brand.guideline.connect_to_your_ai')}
                </button>
                <button
                  type="button"
                  onClick={() => changeTab('logos')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--brand-text)]/15 text-[var(--brand-text)]/70 text-sm font-medium transition-colors hover:border-[var(--brand-text)]/30 hover:text-[var(--brand-text)]"
                >
                  <ImageIcon size={15} />
                  {t('public.brand.guideline.assets')}
                </button>
              </div>
            </div>

            {/* Brand mark — logo lockup, or themed initial when there's no logo.
                Logo sits on a light plate (like a brand-kit chip) so dark/colored
                marks stay visible on the dark hero instead of vanishing. */}
            <div className="shrink-0">
              {/* Logo clicável (só owner) → troca o logo principal (upload / da
                  media / promover existente). Overlay "Trocar" no hover. */}
              <button
                type="button"
                onClick={() => canEdit && setChangeLogoOpen(true)}
                disabled={!canEdit}
                title={canEdit ? t('cockpit.changeLogoDialog.title') : undefined}
                className={cn(
                  'relative group/logo block rounded-3xl',
                  canEdit
                    ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40'
                    : 'cursor-default'
                )}
              >
                {/* Plate follows the LOGO's own luminance (light mark → dark
                    plate), not a fixed white chip that swallowed negative logos. */}
                <div
                  className={cn(
                    'flex items-center justify-center rounded-3xl border px-8 py-7 min-w-[180px] md:min-w-[220px]',
                    avatar.logoUrl
                      ? cn(LOGO_PLATE_CLASS[logoPlate], 'shadow-sm')
                      : 'bg-[var(--brand-text)]/[0.03] border-[var(--brand-text)]/10'
                  )}
                  style={avatar.logoUrl ? logoPlateStyle(logoPlate) : undefined}
                >
                  {avatar.logoUrl ? (
                    <Thumb
                      src={avatar.logoUrl}
                      alt={tokens.name}
                      className="max-h-24 md:max-h-28 max-w-[200px] object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <span
                      className="flex items-center justify-center w-24 h-24 md:w-28 md:h-28 rounded-xl text-5xl md:text-6xl font-semibold"
                      style={{ backgroundColor: avatar.bg, color: avatar.fg }}
                    >
                      {avatar.initial}
                    </span>
                  )}
                </div>
                {/* EXCEÇÃO ao ui-scale/opacidade-cru: scrim sobre mídia (logo da marca) */}
                {canEdit && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-3xl bg-black/40 opacity-0 group-hover/logo:opacity-100 group-focus-visible/logo:opacity-100 transition-opacity">
                    <span className="text-xs font-medium text-white">
                      {t('cockpit.changeLogoDialog.title')}
                    </span>
                  </span>
                )}
              </button>
            </div>
          </div>
        </motion.div>

        {/* Hero sentinel: when it leaves the top, the nav collapses to sidebar. */}
        <div ref={heroSentinelRef} aria-hidden="true" className="h-px w-full" />

        {/* Unified, scroll-aware section nav (top bar ↔ sidebar) */}
        <BrandSectionNav
          tabs={visibleTabs}
          activeTab={effectiveTab}
          onTabChange={(id) => {
            changeTab(id);
            if (navCollapsed) window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          collapsed={navCollapsed}
          searchPlaceholder={t('public.brand.guideline.search_assets_colors_or_spe')}
          sectionsLabel={t('public.brand.guideline.brand_sections')}
        />

        {/* "Criar com esta marca" — a banda interativa (produção + MCP) saiu do
            fluxo do brand book (era ruído no livro) e vive num dialog. Aparece pra
            QUALQUER viewer quando a marca é compartilhada (isShared) — fundadores
            sem cockpit também criam/conectam a IA. */}
        {/* Editors only: its starters open owner dialogs (mockup/share) that a
            visitor can't mount, so for them every button did nothing. */}
        {canEdit && effectiveTab === 'all' && guideline.id && (
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 my-8 flex justify-center">
            <Button
              variant="outline"
              onClick={() => setCreateOpen(true)}
              className="h-11 px-6 gap-2 font-medium border-[var(--brand-text)]/15 bg-transparent text-[var(--brand-text)]/70 hover:bg-[var(--brand-text)]/[0.04] hover:text-[var(--brand-text)] hover:border-[var(--brand-text)]/30"
            >
              {t('publicBrand.createWith')}
            </Button>
          </div>
        )}

        <Sheet open={createOpen} onOpenChange={setCreateOpen}>
          <SheetContent side="bottom" className="h-[88vh] overflow-y-auto p-0">
            <SheetHeader className="px-6 pt-6">
              <SheetTitle>
                {t('publicBrand.createWithName', {
                  name: guideline.identity?.name || guideline.name || '',
                })}
              </SheetTitle>
            </SheetHeader>
            {guideline.id && (
              <React.Suspense fallback={null}>
                <BrandInteractivePanel
                  guidelineId={guideline.id}
                  isShared={!!(guideline.isPublic || guideline.publicSlug)}
                  connecting={connecting}
                  onConnect={handleConnect}
                  onGenerate={(p) => {
                    setMockupPrompt(p);
                    setIsMockupOpen(true);
                  }}
                />
              </React.Suspense>
            )}
          </SheetContent>
        </Sheet>

        {/* Trocar logo principal — só owner (o botão do logo é gated em canEdit). */}
        {changeLogoOpen && guideline?.id && (
          <React.Suspense fallback={null}>
            <ChangeLogoDialog
              guideline={guideline}
              open={changeLogoOpen}
              onOpenChange={setChangeLogoOpen}
            />
          </React.Suspense>
        )}

        {/* Content router:
            · Preview tab → grouped mock gallery (BrandPreviewGallery)
            · Overview (`all`) in view mode → compact bento snapshot
            · Overview in edit mode + every other tab → BrandReadOnlyView sections
              (kept for inline section editing / focused detail views) */}
        {effectiveTab === 'preview' ? (
          <BrandPreviewGallery tokens={tokens} brandName={brandName} brandId={guideline.id} />
        ) : effectiveTab === 'all' && !(canEdit && editMode) ? (
          <BrandOverviewBento
            guideline={guideline}
            tokens={tokens}
            onOpenTab={changeTab}
            canOpenPreview={canSeePreview}
          />
        ) : (
          <BrandReadOnlyView
            guideline={guideline}
            sections={visibleSections}
            searchTerm={searchTerm}
            editable={canEdit && editMode}
            onPatch={persist}
            onAddToSection={canEdit && editMode ? setActiveEditSection : undefined}
            renderSectionActions={
              canEdit && editMode
                ? (section) => (
                    // Always visible in edit mode (was hover-only → unreachable
                    // by keyboard/touch); a real <button>, so it's focusable.
                    <div className="flex items-center gap-1.5">
                      <SectionPresenceDot section={section} />
                      <button
                        type="button"
                        aria-label={`${t('public.brand.guideline.edit_section')}: ${t(SECTION_LABEL_KEYS[section])}`}
                        onClick={() => setActiveEditSection(section)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-transparent border border-[var(--brand-text)]/15 text-[var(--brand-text)]/60 text-xs hover:border-warning/40 hover:text-warning hover:bg-warning/5 transition-colors"
                      >
                        <Pencil size={10} />
                        {t(SECTION_LABEL_KEYS[section])}
                      </button>
                    </div>
                  )
                : undefined
            }
          />
        )}

        {/* Dynamic Footer */}
        <footer className="mt-40 pt-20 border-t border-[var(--brand-text)]/10 text-center space-y-8">
          <div className="flex justify-center gap-12">
            <div className="text-left space-y-2">
              <span className="text-xs text-[var(--brand-text)]/50">
                {t('public.brand.guideline.version')}
              </span>
              <p className="text-xs font-medium text-[var(--brand-text)]/50">
                {t('public.brand.guideline.visant_labs')}
              </p>
            </div>
          </div>
        </footer>
      </div>

      {/* Section edit Sheet — renders via portal (outside brand theme vars) */}
      {editMode && (
        <Sheet
          open={activeEditSection !== null}
          onOpenChange={(open) => {
            if (!open) setActiveEditSection(null);
          }}
        >
          <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
            <SheetHeader className="mb-6">
              <SheetTitle className="text-base font-medium">
                {t('public.brand.guideline.editing_section')}
                {activeEditSection && (
                  <span className="text-muted-foreground ml-2">
                    {t(SECTION_LABEL_KEYS[activeEditSection])}
                  </span>
                )}
              </SheetTitle>
            </SheetHeader>
            {activeEditSection && guideline.id && (
              <React.Suspense
                fallback={
                  <div className="p-6 text-muted-foreground text-sm">{t('common.loading')}</div>
                }
              >
                <PublicSectionEditSheet
                  section={activeEditSection}
                  guidelineId={guideline.id}
                  initialLogos={guideline.logos}
                  initialMedia={guideline.media}
                />
              </React.Suspense>
            )}
          </SheetContent>
        </Sheet>
      )}

      {/* Advanced editor — full GuidelineDetail in a side panel (shared Sheet).
          Edit mode only: GuidelineDetail needs the editor room's context. */}
      {canEdit && editMode && guideline.id && (
        <Sheet open={advancedEdit} onOpenChange={(open) => setAdvancedEdit(open)}>
          <SheetContent
            side="right"
            className="w-full sm:max-w-3xl lg:max-w-4xl overflow-y-auto z-[1100]"
          >
            <SheetHeader className="mb-6">
              <SheetTitle className="text-base font-medium flex items-center gap-2">
                <SlidersHorizontal size={14} /> {t('publicBrand.advancedEditor')}
              </SheetTitle>
            </SheetHeader>
            <React.Suspense
              fallback={
                <div className="p-6 text-muted-foreground text-sm">{t('common.loading')}</div>
              }
            >
              <GuidelineDetail
                guideline={guideline}
                visibleSections={advancedVisibleSections}
                onOpenWizard={() => navigate(`/brand-guidelines?id=${guideline.id}`)}
              />
            </React.Suspense>
          </SheetContent>
        </Sheet>
      )}

      {/* Owner action dialogs (ported from admin editor) */}
      {/* One stable Suspense boundary while editing — gating it on the OR of the
          modal flags could unmount it mid-toggle and swallow a just-opened modal
          (the "Generate modal sometimes doesn't appear" bug). */}
      {canEdit && (
        <React.Suspense fallback={null}>
          {isAiPopulateOpen && (
            <BrandAiPopulateDialog
              open={isAiPopulateOpen}
              onOpenChange={setIsAiPopulateOpen}
              guideline={guideline}
              onSuccess={() => refetchGuideline()}
            />
          )}
          {isMockupOpen && (
            <BrandMockupDialog
              open={isMockupOpen}
              onOpenChange={(o) => {
                setIsMockupOpen(o);
                if (!o) setMockupPrompt(undefined);
              }}
              guideline={guideline}
              initialPrompt={mockupPrompt}
            />
          )}
          {isShareOpen && (
            <ShareGuidelineDialog
              isOpen={isShareOpen}
              onClose={() => setIsShareOpen(false)}
              guideline={guideline}
              onUpdate={(g) => {
                if (g.id) qc.setQueryData(BRAND_GUIDELINE_KEYS.detail(g.id), g);
              }}
            />
          )}
          {isReviewOpen && guideline.id && (
            <DesignSystemValidation
              guideline={guideline}
              onUpdate={(patch) => persist(patch)}
              onComplete={() => setIsReviewOpen(false)}
              onEditSection={() => {
                setIsReviewOpen(false);
                setEditMode(true);
                setAdvancedEdit(true);
              }}
            />
          )}
        </React.Suspense>
      )}

      {isOwner && guideline.id && (
        <DeleteBrandDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          guidelineId={guideline.id}
          brandName={guideline.identity?.name || guideline.name || ''}
          onDeleted={() => navigate('/brand-guidelines', { replace: true })}
        />
      )}
    </div>
  );

  // Wrap in BrandRoomProvider only for owners in edit mode — anonymous visitors never connect
  if (editMode && canEdit && guideline.id) {
    return (
      <BrandRoomProvider guidelineId={guideline.id} guideline={guideline} onSave={handleSave}>
        {pageContent}
      </BrandRoomProvider>
    );
  }

  return pageContent;
};
