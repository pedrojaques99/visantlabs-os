import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useMotionValueEvent, useScroll } from 'framer-motion';
import { SEO } from '../components/SEO';
import { Button } from '../components/ui/button';
import { useTranslation } from '@/hooks/useTranslation';
import { ArrowRight, Check, Copy, Github, Lock, Terminal } from '@/lib/ui/icons';
import { DUR, EASE_OUT } from '@/lib/ui/motion';
import { LineReveal } from '@/components/visant/line-reveal';
import { GrafoVivo, type Contagem, type Layout } from './atlas/GrafoVivo';

const REPO = 'https://github.com/pedrojaques99/visant-atlas';
const PASSOS = [`git clone ${REPO}\ncd visant-atlas`, 'npm install', 'npm start'];
const LEITURAS: Layout[] = ['constelacao', 'tempo', 'direcao', 'marcas'];
// cenas 3D gravadas com o estúdio de mockups da library (public/atlas/cenas)
const CENAS = ['close-direcao', 'notebook-orbita', 'varredura-tempo', 'phone-constelacao'];

// Entrada só na LP: rolagem de marketing, fora do teto de 300ms das telas de trabalho.
const entra = (delay = 0) => ({
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
  // motion-lint-disable-next-line hardcoded-duration  entrada de marketing na rolagem, fora do teto de UI
  transition: { duration: 0.5, delay, ease: EASE_OUT },
});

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
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-muted hover:text-neutral-100"
      aria-live="polite"
    >
      {ok ? <Check size={14} /> : <Copy size={14} />}
      {ok ? t('atlas.copied') : t('atlas.copy')}
    </button>
  );
};

/** Um passo da leitura: avisa quando chega no meio da tela. */
const Passo: React.FC<{
  i: number;
  onAtivo: (i: number) => void;
  ativo: boolean;
  titulo: string;
  texto: string;
}> = ({ i, onAtivo, ativo, titulo, texto }) => {
  const ref = useRef<HTMLDivElement>(null);
  const visto = useInView(ref, { margin: '-45% 0px -45% 0px' });
  React.useEffect(() => {
    if (visto) onAtivo(i);
  }, [visto, i, onAtivo]);
  return (
    <div ref={ref} className="flex min-h-[70svh] items-center lg:min-h-[85svh]">
      <div
        className={`max-w-sm transition-opacity duration-300 ${ativo ? 'opacity-100' : 'opacity-40'}`}
      >
        <h3 className="text-2xl font-semibold tracking-tight text-neutral-50">{titulo}</h3>
        <p className="mt-3 text-base leading-relaxed text-neutral-400">{texto}</p>
      </div>
    </div>
  );
};

/** O app de verdade em 3D: a tela inteira é o palco e a cena troca conforme a rolagem. */
const Palco: React.FC<{ t: (k: string) => string }> = ({ t }) => {
  const trilho = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const { scrollYProgress } = useScroll({ target: trilho, offset: ['start start', 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (p) =>
    setI(Math.min(CENAS.length - 1, Math.floor(p * CENAS.length)))
  );
  const cena = CENAS[i];
  return (
    <div ref={trilho} style={{ height: `${CENAS.length * 75 + 25}svh` }}>
      <div className="sticky top-0 flex h-[100svh] flex-col items-center justify-center px-6">
        <div className="relative aspect-video w-full max-w-6xl overflow-hidden rounded-2xl bg-neutral-900">
          <AnimatePresence initial={false}>
            <motion.video
              key={cena}
              poster={`/atlas/cenas/${cena}.jpg`}
              muted
              loop
              autoPlay
              playsInline
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.slow, ease: EASE_OUT }}
              className="absolute inset-0 h-full w-full object-cover"
            >
              <source src={`/atlas/cenas/${cena}.webm`} type="video/webm" />
              <source src={`/atlas/cenas/${cena}.mp4`} type="video/mp4" />
            </motion.video>
          </AnimatePresence>
        </div>
        <div className="mt-6 flex w-full max-w-6xl items-center justify-between gap-6">
          <p className="text-sm text-neutral-300" aria-live="polite">
            {t(`atlas.scenes.${i}`)}
          </p>
          <div className="flex gap-1.5" aria-hidden>
            {CENAS.map((c, k) => (
              <span
                key={c}
                className={`h-1 rounded-full transition-colors ${k === i ? 'w-6 bg-neutral-100' : 'w-1.5 bg-neutral-700'}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const AtlasPage: React.FC = () => {
  const { t, locale } = useTranslation();
  const lang = locale.startsWith('pt') ? 'pt' : 'en';
  const [conta, setConta] = useState<Contagem>({ decisoes: 0, marcas: 0, referencias: 0 });
  const [leitura, setLeitura] = useState(0);
  return (
    <>
      <SEO
        title={t('atlas.seo.title')}
        description={t('atlas.seo.description')}
        image="/atlas/og.png"
      />
      <div className="dark min-h-screen bg-neutral-950 text-foreground" data-vsn-page="atlas">
        {/* ── Abertura: o mapa vivo, tela cheia ─────────────────────────────── */}
        <section className="relative h-[100svh] min-h-[620px] overflow-hidden">
          <GrafoVivo
            lang={lang}
            modo="heroi"
            onContagem={setConta}
            rotuloRefs={t('atlas.refsLabel')}
            className="absolute inset-x-0 top-0 h-[56%] md:inset-0 md:h-full"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-neutral-950 via-neutral-950/70 to-transparent" />
          <p className="pointer-events-none absolute right-6 top-24 hidden text-xs text-neutral-500 md:block">
            {t('atlas.heroHint')}
          </p>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-6 pb-14">
            <LineReveal
              as="h1"
              immediate
              className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight text-neutral-50 sm:text-6xl"
            >
              {t('atlas.title')}
            </LineReveal>
            <motion.p
              {...entra(0.3)}
              className="mt-5 max-w-xl text-base leading-relaxed text-neutral-400"
            >
              {t('atlas.lead')}
            </motion.p>
            <motion.div {...entra(0.4)} className="pointer-events-auto mt-8 flex flex-wrap gap-3">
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
            <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums text-neutral-500">
              <span>
                {conta.decisoes} {t('atlas.countDecisions')}
              </span>
              <span>
                {conta.marcas} {t('atlas.countBrands')}
              </span>
              <span>
                {conta.referencias} {t('atlas.countRefs')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock size={12} /> {t('atlas.runs')}
              </span>
            </p>
          </div>
        </section>

        {/* ── Um mapa, quatro leituras: os mesmos nós mudam de lugar ────────── */}
        <section className="relative mx-auto max-w-6xl px-6 pt-24">
          <LineReveal className="max-w-2xl text-2xl font-semibold tracking-tight text-neutral-50 sm:text-4xl">
            {t('atlas.readingsTitle')}
          </LineReveal>
          <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="sticky top-14 z-10 h-[50svh] min-w-0 overflow-hidden bg-neutral-950 lg:top-[12vh] lg:h-[76vh] lg:bg-transparent">
              <GrafoVivo
                lang={lang}
                modo="cena"
                layout={LEITURAS[leitura]}
                rotuloRefs={t('atlas.refsLabel')}
                className="h-full w-full"
              />
            </div>
            <div>
              {LEITURAS.map((l, i) => (
                <Passo
                  key={l}
                  i={i}
                  ativo={leitura === i}
                  onAtivo={setLeitura}
                  titulo={t(`atlas.readings.${l}.title`)}
                  texto={t(`atlas.readings.${l}.body`)}
                />
              ))}
            </div>
          </div>
        </section>

        {/* ── O app de verdade, em 3D ──────────────────────────────────────── */}
        <section className="pt-32">
          <div className="mx-auto max-w-6xl px-6">
            <LineReveal className="max-w-2xl text-2xl font-semibold tracking-tight text-neutral-50 sm:text-4xl">
              {t('atlas.appTitle')}
            </LineReveal>
            <motion.p {...entra(0.1)} className="mt-4 max-w-xl text-neutral-400">
              {t('atlas.appLead')}
            </motion.p>
          </div>
          <Palco t={t} />
        </section>

        {/* ── Instalar ──────────────────────────────────────────────────────── */}
        <section id="instalar" className="mx-auto max-w-3xl scroll-mt-24 px-6 pb-32 pt-12">
          <LineReveal className="text-2xl font-semibold tracking-tight text-neutral-50 sm:text-4xl">
            {t('atlas.installTitle')}
          </LineReveal>
          <motion.p {...entra(0.05)} className="mt-3 text-neutral-400">
            {t('atlas.installLead')}
          </motion.p>
          <ol className="mt-8 space-y-3">
            {PASSOS.map((cmd, i) => (
              <motion.li
                key={cmd}
                {...entra(0.08 + i * 0.05)}
                className="flex items-start gap-4 rounded-xl border border-border bg-neutral-900/50 p-4"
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
        </section>
      </div>
    </>
  );
};

export default AtlasPage;
