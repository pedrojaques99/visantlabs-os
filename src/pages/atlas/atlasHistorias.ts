// Conteúdo da LP do Atlas que conta projeto: casos de uso, o projeto da embalagem da Orla, a anatomia de
// uma decisão e a árvore de direção de arte. Tudo da marca fictícia Orla Coffee, a mesma do exemplo do
// repositório e de atlasDemo.ts. Bilíngue no próprio dado, como atlasDemo.ts: é conteúdo, não interface.
import type { Txt } from './atlasDemo';
import type { Tipo } from './Constelacao';

export interface Fato {
  tipo: Tipo;
  texto: Txt;
}

/** Casos de uso da abertura. O primeiro mostra o mapa vivo; os outros, a cena em fatos. */
export interface Caso {
  id: string;
  titulo: Txt;
  fala: Txt;
  quem: Txt;
  fatos: Fato[];
  desfecho: Txt;
}

export const CASOS: Caso[] = [
  {
    id: 'mudou',
    titulo: { pt: 'O cliente mudou de ideia', en: 'The client changed their mind' },
    fala: {
      pt: '“Esse azul tá parecendo que a gente vende prancha. Bota a areia na frente.”',
      en: '“This blue makes us look like a surf shop. Put the sand up front.”',
    },
    quem: { pt: 'Davi, dono da Orla, na rodada 2', en: 'Davi, Orla’s owner, in round 2' },
    fatos: [],
    desfecho: {
      pt: 'A frase vira decisão, troca a antiga e fica ligada à cor, à referência e à embalagem. Clica num ponto do mapa pra ver.',
      en: 'The sentence becomes a decision, replaces the old one and stays tied to the color, the reference and the packaging. Click a point on the map.',
    },
  },
  {
    id: 'voltar',
    titulo: { pt: 'O cliente quer voltar atrás', en: 'The client wants to go back' },
    fala: {
      pt: '“Volta pro selo redondo, acho que era melhor.”',
      en: '“Bring back the round seal, I think it was better.”',
    },
    quem: { pt: 'Davi, na rodada 4', en: 'Davi, in round 4' },
    fatos: [
      {
        tipo: 'trocada',
        texto: { pt: 'Selo redondo com bússola', en: 'Round seal with a compass' },
      },
      {
        tipo: 'gosto',
        texto: {
          pt: 'Só o nome: o wordmark segura a marca',
          en: 'Wordmark only: the name carries the logo',
        },
      },
      {
        tipo: 'pessoa',
        texto: {
          pt: '“O selo sumia na tampa do copo, com 3 cm”',
          en: '“The seal got lost on the cup lid at 3 cm”',
        },
      },
    ],
    desfecho: {
      pt: 'Em dez segundos você mostra por que o selo saiu e quem pediu. A conversa vira escolha consciente, não vai-e-volta.',
      en: 'In ten seconds you show why the seal went away and who asked for it. The talk becomes a conscious choice, not back-and-forth.',
    },
  },
  {
    id: 'novo',
    titulo: { pt: 'Gente nova entrando no job', en: 'Someone new joins the job' },
    fala: {
      pt: '“Entrei hoje no job da Orla. Por onde eu começo?”',
      en: '“I joined the Orla job today. Where do I start?”',
    },
    quem: { pt: 'designer que chegou no estúdio', en: 'a designer new to the studio' },
    fatos: [
      { tipo: 'veto', texto: { pt: 'Nada de clichê de praia', en: 'No beach clichés' } },
      {
        tipo: 'veto',
        texto: { pt: 'Areia na frente, azul só de detalhe', en: 'Sand leads, blue only as accent' },
      },
      { tipo: 'referencia', texto: { pt: 'Cartas náuticas antigas', en: 'Old nautical charts' } },
      {
        tipo: 'aberta',
        texto: { pt: 'Em aberto: nome dos blends', en: 'Open: naming the blends' },
      },
    ],
    desfecho: {
      pt: 'A árvore de direção de arte responde antes de qualquer reunião. Ninguém precisa ser o arquivo vivo do cliente.',
      en: 'The art-direction tree answers before any meeting. Nobody has to be the client’s living archive.',
    },
  },
  {
    id: 'ia',
    titulo: { pt: 'A IA criando dentro da direção', en: 'AI creating inside the direction' },
    fala: {
      pt: '“Gera três posts pro lançamento do blend novo.”',
      en: '“Make three posts for the new blend launch.”',
    },
    quem: { pt: 'pedido pro Claude, pelo MCP', en: 'asked to Claude, over MCP' },
    fatos: [
      {
        tipo: 'veto',
        texto: { pt: 'Respeita: nada de clichê de praia', en: 'Respects: no beach clichés' },
      },
      { tipo: 'gosto', texto: { pt: 'Usa: areia na frente', en: 'Uses: sand up front' } },
      { tipo: 'referencia', texto: { pt: 'Cita: cartas náuticas', en: 'Cites: nautical charts' } },
    ],
    desfecho: {
      pt: 'A IA lê o Atlas antes de criar. A peça já nasce dentro da direção, com o motivo de cada escolha do lado.',
      en: 'The AI reads Atlas before it creates. The piece is born inside the direction, with the reason for each choice next to it.',
    },
  },
];

/** O projeto da embalagem do blend, do briefing à entrega. */
export const PROJETO: { titulo: Txt; texto: Txt; tipo: Tipo }[] = [
  {
    tipo: 'veto',
    titulo: { pt: 'Briefing', en: 'Brief' },
    texto: {
      pt: '“Café de origem, mas sem cara de praia.” Isso virou o primeiro veto da marca.',
      en: '“Origin coffee, but nothing that looks like the beach.” That became the brand’s first veto.',
    },
  },
  {
    tipo: 'trocada',
    titulo: { pt: 'Rodada 2', en: 'Round 2' },
    texto: {
      pt: 'O azul lembrava loja de surf. A areia foi pra frente e o azul virou detalhe.',
      en: 'The blue read as a surf shop. Sand moved up front and blue became a detail.',
    },
  },
  {
    tipo: 'referencia',
    titulo: { pt: 'Rodada 3', en: 'Round 3' },
    texto: {
      pt: 'Entraram as cartas náuticas antigas como referência. O selo redondo caiu e ficou só o nome.',
      en: 'Old nautical charts came in as reference. The round seal went and only the name stayed.',
    },
  },
  {
    tipo: 'projeto',
    titulo: { pt: 'Entrega', en: 'Delivery' },
    texto: {
      pt: 'A embalagem final carrega as quatro decisões, e o próximo job da Orla já começa com elas.',
      en: 'The final bag carries all four decisions, and Orla’s next job starts with them.',
    },
  },
];

/** Anatomia: as camadas de uma decisão, de baixo (a fala) pra cima (a peça). */
export const CAMADAS: { tipo: Tipo; nome: Txt; detalhe: Txt; cor: string }[] = [
  {
    tipo: 'pessoa',
    cor: '#a3a3a3',
    nome: { pt: 'o que o cliente falou', en: 'what the client said' },
    detalhe: {
      pt: '“Bota a areia na frente.” Davi, 22 de novembro, na reunião da rodada 2.',
      en: '“Put the sand up front.” Davi, November 22, in the round 2 meeting.',
    },
  },
  {
    tipo: 'veto',
    cor: '#e8ff3a',
    nome: { pt: 'a decisão', en: 'the decision' },
    detalhe: {
      pt: 'Areia na frente, azul só de detalhe. Regra, vigente, e troca a decisão do azul.',
      en: 'Sand leads, blue only as accent. A rule, in force, replacing the blue decision.',
    },
  },
  {
    tipo: 'elemento',
    cor: '#d9d4cc',
    nome: { pt: 'a cor da marca', en: 'the brand color' },
    detalhe: {
      pt: 'Cor: areia, vidro do mar e um laranja de torra. A decisão mora aqui.',
      en: 'Color: sand, sea glass and a roast orange. The decision lives here.',
    },
  },
  {
    tipo: 'referencia',
    cor: '#c4a7ff',
    nome: { pt: 'a referência por trás', en: 'the reference behind it' },
    detalhe: {
      pt: 'Cartas náuticas antigas: o traço e as letras que justificam o caminho.',
      en: 'Old nautical charts: the line weight and lettering that justify the path.',
    },
  },
  {
    tipo: 'peca',
    cor: '#6ad1ff',
    nome: { pt: 'a embalagem', en: 'the packaging' },
    detalhe: {
      pt: 'Saco do blend, rodada 2. A peça aponta pra cada decisão que moldou ela.',
      en: 'Blend bag, round 2. The piece points to every decision that shaped it.',
    },
  },
];

/** Árvore de direção de arte da Orla, como a visão Direção do Atlas mostra. */
export type Folha = { id: string; tipo: Tipo; titulo: Txt; texto?: Txt };
export interface Ramo {
  id: string;
  nome: Txt;
  folhas: Folha[];
}
export const RAMOS: Ramo[] = [
  {
    id: 'conceito',
    nome: { pt: 'Conceito', en: 'Concept' },
    folhas: [
      {
        id: 'd-sem-cliche',
        tipo: 'veto',
        titulo: { pt: 'Nada de clichê de praia', en: 'No beach clichés' },
        texto: {
          pt: 'Sem palmeira, onda ou prancha na embalagem.',
          en: 'No palm trees, waves or surfboards.',
        },
      },
    ],
  },
  {
    id: 'cor',
    nome: { pt: 'Cor', en: 'Color' },
    folhas: [
      {
        id: 'd-areia',
        tipo: 'veto',
        titulo: {
          pt: 'Areia na frente, azul só de detalhe',
          en: 'Sand leads, blue only as accent',
        },
        texto: { pt: 'Trocou o azul do mar.', en: 'Replaced the sea blue.' },
      },
    ],
  },
  {
    id: 'logo',
    nome: { pt: 'Logo', en: 'Logo' },
    folhas: [
      {
        id: 'd-wordmark',
        tipo: 'gosto',
        titulo: { pt: 'Só o nome', en: 'Wordmark only' },
        texto: { pt: 'O selo sumia em 3 cm.', en: 'The seal got lost at 3 cm.' },
      },
    ],
  },
  {
    id: 'grafismo',
    nome: { pt: 'Grafismo', en: 'Graphics' },
    folhas: [
      {
        id: 'd-mapa',
        tipo: 'gosto',
        titulo: { pt: 'A origem como mapa', en: 'Origin as a map' },
        texto: {
          pt: 'Cada blend mostra um pedaço de mapa.',
          en: 'Each blend shows a map fragment.',
        },
      },
      {
        id: 'ref-cartas',
        tipo: 'referencia',
        titulo: { pt: 'Cartas náuticas antigas', en: 'Old nautical charts' },
      },
    ],
  },
  {
    id: 'imagem',
    nome: { pt: 'Imagem', en: 'Imagery' },
    folhas: [
      {
        id: 'd-foto',
        tipo: 'veto',
        titulo: { pt: 'Nada de foto de banco', en: 'No stock photos' },
        texto: {
          pt: 'Só foto tirada no balcão, na abertura.',
          en: 'Only photos taken at the bar, at opening.',
        },
      },
    ],
  },
];

/** O que o botão "Sugerir" devolve, em ordem. Cada sugestão cita de onde sai, como no Atlas. */
export interface Sugestao {
  id: string;
  ramo: string;
  titulo: Txt;
  texto: Txt;
  base: Txt[];
}
export const SUGESTOES: Sugestao[] = [
  {
    id: 's-letreiro',
    ramo: 'tipografia',
    titulo: { pt: 'Letreiro de carta náutica', en: 'Chart lettering for headings' },
    texto: {
      pt: 'Caixa-alta espaçada e levemente itálica, como os nomes de lugar nas cartas.',
      en: 'Spaced, slightly italic capitals, like place names on old charts.',
    },
    base: [
      { pt: 'Cartas náuticas antigas', en: 'Old nautical charts' },
      { pt: 'Só o nome', en: 'Wordmark only' },
    ],
  },
  {
    id: 's-rota',
    ramo: 'grafismo',
    titulo: { pt: 'Linha de rota em toda peça', en: 'A route line on every piece' },
    texto: {
      pt: 'Um tracejado fino, como nas cartas, atravessa saco, cardápio e vitrine.',
      en: 'A thin dashed line, chart style, runs across bag, menu and window.',
    },
    base: [
      { pt: 'A origem como mapa', en: 'Origin as a map' },
      { pt: 'Cartas náuticas antigas', en: 'Old nautical charts' },
    ],
  },
  {
    id: 's-kraft',
    ramo: 'materia',
    titulo: { pt: 'Kraft cru com uma cor só', en: 'Raw kraft, one ink' },
    texto: {
      pt: 'Impressão numa cor sobre o kraft: a areia vem do próprio papel.',
      en: 'One-color print on kraft: the sand comes from the paper itself.',
    },
    base: [{ pt: 'Areia na frente, azul só de detalhe', en: 'Sand leads, blue only as accent' }],
  },
];

export const NOMES_RAMO: Record<string, Txt> = {
  conceito: { pt: 'Conceito', en: 'Concept' },
  cor: { pt: 'Cor', en: 'Color' },
  tipografia: { pt: 'Tipografia', en: 'Type' },
  logo: { pt: 'Logo', en: 'Logo' },
  imagem: { pt: 'Imagem', en: 'Imagery' },
  grafismo: { pt: 'Grafismo', en: 'Graphics' },
  materia: { pt: 'Matéria', en: 'Material' },
  voz: { pt: 'Voz', en: 'Voice' },
};

/** Os vídeos gravados do Atlas real (exemplo Orla). Arquivos em public/atlas/reels/<id>-<lang>.mp4. */
export const REELS: { id: string; titulo: Txt }[] = [
  {
    id: 'constelacao',
    titulo: {
      pt: 'Constelação: o que se liga com o quê',
      en: 'Constellation: what connects to what',
    },
  },
  {
    id: 'tempo',
    titulo: { pt: 'Linha do tempo: o que mudou e quando', en: 'Timeline: what changed and when' },
  },
  {
    id: 'direcao',
    titulo: { pt: 'Direção: a direção de arte', en: 'Direction: the art direction' },
  },
  { id: 'temas', titulo: { pt: 'Temas: padrão e caderno', en: 'Themes: default and notebook' } },
];
