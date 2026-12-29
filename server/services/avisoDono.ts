// Aviso de venda e reembolso pro dono (28/12/2026). Sai pelo Club, no mesmo
// canal do Discord que recebe dúvida e travada. Só primeiro nome e valor:
// e-mail, telefone e CPF ficam na mesa de suporte.
import { CLUB_BASE_URL } from '../lib/mcp-constants.js';

export interface AvisoVenda {
  tipo: 'venda' | 'saida' | 'teste';
  produto: string;
  nome?: string;
  /** Centavos já sem o juro do parcelamento (quem paga é o comprador). */
  centavos?: number;
  moeda?: string;
  metodo?: string;
}

const METODOS: Record<string, string> = {
  pix: 'Pix',
  credit_card: 'cartão',
  apple_pay: 'Apple Pay',
  google_pay: 'Google Pay',
  bank_slip: 'boleto',
};
const TITULOS = {
  venda: '💰 Venda nova',
  // A Hubla manda o mesmo evento pra reembolso, contestação e fim de assinatura.
  saida: '↩️ Perdeu o acesso (reembolso, contestação ou fim da assinatura)',
  teste: '🧪 Teste da Hubla',
};

/** O que o evento de Membro traz da última fatura. Campo ausente some do aviso, nunca vira R$ 0. */
export function dadosDaFatura(event: any): Pick<AvisoVenda, 'centavos' | 'moeda' | 'metodo'> {
  const sub = event?.subscription;
  const a = sub?.lastInvoice?.amount;
  const total = a?.totalCents;
  return {
    centavos:
      typeof total === 'number' && total > 0
        ? total - (Number(a.installmentFeeCents) || 0)
        : undefined,
    moeda: sub?.lastInvoice?.currency || a?.currency || undefined,
    metodo: METODOS[sub?.paymentMethod],
  };
}

export function linhaDoAviso(a: AvisoVenda): string {
  let valor: string | undefined;
  if (a.centavos !== undefined) {
    const n = (a.centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    valor = !a.moeda || a.moeda === 'BRL' ? `R$ ${n}` : `${a.moeda} ${n}`;
  }
  return [a.produto, a.nome?.trim().split(/\s+/)[0], valor, a.metodo].filter(Boolean).join(' · ');
}

/**
 * Entrega o aviso ao Club (POST /api/avisos), que manda no Discord e no e-mail
 * do dono. A chave é a que os dois já dividem. Nunca lança: aviso que falha não
 * pode fazer a Hubla reenviar a compra.
 */
export async function avisarDono(a: AvisoVenda, f: typeof fetch = fetch): Promise<void> {
  const segredo = process.env.EMAIL_MODELO_SECRET;
  if (!segredo) {
    console.warn('[aviso-dono] EMAIL_MODELO_SECRET ausente: aviso não saiu');
    return;
  }
  try {
    const r = await f(`${CLUB_BASE_URL}/api/avisos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${segredo}` },
      body: JSON.stringify({ assunto: TITULOS[a.tipo], texto: linhaDoAviso(a) }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error('[aviso-dono] o Club respondeu', r.status);
  } catch (e) {
    console.error('[aviso-dono] falhou', e instanceof Error ? e.message : String(e));
  }
}
