import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  BRAND_GUIDELINE_KEYS,
  useBrandGuidelineView,
  useUpdateGuideline,
} from '@/hooks/queries/useBrandGuidelines';
import { SEO } from '@/components/SEO';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { Button } from '@/components/ui/button';
import { AlertCircle, LogIn } from '@/lib/ui/icons';
import { toast } from 'sonner';
import type { BrandGuideline } from '@/lib/figma-types';
import { extractBrandTheme } from '@/components/brand/BrandReadOnlyView';
import { useBrandFonts } from '@/components/brand/guidelines/preview/useBrandFonts';
import { buildMockTokens } from '@/components/brand/guidelines/preview/mockTokens';
import { DeleteBrandDialog } from '@/components/brand/DeleteBrandDialog';
import { AuthModal } from '@/components/AuthModal';
import { useTranslation } from '@/hooks/useTranslation';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import { BrandIngestButton } from '@/components/brand/guidelines/BrandIngestButton';
import { copyToClipboard } from '@/utils/clipboard';
import { useConnectBrandToAI } from '@/hooks/useConnectBrandToAI';
import { useTheme } from '@/hooks/useTheme';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { BrandRoomProvider } from '@/components/brand/guidelines/BrandCollaborators';
import {
  CHAPTERS,
  EDITOR_SECTION_LABEL_KEYS,
  GAP_TO_SECTION,
  chapterDomId,
  chapterFromSlug,
  visibleChapters,
  type BrandEditorSection,
  type ChapterId,
} from '@/components/brand/brandbook/chapters';
import { BrandbookIndex, useChapterSpy } from '@/components/brand/brandbook/BrandbookIndex';
import { BrandbookTopBar, type PageTheme } from '@/components/brand/brandbook/BrandbookTopBar';
import { EditorStatus } from '@/components/brand/brandbook/EditorStatus';
import { exportGuideline, type ExportFormat } from '@/components/brand/brandbook/exporters';
import { CoverChapter, BackCover } from '@/components/brand/brandbook/CoverChapter';
import { LogoChapter } from '@/components/brand/brandbook/LogoChapter';
import { ColorChapter } from '@/components/brand/brandbook/ColorChapter';
import { TypeChapter } from '@/components/brand/brandbook/TypeChapter';
import { VoiceChapter } from '@/components/brand/brandbook/VoiceChapter';
import { ImageryChapter } from '@/components/brand/brandbook/ImageryChapter';
import { ApplicationsChapter } from '@/components/brand/brandbook/ApplicationsChapter';
import { fontFamilyOf, fontStack } from '@/components/brand/brand-shared-config';

// Lazy (with chunk-retry) — only authenticated owners ever open these.
const PublicSectionEditSheet = lazyWithRetry(
  () => import('@/components/brand/guidelines/PublicSectionEditSheet')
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

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ─── Main page ────────────────────────────────────────────────────────────────

/**
 * The brandbook: one page, one index, numbered chapters — the manual a studio
 * delivers, alive. Public by slug (/brand/:slug/:chapter) or in-app by id
 * (`idOverride`, a fixed overlay over the app shell, ?tab=<chapter>).
 * `onBack` overrides where the back icon goes (in-app list).
 */
export const PublicBrandGuideline: React.FC<{ idOverride?: string; onBack?: () => void }> = ({
  idOverride,
  onBack,
}) => {
  const { t } = useTranslation();
  const { slug, tab: tabParam } = useParams<{ slug: string; tab?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const qc = useQueryClient();
  // Single source of truth = the react-query detail cache; every mutation path
  // (logo swap, AI populate, share, editor saves) re-renders this page.
  const view = useBrandGuidelineView({ id: idOverride, slug });
  const guideline = view.guideline;
  const canEdit = view.canEdit;
  const isOwner = view.isOwner;
  const refetchGuideline = view.refetch;
  const errorKind: 'notfound' | 'auth' | 'network' | null = (() => {
    if (!view.error) return null;
    const status = view.error.status;
    if (status === 401) return 'auth';
    if (status === 403 || status === 404) return 'notfound';
    return 'network';
  })();

  const [authOpen, setAuthOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [indexOpen, setIndexOpen] = useState(false);
  // Always opens in VIEW mode, owners included: someone opening a brand wants
  // to look at it. Editing is one tap away and keeps the same layout.
  const [editMode, setEditMode] = useState(false);
  const [activeEditSection, setActiveEditSection] = useState<BrandEditorSection | null>(null);
  const [isAiPopulateOpen, setIsAiPopulateOpen] = useState(false);
  const [isMockupOpen, setIsMockupOpen] = useState(false);
  // 'application' when opened from chapter 07: results are saved there, not in 06.
  const [mockupSaveAs, setMockupSaveAs] = useState<'application' | undefined>();
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [changeLogoOpen, setChangeLogoOpen] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [editorSlotEl, setEditorSlotEl] = useState<HTMLElement | null>(null);
  const ingestOpenRef = useRef<(() => void) | null>(null);
  const { connecting, connect } = useConnectBrandToAI();

  // ── Theme: in-app follows the app's light/dark until the viewer picks; the
  // public page keeps the brand's curated default. Picking in VIEW mode is the
  // viewer's local choice; saving the public default is an explicit owner act.
  const { theme: appTheme } = useTheme();
  const [theme, setTheme] = useState<PageTheme>(() => (idOverride ? appTheme : 'brand'));
  const themePinnedRef = useRef(false);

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

  const chooseTheme = useCallback((next: PageTheme) => {
    themePinnedRef.current = true;
    setTheme(next);
  }, []);
  const saveDefaultTheme = useCallback(() => {
    handleSave({ defaultTheme: theme } as Partial<BrandGuideline>)
      .then(() => toast.success(t('publicBrand.theme.defaultSaved')))
      .catch(() => {});
  }, [handleSave, theme, t]);

  useEffect(() => {
    if (idOverride && !themePinnedRef.current) setTheme(appTheme);
  }, [appTheme, idOverride]);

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

  const brandTheme = useMemo(() => extractBrandTheme(guideline, theme), [guideline, theme]);
  const tokens = useMemo(() => buildMockTokens(guideline), [guideline]);
  // Brand fonts load ONCE for the whole book; stacks end in a generic face.
  const hasBrandType = !!guideline?.typography?.length;
  useBrandFonts(
    hasBrandType ? tokens.headingFamily : undefined,
    hasBrandType ? tokens.bodyFamily : undefined
  );

  // ── Chapters, scroll-spy and the URL ───────────────────────────────────────
  const editing = canEdit && editMode;
  const chapters = useMemo(
    () => (guideline ? visibleChapters(guideline, editing) : []),
    [guideline, editing]
  );
  const chapterIds = useMemo(() => chapters.map((c) => c.id), [chapters]);
  const active = useChapterSpy(chapterIds, !!guideline);
  const current = chapters.find((c) => c.id === active) ?? chapters[0] ?? null;

  const urlSlug = idOverride ? searchParams.get('tab') : tabParam;
  const lastWrittenRef = useRef<string | null | undefined>(undefined);
  const spyWritesRef = useRef(false);

  const writeUrl = useCallback(
    (id: ChapterId) => {
      const seg = id === 'brand' ? null : (CHAPTERS.find((c) => c.id === id)?.slug ?? null);
      if ((urlSlug ?? null) === seg) return;
      lastWrittenRef.current = seg;
      if (idOverride) {
        const next = new URLSearchParams(searchParams);
        if (seg) next.set('tab', seg);
        else next.delete('tab');
        setSearchParams(next, { replace: true });
      } else if (slug) {
        navigate(seg ? `/brand/${slug}/${seg}` : `/brand/${slug}`, { replace: true });
      }
    },
    [urlSlug, idOverride, searchParams, setSearchParams, slug, navigate]
  );

  const scrollToChapter = useCallback((id: ChapterId, smooth = true) => {
    const el = document.getElementById(chapterDomId(id));
    el?.scrollIntoView({
      behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto',
      block: 'start',
    });
  }, []);

  // Deep link / back-forward: a URL chapter we didn't write ourselves → go there.
  useEffect(() => {
    if (!guideline) return;
    if (lastWrittenRef.current !== undefined && (urlSlug ?? null) === lastWrittenRef.current) {
      return;
    }
    lastWrittenRef.current = urlSlug ?? null;
    const target = chapterFromSlug(urlSlug);
    const settle = () => {
      spyWritesRef.current = true;
    };
    if (target && target !== 'brand') {
      spyWritesRef.current = false;
      requestAnimationFrame(() => {
        scrollToChapter(target, false);
        window.setTimeout(settle, 400);
      });
    } else {
      settle();
    }
  }, [guideline?.id, urlSlug, scrollToChapter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll-spy → URL (replace, never a history entry per chapter).
  useEffect(() => {
    if (!active || !spyWritesRef.current) return;
    writeUrl(active);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const goToChapter = useCallback(
    (id: ChapterId) => {
      writeUrl(id);
      scrollToChapter(id);
    },
    [writeUrl, scrollToChapter]
  );

  const openSection = useCallback((section: BrandEditorSection) => {
    setEditMode(true);
    setActiveEditSection(section);
  }, []);

  const handleConnect = async () => {
    await connect(slug || guideline?.publicSlug, () => setIsShareOpen(true));
  };

  const handleExport = useCallback(
    (format: ExportFormat) => {
      if (!guideline) return;
      exportGuideline(guideline, format);
      toast.success(t('guidelineExport.exported', { format: format.toUpperCase() }));
    },
    [guideline, t]
  );

  // One back door, to where the owner came from: browser history when there
  // is one inside the app, else the list. Visitors get no back (brand mark only).
  const handleBack = useCallback(() => {
    if (location.key !== 'default') navigate(-1);
    else if (onBack) onBack();
    else navigate('/brand-guidelines');
  }, [location.key, navigate, onBack]);

  if (view.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <GlitchLoader size={40} />
          <p className="text-sm text-muted-foreground">{t('publicBrand.loading')}</p>
        </div>
      </div>
    );
  }

  if (errorKind || !guideline) {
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
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="max-w-md text-center">
          <AlertCircle size={32} className="mx-auto mb-4 text-muted-foreground" />
          <h1 className="mb-2 text-xl font-semibold text-foreground">{title}</h1>
          <p className="mb-6 text-sm leading-relaxed text-muted-foreground">{body}</p>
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
        </div>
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

  const brandName = guideline.identity?.name || guideline.name || '';
  const headingFont = fontStack(
    fontFamilyOf(
      guideline.typography?.find((f) => /head|title|display/i.test(f.role || '')) ||
        guideline.typography?.[0]
    )
  );
  const bodyFont = fontStack(
    fontFamilyOf(
      guideline.typography?.find((f) => !/head|title|display/i.test(f.role || '')) ||
        guideline.typography?.[guideline.typography.length - 1]
    )
  );
  const pageVars = {
    '--accent': brandTheme.accent,
    '--accent-rgb': brandTheme.accentRgb,
    '--accent-text': brandTheme.accentText,
    '--brand-bg': brandTheme.bg,
    '--brand-surface': brandTheme.surface,
    '--brand-text': brandTheme.text,
    // No brand type → the app face, not Times: the book never falls to the UA default.
    '--bb-heading': hasBrandType ? headingFont : 'var(--font-sans, ui-sans-serif), sans-serif',
    '--bb-body': hasBrandType ? bodyFont : 'var(--font-sans, ui-sans-serif), sans-serif',
    backgroundColor: 'var(--brand-bg)',
    color: 'var(--brand-text)',
  } as React.CSSProperties;

  const chapterOf = (id: ChapterId) => chapters.find((c) => c.id === id);
  const changeLogoAction =
    canEdit && guideline.id
      ? [{ label: t('cockpit.changeLogoDialog.title'), onSelect: () => setChangeLogoOpen(true) }]
      : undefined;
  const openMockup = (saveAs?: 'application') => {
    setMockupSaveAs(saveAs);
    setIsMockupOpen(true);
  };
  const mockupAction = canEdit
    ? [{ label: t('brandbook.menu.mockup'), onSelect: () => openMockup('application') }]
    : undefined;
  const canConnect = !!(slug || guideline.publicSlug || canEdit);

  const renderChapter = (id: ChapterId) => {
    const chapter = chapterOf(id);
    if (!chapter) return null;
    const common = { guideline, chapter, editing, onEdit: openSection };
    switch (id) {
      case 'brand':
        return <CoverChapter key={id} {...common} actions={changeLogoAction} />;
      case 'logo':
        return <LogoChapter key={id} {...common} actions={changeLogoAction} />;
      case 'colors':
        return <ColorChapter key={id} {...common} />;
      case 'typography':
        return <TypeChapter key={id} {...common} />;
      case 'voice':
        return <VoiceChapter key={id} {...common} />;
      case 'imagery':
        return <ImageryChapter key={id} {...common} />;
      case 'applications':
        return (
          <ApplicationsChapter
            key={id}
            {...common}
            tokens={tokens}
            actions={editing ? mockupAction : undefined}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div
      className={
        // In-app (?id=): a fixed overlay over the app shell, scrolling inside
        // itself. z-50 ties the app header and wins by DOM order; portaled
        // overlays (menus, sheets, dialogs) stay above.
        idOverride
          ? 'fixed inset-0 z-50 overflow-y-auto overflow-x-hidden'
          : 'min-h-screen overflow-x-clip'
      }
      style={pageVars}
    >
      <SEO
        title={t('brandbook.seoTitle', { name: brandName })}
        description={guideline.identity?.description || guideline.identity?.tagline}
      />

      <BrandbookTopBar
        guideline={guideline}
        current={current}
        onOpenIndex={() => setIndexOpen(true)}
        onBack={idOverride || canEdit ? handleBack : undefined}
        canEdit={canEdit}
        isOwner={isOwner}
        editing={editing}
        onToggleEdit={() => setEditMode((v) => !v)}
        onShare={() => setIsShareOpen(true)}
        editorSlotRef={setEditorSlotEl}
        theme={theme}
        onTheme={chooseTheme}
        canSaveDefaultTheme={editing && theme !== (guideline.defaultTheme ?? 'brand')}
        onSaveDefaultTheme={saveDefaultTheme}
        onExport={handleExport}
        onAiPopulate={() => setIsAiPopulateOpen(true)}
        onIngest={() => ingestOpenRef.current?.()}
        onMockup={() => openMockup()}
        onCopyId={() => {
          if (guideline.id) copyToClipboard(guideline.id);
          setIdCopied(true);
          window.setTimeout(() => setIdCopied(false), 2000);
        }}
        idCopied={idCopied}
        onOpenSection={openSection}
        onDelete={() => setDeleteOpen(true)}
      />

      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-14 max-h-[calc(100dvh-3.5rem)] overflow-y-auto px-4 pb-10 pt-12">
            <BrandbookIndex chapters={chapters} active={active} onSelect={goToChapter} />
          </div>
        </aside>

        <main
          className="mx-auto w-full max-w-[1120px] px-5 sm:px-8 md:px-12 xl:px-16"
          style={{ fontFamily: 'var(--bb-body)' }}
        >
          {chapters.map((c) => renderChapter(c.id))}
          <BackCover
            guideline={guideline}
            canConnect={canConnect}
            connecting={connecting}
            onConnect={handleConnect}
            onShare={isOwner ? () => setIsShareOpen(true) : undefined}
          />
        </main>
      </div>

      {/* Mobile index */}
      <Sheet open={indexOpen} onOpenChange={setIndexOpen}>
        <SheetContent side="left" className="w-[18rem] p-0" style={pageVars}>
          <SheetHeader className="sr-only">
            <SheetTitle>{t('brandbook.index')}</SheetTitle>
          </SheetHeader>
          <BrandbookIndex
            chapters={chapters}
            active={active}
            className="px-4 pt-8"
            onSelect={(id) => {
              setIndexOpen(false);
              // Let the sheet release scroll-lock before moving.
              window.setTimeout(() => goToChapter(id), 320);
            }}
          />
        </SheetContent>
      </Sheet>

      {canEdit && guideline.id && (
        <BrandIngestButton
          guideline={guideline}
          onSuccess={() => refetchGuideline()}
          openRef={ingestOpenRef}
          className="sr-only"
        />
      )}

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
              onOpenChange={(open) => {
                setIsMockupOpen(open);
                // The dialog saves through the API directly; pull the result in.
                if (!open) refetchGuideline();
              }}
              guideline={guideline}
              saveAs={mockupSaveAs}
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
          {changeLogoOpen && guideline.id && (
            <ChangeLogoDialog
              guideline={guideline}
              open={changeLogoOpen}
              onOpenChange={setChangeLogoOpen}
            />
          )}
        </React.Suspense>
      )}

      {/* Editor room (Liveblocks) — only for editors in edit mode; visitors
          never connect. It wraps ONLY the edit pieces (top-bar status via a
          portal + the editor sheet), so toggling Editar never remounts the
          book or loses the reader's scroll position. */}
      {editing && guideline.id && (
        <BrandRoomProvider guidelineId={guideline.id} guideline={guideline} onSave={handleSave}>
          {editorSlotEl &&
            createPortal(
              <EditorStatus
                guideline={guideline}
                onOpenGap={(ruleId) => {
                  const s = GAP_TO_SECTION[ruleId];
                  if (s === 'figma' && isOwner) setIsShareOpen(true);
                  else if (s) openSection(s);
                }}
              />,
              editorSlotEl
            )}
          {/* The one editor sheet — chapters and "Mais configurações" open it. */}
          <Sheet
            open={activeEditSection !== null}
            onOpenChange={(open) => {
              if (!open) setActiveEditSection(null);
            }}
          >
            <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
              <SheetHeader className="mb-2">
                <SheetTitle className="text-base font-medium">
                  {activeEditSection && t(EDITOR_SECTION_LABEL_KEYS[activeEditSection])}
                </SheetTitle>
              </SheetHeader>
              {activeEditSection && guideline.id && (
                <React.Suspense
                  fallback={
                    <div className="p-6 text-sm text-muted-foreground">{t('common.loading')}</div>
                  }
                >
                  <div className="px-4 pb-8">
                    <PublicSectionEditSheet
                      section={activeEditSection}
                      guidelineId={guideline.id}
                      initialLogos={guideline.logos}
                      initialMedia={guideline.media}
                    />
                  </div>
                </React.Suspense>
              )}
            </SheetContent>
          </Sheet>
        </BrandRoomProvider>
      )}

      {isOwner && guideline.id && (
        <DeleteBrandDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          guidelineId={guideline.id}
          brandName={brandName}
          onDeleted={() => navigate('/brand-guidelines', { replace: true })}
        />
      )}
    </div>
  );
};
