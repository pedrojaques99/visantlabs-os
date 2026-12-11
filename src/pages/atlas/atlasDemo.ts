// Demo da LP do Atlas: a marca fictícia Orla Coffee, do exemplo que vem no repositório.
// Posições tiradas do próprio Atlas (force-graph), giradas 90° pra caber deitado.
// Regerar: abrir o Atlas com ATLAS_DIR=exemplo e ler window.__map.G.graphData().

export type Txt = { en: string; pt: string };
export interface DemoNo {
  id: string;
  tipo: string;
  x: number;
  y: number;
  titulo: Txt;
  classe?: string;
  forca?: string;
  status?: string;
  quem?: string;
  quando?: string;
  oque?: Txt;
  porque?: Txt;
}
export interface DemoAresta {
  de: string;
  para: string;
  tipo: string;
}

export const NOS: DemoNo[] = [
  {
    id: 'proj-emb',
    tipo: 'projeto',
    x: -58,
    y: 22,
    titulo: {
      en: 'Packaging',
      pt: 'Embalagem',
    },
    quando: '2026-12-05',
  },
  {
    id: 'pes-cliente',
    tipo: 'pessoa',
    x: 97,
    y: -31,
    titulo: {
      en: 'Davi Rocha',
      pt: 'Davi Rocha',
    },
  },
  {
    id: 'm-cor',
    tipo: 'elemento',
    x: 37,
    y: -92,
    titulo: {
      en: 'Color',
      pt: 'Cor',
    },
  },
  {
    id: 'd-sem-clichê',
    tipo: 'decisao',
    x: -41,
    y: 89,
    titulo: {
      en: 'No beach clichés',
      pt: 'Nada de clichê de praia',
    },
    classe: 'gosto',
    forca: 'restricao',
    status: 'vigente',
    quem: 'cliente',
    quando: '2026-11-15',
    oque: {
      en: 'No palm trees, waves or surfboards on the packaging.',
      pt: 'Nada de coqueiro, onda ou prancha na embalagem.',
    },
    porque: {
      en: 'Every café on the coast already uses them.',
      pt: 'Todo café do litoral já usa.',
    },
  },
  {
    id: 'd-mapa',
    tipo: 'decisao',
    x: -99,
    y: -43,
    titulo: {
      en: 'Origin as a map',
      pt: 'Origem como mapa',
    },
    classe: 'gosto',
    forca: 'preferencia',
    status: 'vigente',
    quem: 'estudio',
    quando: '2026-11-18',
    oque: {
      en: 'Each blend shows its origin as a hand-drawn map fragment.',
      pt: 'Cada blend mostra a origem num pedaço de mapa desenhado à mão.',
    },
  },
  {
    id: 'p-saco',
    tipo: 'peca',
    x: -125,
    y: 5,
    titulo: {
      en: 'Blend bag, round 2',
      pt: 'Saco do blend, rodada 2',
    },
    status: 'em revisão',
  },
  {
    id: 'proj-loja',
    tipo: 'projeto',
    x: 119,
    y: 17,
    titulo: {
      en: 'Shop front',
      pt: 'Fachada',
    },
    quando: '2026-12-12',
  },
  {
    id: 'm-logo',
    tipo: 'elemento',
    x: 50,
    y: 73,
    titulo: {
      en: 'Logo',
      pt: 'Logo',
    },
  },
  {
    id: 'd-azul',
    tipo: 'decisao',
    x: 63,
    y: -172,
    titulo: {
      en: 'Sea blue as the main color',
      pt: 'Azul-mar como cor principal',
    },
    classe: 'gosto',
    forca: 'preferencia',
    status: 'substituida',
    quem: 'estudio',
    quando: '2026-11-08',
    oque: {
      en: 'Deep sea blue leads, sand supports.',
      pt: 'Azul-mar profundo na frente, areia de apoio.',
    },
    porque: {
      en: 'First round: the sea is the obvious story.',
      pt: 'Primeira rodada: o mar é a história óbvia.',
    },
  },
  {
    id: 'd-areia',
    tipo: 'decisao',
    x: 96,
    y: -120,
    titulo: {
      en: 'Sand leads, blue only as accent',
      pt: 'Areia na frente, azul só de acento',
    },
    classe: 'gosto',
    forca: 'restricao',
    status: 'vigente',
    quem: 'cliente',
    quando: '2026-11-22',
    oque: {
      en: 'Sand is the main color; sea blue only on small details.',
      pt: 'Areia é a cor principal; azul-mar só nos detalhes.',
    },
    porque: {
      en: 'Blue read as a surf shop, not a coffee bar.',
      pt: 'O azul parecia loja de surfe, não café.',
    },
  },
  {
    id: 'd-selo',
    tipo: 'decisao',
    x: 97,
    y: 134,
    titulo: {
      en: 'Round seal logo',
      pt: 'Logo em selo redondo',
    },
    classe: 'gosto',
    forca: 'preferencia',
    status: 'substituida',
    quem: 'estudio',
    quando: '2026-11-10',
    oque: {
      en: 'A round seal with a compass inside.',
      pt: 'Um selo redondo com uma bússola dentro.',
    },
  },
  {
    id: 'd-wordmark',
    tipo: 'decisao',
    x: 112,
    y: 67,
    titulo: {
      en: 'Wordmark only',
      pt: 'Só o nome',
    },
    classe: 'gosto',
    forca: 'preferencia',
    status: 'vigente',
    quem: 'cliente',
    quando: '2026-11-26',
    oque: {
      en: 'Drop the seal; the name alone carries the logo.',
      pt: 'Sai o selo; o nome sozinho segura o logo.',
    },
    porque: {
      en: 'The seal got lost on the cup lid at 3 cm.',
      pt: 'O selo sumia na tampa do copo, com 3 cm.',
    },
  },
  {
    id: 'd-mares',
    tipo: 'decisao',
    x: -105,
    y: 70,
    titulo: {
      en: 'Name blends after tides?',
      pt: 'Blends com nome de maré?',
    },
    classe: 'gosto',
    forca: 'preferencia',
    status: 'aberta',
    quem: 'estudio',
    quando: '2026-12-02',
    oque: {
      en: 'Still open: name the three blends after tides or after beaches.',
      pt: 'Em aberto: dar aos três blends nomes de maré ou de praia.',
    },
  },
  {
    id: 'd-ficha',
    tipo: 'decisao',
    x: -77,
    y: 98,
    titulo: {
      en: 'The roast sheet is the source',
      pt: 'A ficha da torra é a fonte',
    },
    classe: 'fonte',
    forca: 'restricao',
    status: 'vigente',
    quem: 'cliente',
    quando: '2026-11-20',
    oque: {
      en: "Tasting notes on bags come only from the roaster's sheet.",
      pt: 'As notas de sabor dos sacos vêm só da ficha do torrador.',
    },
  },
  {
    id: 'd-foto',
    tipo: 'decisao',
    x: 176,
    y: -15,
    titulo: {
      en: 'No stock photos',
      pt: 'Nada de foto de banco',
    },
    classe: 'gosto',
    forca: 'restricao',
    status: 'vigente',
    quem: 'cliente',
    quando: '2026-11-28',
    oque: {
      en: 'Only photos taken at the bar, at opening time.',
      pt: 'Só fotos feitas no balcão, na hora de abrir.',
    },
    porque: {
      en: 'Stock beans look like every other bag.',
      pt: 'Grão de banco de imagem parece qualquer outro saco.',
    },
  },
  {
    id: 'ref-cartas',
    tipo: 'referencia',
    x: -113,
    y: -109,
    titulo: {
      en: 'Old nautical charts',
      pt: 'Cartas náuticas antigas',
    },
  },
  {
    id: 'p-placa',
    tipo: 'peca',
    x: 162,
    y: 69,
    titulo: {
      en: 'Menu board, draft',
      pt: 'Quadro do cardápio, rascunho',
    },
    status: 'em revisão',
  },
  {
    id: 'T-3',
    tipo: 'tarefa',
    x: -192,
    y: -6,
    titulo: {
      en: 'Blend bag, round 3',
      pt: 'Saco do blend, rodada 3',
    },
  },
  {
    id: 'p:bia',
    tipo: 'pessoa',
    x: -231,
    y: -53,
    titulo: {
      en: 'Bia Lins',
      pt: 'Bia Lins',
    },
  },
  {
    id: 'raiz',
    tipo: 'marca',
    x: 31,
    y: -4,
    titulo: {
      en: 'Orla Coffee',
      pt: 'Orla Coffee',
    },
  },
];

export const ARESTAS: DemoAresta[] = [
  { de: 'proj-emb', para: 'raiz', tipo: 'de' },
  { de: 'pes-cliente', para: 'raiz', tipo: 'de' },
  { de: 'm-cor', para: 'raiz', tipo: 'compõe' },
  { de: 'd-sem-clichê', para: 'proj-emb', tipo: 'restringe' },
  { de: 'd-mapa', para: 'proj-emb', tipo: 'define' },
  { de: 'p-saco', para: 'proj-emb', tipo: 'gerou' },
  { de: 'd-mapa', para: 'p-saco', tipo: 'moldou' },
  { de: 'proj-loja', para: 'raiz', tipo: 'de' },
  { de: 'm-logo', para: 'raiz', tipo: 'compõe' },
  { de: 'd-areia', para: 'd-azul', tipo: 'substitui' },
  { de: 'd-areia', para: 'm-cor', tipo: 'define' },
  { de: 'd-azul', para: 'm-cor', tipo: 'define' },
  { de: 'd-wordmark', para: 'd-selo', tipo: 'substitui' },
  { de: 'd-wordmark', para: 'm-logo', tipo: 'define' },
  { de: 'd-selo', para: 'm-logo', tipo: 'define' },
  { de: 'd-mares', para: 'proj-emb', tipo: 'questiona' },
  { de: 'd-ficha', para: 'proj-emb', tipo: 'trava' },
  { de: 'd-foto', para: 'proj-loja', tipo: 'restringe' },
  { de: 'ref-cartas', para: 'd-mapa', tipo: 'inspira' },
  { de: 'pes-cliente', para: 'd-areia', tipo: 'decidiu' },
  { de: 'pes-cliente', para: 'd-wordmark', tipo: 'decidiu' },
  { de: 'p-placa', para: 'proj-loja', tipo: 'gerou' },
  { de: 'd-wordmark', para: 'p-placa', tipo: 'moldou' },
  { de: 'T-3', para: 'p-saco', tipo: 'executa' },
  { de: 'p:bia', para: 'T-3', tipo: 'faz' },
];
