import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Navigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronRight, ExternalLink, Image as ImageIcon } from '@/lib/ui/icons';
import { Button } from '@/components/ui/button';
import { GlitchLoader } from '@/components/ui/GlitchLoader';
import { DemoBrandBanner } from '@/components/onboarding/DemoBrandBanner';
import { BrandAvatar } from '@/components/brand/BrandAvatar';
import { extractBrandTheme } from '@/components/brand/BrandReadOnlyView';
import { useTheme } from '@/hooks/useTheme';
import { useQueryClient } from '@tanstack/react-query';
import { BRAND_GUIDELINE_KEYS, useBrandGuideline } from '@/hooks/queries/useBrandGuidelines';
import { useActiveBrand } from '@/contexts/ActiveBrandContext';
import { useBrandMockups } from '@/hooks/queries/useBrandMockups';
import { useConnectBrandToAI } from '@/hooks/useConnectBrandToAI';
import { readCachedSeasonal } from '@/hooks/useBrandSuggestions';
import { useTranslation } from '@/hooks/useTranslation';
import { computeBrandCompleteness, completenessLevel } from '@/lib/brandCompleteness';
import { brandGapHint } from '@/lib/brandGapHints';
import { selectBrandVoice } from '@/lib/brandVoice';
import { lazyWithRetry } from '@/utils/lazyWithRetry';
import { cn } from '@/lib/utils';
import { glassSurface } from '@/lib/ui/glass';
import { hoverReveal } from '@/lib/ui/hoverReveal';
import { BrandSummary } from '@/components/cockpit/BrandSummary';
import { IdCard } from '@/components/ui/id-card';
import { Swatch } from '@/components/brand/brandbook/Swatch';
import { fontFamilyOf } from '@/components/brand/brand-shared-config';

// Mockup generator dialog — owner-only, loaded on demand (same as brand view).
const BrandMockupDialog = lazyWithRetry(() =>
  import('@/components/brand/guidelines/BrandMockupDialog').then((m) => ({
    default: m.BrandMockupDialog,
  }))
);

// Interactive band (ideias sazonais + connect-to-AI) — reusado da view pública
// (SSoT). Substitui o painel de "Sugestões" próprio do cockpit (era duplicação).
const BrandInteractivePanel = lazyWithRetry(() =>
  import('@/components/brand/BrandInteractivePanel').then((m) => ({
    default: m.BrandInteractivePanel,
  }))
);

// Feed de mockups on-brand grátis (render no browser via Scene Packages) — on demand
// pra manter o engine PSD fora do bundle inicial do cockpit.
const SurpriseMockupHero = lazyWithRetry(() =>
  import('@/components/cockpit/SurpriseMockupHero').then((m) => ({
    default: m.SurpriseMockupHero,
  }))
);

// Trocar logo principal (upload / da media / promover existente) — on demand.
const ShareGuidelineDialog = lazyWithRetry(() =>
  import('@/components/brand/guidelines/ShareGuidelineDialog').then((m) => ({
    default: m.ShareGuidelineDialog,
  }))
);
const ChangeLogoDialog = lazyWithRetry(() =>
  import('@/components/brand/ChangeLogoDialog').then((m) => ({
    default: m.ChangeLogoDialog,
  }))
);

/**
 * Home cockpit (plano Revenue-Centric §4, FEATURE_COCKPIT): the logged-in home
 * becomes "your brand and its work in progress" instead of an app launcher.
 * Composes EXISTING data only — brand list, campaigns, creative projects and
 * the shared seasonal-suggestions hook. Zero new endpoints.
 *
 * Layout: brand hero header (avatar + name + palette strip) over a dense
 * bento grid — work-in-progress (2 cols, rich empty state with concrete CTAs),
 * connect-your-AI bento (visual sibling of BrandInteractivePanel §B), and a
 * suggestions card whose loading/error states stay inside the card frame.
 * Shortcuts collapse into a compact footer row.
 */

/**
 * UM nível de caixa (plano COCKPIT-IDCARD §2): só o crachá e as miniaturas têm
 * moldura. As seções são blocos sem moldura — título + espaço, como o "Próximo
 * passo" — porque painel de vidro em volta de painel de vidro era o que fazia a
 * tela ler como caixa dentro de caixa.
 */
const sectionTitleCls = 'text-sm font-medium tracking-tight text-foreground';

/** Media thumbnail — the one framed thing below the ID card. */
const tileCls = cn('rounded-xl', glassSurface.tile);

/** Palette dots on the ID card: enough to recognise the brand, one row. */
const MAX_HERO_DOTS = 8;

export const BrandCockpit: React.FC = () => {
  const { t, tOr } = useTranslation();
  const navigate = useNavigate();

  // Marca ativa vem do SSoT global (ActiveBrandContext) — o cockpit não gere
  // mais o estado/localStorage localmente. O rail e o hero ficam em sincronia.
  const {
    brands: activeBrands,
    activeBrand,
    setActiveBrand,
    isLoading: brandsLoading,
  } = useActiveBrand();
  // Id em variável própria: os callbacks abaixo dependem só DELE. Lendo
  // `activeBrand?.id` lá dentro, o React Compiler infere o objeto inteiro como
  // dependência, não bate com a lista manual e desiste de otimizar o componente.
  const activeBrandId = activeBrand?.id;
  const hasBrand = !!activeBrandId;

  // ── A marca do cockpit vive na URL (`/cockpit/:brandId`) ───────────────────
  // Quem manda muda conforme a origem, e é isso que evita o pinga-pong:
  //  · rota nova (link colado, voltar do histórico) → a URL manda, e ela
  //    empurra a marca ativa;
  //  · rota já sincronizada e a ativa mudou (switcher do topo) → o contexto
  //    manda, e a URL segue.
  // `lastRoute` é o que diferencia os dois casos.
  const { brandId: routeBrandId } = useParams<{ brandId: string }>();
  const lastRoute = useRef<string | undefined>(undefined);
  // The brand that was active when the URL took over. Until the context reports the URL's brand,
  // seeing that old value again is NOT the user switching back: a re-run of this effect (StrictMode,
  // a render before the context update lands) used to bounce a pasted /cockpit/X link to the old brand.
  const staleActive = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!routeBrandId) return;
    if (routeBrandId !== lastRoute.current) {
      lastRoute.current = routeBrandId;
      staleActive.current = activeBrandId ?? undefined;
      if (routeBrandId !== activeBrandId) setActiveBrand(routeBrandId);
      return;
    }
    if (activeBrandId === routeBrandId) {
      staleActive.current = undefined; // in sync: from here on the switcher leads
      return;
    }
    if (activeBrandId && activeBrandId !== staleActive.current) {
      navigate(`/cockpit/${activeBrandId}`, { replace: true });
    }
  }, [routeBrandId, activeBrandId, setActiveBrand, navigate]);

  // Full guideline detail (colors, logos) for the hero — list rows are the
  // placeholder, so the header renders instantly and enriches when it lands.
  const {
    data: brandQueryData,
    isPlaceholderData: brandIsPlaceholder,
    isError: brandDetailError,
    refetch: refetchBrandDetail,
  } = useBrandGuideline(activeBrand?.id);
  // O placeholder é a linha da LISTAGEM (sem strategy/typography): serve pro
  // hero abrir na hora, mas não pode passar por detalhe — o brandbook diria
  // "sem fontes" pra uma marca que tem seis.
  const brandDetail = brandIsPlaceholder ? undefined : brandQueryData;
  const heroBrand = brandQueryData ?? activeBrand;
  const brandName = heroBrand?.identity?.name || heroBrand?.name || '';

  // Tema da marca (accent contrast-safe) — MESMO cálculo da view pública. Sem
  // isso o BrandInteractivePanel usa o `--accent` default e os botões saem cinza
  // ("Connect to your AI" morto) em vez da cor da marca.
  const { theme } = useTheme();
  const brandVars = useMemo(() => {
    const bt = extractBrandTheme(heroBrand, theme);
    return {
      '--accent': bt.accent,
      '--accent-rgb': bt.accentRgb,
      '--accent-text': bt.accentText,
      '--brand-bg': bt.bg,
      '--brand-surface': bt.surface,
      '--brand-text': bt.text,
    } as React.CSSProperties;
  }, [heroBrand, theme]);

  // ── O que o crachá mostra: paleta, famílias, voz ──────────────────────────
  // A capa de 160px saiu (plano COCKPIT-IDCARD §2): o topo virou um crachá.
  // Tudo vem do DETALHE: o placeholder da listagem não traz tipografia nem
  // estratégia, e o crachá diria "a definir" pra uma marca que tem seis fontes.
  const heroColors = useMemo(() => {
    const seen = new Set<string>();
    return [...(brandDetail?.colors ?? [])]
      .sort((a, b) => (a.usageRank ?? 99) - (b.usageRank ?? 99))
      .filter((c) => {
        const hex = c.hex?.toLowerCase();
        if (!hex || seen.has(hex)) return false;
        seen.add(hex);
        return true;
      });
  }, [brandDetail]);
  const heroFonts = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const f of brandDetail?.typography ?? []) {
      const fam = fontFamilyOf(f);
      if (!fam || seen.has(fam.toLowerCase())) continue;
      seen.add(fam.toLowerCase());
      out.push(fam);
    }
    return out.slice(0, 2);
  }, [brandDetail]);
  // Voz em duas palavras: os valores de voz nomeados; sem eles, a primeira
  // oração do tom escrito ("Warm and unhurried, like…" → "Warm and unhurried").
  const heroVoice = useMemo(() => {
    const values = (brandDetail?.strategy?.voiceValues ?? [])
      .map((v) => v.title)
      .filter(Boolean)
      .slice(0, 2);
    if (values.length) return values.join(' · ');
    return (brandDetail?.guidelines?.voice ?? '').split(/[,.;:\n]/)[0].trim();
  }, [brandDetail]);
  // Thumb que falha some da galeria em vez de virar ícone de imagem quebrada.
  const [failedThumbs, setFailedThumbs] = useState<Set<string>>(() => new Set());

  // "Em andamento" saiu daqui. Ele era montado de `/campaigns` + `/create`, as
  // duas superfícies em alphatest — o cockpit era a vitrine principal delas.
  // O lugar dele na grade agora é a coluna de estado do portfólio, que é o que
  // "portfólio visível" pedia (plano COCKPIT-BRAND-PANEL §1).

  // Per-brand output gallery — every generated mockup persists against the brand.
  // `isError` agora é ALCANÇÁVEL (o mockupApi parou de engolir erro HTTP em []).
  // Sem consumir aqui, uma falha some com a seção inteira em silêncio — que é
  // exatamente o silent-empty que acabamos de matar na camada de serviço.
  const {
    data: brandMockups = [],
    isError: mockupsError,
    refetch: refetchMockups,
  } = useBrandMockups(activeBrandId, hasBrand);
  const [mockupPrompt, setMockupPrompt] = useState<string | undefined>(undefined);
  const [isMockupOpen, setIsMockupOpen] = useState(false);
  const [changeLogoOpen, setChangeLogoOpen] = useState(false);
  // Mockups grátis nasce FECHADO: ele renderiza cena PSD no browser e busca
  // imagem de fora. Ninguém abriu o cockpit pra isso, então trabalhar antes de
  // alguém pedir é gastar rede e meia dobra. Vira convite de uma linha.
  const [freeMockupsOpen, setFreeMockupsOpen] = useState(false);

  // "Próximo passo" é colapsável e PERSISTE fechado (o card SISTEMA % já mostra o
  // progresso; quem fechou não quer ser incomodado de novo). Global por usuário.
  const [nbaCollapsed, setNbaCollapsed] = useState(
    () => typeof window !== 'undefined' && localStorage.getItem('vsn_cockpit_nba_collapsed') === '1'
  );
  const toggleNba = useCallback(() => {
    setNbaCollapsed((prev) => {
      const v = !prev;
      if (typeof window !== 'undefined')
        localStorage.setItem('vsn_cockpit_nba_collapsed', v ? '1' : '0');
      return v;
    });
  }, []);

  // Connect-to-AI — mesmo hook da view pública (SSoT). O BrandInteractivePanel
  // (que substituiu o painel de sugestões) consome isto; se a marca não é
  // compartilhável, o fallback abre a marca pra compartilhar antes de mintar o link.
  const { connecting, connect } = useConnectBrandToAI();
  // No public link yet → open the SHARE flow right here (it mints the link).
  // Before, it navigated to the guideline view, which opened nothing: a dead end.
  const [shareOpen, setShareOpen] = useState(false);
  const qc = useQueryClient();
  const handleConnect = useCallback(async () => {
    await connect(heroBrand?.publicSlug, () => setShareOpen(true));
  }, [connect, heroBrand?.publicSlug]);

  // ── Brand Depth — the "save file" of the brand: how deep the guideline is,
  // from the same completeness scorer the grid uses. Deterministic, zero backend.
  // A deeper brand = better MCP ammunition for every generation surface.
  const depthReport = useMemo(() => computeBrandCompleteness(brandDetail ?? null), [brandDetail]);
  const depthLevel = useMemo(() => completenessLevel(depthReport.score), [depthReport.score]);
  // Sem o detalhe ainda, o scorer daria TUDO como faltando: a lista piscaria
  // cheia antes de a marca chegar.
  const nextActions = useMemo(
    () =>
      brandDetail ? [...depthReport.missing].sort((a, b) => b.weight - a.weight).slice(0, 3) : [],
    [brandDetail, depthReport.missing]
  );
  const openGuideline = useCallback(
    () => navigate(activeBrandId ? `/brand-guidelines?id=${activeBrandId}` : '/brand-guidelines'),
    [navigate, activeBrandId]
  );

  // ── A voz: a linha que só vale pra ESTA marca, hoje ────────────────────────
  // Determinística (plano §2.1): zero LLM, zero `usage_record`, zero request
  // novo. Tudo vem de dado que o cockpit já carregou.
  //
  // `now` congelado na montagem. Solto no corpo do memo, `Date.now()` faria a
  // frase recalcular a cada render (e o lint de pureza reprova, com razão).
  // Inicializador preguiçoso de `useState` roda uma vez e nunca mais.
  const [now] = useState(() => Date.now());
  const voice = useMemo(() => {
    // Falha de carga dos mockups não pode virar "nunca produziu nada" — é a
    // mentira clássica de silent-empty, agora na frase mais visível da tela.
    if (!brandDetail || mockupsError) return null;
    // Com a lista "Próximo passo" aberta, a voz não repete o primeiro item dela.
    const topGap = nbaCollapsed ? nextActions[0] : undefined;
    return selectBrandVoice({
      brandName,
      hasLogo: (heroBrand?.logos?.length ?? 0) > 0,
      isConnected: !!(heroBrand?.isPublic || heroBrand?.publicSlug),
      completeness: depthReport.score,
      topGapLabel: topGap ? tOr(`brandCompleteness.${topGap.id}`, topGap.label) : null,
      pieceCount: brandMockups.length,
      lastPieceAt: brandMockups[0]?.createdAt ?? null,
      seasonal: readCachedSeasonal(activeBrandId),
      now,
    });
  }, [
    brandDetail,
    mockupsError,
    nextActions,
    nbaCollapsed,
    brandName,
    heroBrand,
    depthReport.score,
    brandMockups,
    activeBrandId,
    now,
    tOr,
  ]);

  // ── Portfólio: as OUTRAS marcas, com estado próprio ────────────────────────
  // Só o que a LISTAGEM já traz (zero request extra, zero N+1). Sem porcentagem
  // de propósito: a listagem não traz strategy/tokens/guidelines, então o score
  // calculado dela sairia MENOR que o do hero pra mesma marca, e dois números
  // diferentes pro mesmo objeto na mesma tela é bug, não resumo.
  // O portfólio saiu daqui: o grid de marcas virou a home (`/`), e o cockpit
  // é de UMA marca. Trocar de marca é trabalho do switcher no topo.

  const galleryItems = useMemo(
    () => brandMockups.filter((m) => !!m.imageUrl && !failedThumbs.has(m._id)).slice(0, 12),
    [brandMockups, failedThumbs]
  );

  // "Ver guidelines" — abre a rota pública numa nova aba (o que o cliente/mundo vê).
  // Fallback pro editor do dono quando a marca ainda não foi publicada (sem slug).
  const viewPublicGuidelines = useCallback(() => {
    const slug = heroBrand?.publicSlug;
    const url = slug
      ? `/brand/${slug}`
      : activeBrandId
        ? `/brand-guidelines?id=${activeBrandId}`
        : '/brand-guidelines';
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [heroBrand?.publicSlug, activeBrandId]);

  // Fato que falta no crachá: apagado, não em negrito — "a definir" não é dado.
  const notSet = (
    <span className="font-normal text-muted-foreground">{t('cockpit.hero.notSet')}</span>
  );

  // ── Render ──
  // Guard defensivo FORA do AnimatePresence: o HomeRoute já garante marca ativa,
  // mas se cair aqui sem marca, redireciona ANTES de montar o AnimatePresence.
  // Um <Navigate> como filho do AnimatePresence dispara "removeChild" (o Navigate
  // desmonta a rota enquanto o AnimatePresence ainda segura o nó de saída).
  if (!brandsLoading && activeBrands.length === 0) {
    return <Navigate to="/cockpit" replace />;
  }

  return (
    <div
      className="absolute inset-0 z-0 bg-background overflow-y-auto"
      data-vsn-page="home"
      data-vsn-component="BrandCockpit"
    >
      <DemoBrandBanner brandId={activeBrand?.id} />

      <main
        className="relative z-10 w-full px-4 sm:px-6 lg:px-8 pt-8 pb-12 min-h-full flex flex-col"
        data-vsn-region="content"
      >
        <h1 className="sr-only">{t('cockpit.title')}</h1>

        <AnimatePresence mode="wait">
          {brandsLoading ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center py-40 gap-6"
            >
              <GlitchLoader size={40} />
            </motion.div>
          ) : (
            <motion.div
              key="cockpit"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-10 flex-1"
            >
              {/* ── Crachá da marca (`@visant/id-card`) ──
                  Substitui a capa de 160px + o cabeçalho solto: UMA caixa com
                  quem a marca é (logo, nível, nome, a voz de hoje), a paleta em
                  bolinhas e três fatos no rodapé. É a única moldura do topo. ── */}
              <IdCard
                as="section"
                density="compact"
                aria-label={brandName || t('cockpit.title')}
                data-vsn-region="brand-hero"
                className={glassSurface.panel}
                media={
                  // Logo clicável → trocar logo (upload / da media / promover existente).
                  <button
                    onClick={() => setChangeLogoOpen(true)}
                    aria-label={t('cockpit.changeLogo')}
                    title={t('cockpit.changeLogo')}
                    className="relative group block rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <BrandAvatar brand={heroBrand} size={56} rounded="md" className="bg-muted" />
                    <span
                      className={cn(
                        'absolute inset-0 flex items-center justify-center rounded-md bg-background/70',
                        hoverReveal
                      )}
                    >
                      <ImageIcon size={16} className="text-foreground" />
                    </span>
                  </button>
                }
                // Profundidade da marca: só o NOME do nível, sem porcentagem
                // (decisão do dono, 2026-10-06). Abre o editor da marca.
                kicker={
                  brandDetail ? (
                    <button
                      onClick={openGuideline}
                      title={t('cockpit.depth.title')}
                      className="transition-colors hover:text-foreground"
                    >
                      {t(`cockpit.depth.level.${depthLevel.key}`)}
                    </button>
                  ) : undefined
                }
                title={brandName}
                // A voz — a única linha da tela que não serve pra outra marca nem
                // pra outro dia. Determinística, sem IA. Sem ela, a tagline.
                description={
                  voice ? (
                    <span role="status" data-vsn-region="brand-voice">
                      {t(`cockpit.voice.${voice.key}`, voice.params)}
                    </span>
                  ) : (
                    heroBrand?.identity?.tagline || undefined
                  )
                }
                action={
                  <Button
                    variant="surface"
                    size="sm"
                    onClick={viewPublicGuidelines}
                    className="gap-2 font-sans"
                  >
                    <ExternalLink size={14} />
                    {t('cockpit.viewGuidelines')}
                  </Button>
                }
                meta={
                  brandDetail
                    ? [
                        {
                          id: 'colors',
                          label: t('cockpit.hero.colors'),
                          // A paleta em bolinhas É o valor: mostrar a coisa, não a contagem.
                          value: heroColors.length ? (
                            <span
                              className="flex items-center gap-1.5 py-0.5"
                              role="img"
                              aria-label={`${t('cockpit.hero.palette')}: ${heroColors.length}`}
                              style={brandVars}
                            >
                              {heroColors.slice(0, MAX_HERO_DOTS).map((c) => (
                                <Swatch key={c.hex} color={c} variant="dot" size={14} />
                              ))}
                              {heroColors.length > MAX_HERO_DOTS && (
                                <span className="text-xs text-muted-foreground">
                                  +{heroColors.length - MAX_HERO_DOTS}
                                </span>
                              )}
                            </span>
                          ) : (
                            notSet
                          ),
                        },
                        {
                          id: 'fonts',
                          label: t('cockpit.hero.fonts'),
                          value: heroFonts.length ? heroFonts.join(' · ') : notSet,
                        },
                        {
                          id: 'voice',
                          label: t('cockpit.hero.voice'),
                          value: heroVoice || notSet,
                        },
                      ]
                    : undefined
                }
              />

              {/* ── Next Best Action — the gaps that deepen the brand, by weight.
                  Deterministic from the completeness scorer; each opens the guideline. ── */}
              {nextActions.length > 0 ? (
                <section
                  aria-label={t('cockpit.nba.title')}
                  data-vsn-region="next-best-action"
                  className={cn('px-1', !nbaCollapsed && 'pb-1')}
                >
                  <button
                    onClick={toggleNba}
                    aria-expanded={!nbaCollapsed}
                    className="flex items-center justify-between gap-2 w-full text-left group/nba"
                  >
                    <span className="text-sm font-medium tracking-tight text-foreground">
                      {t('cockpit.nba.title')}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground group-hover/nba:text-foreground transition-colors">
                      {nbaCollapsed && <span className="tabular-nums">{nextActions.length}</span>}
                      <ChevronDown
                        size={14}
                        className={cn('transition-transform', nbaCollapsed && '-rotate-90')}
                      />
                    </span>
                  </button>
                  {/* Lista compacta, monocromática, 1 linha por gap — a dica vai no
                      hover (title), não ocupa altura. Sem tile/accent (era slop). */}
                  {!nbaCollapsed && (
                    <ul className="mt-1.5 flex flex-col">
                      {nextActions.map((rule) => (
                        <li key={rule.id}>
                          <button
                            onClick={openGuideline}
                            title={brandGapHint(rule.id, t)}
                            className="group flex items-center justify-between gap-3 w-full py-1.5 text-left border-b border-border last:border-0"
                          >
                            <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors truncate">
                              {tOr(`brandCompleteness.${rule.id}`, rule.label)}
                            </span>
                            <ChevronRight
                              size={12}
                              className="shrink-0 text-muted-foreground group-hover:text-foreground transition-colors"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ) : null}

              {/* ── Brandbook: o que a marca É, num relance (logo, cores, as fontes
                  de verdade carregadas, tom de voz). Substitui a contagem
                  "8 cores · 6 fontes" do card de contexto: mostrar a coisa em
                  vez de quantas tem. ── */}
              {activeBrand?.id && (
                <div style={brandVars}>
                  <BrandSummary
                    className="px-1"
                    guideline={brandDetail}
                    loading={!brandDetail && !brandDetailError}
                    error={brandDetailError}
                    onRetry={() => void refetchBrandDetail()}
                    onOpen={viewPublicGuidelines}
                    onEdit={openGuideline}
                    onAddLogo={() => setChangeLogoOpen(true)}
                  />
                </div>
              )}

              {/* PRODUZIR removido — dedupe: as MAKE SOMETHING cards do
                  BrandInteractivePanel (com o card Mockup) são a ÚNICA superfície
                  de produção agora (outcome-first). Fim da briga de hierarquia. */}

              {/* ── Bandas empilhadas full-width (igual à view pública): work em
                     andamento em cima, BrandInteractivePanel (MAKE SOMETHING +
                     LIVE AI CONTEXT) como faixa larga — ele precisa da largura
                     cheia pras suas 2 colunas internas não espremerem. ── */}
              <div className="flex flex-col gap-10 flex-1">
                {/* ── Produção PRIMEIRO (RCD: o principal aparece atraente antes do
                    resto): MAKE SOMETHING + Mockup + LIVE AI CONTEXT no topo. ── */}
                {activeBrand?.id && (
                  <div style={brandVars}>
                    <React.Suspense fallback={null}>
                      <BrandInteractivePanel
                        guidelineId={activeBrand.id}
                        fullWidth
                        isShared={!!(heroBrand?.isPublic || heroBrand?.publicSlug)}
                        connecting={connecting}
                        onConnect={handleConnect}
                        onGenerate={(p) => {
                          setMockupPrompt(p);
                          setIsMockupOpen(true);
                        }}
                      />
                    </React.Suspense>
                  </div>
                )}

                {/* ── Mockups grátis: colapsado por padrão ──
                    Ele renderiza cena PSD no browser e puxa imagem de fora.
                    Aberto sempre, ocupa meia dobra e trabalha antes de
                    alguém pedir. Vira convite de uma linha; quem quer, abre. ── */}
                {activeBrand?.id && (
                  <section data-vsn-region="free-mockups" className="px-1">
                    <button
                      onClick={() => setFreeMockupsOpen((v) => !v)}
                      aria-expanded={freeMockupsOpen}
                      className="group flex w-full items-center justify-between gap-3 text-left"
                    >
                      <span className={sectionTitleCls}>{t('cockpit.surprise.title')}</span>
                      <ChevronDown
                        size={14}
                        className={cn(
                          'text-muted-foreground transition-transform',
                          !freeMockupsOpen && '-rotate-90'
                        )}
                      />
                    </button>
                    {freeMockupsOpen && (
                      <div className="mt-4">
                        <React.Suspense fallback={null}>
                          {/* `key` obrigatória: o hero guarda em ref um Set de pares já
                              vistos. Sem remontar por marca, os pares da marca A seguem
                              filtrando a paginação da marca B. */}
                          <SurpriseMockupHero
                            key={activeBrand.id}
                            brandId={activeBrand.id}
                            onAddAsset={() => setChangeLogoOpen(true)}
                          />
                        </React.Suspense>
                      </div>
                    )}
                  </section>
                )}
              </div>

              {/* Falha de carga ≠ "nenhum output ainda": estado próprio + retry. */}
              {mockupsError && brandMockups.length === 0 && (
                <section
                  aria-label={t('cockpit.gallery.title')}
                  data-vsn-region="output-gallery"
                  className="px-1 flex items-center justify-between gap-3"
                >
                  <p className="text-xs text-muted-foreground">{t('cockpit.gallery.loadError')}</p>
                  <Button variant="surface" size="xs" onClick={() => void refetchMockups()}>
                    {t('common.retry')}
                  </Button>
                </section>
              )}

              {/* ── Output gallery — every generated asset, persisted per brand ── */}
              {galleryItems.length > 0 && (
                <section
                  aria-label={t('cockpit.gallery.title')}
                  data-vsn-region="output-gallery"
                  className="px-1"
                >
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className={sectionTitleCls}>{t('cockpit.gallery.title')}</span>
                    <Button
                      variant="surface"
                      size="xs"
                      onClick={() => navigate('/my-outputs')}
                      className="gap-1.5"
                    >
                      {t('cockpit.gallery.viewAll')}
                      <ChevronRight size={12} />
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                    {galleryItems.map((m) => (
                      <button
                        key={m._id}
                        onClick={() => navigate('/my-outputs')}
                        title={m.prompt}
                        className={cn(tileCls, 'aspect-square overflow-hidden')}
                      >
                        <img
                          src={m.imageUrl}
                          alt=""
                          loading="lazy"
                          onError={() => setFailedThumbs((prev) => new Set(prev).add(m._id))}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Mockup generator seeded by an inline suggestion (same as brand view). */}
      {isMockupOpen && activeBrand && (
        <React.Suspense fallback={null}>
          <BrandMockupDialog
            open={isMockupOpen}
            onOpenChange={(o: boolean) => {
              setIsMockupOpen(o);
              if (!o) setMockupPrompt(undefined);
            }}
            guideline={activeBrand}
            initialPrompt={mockupPrompt}
          />
        </React.Suspense>
      )}

      {/* Compartilhar — aberto pelo Conectar quando a marca ainda não tem link. */}
      {shareOpen && heroBrand && (
        <React.Suspense fallback={null}>
          <ShareGuidelineDialog
            isOpen={shareOpen}
            onClose={() => setShareOpen(false)}
            guideline={heroBrand}
            onUpdate={(g) => {
              if (g.id) qc.setQueryData(BRAND_GUIDELINE_KEYS.detail(g.id), g);
            }}
          />
        </React.Suspense>
      )}

      {/* Trocar logo principal — upload / da media / promover existente. */}
      {changeLogoOpen && heroBrand && (
        <React.Suspense fallback={null}>
          <ChangeLogoDialog
            guideline={heroBrand}
            open={changeLogoOpen}
            onOpenChange={setChangeLogoOpen}
          />
        </React.Suspense>
      )}
    </div>
  );
};
