/**
 * Marca de cada app que usa "Entrar com Visant" (SSoT).
 *
 * As telas de login (OAuth em /oauth/authorize e o popup do plugin/Club/CLI)
 * mostram a marca do app que pediu o login. Este é o ÚNICO lugar com esses
 * dados: o cliente OAuth aponta pra cá pela chave `brand` (oauth-first-party.ts) e
 * a origem do popup (`?source=`) também.
 *
 * Dois níveis, sempre decididos AQUI, nunca pelo que o cliente manda:
 * - `visant`: app da própria Visant. Marca completa + "by Visant" ao lado do nome.
 * - `partner`: parceiro cadastrado. Marca dele + "Entrar com Visant" como linha de autoridade.
 * Sem entrada aqui = app externo (cadastro aberto, DCR): tela neutra da Visant, nome só
 * como texto e o aviso de "não verificado". Nunca mostrar logo que o cliente mandou
 * (seria um convite pra phishing).
 *
 * Os dados saíram do próprio app (repo ou site no ar); a origem está ao lado de cada um.
 * Marcas são SVG inline (currentColor): não dependem do CSP de img-src nem de rede.
 */
import { colord, extend } from 'colord';
import a11yPlugin from 'colord/plugins/a11y';
import { firstPartyClient } from './oauth-first-party.js';

extend([a11yPlugin]);

export type AppTier = 'visant' | 'partner';
export type BrandLang = 'pt' | 'en';

export interface AppBrand {
  key: string;
  tier: AppTier;
  /** Nome curto como aparece na tela ("Entrar no Atlas…"). */
  name: string;
  tagline: Record<BrandLang, string>;
  /** Cor de destaque do app (#rrggbb). Vai no botão principal e no anel de foco. */
  accent: string;
  /** Fundo do selo onde a marca fica (a superfície do próprio app). */
  surface: string;
  /** Marca em SVG com currentColor. Sem ela, o selo é o quadradinho de cor (Builder World). */
  logoSvg?: string;
  /** Faixa de capa no topo do cartão: imagem pública do próprio app, https. */
  coverUrl?: string;
  /** Ponto da capa que fica à vista (CSS object-position). Padrão: topo. */
  coverFocus?: string;
  homeUrl: string;
  /** Nome em mono caixa-alta espaçada, como o app escreve o próprio nome. */
  wordmark?: 'mono-caps';
}

/* Isótipo da Visant: o mesmo de visant-club/public/marca/icone-visant.svg e
   visant-board/public/assets/brand/icon visant.svg. É a marca dos apps da casa. */
const ISOTYPE = `<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" viewBox="0 45 2650 1252" fill="currentColor"><path d="M1709.48 45L0 670.702L936.065 1296.75L2649.67 670.702L1709.48 45ZM311.736 670.702L1324.83 283.648L2337.93 670.702L1323.8 1057.24L311.736 670.702Z"/><path d="M1322.78 1057.61L1085.67 670.727L1322.78 283.674L1564 670.727L1322.78 1057.61Z"/></svg>`;

export const APP_BRANDS = {
  atlas: {
    key: 'atlas',
    tier: 'visant',
    name: 'Atlas',
    // src/locales/*.json → apps.atlas.description
    tagline: {
      pt: 'O mapa das decisões de cada marca.',
      en: 'A map of the decisions behind every brand.',
    },
    // --atlas-accent (src/index.css) = --gosto do visant-atlas (ui/index.html)
    accent: '#e8ff3a',
    surface: '#0d0d0d',
    logoSvg: ISOTYPE,
    // capa do Atlas na landing (public/atlas/og.png), o grafo de uma marca
    coverUrl: 'https://visantlabs.com/atlas/og.png',
    coverFocus: 'center 60%',
    homeUrl: 'https://atlas.visantlabs.com',
  },
  board: {
    key: 'board',
    tier: 'visant',
    name: 'Board',
    // visant-board/README.md
    tagline: {
      pt: 'O sistema da Visant: CRM, propostas e financeiro.',
      en: "Visant's operating system: CRM, proposals and finance.",
    },
    // visant-board/app/globals.css → --brand-accent-500: 187 82% 50%
    accent: '#17d0e8',
    surface: '#0a0a0a',
    logoSvg: ISOTYPE,
    // visant-board/public/assets/og-image.jpg, servida pelo visant.co
    coverUrl: 'https://www.visant.co/assets/og-image.jpg',
    homeUrl: 'https://www.visant.co',
  },
  club: {
    key: 'club',
    tier: 'visant',
    name: 'Club',
    // visant-club/app/layout.tsx → metadata.description
    tagline: {
      pt: 'O estúdio que constrói as próprias ferramentas.',
      en: 'The studio that builds its own tools.',
    },
    // visant-club/tokens.lock.json → accent / bg
    accent: '#52ddeb',
    surface: '#0a0a0b',
    logoSvg: ISOTYPE,
    homeUrl: 'https://app.visant.club',
  },
  plugin: {
    key: 'plugin',
    tier: 'visant',
    // plugin/manifest.json → name "Visant Copilot"
    name: 'Copilot',
    tagline: {
      pt: 'O plugin da Visant pro Figma.',
      en: "Visant's plugin for Figma.",
    },
    // --brand-cyan do app (src/index.css), que o plugin usa
    accent: '#00dee6',
    surface: '#100e0d',
    logoSvg: ISOTYPE,
    homeUrl: 'https://www.figma.com/community/plugin/1361517865223368297',
  },
  cli: {
    key: 'cli',
    tier: 'visant',
    name: 'CLI',
    // cli/package.json → description
    tagline: {
      pt: 'Conecta suas ferramentas de IA à inteligência de marca.',
      en: 'Connect your AI tools to brand intelligence.',
    },
    accent: '#00dee6',
    surface: '#100e0d',
    logoSvg: ISOTYPE,
    homeUrl: 'https://www.npmjs.com/package/visantlabs',
  },
  'builder-world': {
    key: 'builder-world',
    tier: 'partner',
    name: 'Builder World',
    // builder-world/app/src/entrada.ts → h1 da tela de entrada
    tagline: {
      pt: 'Seu trabalho vira a cidade.',
      en: 'Your work becomes the city.',
    },
    // builder-world/app/src/estilo.css → --ac / --bg; a marca deles é o
    // quadradinho de cor + nome em mono caixa-alta (.marca / .marca-ponto)
    accent: '#52ddeb',
    surface: '#0a0a0b',
    wordmark: 'mono-caps',
    homeUrl: 'https://builder-world-livid.vercel.app',
  },
} as const satisfies Record<string, AppBrand>;

export type AppBrandKey = keyof typeof APP_BRANDS;

/** Origem do popup (`?source=`) → marca. `app` é o próprio Visant Labs: tela padrão. */
const POPUP_SOURCE_BRAND: Record<string, AppBrandKey> = {
  plugin: 'plugin',
  club: 'club',
  cli: 'cli',
};

/**
 * A marca do app que pediu o login, ou null (app externo / sem marca própria).
 * Procura por client_id primeiro, depois pela origem do popup.
 */
export function appBrandFor(p: {
  clientId?: string | null;
  source?: string | null;
}): AppBrand | null {
  const key =
    firstPartyClient(p.clientId)?.brand ||
    (p.source && Object.hasOwn(POPUP_SOURCE_BRAND, p.source) && POPUP_SOURCE_BRAND[p.source]) ||
    null;
  return key ? APP_BRANDS[key] : null;
}

// ── Cor de destaque legível ─────────────────────────────────────────────────

/** Fundo das telas de OAuth nos dois temas (tokens --background de oauth-pages.ts, em hex). */
const PAGE_BG = { light: '#f9f5f3', dark: '#100e0d' } as const;
const AA_TEXT = 4.5;
const AA_UI = 3;

export interface AccentTokens {
  /** Fundo do botão principal. */
  accent: string;
  /** Texto sobre o botão (preto ou branco, o que passar AA). */
  on: string;
  /** Anel de foco por tema: o destaque se contrastar 3:1 com o fundo, senão null (fica o padrão). */
  ringLight: string | null;
  ringDark: string | null;
}

/**
 * Tokens do destaque, ou null quando a cor não serve (inválida ou o texto do
 * botão não passa AA): aí a tela fica com o botão padrão da Visant.
 */
export function accentTokens(hex: string, minText = AA_TEXT): AccentTokens | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const c = colord(hex);
  const DARK = '#0a0a0a';
  const onDark = c.contrast(DARK);
  const onWhite = c.contrast('#ffffff');
  const on = onDark >= onWhite ? DARK : '#ffffff';
  if (Math.max(onDark, onWhite) < minText) return null;
  const ring = (bg: string) => (c.contrast(bg) >= AA_UI ? hex.toLowerCase() : null);
  return {
    accent: hex.toLowerCase(),
    on,
    ringLight: ring(PAGE_BG.light),
    ringDark: ring(PAGE_BG.dark),
  };
}

// ── Apps externos conhecidos (pelo endereço de volta) ─────────────────────────

/**
 * Agentes e apps de fora que a gente reconhece pelo HOST do redirect_uri. O código de
 * acesso só chega nesse host, então o nome não dá pra forjar trocando o client_name do
 * cadastro aberto. Não são da Visant nem parceiros: só nome em texto, sem logo, sem cor,
 * e sem o aviso de "não verificado".
 */
export interface KnownApp {
  name: string;
  host: string;
}

const KNOWN_APP_HOSTS: ReadonlyArray<{ name: string; hosts: readonly string[] }> = [
  { name: 'Claude', hosts: ['claude.ai', 'claude.com'] },
  { name: 'ChatGPT', hosts: ['chatgpt.com', 'chat.openai.com'] },
];

/** Só https e host exato (ou subdomínio) da lista. Qualquer outra coisa = desconhecido. */
export function knownAppFor(redirectUri: string | null | undefined): KnownApp | null {
  if (!redirectUri) return null;
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  for (const app of KNOWN_APP_HOSTS) {
    if (app.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
      return { name: app.name, host };
    }
  }
  return null;
}
