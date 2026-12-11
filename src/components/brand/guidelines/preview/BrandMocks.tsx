import React from 'react';
import type { MockTokens } from './mockTokens';
import { buildRoleTheme } from './mockTokens';
import { Artboard } from './Artboard';
import { FitText } from './FitText';

/** User-editable content overrides (the "trocar textos/variáveis" lever). */
export interface MockOverrides {
  name?: string;
  tagline?: string;
  headline?: string;
  body?: string;
}

interface MockProps {
  tokens: MockTokens;
  className?: string;
  /** Forwarded to the Artboard's fixed inner node — the export/capture target. */
  exportRef?: React.Ref<HTMLDivElement>;
  /** Color-combination index (algorithmic re-skin of the same brand palette). */
  variant?: number;
  /** Editable text overrides; fall back to brand-derived content when empty. */
  overrides?: MockOverrides;
}

/** Resolve display content once per mock: override → brand token → sensible default. */
export function resolveContent(tokens: MockTokens, o?: MockOverrides) {
  const name = o?.name?.trim() || tokens.name;
  const tagline = o?.tagline?.trim() || tokens.tagline || '';
  const headline =
    o?.headline?.trim() || firstSentence(tokens.manifestoFirstLine) || tagline || `${name}.`;
  const body = o?.body?.trim() || firstSentence(tokens.description) || '';
  return { name, tagline, headline, body };
}

/** Pick a media URL by category, cycling by index */
function pickMedia(
  tokens: MockTokens,
  category: keyof MockTokens['mediaByCategory'],
  index = 0
): string | undefined {
  const urls = tokens.mediaByCategory[category];
  return urls.length > 0 ? urls[index % urls.length] : undefined;
}

/** Truncate text at word boundary, adding ellipsis if needed */
function smartTrunc(text: string | undefined, max: number): string {
  if (!text) return '';
  if (text.length <= max) return text;
  // Find last space before max, then trim trailing punctuation
  const cut = text.lastIndexOf(' ', max);
  const end = cut > max * 0.4 ? cut : max;
  return text.slice(0, end).replace(/[,;:\s]+$/, '') + '…';
}

/**
 * First complete sentence (up to the first . ! ?) — for headlines/body that read as a
 * finished thought instead of a mid-word `…` cut. Falls back to the whole string when
 * there's no terminal punctuation. If the sentence is very long, degrades to a clean
 * word-boundary trim (still no mid-word break).
 */
function firstSentence(text: string | undefined, softMax = 120): string {
  if (!text) return '';
  const m = text.match(/^(.*?[.!?])(\s|$)/);
  const s = (m ? m[1] : text).trim();
  return s.length > softMax ? smartTrunc(s, softMax) : s;
}

const Logo: React.FC<{ tokens: MockTokens; mode?: 'light' | 'dark' | 'auto'; size?: number }> = ({
  tokens,
  mode = 'auto',
  size = 28,
}) => {
  const logo =
    (mode === 'light' && tokens.lightLogo) ||
    (mode === 'dark' && tokens.darkLogo) ||
    tokens.primaryLogo ||
    tokens.iconLogo;

  if (logo) {
    return (
      <img
        src={logo.url}
        alt={tokens.name || 'Brand logo'}
        style={{ height: size, width: 'auto', objectFit: 'contain', maxWidth: size * 4 }}
      />
    );
  }
  const displayName = tokens.name || 'Brand';
  return (
    <span
      className="font-bold tracking-tight"
      style={{ fontFamily: tokens.headingFamily, fontSize: size * 0.72 }}
    >
      {displayName}
    </span>
  );
};

// ── Instagram Feed (1080×1080) ───────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] Instagram` in Figma exactly (padding 72,
// ── LinkedIn Post (1200×628) ─────────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] LinkedIn` (colored left panel + headline).
// ── Poster (1080×1440) ───────────────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] Poster` (centered logo, hero, divider).
export const PosterMock: React.FC<MockProps> = ({
  tokens,
  className,
  exportRef,
  variant = 0,
  overrides,
}) => {
  const t = buildRoleTheme(tokens, variant);
  const c = resolveContent(tokens, overrides);
  const swatches = [t.primary, t.secondary, t.accent, t.textMuted, t.text];
  return (
    <Artboard w={1080} h={1440} className={className} exportRef={exportRef}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: t.bg,
          color: t.text,
          borderRadius: 36,
          padding: 76,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span
            style={{
              fontFamily: tokens.bodyFamily,
              fontSize: 22,
              letterSpacing: 4,
              textTransform: 'uppercase',
              opacity: 0.6,
            }}
          >
            {c.name}
          </span>
          <span
            style={{
              fontFamily: tokens.bodyFamily,
              fontSize: 22,
              letterSpacing: 4,
              textTransform: 'uppercase',
              opacity: 0.4,
            }}
          >
            {new Date().getFullYear()}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 44,
            textAlign: 'center',
          }}
        >
          <Logo tokens={tokens} size={72} />
          <FitText
            maxFontSize={104}
            minFontSize={44}
            maxWidth={928}
            maxHeight={470}
            lineHeight={0.94}
            style={{
              fontFamily: tokens.headingFamily,
              fontWeight: 500,
              letterSpacing: '-0.03em',
              textAlign: 'center',
              color: t.text,
              marginInline: 'auto',
            }}
          >
            {c.headline}
          </FitText>
          <span style={{ width: 90, height: 4, background: t.accent }} />
          <p
            style={{
              fontFamily: tokens.bodyFamily,
              fontSize: 26,
              lineHeight: 1.45,
              maxWidth: 760,
              opacity: 0.85,
              color: t.textMuted,
            }}
          >
            {c.body || c.tagline}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {swatches.map((hex, i) => (
              <span key={i} style={{ width: 44, height: 10, background: hex }} />
            ))}
          </div>
          <span
            style={{
              fontFamily: tokens.bodyFamily,
              fontSize: 20,
              letterSpacing: 3,
              textTransform: 'uppercase',
              opacity: 0.4,
            }}
          >
            #{c.name.toLowerCase().replace(/\s+/g, '')}
          </span>
        </div>
      </div>
    </Artboard>
  );
};

// ── Stories (1080×1920) ──────────────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] Stories` (progress bars, avatar, CTA).
// ── Website Hero (1920×1080) ─────────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] Website` (nav, hero + buttons, footer).
export const WebsiteHeroMock: React.FC<MockProps> = ({
  tokens,
  className,
  exportRef,
  variant = 0,
  overrides,
}) => {
  const t = buildRoleTheme(tokens, variant);
  const c = resolveContent(tokens, overrides);
  const swatches = [t.primary, t.secondary, t.accent, t.textMuted, t.text];
  const link = {
    fontFamily: tokens.bodyFamily,
    fontSize: 20,
    letterSpacing: 2,
    textTransform: 'uppercase' as const,
  };
  const btn = {
    padding: '16px 32px',
    borderRadius: 12,
    fontFamily: tokens.bodyFamily,
    fontSize: 20,
    fontWeight: 600,
    letterSpacing: 2,
    textTransform: 'uppercase' as const,
  };
  return (
    <Artboard w={1920} h={1080} className={className} exportRef={exportRef}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          background: t.bg,
          color: t.text,
          borderRadius: 32,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '40px 64px',
          }}
        >
          <Logo tokens={tokens} size={48} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 36 }}>
            {['Sobre', 'Produto', 'Contato'].map((l) => (
              <span key={l} style={{ ...link, opacity: 0.55 }}>
                {l}
              </span>
            ))}
            <span style={{ ...btn, background: t.primary, color: t.accentText }}>Começar</span>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            padding: '0 100px',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1180 }}>
            <span
              style={{
                fontFamily: tokens.bodyFamily,
                fontSize: 22,
                letterSpacing: 6,
                textTransform: 'uppercase',
                opacity: 0.85,
                color: t.accent,
              }}
            >
              {c.tagline || c.name}
            </span>
            <FitText
              maxFontSize={120}
              minFontSize={52}
              maxWidth={1180}
              maxHeight={430}
              lineHeight={0.96}
              style={{
                fontFamily: tokens.headingFamily,
                fontWeight: 500,
                letterSpacing: '-0.03em',
                color: t.text,
              }}
            >
              {c.headline}
            </FitText>
            <p
              style={{
                fontFamily: tokens.bodyFamily,
                fontSize: 28,
                lineHeight: 1.4,
                maxWidth: 1000,
                color: t.textMuted,
              }}
            >
              {c.body || 'Build something extraordinary with a brand that stands out.'}
            </p>
            <div style={{ display: 'flex', gap: 16, marginTop: 8 }}>
              <span style={{ ...btn, background: t.primary, color: t.accentText }}>
                Começar agora
              </span>
              <span
                style={{
                  ...btn,
                  background: 'transparent',
                  color: t.text,
                  border: `2px solid ${t.text}40`,
                }}
              >
                Saiba mais
              </span>
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '32px 64px',
          }}
        >
          <div style={{ display: 'flex', gap: 12 }}>
            {swatches.map((hex, i) => (
              <span
                key={i}
                style={{ width: 22, height: 22, borderRadius: '50%', background: hex }}
              />
            ))}
          </div>
          <span
            style={{
              fontFamily: tokens.bodyFamily,
              fontSize: 18,
              letterSpacing: 3,
              textTransform: 'uppercase',
              opacity: 0.4,
            }}
          >
            {c.name} · {new Date().getFullYear()}
          </span>
        </div>
      </div>
    </Artboard>
  );
};

// ── Business Card (1050×600) ─────────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] Business Card` (accent stripe, identity).
export const BusinessCardMock: React.FC<MockProps> = ({
  tokens,
  className,
  exportRef,
  variant = 0,
  overrides,
}) => {
  const t = buildRoleTheme(tokens, variant);
  const c = resolveContent(tokens, overrides);
  const dots = [t.primary, t.secondary, t.accent];
  return (
    <Artboard w={1050} h={600} className={className} exportRef={exportRef}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          background: t.bg,
          color: t.text,
          borderRadius: 28,
          overflow: 'hidden',
        }}
      >
        <div style={{ width: 16, height: '100%', background: t.primary }} />
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '56px 64px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Logo tokens={tokens} size={48} />
            <div style={{ display: 'flex', gap: 8 }}>
              {dots.map((hex, i) => (
                <span
                  key={i}
                  style={{ width: 16, height: 16, borderRadius: '50%', background: hex }}
                />
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3
              style={{
                fontFamily: tokens.headingFamily,
                fontWeight: 500,
                fontSize: 46,
                color: t.text,
              }}
            >
              Jane Doe
            </h3>
            <p
              style={{
                fontFamily: tokens.bodyFamily,
                fontSize: 20,
                letterSpacing: 4,
                textTransform: 'uppercase',
                color: t.accent,
              }}
            >
              Creative Director
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <p style={{ fontFamily: tokens.bodyFamily, fontSize: 18, opacity: 0.5 }}>
                hello@{c.name.toLowerCase().replace(/\s+/g, '')}.com
              </p>
              <p style={{ fontFamily: tokens.bodyFamily, fontSize: 18, opacity: 0.5 }}>
                +1 (555) 000-0000
              </p>
            </div>
            <span
              style={{
                fontFamily: tokens.bodyFamily,
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: 3,
                textTransform: 'uppercase',
                opacity: 0.35,
              }}
            >
              {c.name}
            </span>
          </div>
        </div>
      </div>
    </Artboard>
  );
};

// ── Email Header (1200×400) ──────────────────────────────────────────────────
// Fixed-px artboard — mirrors `[Template] Email` (logo panel, copy, action).
// ── Editorial presets (adapted from the Visant Design Library) ────────────────

/** Split a short phrase into two balanced halves — for split-tagline lockups. */
export function splitTwo(text?: string): [string, string] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [words[0] || '', ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

// ── Editorial Landing Hero (1920×1080) ───────────────────────────────────────
export const EditorialHeroMock: React.FC<MockProps> = ({
  tokens,
  className,
  exportRef,
  variant = 0,
  overrides,
}) => {
  const t = buildRoleTheme(tokens, variant);
  const c = resolveContent(tokens, overrides);
  const photo =
    pickMedia(tokens, 'stock') ||
    pickMedia(tokens, 'product') ||
    pickMedia(tokens, 'background') ||
    pickMedia(tokens, 'graphic');
  const caption = c.tagline || c.body;
  return (
    <Artboard w={1920} h={1080} className={className} exportRef={exportRef}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: t.bg,
          color: t.text,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 64,
            right: 64,
            bottom: 64,
            top: 300,
            borderRadius: 4,
            overflow: 'hidden',
            background: t.primary,
          }}
        >
          {photo ? (
            <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Logo tokens={tokens} size={96} mode="auto" />
            </div>
          )}
        </div>
        <div
          style={{
            position: 'absolute',
            left: 64,
            top: 120,
            background: t.bg,
            paddingRight: 48,
            paddingBottom: 28,
            maxWidth: 1040,
          }}
        >
          <FitText
            maxFontSize={130}
            minFontSize={52}
            maxWidth={900}
            maxHeight={340}
            lineHeight={0.98}
            style={{
              fontFamily: tokens.headingFamily,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '-0.02em',
              color: t.text,
            }}
          >
            {c.headline}
          </FitText>
        </div>
        <div
          style={{
            position: 'absolute',
            right: 64,
            top: 128,
            width: 300,
            fontFamily: tokens.bodyFamily,
            fontSize: 24,
            lineHeight: 1.4,
            color: t.textMuted,
          }}
        >
          {firstSentence(caption, 90)}
        </div>
      </div>
    </Artboard>
  );
};
