// Mapa de exemplo da LP do Atlas: sete marcas fictícias de um estúdio, com projetos, decisões,
// referências, peças e quem pediu cada coisa. Gerado por semente fixa, então todo visitante vê o
// mesmo mapa. Bilíngue no próprio dado, como atlasDemo.ts: é conteúdo, não interface.

export type Txt = { pt: string; en: string };
export type TipoNo = 'marca' | 'projeto' | 'decisao' | 'trocada' | 'referencia' | 'peca' | 'pessoa';
export type Eixo =
  | 'conceito'
  | 'cor'
  | 'tipografia'
  | 'logo'
  | 'imagem'
  | 'grafismo'
  | 'materia'
  | 'voz';

export interface No {
  id: string;
  tipo: TipoNo;
  marca: number;
  /** dia do ano (0..364) em que entrou no mapa */
  dia: number;
  eixo?: Eixo;
  titulo: Txt;
}
export interface Aresta {
  source: string;
  target: string;
  /** 'substitui' liga a decisão nova à que ela trocou */
  tipo?: 'substitui';
}

export const EIXOS: { id: Eixo; nome: Txt }[] = [
  { id: 'conceito', nome: { pt: 'Conceito', en: 'Concept' } },
  { id: 'cor', nome: { pt: 'Cor', en: 'Color' } },
  { id: 'tipografia', nome: { pt: 'Tipografia', en: 'Type' } },
  { id: 'logo', nome: { pt: 'Logo', en: 'Logo' } },
  { id: 'imagem', nome: { pt: 'Imagem', en: 'Imagery' } },
  { id: 'grafismo', nome: { pt: 'Grafismo', en: 'Graphics' } },
  { id: 'materia', nome: { pt: 'Matéria', en: 'Material' } },
  { id: 'voz', nome: { pt: 'Voz', en: 'Voice' } },
];

export const MARCAS: Txt[] = [
  { pt: 'Orla Coffee', en: 'Orla Coffee' },
  { pt: 'Atelier Lumen', en: 'Atelier Lumen' },
  { pt: 'Brasa Cozinha', en: 'Brasa Kitchen' },
  { pt: 'Maré Têxtil', en: 'Maré Textiles' },
  { pt: 'Casa Pomar', en: 'Casa Pomar' },
  { pt: 'Norte Ateliê', en: 'Norte Studio' },
  { pt: 'Vento Sul', en: 'Vento Sul' },
];

const DECISOES: Record<Eixo, Txt[]> = {
  conceito: [
    { pt: 'Nada de clichê de praia', en: 'No beach clichés' },
    { pt: 'Feito à mão, sem parecer rústico', en: 'Handmade, never rustic' },
    { pt: 'Calma antes de luxo', en: 'Calm before luxury' },
    { pt: 'A origem é o herói', en: 'Origin is the hero' },
    { pt: 'Menos vitrine, mais oficina', en: 'Less showroom, more workshop' },
  ],
  cor: [
    { pt: 'Areia na frente, azul de detalhe', en: 'Sand leads, blue as accent' },
    { pt: 'Preto quente, nunca puro', en: 'Warm black, never pure' },
    { pt: 'Um acento só por peça', en: 'One accent per piece' },
    { pt: 'Laranja de torra', en: 'Roast orange' },
    { pt: 'Verde só no produto', en: 'Green only on product' },
  ],
  tipografia: [
    { pt: 'Serifa só nos títulos', en: 'Serif for headlines only' },
    { pt: 'Caixa-alta espaçada', en: 'Spaced capitals' },
    { pt: 'Uma família, dois pesos', en: 'One family, two weights' },
    { pt: 'Mono nos dados técnicos', en: 'Mono for specs' },
  ],
  logo: [
    { pt: 'Só o nome, sem selo', en: 'Wordmark only, no seal' },
    { pt: 'Símbolo some abaixo de 2 cm', en: 'Symbol drops under 2 cm' },
    { pt: 'Logo sempre no rodapé', en: 'Logo always at the foot' },
  ],
  imagem: [
    { pt: 'Nada de foto de banco', en: 'No stock photos' },
    { pt: 'Luz da manhã, sombra dura', en: 'Morning light, hard shadow' },
    { pt: 'Mão na cena, nunca rosto', en: 'Hands in frame, never faces' },
    { pt: 'Produto fora do centro', en: 'Product off-center' },
  ],
  grafismo: [
    { pt: 'A origem como mapa', en: 'Origin as a map' },
    { pt: 'Linha fina, nunca ícone', en: 'Hairline, never icons' },
    { pt: 'Grade de 12 visível', en: 'Visible 12-column grid' },
    { pt: 'Carimbo de lote', en: 'Batch stamp' },
  ],
  materia: [
    { pt: 'Kraft cru, uma tinta', en: 'Raw kraft, one ink' },
    { pt: 'Papel com algodão', en: 'Cotton paper' },
    { pt: 'Sem laminação', en: 'No lamination' },
    { pt: 'Etiqueta costurada', en: 'Sewn label' },
  ],
  voz: [
    { pt: 'Fala como quem serve', en: 'Speaks like a host' },
    { pt: 'Frase curta, verbo na frente', en: 'Short lines, verb first' },
    { pt: 'Sem exclamação', en: 'No exclamation marks' },
  ],
};

const TROCADAS: Txt[] = [
  { pt: 'Azul-mar como cor principal', en: 'Sea blue as main color' },
  { pt: 'Selo redondo com bússola', en: 'Round seal with compass' },
  { pt: 'Foto de praia no rótulo', en: 'Beach photo on the label' },
  { pt: 'Duas cores de acento', en: 'Two accent colors' },
  { pt: 'Sans geométrica', en: 'Geometric sans' },
  { pt: 'Verniz localizado', en: 'Spot varnish' },
];

const REFERENCIAS: Txt[] = [
  { pt: 'Cartas náuticas antigas', en: 'Old nautical charts' },
  { pt: 'Rótulos de farmácia antiga', en: 'Old pharmacy labels' },
  { pt: 'Placas pintadas à mão', en: 'Hand-painted signs' },
  { pt: 'Embalagem japonesa', en: 'Japanese packaging' },
  { pt: 'Sinalização de metrô', en: 'Subway signage' },
  { pt: 'Azulejo português', en: 'Portuguese tiles' },
  { pt: 'Fotografia de rua dos anos 50', en: '1950s street photography' },
  { pt: 'Cadernos de campo', en: 'Field notebooks' },
  { pt: 'Tipografia de feira', en: 'Street-market lettering' },
  { pt: 'Etiquetas de laboratório', en: 'Lab labels' },
  { pt: 'Mapas topográficos', en: 'Topographic maps' },
  { pt: 'Cerâmica de Bauhaus', en: 'Bauhaus ceramics' },
];

const PECAS: Txt[] = [
  { pt: 'Embalagem', en: 'Packaging' },
  { pt: 'Cardápio', en: 'Menu' },
  { pt: 'Fachada', en: 'Storefront' },
  { pt: 'Post de lançamento', en: 'Launch post' },
  { pt: 'Etiqueta', en: 'Label' },
  { pt: 'Site', en: 'Website' },
  { pt: 'Sacola', en: 'Bag' },
  { pt: 'Cartão', en: 'Business card' },
  { pt: 'Uniforme', en: 'Uniform' },
];

const PROJETOS: Txt[] = [
  { pt: 'Identidade', en: 'Identity' },
  { pt: 'Embalagem', en: 'Packaging' },
  { pt: 'Lançamento', en: 'Launch' },
  { pt: 'Loja', en: 'Store' },
  { pt: 'Campanha de verão', en: 'Summer campaign' },
];

const PESSOAS = ['Davi', 'Lia', 'Marta', 'Caio', 'Rosa', 'Téo', 'Nina', 'Beto'];

function semente(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** O mapa inteiro, já em ordem de data (é a ordem em que ele nasce na tela). */
export function gerarMapa(seed = 7): { nos: No[]; arestas: Aresta[] } {
  const r = semente(seed);
  const pega = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const nos: No[] = [];
  const arestas: Aresta[] = [];
  const liga = (a: string, b: string, tipo?: 'substitui') =>
    arestas.push({ source: a, target: b, tipo });

  // referências são do estúdio: várias marcas bebem da mesma fonte
  const refs = REFERENCIAS.map((titulo, i) => {
    const no: No = {
      id: `r${i}`,
      tipo: 'referencia',
      marca: -1,
      dia: Math.floor(r() * 120),
      titulo,
    };
    nos.push(no);
    return no;
  });
  const eixosRef = new Map<string, Eixo>();

  MARCAS.forEach((nome, m) => {
    const inicio = Math.floor(r() * 140);
    const marca = `m${m}`;
    nos.push({ id: marca, tipo: 'marca', marca: m, dia: inicio, titulo: nome });
    const gente = Array.from({ length: 2 }, (_, k) => {
      const id = `${marca}p${k}`;
      const nomeP = PESSOAS[(m * 2 + k) % PESSOAS.length];
      nos.push({ id, tipo: 'pessoa', marca: m, dia: inicio, titulo: { pt: nomeP, en: nomeP } });
      liga(id, marca);
      return id;
    });
    const nProj = 3 + Math.floor(r() * 3);
    for (let p = 0; p < nProj; p++) {
      const dProj = Math.min(330, inicio + p * 45 + Math.floor(r() * 30));
      const proj = `${marca}j${p}`;
      nos.push({
        id: proj,
        tipo: 'projeto',
        marca: m,
        dia: dProj,
        titulo: PROJETOS[p % PROJETOS.length],
      });
      liga(proj, marca);
      const nDec = 5 + Math.floor(r() * 5);
      const pecasDoProj: string[] = [];
      for (let q = 0; q < 2 + Math.floor(r() * 2); q++) {
        const id = `${proj}e${q}`;
        nos.push({
          id,
          tipo: 'peca',
          marca: m,
          dia: Math.min(364, dProj + 25 + q * 6),
          titulo: pega(PECAS),
        });
        liga(id, proj);
        pecasDoProj.push(id);
      }
      for (let d = 0; d < nDec; d++) {
        const eixo = pega(EIXOS).id;
        const id = `${proj}d${d}`;
        const dia = Math.min(364, dProj + 3 + d * 4 + Math.floor(r() * 6));
        nos.push({ id, tipo: 'decisao', marca: m, dia, eixo, titulo: pega(DECISOES[eixo]) });
        liga(id, proj);
        liga(pega(gente), id);
        if (r() < 0.7) liga(id, pega(pecasDoProj));
        if (r() < 0.45) {
          const ref = pega(refs);
          liga(ref.id, id);
          if (!eixosRef.has(ref.id)) eixosRef.set(ref.id, eixo);
        }
        if (r() < 0.14) {
          const velha = `${id}x`;
          nos.push({
            id: velha,
            tipo: 'trocada',
            marca: m,
            dia: Math.max(0, dia - 9),
            eixo,
            titulo: pega(TROCADAS),
          });
          liga(velha, proj);
          liga(id, velha, 'substitui');
        }
      }
    }
  });

  for (const ref of refs) ref.eixo = eixosRef.get(ref.id) ?? 'conceito';
  // referência sem ninguém ligado não entra: o mapa só mostra o que foi usado
  const usadas = new Set(arestas.flatMap((a) => [a.source, a.target]));
  const vivos = nos.filter((n) => usadas.has(n.id));
  vivos.sort((a, b) => a.dia - b.dia);
  return { nos: vivos, arestas };
}

/** Sugestão de direção que a IA propõe no passo "Direção", citando de onde sai. */
export const SUGESTAO: { eixo: Eixo; titulo: Txt; base: Txt } = {
  eixo: 'materia',
  titulo: { pt: 'Kraft cru com uma tinta só', en: 'Raw kraft, one ink only' },
  base: { pt: 'a partir de “Areia na frente”', en: 'from “Sand leads”' },
};
