/**
 * Provider-down alerts — the founder hears about an outage when it starts,
 * not when a client's job comes back wrong.
 *
 * Fires on: circuit breaker opening (ai-resilience), a BYOK key failing, or
 * every image provider failing at once. One e-mail per provider per hour
 * (in-memory throttle; a restart may send one extra, which is fine).
 *
 * Recipients: ALERT_EMAIL (comma-separated) if set, otherwise every admin user.
 * Reuses the existing Resend client + Sentry; no new dependency.
 */
import { getEmailService, isEmailConfigured } from '../services/emailService.js';
import { onResilienceEvent } from './ai-resilience.js';
import { prisma } from '../db/prisma.js';
import { Sentry } from './sentry.js';

const THROTTLE_MS = 60 * 60 * 1000;
const lastSent = new Map<string, number>();

async function recipients(): Promise<string[]> {
  const fromEnv = (process.env.ALERT_EMAIL || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (fromEnv.length) return fromEnv;
  try {
    const admins = await prisma.user.findMany({
      where: { isAdmin: true },
      select: { email: true },
    });
    return admins.map((a) => a.email).filter((e): e is string => !!e);
  } catch {
    return [];
  }
}

function redact(text: string): string {
  return text.replace(/AIza[\w-]{20,}|AQ\.[\w-]{20,}|sk-[\w-]{20,}/g, '[key]').slice(0, 1500);
}

export async function notifyProviderDown(
  provider: string,
  reason: string,
  meta: Record<string, unknown> = {}
): Promise<void> {
  try {
    const now = Date.now();
    if (now - (lastSent.get(provider) ?? 0) < THROTTLE_MS) return;
    lastSent.set(provider, now);

    const safeReason = redact(String(reason || 'unknown'));
    console.error(`[ProviderAlert] ${provider} down: ${safeReason}`, meta);
    try {
      Sentry?.captureMessage?.(`AI provider down: ${provider}`, {
        level: 'error',
        extra: { reason: safeReason, ...meta },
      });
    } catch {
      /* sentry optional */
    }

    if (!isEmailConfigured()) return;
    const resend = getEmailService();
    const to = await recipients();
    if (!resend || !to.length) return;

    const details = redact(JSON.stringify(meta, null, 2));
    await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || 'noreply@example.com',
      to,
      subject: `⚠ Visant: ${provider} fora do ar`,
      text:
        `O provedor "${provider}" está falhando em produção.\n\n` +
        `Motivo: ${safeReason}\n\n` +
        `Detalhes:\n${details}\n\n` +
        `Próximo aviso sobre ${provider} em no mínimo 1 hora.`,
    });
  } catch (err: any) {
    console.warn('[ProviderAlert] failed to send alert:', err?.message);
  }
}

let installed = false;
/** Hook the circuit breaker once at boot: breaker open = provider is down. */
export function installProviderAlerts(): void {
  if (installed) return;
  installed = true;
  onResilienceEvent((event: any) => {
    if (event?.type === 'circuit-open') {
      void notifyProviderDown(
        String(event.provider),
        'circuit breaker opened after repeated failures'
      );
    }
  });
}
