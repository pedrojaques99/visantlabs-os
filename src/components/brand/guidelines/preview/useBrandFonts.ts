import { useEffect } from 'react';

/**
 * Dynamic Google-Fonts loading for the preview. `useBrandFonts` loads the brand's own
 * heading/body families; `useGoogleFonts` loads ANY families a synced template references
 * (Red Hat Mono, Almarai, Geist…) so imported Figma frames render in their real type, not
 * a system fallback. Each family gets its own <link> (deduped) so one bad family can't
 * break the others.
 */

const FONT_LINK_ID = 'preview-google-fonts';
const loaded = new Set<string>();

// Generic / system families that don't need (and would break) a Google Fonts request.
// Inter is NOT here: the app doesn't ship it, so skipping it left every brand
// set in Inter rendering in the system fallback.
const SYSTEM = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'system-ui',
  'system',
  'arial',
  'helvetica',
  'times new roman',
  'georgia',
  'courier',
  'courier new',
]);

/** Extract the primary family name from a CSS font stack (`'Unbounded', ...` → Unbounded). */
function familyFromStack(stack?: string): string | undefined {
  if (!stack) return undefined;
  const m = stack.match(/^\s*['"]?([^'",]+)['"]?/);
  return m?.[1]?.trim();
}

const fontLinkId = (family: string) =>
  `${FONT_LINK_ID}-${family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
const cssHref = (family: string, weights: boolean) =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}${
    weights ? ':wght@300;400;500;600;700' : ''
  }&display=swap`;

/**
 * One <link> PER family (idempotent). A single combined css2 URL fails whole
 * (HTTP 400) when ONE family is unknown or lacks a requested weight — so one
 * bad entry used to leave every brand font on the fallback. A family that
 * rejects the weight range retries once as its default face (400 only).
 */
export function loadGoogleFonts(families: Array<string | undefined>): void {
  if (typeof document === 'undefined') return;
  for (const raw of families) {
    const f = raw?.trim();
    if (!f || SYSTEM.has(f.toLowerCase()) || loaded.has(f)) continue;
    loaded.add(f);
    const id = fontLinkId(f);
    if (document.getElementById(id)) continue;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = cssHref(f, true);
    link.onerror = () => {
      if (link.dataset.retried) return;
      link.dataset.retried = '1';
      link.href = cssHref(f, false);
    };
    document.head.appendChild(link);
  }
}

/** Load arbitrary font families (e.g. the ones a synced template uses). */
export function useGoogleFonts(families: string[]): void {
  const key = families.join('|');
  useEffect(() => {
    loadGoogleFonts(families);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** Load the brand's heading/body web fonts so previews render in-brand, not a fallback. */
export function useBrandFonts(headingFamily?: string, bodyFamily?: string): void {
  const heading = familyFromStack(headingFamily);
  const body = familyFromStack(bodyFamily);
  useEffect(() => {
    loadGoogleFonts([heading, body]);
  }, [heading, body]);
}
