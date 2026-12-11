import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { SEO } from '../components/SEO';
import { Button } from '../components/ui/button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { useTranslation } from '@/hooks/useTranslation';
import { ArrowRight, Bot, Check, Copy, Github, Lock, Terminal } from '@/lib/ui/icons';
import { EASE_OUT, DUR } from '@/lib/ui/motion';
import { Constelacao, Glifo, COR_ATLAS, tipoDe, type Tipo } from './atlas/Constelacao';
import { NOS } from './atlas/atlasDemo';

const REPO = 'https://github.com/pedrojaques99/visant-atlas';
const PASSOS = [`git clone ${REPO}\ncd visant-atlas`, 'npm install', 'npm start'];

// Cada tipo de decisão aponta pra um exemplo real do mapa de demo.
const TIPOS: { tipo: Tipo; id: string }[] = [
  { tipo: 'veto', id: 'd-sem-clichê' },
  { tipo: 'gosto', id: 'd-mapa' },
  { tipo: 'aberta', id: 'd-mares' },
  { tipo: 'fonte', id: 'd-ficha' },
];
const VISOES = ['tempo', 'quadro', 'camadas'] as const;
type Visao = (typeof VISOES)[number];

// Entrada só na LP: rolagem de marketing, fora do teto de 300ms das telas de trabalho.
const entra = (delay = 0) => ({
  initial: { opacity: 0, y: 12 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-60px' },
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
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs text-neutral-400 transition-colors hover:bg-white/5 hover:text-neutral-100"
      aria-live="polite"
    >
      {ok ? <Check size={14} /> : <Copy size={14} />}
      {ok ? t('atlas.copied') : t('atlas.copy')}
    </button>
  );
};

export const AtlasPage: React.FC = () => {
  const { t, locale } = useTranslation();
  const lang = locale.startsWith('pt') ? 'pt' : 'en';
  const [ativo, setAtivo] = useState<string | null>(null);
  const [visao, setVisao] = useState<Visao>('tempo');
  const mapaRef = useRef<HTMLDivElement>(null);
  const titulo = (id: string) => NOS.find((n) => n.id === id)!.titulo[lang];

  const verNoMapa = (id: string) => {
    setAtivo(id);
    mapaRef.current?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center',
    });
  };

  return (
    <>
      <SEO
        title={t('atlas.seo.title')}
        description={t('atlas.seo.description')}
        image="/atlas/og.png"
      />
      <div className="dark min-h-screen bg-neutral-950 text-foreground" data-vsn-page="atlas">
        {/* ── Hero: o produto vivo, não uma foto dele ─────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 pb-20 pt-24">
          {/* título de um lado, promessa e ação do outro; o mapa embaixo ocupa a largura toda */}
          <div className="grid gap-8 lg:grid-cols-2 lg:items-end lg:gap-16">
            <div>
              <motion.p {...entra()} className="font-redhatmono text-xs text-neutral-500">
                {t('atlas.eyebrow')}
              </motion.p>
              <motion.h1
                {...entra(0.05)}
                className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight text-neutral-50 sm:text-6xl"
              >
                {t('atlas.title')}
              </motion.h1>
            </div>
            <div>
              <motion.p
                {...entra(0.1)}
                className="max-w-md text-base leading-relaxed text-neutral-400"
              >
                {t('atlas.lead')}
              </motion.p>
              <motion.div {...entra(0.15)} className="mt-8 flex flex-wrap gap-3">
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
                {...entra(0.2)}
                className="mt-4 flex items-center gap-2 text-xs text-neutral-500"
              >
                <Lock size={13} /> {t('atlas.runs')}
              </motion.p>
            </div>
          </div>
          <motion.div {...entra(0.1)} ref={mapaRef} className="mt-14">
            <Constelacao lang={lang} ativo={ativo} onAtivo={setAtivo} t={t} />
          </motion.div>
        </section>

        {/* ── O que fica registrado ───────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <motion.h2
            {...entra()}
            className="text-2xl font-semibold tracking-tight text-neutral-50 sm:text-3xl"
          >
            {t('atlas.keepsTitle')}
          </motion.h2>
          <motion.p {...entra(0.05)} className="mt-3 max-w-xl text-neutral-400">
            {t('atlas.keepsLead')}
          </motion.p>
          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {TIPOS.map(({ tipo, id }, i) => (
              <motion.button
                key={tipo}
                {...entra(i * 0.05)}
                type="button"
                onClick={() => verNoMapa(id)}
                className="group flex flex-col items-start gap-4 rounded-2xl border border-white/10 bg-neutral-900/40 p-5 text-left transition-colors hover:bg-neutral-900"
              >
                <Glifo tipo={tipo} size={30} />
                <div>
                  <p className="font-semibold text-neutral-100">{t(`atlas.kinds.${tipo}`)}</p>
                  <p className="mt-1 text-sm text-neutral-400">{t(`atlas.keeps.${tipo}`)}</p>
                </div>
                <p className="mt-auto border-t border-neutral-800 pt-3 text-xs text-neutral-500">
                  “{titulo(id)}”
                  <span className="ml-2 text-neutral-400 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    {t('atlas.seeOnMap')} →
                  </span>
                </p>
              </motion.button>
            ))}
          </div>
        </section>

        {/* ── Mudança de ideia: a cadeia azul → areia ─────────────────────── */}
        <section className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-2 lg:items-center">
          <div>
            <motion.h2
              {...entra()}
              className="text-2xl font-semibold tracking-tight text-neutral-50 sm:text-3xl"
            >
              {t('atlas.changeTitle')}
            </motion.h2>
            <motion.p {...entra(0.05)} className="mt-3 max-w-md text-neutral-400">
              {t('atlas.changeLead')}
            </motion.p>
          </div>
          <motion.div
            {...entra(0.1)}
            className="rounded-2xl border border-white/10 bg-neutral-900/40 p-5"
          >
            <div className="flex items-start gap-3 opacity-60">
              <Glifo tipo="trocada" size={24} />
              <div>
                <p className="text-neutral-400 line-through">{titulo('d-azul')}</p>
                <p className="text-xs text-neutral-500">2026-11-08 · {t('atlas.quem.estudio')}</p>
              </div>
            </div>
            <div className="my-3 ml-3 h-8 border-l border-dashed border-white/20" />
            <div className="flex items-start gap-3">
              <Glifo tipo="veto" size={24} />
              <div>
                <p className="font-semibold text-neutral-100">{titulo('d-areia')}</p>
                <p className="text-xs text-neutral-500">2026-11-22 · {t('atlas.quem.cliente')}</p>
                <blockquote
                  className="mt-3 border-l-2 pl-3 text-sm italic text-neutral-300"
                  style={{ borderColor: COR_ATLAS.gosto }}
                >
                  {t('atlas.changeQuote')}
                  <span className="mt-1 block text-xs not-italic text-neutral-500">
                    {t('atlas.changeQuoteWho')}
                  </span>
                </blockquote>
              </div>
            </div>
          </motion.div>
        </section>

        {/* ── Visões ──────────────────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-6 py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <motion.h2
              {...entra()}
              className="max-w-lg text-2xl font-semibold tracking-tight text-neutral-50 sm:text-3xl"
            >
              {t('atlas.viewsTitle')}
            </motion.h2>
            <SegmentedControl
              aria-label={t('atlas.viewsTitle')}
              value={visao}
              onChange={setVisao}
              options={VISOES.map((v) => ({ value: v, label: t(`atlas.views.${v}`) }))}
            />
          </div>
          <motion.div
            {...entra(0.05)}
            className="relative mt-8 overflow-hidden rounded-2xl border border-white/10 bg-neutral-900"
            style={{ aspectRatio: '16 / 10' }}
          >
            <AnimatePresence initial={false}>
              <motion.img
                key={visao}
                src={`/atlas/${visao}.webp`}
                alt={t(`atlas.views.${visao}`)}
                loading="lazy"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: DUR.slow, ease: EASE_OUT }}
                className="absolute inset-0 h-full w-full object-cover object-left-top"
              />
            </AnimatePresence>
          </motion.div>
          <p className="mt-3 text-sm text-neutral-500">{t(`atlas.viewsCaption.${visao}`)}</p>
        </section>

        {/* ── IA ──────────────────────────────────────────────────────────── */}
        <section className="mx-auto grid max-w-6xl gap-10 px-6 py-20 lg:grid-cols-2 lg:items-center">
          <div>
            <motion.h2
              {...entra()}
              className="text-2xl font-semibold tracking-tight text-neutral-50 sm:text-3xl"
            >
              {t('atlas.aiTitle')}
            </motion.h2>
            <motion.p {...entra(0.05)} className="mt-3 max-w-md text-neutral-400">
              {t('atlas.aiLead')}
            </motion.p>
            <ul className="mt-6 space-y-2">
              {[0, 1, 2].map((i) => (
                <motion.li
                  key={i}
                  {...entra(0.1 + i * 0.04)}
                  className="flex gap-2 text-sm text-neutral-300"
                >
                  <Check size={16} className="mt-0.5 shrink-0 text-neutral-500" />
                  {t(`atlas.aiPoints.${i}`)}
                </motion.li>
              ))}
            </ul>
          </div>
          <motion.div
            {...entra(0.1)}
            className="rounded-2xl border border-white/10 bg-neutral-900/60 p-5 font-redhatmono text-[13px] leading-relaxed"
          >
            <p className="flex items-center gap-2 text-neutral-500">
              <Bot size={15} /> atlas_marca <span className="text-neutral-300">orla</span>
            </p>
            <div className="mt-4 space-y-2">
              {['d-areia', 'd-sem-clichê', 'd-foto', 'd-ficha', 'd-mares'].map((id) => {
                const n = NOS.find((x) => x.id === id)!;
                return (
                  <div key={id} className="flex items-center gap-3">
                    <Glifo tipo={tipoDe(n)} size={18} />
                    <span className="text-neutral-200">{n.titulo[lang]}</span>
                  </div>
                );
              })}
            </div>
            <p className="mt-4 border-t border-neutral-800 pt-3 text-neutral-500">
              → {t('atlas.aiResult')}
            </p>
          </motion.div>
        </section>

        {/* ── Instalar ────────────────────────────────────────────────────── */}
        <section id="instalar" className="mx-auto max-w-3xl scroll-mt-24 px-6 pb-32 pt-20">
          <motion.h2
            {...entra()}
            className="text-2xl font-semibold tracking-tight text-neutral-50 sm:text-3xl"
          >
            {t('atlas.installTitle')}
          </motion.h2>
          <motion.p {...entra(0.05)} className="mt-3 text-neutral-400">
            {t('atlas.installLead')}
          </motion.p>
          <ol className="mt-8 space-y-3">
            {PASSOS.map((cmd, i) => (
              <motion.li
                key={cmd}
                {...entra(0.08 + i * 0.05)}
                className="flex items-start gap-4 rounded-2xl border border-white/10 bg-neutral-900/50 p-4"
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-neutral-800 text-xs font-semibold text-neutral-200">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-neutral-400">{t(`atlas.steps.${i}`)}</p>
                  <pre className="mt-1 overflow-x-auto whitespace-pre font-redhatmono text-[13px] text-neutral-100">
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
