import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useInView, useReducedMotion } from 'framer-motion';
import { SEO } from '../components/SEO';
import { Button } from '../components/ui/button';
import { useTranslation } from '@/hooks/useTranslation';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Github,
  Lock,
  Plus,
  Sparkles,
  Terminal,
} from '@/lib/ui/icons';
import { EASE_OUT, DUR } from '@/lib/ui/motion';
import { Constelacao, Glifo } from './atlas/Constelacao';
import {
  CAMADAS,
  CASOS,
  NOMES_RAMO,
  PROJETO,
  RAMOS,
  REELS,
  SUGESTOES,
  type Folha,
  type Sugestao,
} from './atlas/atlasHistorias';
import type { Txt } from './atlas/atlasDemo';

const REPO = 'https://github.com/pedrojaques99/visant-atlas';
const PASSOS = [`git clone ${REPO}\ncd visant-atlas`, 'npm install', 'npm start'];
const TROCA_CASO_MS = 9000; // a abertura anda sozinha até a pessoa tocar nela
const TROCA_CAMADA_MS = 2600;

// Entrada só na LP: rolagem de marketing, fora do teto de 300ms das telas de trabalho.
const entra = (delay = 0) => ({
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  transition: { duration: 0.5, delay, ease: EASE_OUT },
});
const troca = { duration: DUR.base, ease: EASE_OUT };

const Copiar: React.FC<{ texto: string; t: (k: string) => string }> = ({ texto, t }) => {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(texto).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1400);
        })
      }
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-white/5 hover:text-neutral-100"
      aria-live="polite"
    >
      {ok ? <Check size={14} /> : <Copy size={14} />}
      {ok ? t('atlas.copied') : t('atlas.copy')}
    </button>
  );
};

/** Título de seção: o mesmo em toda a página. */
const Titulo: React.FC<{ children: React.ReactNode; lead?: string }> = ({ children, lead }) => (
  <>
    <motion.h2
      {...entra()}
      className="max-w-2xl text-2xl font-semibold tracking-tight text-neutral-50 sm:text-3xl"
    >
      {children}
    </motion.h2>
    {lead && (
      <motion.p {...entra(0.05)} className="mt-3 max-w-2xl text-neutral-400">
        {lead}
      </motion.p>
    )}
  </>
);

// ── Abertura: casos de uso em slideshow ─────────────────────────────────────
const Casos: React.FC<{ lang: 'pt' | 'en'; t: (k: string) => string }> = ({ lang, t }) => {
  const [i, setI] = useState(0);
  const [mexeu, setMexeu] = useState(false);
  const [ativo, setAtivo] = useState<string | null>('d-areia');
  const ref = useRef<HTMLDivElement>(null);
  const visto = useInView(ref, { margin: '-20%' });
  const calmo = useReducedMotion();
  const caso = CASOS[i];
  const ir = (d: number) => {
    setMexeu(true);
    setI((x) => (x + d + CASOS.length) % CASOS.length);
  };

  useEffect(() => {
    if (mexeu || calmo || !visto) return;
    const id = setTimeout(() => setI((x) => (x + 1) % CASOS.length), TROCA_CASO_MS);
    return () => clearTimeout(id);
  }, [i, mexeu, calmo, visto]);

  return (
    <div ref={ref} onPointerDown={() => setMexeu(true)}>
      <div className="mb-4 flex items-center gap-3">
        <Button
          variant="subtle"
          size="icon"
          className="rounded-full"
          onClick={() => ir(-1)}
          aria-label={t('atlas.casesPrev')}
        >
          <ChevronLeft size={16} />
        </Button>
        <Button
          variant="subtle"
          size="icon"
          className="rounded-full"
          onClick={() => ir(1)}
          aria-label={t('atlas.casesNext')}
        >
          <ChevronRight size={16} />
        </Button>
        <p className="text-sm text-neutral-300" aria-live="polite">
          {caso.titulo[lang]}
          <span className="ml-2 text-neutral-500">
            {i + 1}/{CASOS.length}
          </span>
        </p>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={caso.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={troca}
        >
          <div className="mb-4 rounded-xl border border-white/10 bg-neutral-900/60 p-4">
            <p className="text-base text-neutral-100">{caso.fala[lang]}</p>
            <p className="mt-1 text-xs text-neutral-500">{caso.quem[lang]}</p>
          </div>
          {caso.id === 'mudou' ? (
            <Constelacao lang={lang} ativo={ativo} onAtivo={setAtivo} t={t} />
          ) : (
            <div className="grid gap-3 rounded-xl border border-white/10 bg-neutral-900/40 p-5 sm:p-8">
              {caso.fatos.map((f, k) => (
                <motion.div
                  key={k}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ ...troca, delay: 0.08 * k }}
                  className="flex items-center gap-3"
                >
                  <Glifo tipo={f.tipo} nome="Davi Rocha" size={22} />
                  <span
                    className={
                      f.tipo === 'trocada' ? 'text-neutral-500 line-through' : 'text-neutral-200'
                    }
                  >
                    {f.texto[lang]}
                  </span>
                </motion.div>
              ))}
            </div>
          )}
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-300">
            {caso.desfecho[lang]}
          </p>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

// ── Anatomia: as camadas de uma decisão, acendendo uma de cada vez ──────────
const Anatomia: React.FC<{ lang: 'pt' | 'en' }> = ({ lang }) => {
  const [k, setK] = useState(0);
  const [mao, setMao] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const visto = useInView(ref, { margin: '-25%' });
  const calmo = useReducedMotion();
  useEffect(() => {
    if (mao || calmo || !visto) return;
    const id = setTimeout(() => setK((x) => (x + 1) % CAMADAS.length), TROCA_CAMADA_MS);
    return () => clearTimeout(id);
  }, [k, mao, calmo, visto]);
  const escolhe = (n: number) => {
    setMao(true);
    setK(n);
  };
  // isométrico: cada camada é um losango; a de baixo é a fala, a de cima a peça
  const Y = (n: number) => 250 - n * 52;

  return (
    <div
      ref={ref}
      className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center"
    >
      <svg
        viewBox="0 0 480 330"
        className="w-full"
        role="img"
        aria-label={CAMADAS.map((c) => c.nome[lang]).join(', ')}
      >
        <line
          x1="240"
          y1={Y(4)}
          x2="240"
          y2={Y(0)}
          stroke="white"
          strokeOpacity={0.18}
          strokeDasharray="3 4"
        />
        {/* a camada acesa é desenhada por último, pra ficar por cima das outras */}
        {[...CAMADAS.keys()]
          .filter((n) => n !== k)
          .concat(k)
          .map((n) => {
            const c = CAMADAS[n];
            const aceso = n === k;
            return (
              <g
                key={n}
                transform={`translate(240 ${Y(n)})`}
                onPointerEnter={() => escolhe(n)}
                className="cursor-pointer"
              >
                <motion.path
                  d="M -200 0 L 0 -56 L 200 0 L 0 56 Z"
                  animate={{
                    fillOpacity: aceso ? 0.16 : 0.04,
                    strokeOpacity: aceso ? 0.9 : 0.25,
                    y: aceso ? -6 : 0,
                  }}
                  transition={troca}
                  fill={c.cor}
                  stroke={c.cor}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
      </svg>
      <ol className="space-y-2">
        {CAMADAS.map((c, n) => (
          <li key={n}>
            <button
              type="button"
              onClick={() => escolhe(n)}
              onPointerEnter={() => escolhe(n)}
              aria-pressed={n === k}
              className="flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors hover:bg-white/5 aria-pressed:bg-white/5"
            >
              <Glifo tipo={c.tipo} nome="Davi Rocha" size={22} />
              <span>
                <span
                  className="block font-semibold"
                  style={{ color: n === k ? c.cor : undefined }}
                >
                  {c.nome[lang]}
                </span>
                <AnimatePresence initial={false}>
                  {n === k && (
                    <motion.span
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={troca}
                      className="mt-1 block text-sm text-neutral-400"
                    >
                      {c.detalhe[lang]}
                    </motion.span>
                  )}
                </AnimatePresence>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
};

// ── Árvore de direção de arte: a visão Direção do Atlas, funcionando na página ──
const Arvore: React.FC<{ lang: 'pt' | 'en'; t: (k: string) => string }> = ({ lang, t }) => {
  const [aceitas, setAceitas] = useState<Sugestao[]>([]);
  const [fila, setFila] = useState<Sugestao[]>(SUGESTOES.slice(0, 1));
  const [proxima, setProxima] = useState(1);
  const [lendo, setLendo] = useState(false);
  const tx = (x: Txt) => x[lang];

  const sugerir = () => {
    if (lendo || proxima >= SUGESTOES.length) return;
    setLendo(true);
    setTimeout(() => {
      setFila((f) => [...f, SUGESTOES[proxima]]);
      setProxima((p) => p + 1);
      setLendo(false);
    }, 900);
  };
  const decidir = (s: Sugestao, aceita: boolean) => {
    setFila((f) => f.filter((x) => x.id !== s.id));
    if (aceita) setAceitas((a) => [...a, s]);
  };

  // os ramos da marca + os que uma sugestão abriu; o que segue vazio aparece como lacuna
  const ids = [
    ...new Set([
      ...RAMOS.map((r) => r.id),
      ...aceitas.map((s) => s.ramo),
      ...fila.map((s) => s.ramo),
    ]),
  ];
  const ordem = Object.keys(NOMES_RAMO);
  ids.sort((a, b) => ordem.indexOf(a) - ordem.indexOf(b));
  const lacunas = ordem.filter((id) => id !== 'conceito' && !ids.includes(id));
  const folhasDe = (id: string): Folha[] => [
    ...(RAMOS.find((r) => r.id === id)?.folhas ?? []),
    ...aceitas
      .filter((s) => s.ramo === id)
      .map((s) => ({ id: s.id, tipo: 'gosto' as const, titulo: s.titulo, texto: s.texto })),
  ];

  return (
    <div className="mt-10 rounded-xl border border-white/10 bg-neutral-900/40 p-5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-lg font-semibold text-neutral-50">Orla Coffee</p>
          <p className="text-sm text-neutral-400">{t('atlas.treeConcept')}</p>
        </div>
        <Button
          variant="brand"
          className="rounded-full"
          onClick={sugerir}
          disabled={lendo || proxima >= SUGESTOES.length}
        >
          <Sparkles size={15} /> {lendo ? t('atlas.treeThinking') : t('atlas.treeSuggest')}
        </Button>
      </div>
      <div className="relative mt-6 border-l border-white/10 pl-5">
        {ids.map((id) => {
          const sugs = fila.filter((s) => s.ramo === id);
          return (
            <motion.section
              key={id}
              layout
              transition={troca}
              className="relative pb-6 last:pb-0 md:grid md:grid-cols-[140px_minmax(0,1fr)] md:gap-4"
            >
              <span className="absolute -left-5 top-3 h-px w-4 bg-white/10" aria-hidden />
              <p className="mb-2 pt-1 text-sm font-semibold text-neutral-200 md:mb-0">
                {tx(NOMES_RAMO[id])}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <AnimatePresence initial={false}>
                  {folhasDe(id).map((f) => (
                    <motion.div
                      key={f.id}
                      layout
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={troca}
                      className="flex gap-3 rounded-xl bg-neutral-900 p-3"
                    >
                      <Glifo tipo={f.tipo} size={18} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-neutral-100">{tx(f.titulo)}</p>
                        {f.texto && <p className="text-xs text-neutral-400">{tx(f.texto)}</p>}
                        {f.tipo === 'veto' && (
                          <p className="mt-1 text-xs text-destructive">{t('atlas.treeRule')}</p>
                        )}
                      </div>
                    </motion.div>
                  ))}
                  {sugs.map((s) => (
                    <motion.div
                      key={s.id}
                      layout
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={troca}
                      className="flex gap-3 rounded-xl border border-dashed border-white/30 bg-neutral-900 p-3"
                    >
                      <Sparkles size={16} className="mt-0.5 shrink-0 text-neutral-200" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-neutral-100">{tx(s.titulo)}</p>
                        <p className="text-xs text-neutral-400">{tx(s.texto)}</p>
                        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
                          {t('atlas.treeFrom')}
                          {s.base.map((b) => (
                            <span
                              key={b.en}
                              className="rounded-full bg-white/5 px-2 py-0.5 text-neutral-300"
                            >
                              {tx(b)}
                            </span>
                          ))}
                        </p>
                        <div className="mt-3 flex gap-2">
                          <Button
                            size="sm"
                            className="rounded-full"
                            onClick={() => decidir(s, true)}
                          >
                            {t('atlas.treeAccept')}
                          </Button>
                          <Button
                            size="sm"
                            variant="subtle"
                            className="rounded-full"
                            onClick={() => decidir(s, false)}
                          >
                            {t('atlas.treeDiscard')}
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </motion.section>
          );
        })}
        {lacunas.length > 0 && (
          <section className="relative pt-2 md:grid md:grid-cols-[140px_minmax(0,1fr)] md:gap-4">
            <span className="absolute -left-5 top-4 h-px w-4 bg-white/10" aria-hidden />
            <p className="mb-2 pt-1 text-sm text-neutral-500 md:mb-0">
              {t('atlas.treeNoDirection')}
            </p>
            <div className="flex flex-wrap gap-2">
              {lacunas.map((id) => (
                <span
                  key={id}
                  className="inline-flex items-center gap-1 rounded-full bg-white/5 px-3 py-1 text-xs text-neutral-400"
                >
                  <Plus size={12} /> {tx(NOMES_RAMO[id])}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

// ── Vídeo que toca só quando aparece na tela ────────────────────────────────
const Reel: React.FC<{ id: string; titulo: string; lang: 'pt' | 'en' }> = ({
  id,
  titulo,
  lang,
}) => {
  const ref = useRef<HTMLVideoElement>(null);
  const visto = useInView(ref, { margin: '-15%' });
  const calmo = useReducedMotion();
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (visto && !calmo) v.play().catch(() => undefined);
    else v.pause();
  }, [visto, calmo]);
  const base = `/atlas/reels/${id}-${lang}`;
  return (
    <figure>
      <video
        ref={ref}
        poster={`${base}-poster.jpg`}
        muted
        loop
        playsInline
        preload="none"
        aria-label={titulo}
        className="aspect-[1.6] w-full rounded-xl border border-white/10 bg-neutral-900 object-cover object-left-top"
      >
        <source src={`${base}.webm`} type="video/webm" />
        <source src={`${base}.mp4`} type="video/mp4" />
      </video>
      <figcaption className="mt-2 text-sm text-neutral-400">{titulo}</figcaption>
    </figure>
  );
};

export const AtlasPage: React.FC = () => {
  const { t, locale } = useTranslation();
  const lang = locale.startsWith('pt') ? 'pt' : 'en';

  return (
    <>
      <SEO
        title={t('atlas.seo.title')}
        description={t('atlas.seo.description')}
        image="/atlas/og.png"
      />
      <div className="dark min-h-screen bg-neutral-950 text-foreground" data-vsn-page="atlas">
        {/* ── Abertura: a promessa e os casos de uso ────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 pb-20 pt-24">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-end lg:gap-16">
            <motion.h1
              {...entra()}
              className="text-4xl font-semibold leading-[1.05] tracking-tight text-neutral-50 sm:text-6xl"
            >
              {t('atlas.title')}
            </motion.h1>
            <div>
              <motion.p
                {...entra(0.05)}
                className="max-w-md text-base leading-relaxed text-neutral-400"
              >
                {t('atlas.lead')}
              </motion.p>
              <motion.div {...entra(0.1)} className="mt-8 flex flex-wrap gap-3">
                <Button asChild variant="brand" size="lg" className="rounded-full">
                  <a href="#instalar">
                    {t('atlas.ctaInstall')} <ArrowRight size={16} />
                  </a>
                </Button>
                <Button asChild variant="subtle" size="lg" className="rounded-full">
                  <a href={REPO} target="_blank" rel="noreferrer">
                    <Github size={16} /> {t('atlas.ctaGithub')}
                  </a>
                </Button>
              </motion.div>
              <motion.p
                {...entra(0.15)}
                className="mt-4 flex items-center gap-2 text-xs text-neutral-500"
              >
                <Lock size={13} /> {t('atlas.runs')}
              </motion.p>
            </div>
          </div>
          <motion.div {...entra(0.1)} className="mt-14">
            <Casos lang={lang} t={t} />
          </motion.div>
        </section>

        {/* ── Um projeto do começo ao fim ───────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <Titulo lead={t('atlas.projectLead')}>{t('atlas.projectTitle')}</Titulo>
          <ol className="relative mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PROJETO.map((p, i) => (
              <motion.li
                key={i}
                {...entra(i * 0.06)}
                className="flex flex-col gap-3 rounded-xl border border-white/10 bg-neutral-900/40 p-5"
              >
                <Glifo tipo={p.tipo} size={26} />
                <p className="font-semibold text-neutral-100">{p.titulo[lang]}</p>
                <p className="text-sm text-neutral-400">{p.texto[lang]}</p>
              </motion.li>
            ))}
          </ol>
        </section>

        {/* ── Anatomia de uma decisão ───────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <Titulo lead={t('atlas.anatomyLead')}>{t('atlas.anatomyTitle')}</Titulo>
          <Anatomia lang={lang} />
        </section>

        {/* ── Árvore de direção de arte ─────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <Titulo lead={t('atlas.treeLead')}>{t('atlas.treeTitle')}</Titulo>
          <Arvore lang={lang} t={t} />
        </section>

        {/* ── O app de verdade, em vídeo ────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <Titulo>{t('atlas.reelsTitle')}</Titulo>
          <div className="mt-10 grid gap-6 sm:grid-cols-2">
            {REELS.map((r) => (
              <Reel key={r.id} id={r.id} titulo={r.titulo[lang]} lang={lang} />
            ))}
          </div>
        </section>

        {/* ── Instalar ────────────────────────────────────────────────────── */}
        <section id="instalar" className="mx-auto max-w-3xl scroll-mt-24 px-6 pb-32 pt-20">
          <Titulo lead={t('atlas.installLead')}>{t('atlas.installTitle')}</Titulo>
          <ol className="mt-8 space-y-3">
            {PASSOS.map((cmd, i) => (
              <motion.li
                key={cmd}
                {...entra(0.08 + i * 0.05)}
                className="flex items-start gap-4 rounded-xl border border-white/10 bg-neutral-900/50 p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-neutral-400">{t(`atlas.steps.${i}`)}</p>
                  <pre className="mt-1 overflow-x-auto whitespace-pre font-redhatmono text-sm text-neutral-100">
                    <Terminal size={13} className="mr-2 inline text-neutral-500" />
                    {cmd}
                  </pre>
                </div>
                <Copiar texto={cmd} t={t} />
              </motion.li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-neutral-500">{t('atlas.doctor')}</p>
          <p className="mt-2 text-sm text-neutral-500">{t('atlas.privacy')}</p>
          <div className="mt-8">
            <Button asChild variant="subtle" size="lg" className="rounded-full">
              <a href={REPO} target="_blank" rel="noreferrer">
                <Github size={16} /> {t('atlas.ctaGithub')}
              </a>
            </Button>
          </div>
        </section>
      </div>
    </>
  );
};

export default AtlasPage;
