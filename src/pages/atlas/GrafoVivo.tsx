import React, { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import type ForceGraph from 'force-graph';
import type { LinkObject, NodeObject } from 'force-graph';
import { EASE_IN_OUT } from '@/lib/ui/motion';
import { EIXOS, MARCAS, SUGESTAO, gerarMapa, type Aresta, type No } from './atlasGrafo';

// O grafo do Atlas desenhado pelo mesmo motor do app (force-graph). Monocromático: o tipo de nó
// se diz pela forma; o único acento é o limão do Atlas, e só no que está vivo agora (o foco do
// ponteiro, a decisão que acabou de entrar, a sugestão da IA).

export type Layout = 'constelacao' | 'tempo' | 'direcao' | 'marcas';
type Lang = 'pt' | 'en';
type N = NodeObject & No & { __a?: number; __alvoA?: number };
type L = LinkObject<N> & Aresta;
type Grafo = ForceGraph<N, L>;

// espelho do token --atlas-accent (src/index.css); o canvas lê o token na montagem
let ACENTO = '#e8ff3a';
const TINTA = '236, 236, 236';
const TROCA_EVENTO_MS = 2600;
const NASCER_MS = 4200;
const MESES: Record<Lang, string[]> = {
  pt: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

const RAIO: Record<No['tipo'], number> = {
  marca: 7,
  projeto: 3.6,
  decisao: 2.6,
  trocada: 2.4,
  referencia: 2.6,
  peca: 3,
  pessoa: 1.8,
};

const idDe = (x: unknown) => (typeof x === 'object' && x ? (x as N).id : (x as string));

/** Onde cada nó mora em cada leitura (mundo de 1000 × 600, centro em 0). */
function alvos(nos: N[], layout: Layout, antes: Map<string, { x: number; y: number }>) {
  const out = new Map<string, { x: number; y: number; a: number }>();
  const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
  const jit = (s: string, amp: number) => ((Math.abs(hash(s)) % 1000) / 1000 - 0.5) * amp;
  if (layout === 'constelacao') {
    for (const n of nos) {
      const p = antes.get(n.id) ?? { x: n.x ?? 0, y: n.y ?? 0 };
      out.set(n.id, { ...p, a: 1 });
    }
    return out;
  }
  if (layout === 'tempo') {
    const faixa = 560 / MARCAS.length;
    for (const n of nos) {
      const yBase = n.marca < 0 ? -310 : -280 + (n.marca + 0.5) * faixa;
      const dy =
        { marca: 0, projeto: -14, decisao: 0, trocada: -8, referencia: 0, peca: 12, pessoa: 16 }[
          n.tipo
        ] + jit(n.id, 10);
      const x = n.tipo === 'marca' ? -540 : -470 + (n.dia / 364) * 940;
      out.set(n.id, {
        x,
        y: yBase + (n.tipo === 'marca' ? 0 : dy),
        a: n.tipo === 'pessoa' ? 0.35 : 1,
      });
    }
    return out;
  }
  if (layout === 'direcao') {
    const col = new Map(EIXOS.map((e, i) => [e.id, -455 + i * 130]));
    const altura = new Map<string, number>();
    for (const n of nos) {
      if ((n.tipo === 'decisao' || n.tipo === 'trocada' || n.tipo === 'referencia') && n.eixo) {
        const k = `${n.eixo}:${n.tipo === 'referencia' ? 'r' : 'd'}`;
        const i = altura.get(k) ?? 0;
        altura.set(k, i + 1);
        const x = (col.get(n.eixo) ?? 0) + (i % 3) * 18 - 18;
        const y =
          n.tipo === 'referencia' ? -250 - Math.floor(i / 3) * 16 : -200 + Math.floor(i / 3) * 17;
        out.set(n.id, { x, y, a: n.tipo === 'trocada' ? 0.4 : 1 });
      } else {
        const p = antes.get(n.id) ?? { x: n.x ?? 0, y: n.y ?? 0 };
        out.set(n.id, { x: p.x * 0.6, y: 330 + jit(n.id, 30), a: 0 });
      }
    }
    return out;
  }
  // marcas: uma constelação pequena por marca, em grade; as referências do estúdio na última casa
  const centro = (m: number) => ({ x: -375 + (m % 4) * 250, y: -150 + Math.floor(m / 4) * 300 });
  const anel: Partial<Record<No['tipo'], number>> = {
    projeto: 34,
    decisao: 72,
    trocada: 92,
    peca: 96,
    pessoa: 104,
  };
  const conta = new Map<string, number>();
  const total = new Map<string, number>();
  for (const n of nos)
    total.set(`${n.marca}:${n.tipo}`, (total.get(`${n.marca}:${n.tipo}`) ?? 0) + 1);
  for (const n of nos) {
    const m = n.marca < 0 ? 7 : n.marca;
    const c = centro(m);
    if (n.tipo === 'marca') {
      out.set(n.id, { ...c, a: 1 });
      continue;
    }
    const k = `${n.marca}:${n.tipo}`;
    const i = conta.get(k) ?? 0;
    conta.set(k, i + 1);
    const ang = (i / (total.get(k) ?? 1)) * Math.PI * 2 + (n.tipo === 'decisao' ? 0.3 : 0);
    const r = n.tipo === 'referencia' ? 30 + (i % 3) * 22 : (anel[n.tipo] ?? 80);
    out.set(n.id, { x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r, a: 1 });
  }
  return out;
}

export interface Contagem {
  decisoes: number;
  marcas: number;
  referencias: number;
}

export const GrafoVivo: React.FC<{
  lang: Lang;
  modo: 'heroi' | 'cena';
  layout?: Layout;
  onContagem?: (c: Contagem) => void;
  className?: string;
  rotuloRefs: string;
}> = ({ lang, modo, layout = 'constelacao', onContagem, className, rotuloRefs }) => {
  const caixa = useRef<HTMLDivElement>(null);
  const grafo = useRef<Grafo | null>(null);
  const estado = useRef({
    layout: 'constelacao' as Layout,
    foco: null as N | null,
    evento: null as { n: N; t0: number } | null,
    sugestao: null as { n: N; t0: number; base: N | null } | null,
    vizinhos: new Map<string, Set<string>>(),
    constelacao: new Map<string, { x: number; y: number }>(),
    pronto: false,
  });
  const calmo = useReducedMotion();
  const langRef = useRef(lang);
  langRef.current = lang;
  const contagem = useRef(onContagem);
  contagem.current = onContagem;

  // monta o grafo uma vez, quando a caixa chega perto da tela
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    let morto = false;
    let timers: number[] = [];
    let ro: ResizeObserver | null = null;
    const st = estado.current;

    const monta = async () => {
      const { default: FG } = await import('force-graph');
      if (morto || !el) return;
      ACENTO = getComputedStyle(el).getPropertyValue('--atlas-accent').trim() || ACENTO;
      const mapa = gerarMapa();
      const todos = mapa.nos.map((n) => ({ ...n }) as N);
      const porId = new Map(todos.map((n) => [n.id, n]));
      for (const a of mapa.arestas) {
        for (const [x, y] of [
          [a.source, a.target],
          [a.target, a.source],
        ]) {
          if (!st.vizinhos.has(x)) st.vizinhos.set(x, new Set());
          st.vizinhos.get(x)!.add(y);
        }
      }
      const fino = window.matchMedia('(pointer: fine)').matches;
      const fonte = getComputedStyle(document.body).fontFamily;
      const g: Grafo = new FG<N, L>(el);
      grafo.current = g;

      const desenhar = (n: N, ctx: CanvasRenderingContext2D, escala: number) => {
        const alvoA = n.__alvoA ?? 1;
        n.__a = (n.__a ?? 0) + (alvoA - (n.__a ?? 0)) * 0.14;
        if (n.__a < 0.02) return;
        const foco = st.foco ?? st.evento?.n ?? null;
        const perto = foco && (foco.id === n.id || st.vizinhos.get(foco.id)?.has(n.id));
        const apaga = st.foco && !perto ? 0.28 : 1;
        const a = n.__a * apaga;
        const cor = perto ? ACENTO : `rgba(${TINTA}, ${a})`;
        const r = RAIO[n.tipo];
        const x = n.x ?? 0;
        const y = n.y ?? 0;
        ctx.globalAlpha = perto ? n.__a : 1;
        ctx.lineWidth = 1 / escala;
        ctx.strokeStyle = cor;
        ctx.fillStyle = cor;
        ctx.beginPath();
        switch (n.tipo) {
          case 'marca':
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.lineWidth = 1.4 / escala;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x, y, r * 0.38, 0, Math.PI * 2);
            ctx.fill();
            break;
          case 'projeto':
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.stroke();
            break;
          case 'trocada':
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.setLineDash([1.5 / escala, 1.5 / escala]);
            ctx.stroke();
            ctx.setLineDash([]);
            break;
          case 'referencia':
            ctx.rect(x - r, y - r, r * 2, r * 2);
            ctx.stroke();
            break;
          case 'peca':
            ctx.moveTo(x, y - r);
            ctx.lineTo(x + r, y);
            ctx.lineTo(x, y + r);
            ctx.lineTo(x - r, y);
            ctx.closePath();
            ctx.fill();
            break;
          default:
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        // rótulos: marca sempre; o resto só com foco, ou de perto (zoom numa marca)
        const mostra =
          n.tipo === 'marca' || (perto && st.foco) || (escala > 2.4 && n.tipo !== 'pessoa');
        if (mostra) {
          const px = (n.tipo === 'marca' ? 11 : 9.5) / escala;
          ctx.font = `${n.tipo === 'marca' ? 600 : 400} ${px}px ${fonte}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillStyle = perto
            ? ACENTO
            : `rgba(${TINTA}, ${Math.min(a, n.tipo === 'marca' ? 0.85 : 0.6)})`;
          ctx.fillText(n.titulo[langRef.current], x, y + r + 3 / escala);
        }
        ctx.globalAlpha = 1;
      };

      const guias = (ctx: CanvasRenderingContext2D, escala: number) => {
        const lay = st.layout;
        const px = 10 / escala;
        ctx.font = `500 ${px}px ${fonte}`;
        ctx.fillStyle = `rgba(${TINTA}, 0.4)`;
        ctx.strokeStyle = `rgba(${TINTA}, 0.08)`;
        ctx.lineWidth = 1 / escala;
        if (lay === 'tempo') {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          MESES[langRef.current].forEach((m, i) => {
            const x = -470 + (i / 12) * 940;
            ctx.beginPath();
            ctx.moveTo(x, -330);
            ctx.lineTo(x, 290);
            ctx.stroke();
            ctx.fillText(m, x + 39, 298);
          });
          ctx.textAlign = 'left';
          ctx.fillText(rotuloRefs, -540, -316);
        } else if (lay === 'direcao') {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          // coluna estreita (celular): o nome inclina em vez de encavalar no vizinho
          const inclina = 130 * escala < 64;
          EIXOS.forEach((e, i) => {
            ctx.save();
            ctx.translate(-455 + i * 130, -290);
            if (inclina) {
              ctx.rotate(-Math.PI / 5);
              ctx.textAlign = 'left';
            }
            ctx.fillText(e.nome[langRef.current], 0, 0);
            ctx.restore();
          });
        } else if (lay === 'marcas') {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(rotuloRefs, 375, 150 + 112);
        }
      };

      const vivo = (ctx: CanvasRenderingContext2D, escala: number) => {
        const agora = performance.now();
        const ev = st.evento;
        if (ev && !st.foco) {
          const t = (agora - ev.t0) / 2200;
          if (t < 1) {
            const n = ev.n;
            ctx.strokeStyle = ACENTO;
            ctx.globalAlpha = 1 - t;
            ctx.lineWidth = 1.2 / escala;
            ctx.beginPath();
            ctx.arc(n.x ?? 0, n.y ?? 0, 4 + t * 26, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
            ctx.fillStyle = ACENTO;
            ctx.font = `500 ${11 / escala}px ${fonte}`;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            const marca = MARCAS[n.marca]?.[langRef.current] ?? '';
            ctx.fillText(
              `${marca} · ${n.titulo[langRef.current]}`,
              (n.x ?? 0) + 9 / escala,
              n.y ?? 0
            );
            ctx.globalAlpha = 1;
          }
        }
        const sg = st.sugestao;
        if (sg && st.layout === 'direcao') {
          const n = sg.n;
          const t = (agora - sg.t0) / 1000;
          const aceita = t > 2.6;
          const x = n.x ?? 0;
          const y = n.y ?? 0;
          if (sg.base?.x != null) {
            ctx.strokeStyle = ACENTO;
            ctx.globalAlpha = Math.min(1, t) * 0.7;
            ctx.setLineDash(aceita ? [] : [3 / escala, 3 / escala]);
            ctx.lineWidth = 1 / escala;
            ctx.beginPath();
            ctx.moveTo(sg.base.x, sg.base.y ?? 0);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
          ctx.globalAlpha = Math.min(1, t);
          ctx.setLineDash(aceita ? [] : [2 / escala, 2 / escala]);
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          if (aceita) {
            ctx.fillStyle = ACENTO;
            ctx.fill();
          } else ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = ACENTO;
          ctx.font = `500 ${10.5 / escala}px ${fonte}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(SUGESTAO.titulo[langRef.current], x, y + 8 / escala);
          ctx.globalAlpha = Math.min(1, t) * 0.6;
          ctx.fillText(SUGESTAO.base[langRef.current], x, y + 21 / escala);
          ctx.globalAlpha = 1;
        }
      };

      g.width(el.clientWidth)
        .height(el.clientHeight)
        .backgroundColor('rgba(0,0,0,0)')
        .nodeId('id')
        .nodeCanvasObject(desenhar)
        .nodePointerAreaPaint((n, cor, ctx) => {
          if ((n.__a ?? 0) < 0.3) return;
          ctx.fillStyle = cor;
          ctx.beginPath();
          ctx.arc(n.x ?? 0, n.y ?? 0, RAIO[n.tipo] + 4, 0, Math.PI * 2);
          ctx.fill();
        })
        .linkColor((l) => {
          const s = idDe(l.source);
          const t = idDe(l.target);
          const foco = st.foco ?? st.evento?.n ?? null;
          if (foco && (s === foco.id || t === foco.id)) return ACENTO;
          const ns = l.source as N;
          const nt = l.target as N;
          const a = Math.min(ns.__a ?? 1, nt.__a ?? 1) * (st.layout === 'constelacao' ? 0.1 : 0.05);
          return `rgba(${TINTA}, ${st.foco ? a * 0.4 : a})`;
        })
        .linkWidth((l) => (l.tipo === 'substitui' ? 1 : 0.5))
        .linkLineDash((l) => (l.tipo === 'substitui' ? [2, 2] : null))
        .enableZoomInteraction(false)
        .enablePanInteraction(false)
        .enableNodeDrag(fino && modo === 'heroi')
        .autoPauseRedraw(false)
        .d3VelocityDecay(0.32)
        .cooldownTime(9000)
        .onNodeHover((n) => {
          st.foco = n && (n.__a ?? 0) > 0.3 ? n : null;
          el.style.cursor = st.foco ? 'pointer' : '';
        })
        .onRenderFramePre(guias)
        .onRenderFramePost(vivo)
        .onEngineStop(() => {
          if (st.layout === 'constelacao' && !st.pronto) {
            for (const n of todos) st.constelacao.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 });
            st.pronto = true;
          }
        });
      g.d3Force('charge')?.strength?.(-26);
      const link = g.d3Force('link') as unknown as
        | { distance?: (fn: (l: L) => number) => void }
        | undefined;
      link?.distance?.((l) => {
        const tipos = [(l.source as N).tipo, (l.target as N).tipo];
        if (tipos.includes('marca')) return 34;
        if (tipos.includes('projeto')) return 20;
        return 14;
      });

      if (modo === 'heroi') {
        g.onNodeClick((n) => {
          if (n.tipo === 'marca' || n.marca >= 0) {
            const m = n.marca;
            g.zoomToFit(700, 70, (x) => x.marca === m);
          }
        }).onBackgroundClick(() => g.zoomToFit(700, 40));
      }

      const conta = (nos: N[]) =>
        contagem.current?.({
          decisoes: nos.filter((n) => n.tipo === 'decisao').length,
          marcas: nos.filter((n) => n.tipo === 'marca').length,
          referencias: nos.filter((n) => n.tipo === 'referencia').length,
        });

      const ligacoes = (nos: N[]): L[] => {
        const tem = new Set(nos.map((n) => n.id));
        return mapa.arestas
          .filter((a) => tem.has(a.source) && tem.has(a.target))
          .map((a) => ({ ...a }) as L);
      };

      if (modo === 'heroi' && !calmo) {
        // nasce em ordem de data: cada nó entra perto de quem ele já conhece
        const visiveis: N[] = [];
        const passo = Math.max(1, Math.ceil(todos.length / (NASCER_MS / 50)));
        let i = 0;
        const cresce = window.setInterval(() => {
          for (let k = 0; k < passo && i < todos.length; k++, i++) {
            const n = todos[i];
            const viz = [...(st.vizinhos.get(n.id) ?? [])]
              .map((id) => porId.get(id))
              .find((v) => v?.x != null);
            n.x = (viz?.x ?? 0) + (Math.random() - 0.5) * 20;
            n.y = (viz?.y ?? 0) + (Math.random() - 0.5) * 20;
            visiveis.push(n);
          }
          g.graphData({ nodes: [...visiveis], links: ligacoes(visiveis) });
          conta(visiveis);
          if (i % (passo * 10) < passo) g.zoomToFit(500, 40);
          if (i >= todos.length) {
            window.clearInterval(cresce);
            window.setTimeout(() => g.zoomToFit(900, 40), 900);
          }
        }, 50);
        timers.push(cresce);
        const eventos = window.setInterval(() => {
          if (document.hidden || st.foco) return;
          const decisoes = todos.filter((n) => n.tipo === 'decisao' && n.x != null);
          if (decisoes.length)
            st.evento = {
              n: decisoes[Math.floor(Math.random() * decisoes.length)],
              t0: performance.now(),
            };
        }, TROCA_EVENTO_MS);
        timers.push(eventos);
      } else {
        g.warmupTicks(160).graphData({ nodes: todos, links: ligacoes(todos) });
        conta(todos);
        window.setTimeout(() => {
          for (const n of todos) st.constelacao.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 });
          st.pronto = true;
          g.zoomToFit(calmo ? 0 : 700, 40);
        }, 300);
      }

      ro = new ResizeObserver(() => {
        g.width(el.clientWidth).height(el.clientHeight);
      });
      ro.observe(el);
    };

    const io = new IntersectionObserver(
      (ents) => {
        if (ents.some((e) => e.isIntersecting)) {
          io.disconnect();
          void monta();
        }
      },
      { rootMargin: '200px' }
    );
    io.observe(el);
    return () => {
      morto = true;
      io.disconnect();
      ro?.disconnect();
      timers.forEach((t) => window.clearInterval(t));
      timers = [];
      grafo.current?._destructor();
      grafo.current = null;
      el.innerHTML = '';
    };
    // monta uma vez; idioma e layout entram por ref/efeito próprio
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, calmo]);

  // troca de leitura: os mesmos nós migram para o lugar novo
  useEffect(() => {
    if (modo !== 'cena') return;
    const st = estado.current;
    let parar: (() => void) | undefined;
    const tenta = window.setInterval(() => {
      const g = grafo.current;
      if (!g || !st.pronto) return;
      window.clearInterval(tenta);
      const nos = g.graphData().nodes;
      if (st.constelacao.size === 0)
        for (const n of nos) st.constelacao.set(n.id, { x: n.x ?? 0, y: n.y ?? 0 });
      st.layout = layout;
      const destino = alvos(nos, layout, st.constelacao);
      const de = new Map(nos.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]));
      for (const n of nos) n.__alvoA = destino.get(n.id)?.a ?? 1;
      st.sugestao = null;
      const fim = () => {
        if (layout === 'constelacao') {
          for (const n of nos) {
            n.fx = undefined;
            n.fy = undefined;
          }
          g.zoomToFit(calmo ? 0 : 700, 40);
        } else {
          // enquadra o que ficou visível, com folga para os rótulos
          g.zoomToFit(calmo ? 0 : 700, 56, (n) => (n.__alvoA ?? 1) > 0.3);
        }
        if (layout === 'direcao') {
          const base = nos.find((n) => n.tipo === 'decisao' && n.eixo === 'cor') ?? null;
          const col = EIXOS.findIndex((e) => e.id === SUGESTAO.eixo);
          const doEixo = nos.filter(
            (n) => n.eixo === SUGESTAO.eixo && n.tipo !== 'referencia'
          ).length;
          const n = {
            id: 'sugestao',
            x: -455 + col * 130,
            y: -200 + Math.ceil(doEixo / 3) * 17 + 34,
          } as N;
          st.sugestao = { n, t0: performance.now() + 400, base };
        }
      };
      if (calmo) {
        for (const n of nos) {
          const p = destino.get(n.id)!;
          n.x = n.fx = p.x;
          n.y = n.fy = p.y;
        }
        fim();
        return;
      }
      const ctrl = animate(0, 1, {
        // motion-lint-disable-next-line hardcoded-duration  migração de layout na rolagem da LP, longa de propósito
        duration: 1.15,
        ease: EASE_IN_OUT,
        onUpdate: (p) => {
          for (const n of nos) {
            const a = de.get(n.id)!;
            const b = destino.get(n.id)!;
            // x/y direto: com a simulação parada, fx/fy sozinhos não redesenham
            n.x = n.fx = a.x + (b.x - a.x) * p;
            n.y = n.fy = a.y + (b.y - a.y) * p;
          }
        },
        onComplete: fim,
      });
      parar = () => ctrl.stop();
    }, 100);
    return () => {
      window.clearInterval(tenta);
      parar?.();
    };
  }, [layout, modo, calmo]);

  return <div ref={caixa} className={className} />;
};
