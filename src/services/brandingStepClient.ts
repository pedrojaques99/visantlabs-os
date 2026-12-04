/**
 * Browser-side branding generation — goes through the server
 * (`POST /branding/generate-step`) instead of calling Gemini from the browser.
 *
 * Same names and signatures as `brandingService` so the canvas hooks only swap
 * the import. The server holds the only Gemini key: a `VITE_` key ships in the
 * public bundle (that is how the key leaked in 2026-12), and server calls are
 * metered (usage_record + credits) like every other AI call.
 */
import { authService } from './authService';

const API_BASE_URL = (import.meta as any).env?.VITE_API_URL || '/api';

type StepResult<T> = { result: T };

async function generateStep<T>(
  step: number,
  prompt: string,
  previousData: Record<string, unknown>
): Promise<StepResult<T>> {
  const token = authService.getToken();
  const response = await fetch(`${API_BASE_URL}/branding/generate-step`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify({ step, prompt, previousData }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(body?.error || body?.message || `Branding step ${step} failed`);
    (err as any).status = response.status;
    throw err;
  }
  return { result: body.data as T };
}

/** Server steps accept either a market-research string or a full BrandingData. */
function asPrevious(marketResearch: unknown): Record<string, unknown> {
  return typeof marketResearch === 'string'
    ? { marketResearch }
    : { ...((marketResearch as Record<string, unknown>) || {}) };
}

export const generateMarketResearch = (prompt: string) => generateStep<string>(1, prompt, {});

export const generateCompetitors = (prompt: string, marketResearch: unknown, _examples?: unknown) =>
  generateStep<any>(5, prompt, asPrevious(marketResearch));

export const generateReferences = (prompt: string, marketResearch: unknown, competitors: unknown) =>
  generateStep<string[]>(6, prompt, { ...asPrevious(marketResearch), competitors });

export const generateSWOT = (prompt: string, marketResearch: unknown, competitors: unknown) =>
  generateStep<any>(7, prompt, { ...asPrevious(marketResearch), competitors });

export const generateColorPalettes = (prompt: string, swot: unknown, references: unknown) =>
  generateStep<any[]>(8, prompt, { swot, references });

export const generateVisualElements = (prompt: string, colorPalettes: unknown) =>
  generateStep<string[]>(9, prompt, { colorPalettes });

export const generatePersona = (prompt: string, marketResearch: unknown) =>
  generateStep<any>(10, prompt, asPrevious(marketResearch));

export const generateMockupIdeas = (prompt: string, data: unknown, _examples?: unknown) =>
  generateStep<any>(11, prompt, asPrevious(data));

export const generateArchetypes = (prompt: string, marketResearch: unknown, _examples?: unknown) =>
  generateStep<any>(13, prompt, asPrevious(marketResearch));
