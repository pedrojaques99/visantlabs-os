import { useEffect, useState } from 'react';
import type React from 'react';
import { getProxiedUrl } from '@/utils/proxyUtils';

/**
 * Which plate a logo should sit on, decided by the LOGO's own pixels — not by
 * the page theme. A white/negative mark on the old hard-coded white plate
 * vanished; a dark mark on the dark brand surface vanished in Assets.
 *
 * - `light` → mark is dark/colored: put it on a light plate.
 * - `dark`  → mark is light (white/negative): put it on a dark plate.
 * - `neutral` → couldn't sample (CORS, broken image, still loading): a
 *   transparency checkerboard from theme tokens, which shows any mark.
 */
export type LogoPlate = 'light' | 'dark' | 'neutral';

const cache = new Map<string, LogoPlate>();
const SAMPLE = 32;

function sampleLogo(url: string): Promise<LogoPlate> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = SAMPLE;
        canvas.height = SAMPLE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve('neutral');
        ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
        const { data } = ctx.getImageData(0, 0, SAMPLE, SAMPLE); // throws if tainted
        let weight = 0;
        let lum = 0;
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3] / 255;
          if (a < 0.1) continue;
          // Perceived luminance (sRGB coefficients), weighted by coverage.
          const l = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
          lum += l * a;
          weight += a;
        }
        if (weight === 0) return resolve('neutral');
        resolve(lum / weight > 0.62 ? 'dark' : 'light');
      } catch {
        resolve('neutral');
      }
    };
    img.onerror = () => resolve('neutral');
    img.src = url;
  });
}

export function useLogoPlate(url?: string | null): LogoPlate {
  const [plate, setPlate] = useState<LogoPlate>(() => (url && cache.get(url)) || 'neutral');
  useEffect(() => {
    if (!url) {
      setPlate('neutral');
      return;
    }
    const hit = cache.get(url);
    if (hit) {
      setPlate(hit);
      return;
    }
    let alive = true;
    // Direct first; R2 buckets without CORS taint the canvas → retry once
    // through the same-origin image proxy before giving up to `neutral`.
    sampleLogo(url)
      .then((p) => {
        if (p !== 'neutral') return p;
        const proxied = getProxiedUrl(url);
        return proxied && proxied !== url ? sampleLogo(proxied) : p;
      })
      .then((p) => {
        cache.set(url, p);
        if (alive) setPlate(p);
      });
    return () => {
      alive = false;
    };
  }, [url]);
  return plate;
}

/**
 * Plate surface classes (fixed light/dark — independent of the page theme).
 * The plate must read as a plate on a page of its own tone too: the dark one
 * sits a step above near-black canvases (not below them) with a hairline that
 * still shows there; the light one keeps an edge on white pages.
 */
export const LOGO_PLATE_CLASS: Record<LogoPlate, string> = {
  light: 'bg-white border-black/[0.12]',
  dark: 'bg-neutral-900 border-white/[0.16]',
  neutral: 'border-[var(--brand-text)]/10',
};

/** Inline style for the neutral plate: checkerboard built from theme tokens. */
export function logoPlateStyle(plate: LogoPlate, cell = 12): React.CSSProperties | undefined {
  if (plate !== 'neutral') return undefined;
  return {
    background: `repeating-conic-gradient(var(--muted) 0% 25%, var(--card) 0% 50%) 0 0 / ${cell}px ${cell}px`,
  };
}
