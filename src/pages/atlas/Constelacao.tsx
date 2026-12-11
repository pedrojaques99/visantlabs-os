import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Ban,
  BadgeCheck,
  Bookmark,
  Check,
  FolderOpen,
  HelpCircle,
  PenTool,
  Sparkles,
  ArrowRight,
} from '@/lib/ui/icons';
import { EASE_OUT, DUR } from '@/lib/ui/motion';
import { cn } from '@/lib/utils';
import { NOS, ARESTAS, type DemoNo, type Txt } from './atlasDemo';

// EXCEÇÃO ao token/raw-hex: estas são as cores do próprio Atlas (glifo de cada tipo de
// decisão). A LP mostra o produto como ele é; trocar por brand-cyan seria mentir sobre ele.
export const COR_ATLAS = {
  gosto: '#e8ff3a',
  fonte: '#6ad1ff',
  aberta: '#ffb020',
  ref: '#c4a7ff',
  elemento: '#d9d4cc',
} as const;

export type Tipo =
  | 'veto'
  | 'gosto'
  | 'aberta'
  | 'fonte'
  | 'trocada'
  | 'projeto'
  | 'pessoa'
  | 'elemento'
  | 'referencia'
  | 'peca'
  | 'tarefa'
  | 'marca';

export const tipoDe = (n: DemoNo): Tipo => {
  if (n.tipo === 'decisao') {
    if (n.status === 'substituida') return 'trocada';
    if (n.status === 'aberta') return 'aberta';
    if (n.classe === 'fonte') return 'fonte';
    return n.forca === 'restricao' ? 'veto' : 'gosto';
  }
  return n.tipo as Tipo;
};

const iniciais = (s: string) =>
  s
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** O glifo de cada tipo, desenhado como no Atlas. */
export const Glifo: React.FC<{ tipo: Tipo; nome?: string; size?: number }> = ({
  tipo,
  nome = '',
  size = 26,
}) => {
  const s = { width: size, height: size };
  const ic = Math.round(size * 0.55);
  switch (tipo) {
    case 'marca':
      return (
        <span
          style={{ width: size * 1.8, height: size * 1.8 }}
          className="grid place-items-center rounded-full bg-neutral-100 text-neutral-900 ring-2 ring-neutral-100 ring-offset-4 ring-offset-neutral-950 font-serif text-lg"
        >
          {nome[0]}
        </span>
      );
    case 'veto':
      return (
        <span
          style={{ ...s, background: COR_ATLAS.gosto }}
          className="grid place-items-center rounded-full text-black"
        >
          <Check size={ic} weight="bold" />
        </span>
      );
    case 'gosto':
      return (
        <span
          style={{ ...s, color: COR_ATLAS.gosto, boxShadow: `inset 0 0 0 2px ${COR_ATLAS.gosto}` }}
          className="grid place-items-center rounded-full"
        >
          <Check size={ic} weight="bold" />
        </span>
      );
    case 'aberta':
      return (
        <span
          style={{ ...s, color: COR_ATLAS.aberta, border: `2px dashed ${COR_ATLAS.aberta}` }}
          className="grid place-items-center rounded-full"
        >
          <HelpCircle size={ic} weight="bold" />
        </span>
      );
    case 'fonte':
      return (
        <span
          style={{ ...s, background: COR_ATLAS.fonte }}
          className="grid place-items-center rounded-full text-black"
        >
          <BadgeCheck size={ic} weight="fill" />
        </span>
      );
    case 'trocada':
      return (
        <span
          style={s}
          className="grid place-items-center rounded-full text-neutral-500 ring-1 ring-inset ring-neutral-700"
        >
          <Ban size={ic} />
        </span>
      );
    case 'projeto':
      return (
        <span
          style={s}
          className="grid place-items-center rounded-full bg-neutral-950 text-neutral-100 ring-2 ring-inset ring-neutral-200"
        >
          <FolderOpen size={ic} />
        </span>
      );
    case 'elemento':
      return (
        <span
          style={{ ...s, color: COR_ATLAS.elemento }}
          className="grid place-items-center rounded-md bg-neutral-800"
        >
          <Sparkles size={ic} />
        </span>
      );
    case 'referencia':
      return (
        <span
          style={{ ...s, color: COR_ATLAS.ref }}
          className="grid place-items-center rounded-md bg-neutral-800"
        >
          <Bookmark size={ic} weight="fill" />
        </span>
      );
    case 'pessoa':
      return (
        <span
          style={s}
          className="grid place-items-center rounded-full bg-neutral-700 text-[10px] font-semibold text-neutral-100"
        >
          {iniciais(nome)}
        </span>
      );
    case 'peca':
      return (
        <span className="grid h-5 place-items-center rounded-full bg-neutral-800 px-2 text-neutral-300">
          <PenTool size={12} />
        </span>
      );
    case 'tarefa':
      return (
        <span
          style={{ borderColor: COR_ATLAS.fonte }}
          className="rounded border-l-2 bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-300"
        >
          Task
        </span>
      );
  }
};

const POR_ID = new Map(NOS.map((n) => [n.id, n]));
const VIROU = new Map(ARESTAS.filter((a) => a.tipo === 'substitui').map((a) => [a.para, a.de]));
const SUBSTITUI = new Map(ARESTAS.filter((a) => a.tipo === 'substitui').map((a) => [a.de, a.para]));

function vizinhos(id: string) {
  const s = new Set([id]);
  for (const a of ARESTAS) {
    if (a.de === id) s.add(a.para);
    if (a.para === id) s.add(a.de);
  }
  return s;
}

// Caixa do grafo com folga pros rótulos; posição em % pra acompanhar a largura do quadro.
const PAD_X = 80; // rótulo é largo: folga dos lados pra ele não ser cortado na borda
const PAD_Y = 30;
const xs = NOS.map((n) => n.x);
const ys = NOS.map((n) => n.y);
const X0 = Math.min(...xs) - PAD_X;
const Y0 = Math.min(...ys) - PAD_Y;
const W = Math.max(...xs) + PAD_X - X0;
const H = Math.max(...ys) + PAD_Y - Y0;
// A ficha nasce mostrando a troca azul → areia: o mapa já abre contando uma história.
const DESTAQUE = 'd-areia';
// Decisões e âncoras têm rótulo; pessoa, peça, tarefa e elemento só quando entram no foco.
const COM_ROTULO = new Set<Tipo>([
  'marca',
  'projeto',
  'veto',
  'gosto',
  'aberta',
  'fonte',
  'trocada',
]);
const px = (n: DemoNo) => ((n.x - X0) / W) * 100;
const py = (n: DemoNo) => ((n.y - Y0) / H) * 100;

interface Props {
  lang: 'pt' | 'en';
  ativo: string | null;
  onAtivo: (id: string | null) => void;
  t: (k: string) => string;
}

export const Constelacao: React.FC<Props> = ({ lang, ativo, onAtivo, t }) => {
  const [hover, setHover] = useState<string | null>(null);
  const alvo = hover ?? ativo ?? DESTAQUE;
  const viz = useMemo(() => (ativo ? vizinhos(ativo) : null), [ativo]);
  const tx = (x?: Txt) => (x ? x[lang] : '');
  const card = alvo ? POR_ID.get(alvo) : null;

  return (
    <div className="relative">
      <div
        className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/40 sm:aspect-[var(--ar)]"
        // no celular o quadro fica em pé: as posições são %, então os pontos se espalham na altura
        style={{ '--ar': `${W} / ${H}` } as React.CSSProperties}
        onClick={() => onAtivo(null)}
      >
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden
        >
          {ARESTAS.map((a) => {
            const de = POR_ID.get(a.de)!;
            const para = POR_ID.get(a.para)!;
            const aceso = viz ? viz.has(a.de) && viz.has(a.para) : true;
            return (
              <line
                key={a.de + a.para}
                x1={px(de)}
                y1={py(de)}
                x2={px(para)}
                y2={py(para)}
                vectorEffect="non-scaling-stroke"
                strokeDasharray={a.tipo === 'substitui' ? '3 3' : undefined}
                className="transition-[stroke-opacity] duration-[var(--dur-base)]"
                stroke="white"
                strokeOpacity={viz ? (aceso ? 0.55 : 0.04) : 0.14}
                strokeWidth={1}
              />
            );
          })}
        </svg>

        {NOS.map((n) => {
          const tipo = tipoDe(n);
          const apagado = viz && !viz.has(n.id);
          const sel = ativo === n.id;
          const emFoco = !!viz?.has(n.id) || alvo === n.id;
          const rotulo = !apagado && (COM_ROTULO.has(tipo) || emFoco);
          const rotuloCelular = tipo === 'marca' || emFoco;
          return (
            <button
              key={n.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAtivo(sel ? null : n.id);
              }}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(n.id)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(n.id)}
              onBlur={() => setHover(null)}
              aria-pressed={sel}
              aria-label={tx(n.titulo)}
              className={cn(
                'group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded-full outline-none transition-opacity duration-[var(--dur-base)] focus-visible:ring-2 focus-visible:ring-white/60',
                apagado && 'opacity-15'
              )}
              style={{ left: `${px(n)}%`, top: `${py(n)}%` }}
            >
              <span
                className={cn(
                  'rounded-full transition-shadow',
                  sel && 'ring-2 ring-white ring-offset-2 ring-offset-neutral-950',
                  !sel &&
                    alvo === n.id &&
                    'ring-1 ring-white/50 ring-offset-2 ring-offset-neutral-950'
                )}
              >
                <Glifo tipo={tipo} nome={tx(n.titulo)} size={tipo === 'pessoa' ? 20 : 22} />
              </span>
              <span
                className={cn(
                  'pointer-events-none absolute top-full mt-1 max-w-[120px] md:max-w-[180px] truncate whitespace-nowrap text-[11px] leading-tight',
                  tipo === 'marca'
                    ? 'mt-3 text-sm font-semibold text-neutral-100'
                    : 'text-neutral-300',
                  tipo === 'trocada' && 'text-neutral-500 line-through',
                  !rotulo && 'hidden',
                  rotulo && !rotuloCelular && 'hidden md:block'
                )}
              >
                {tx(n.titulo)}
              </span>
            </button>
          );
        })}

        <div className="pointer-events-none absolute left-4 top-3 flex items-center gap-2 text-[11px] text-neutral-500">
          <span className="font-redhatmono">{t('atlas.demoLabel')}</span>
        </div>
        {ativo ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAtivo(null);
            }}
            className="absolute right-3 top-3 rounded-full bg-neutral-800/80 px-3 py-1 text-[11px] text-neutral-300 transition-colors hover:text-white"
          >
            {t('atlas.demoReset')}
          </button>
        ) : (
          <span className="pointer-events-none absolute right-4 top-3 hidden text-[11px] text-neutral-500 sm:block">
            {t('atlas.demoHint')}
          </span>
        )}
      </div>

      {/* A ficha do ponto apontado: fora do mapa, então funciona no toque e não cobre nada. */}
      <div className="mt-3 min-h-[132px]">
        <AnimatePresence mode="wait" initial={false}>
          {card && (
            <motion.div
              key={card.id}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DUR.fast, ease: EASE_OUT }}
              className="flex gap-4 rounded-2xl border border-white/10 bg-neutral-900/60 p-4"
            >
              <div className="pt-0.5">
                <Glifo tipo={tipoDe(card)} nome={tx(card.titulo)} size={26} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] uppercase tracking-wider text-neutral-500">
                  {t(`atlas.kinds.${tipoDe(card)}`)}
                  {card.quando && (
                    <span className="ml-2 normal-case tracking-normal">· {card.quando}</span>
                  )}
                  {card.quem && (
                    <span className="normal-case tracking-normal">
                      {' '}
                      · {t(`atlas.quem.${card.quem}`)}
                    </span>
                  )}
                </p>
                <p
                  className={cn(
                    'mt-1 font-semibold text-neutral-100',
                    tipoDe(card) === 'trocada' && 'text-neutral-400 line-through'
                  )}
                >
                  {tx(card.titulo)}
                </p>
                {card.oque && <p className="mt-1 text-sm text-neutral-400">{tx(card.oque)}</p>}
                {card.porque && (
                  <p className="mt-1 text-sm text-neutral-500">
                    <span className="text-neutral-400">{t('atlas.why')}:</span> {tx(card.porque)}
                  </p>
                )}
                {(VIROU.has(card.id) || SUBSTITUI.has(card.id)) && (
                  <button
                    type="button"
                    onClick={() => onAtivo(VIROU.get(card.id) ?? SUBSTITUI.get(card.id)!)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-neutral-800 px-3 py-1 text-xs text-neutral-200 transition-colors hover:bg-neutral-700"
                  >
                    <ArrowRight size={12} />
                    <span className="text-neutral-500">
                      {t(VIROU.has(card.id) ? 'atlas.replacedBy' : 'atlas.replaces')}
                    </span>
                    {tx(POR_ID.get(VIROU.get(card.id) ?? SUBSTITUI.get(card.id)!)!.titulo)}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
