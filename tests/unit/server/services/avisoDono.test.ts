import { describe, it, expect, vi } from 'vitest';
import { avisarDono, dadosDaFatura, linhaDoAviso } from '../../../../server/services/avisoDono';
import { handleHublaWebhook, type HublaDeps } from '../../../../server/services/hublaWebhook';

const TOKEN = 'tok';
const evento = (type: string) => ({
  type,
  event: {
    product: { id: 'l5WxBnTjVBoVJwWiIZG1', name: 'IA Labs' },
    subscription: {
      id: 'sub-1',
      paymentMethod: 'pix',
      lastInvoice: { id: 'inv-1', amount: { totalCents: 30000, installmentFeeCents: 3975 } },
    },
    user: { email: 'ana@exemplo.com', firstName: 'Ana', lastName: 'Lima', phone: '11999990000' },
  },
});
function deps(o: Partial<HublaDeps> = {}): HublaDeps {
  return {
    grantProduct: vi.fn(async () => ({ userId: 'u1', granted: true, created: true })),
    revokeProductGrant: vi.fn(async () => ({ revoked: true, already: false })),
    isRevokedError: () => false,
    activateClub: vi.fn() as any,
    deactivateClub: vi.fn() as any,
    renewClubCredits: vi.fn() as any,
    notificarDono: vi.fn(async () => {}),
    log: vi.fn(),
    ...o,
  };
}
const manda = (type: string, d: HublaDeps, sandbox = 'false') =>
  handleHublaWebhook(
    { headers: { 'x-hubla-token': TOKEN, 'x-hubla-sandbox': sandbox }, body: evento(type) },
    d,
    TOKEN
  );

describe('aviso pro dono', () => {
  it('venda diz produto, primeiro nome, valor sem juro e método, sem contato', async () => {
    const d = deps();
    await manda('customer.member_added', d);
    const [aviso, chave] = (d.notificarDono as any).mock.calls[0];
    expect(chave).toBe('aviso-dono:venda:sub-1');
    const t = linhaDoAviso(aviso);
    expect(t).toContain('IA Labs · Ana · R$ 260,25 · Pix');
    expect(t).not.toMatch(/exemplo|Lima|9999/);
  });
  it('acesso removido e teste avisam com o tipo certo', async () => {
    const d = deps();
    await manda('customer.member_removed', d);
    await manda('customer.member_added', d, 'true');
    expect((d.notificarDono as any).mock.calls.map((c: any) => c[0].tipo)).toEqual([
      'saida',
      'teste',
    ]);
    expect(d.grantProduct).not.toHaveBeenCalled();
  });
  it('aviso que falha não desfaz a compra', async () => {
    const r = await manda(
      'customer.member_added',
      deps({
        notificarDono: vi.fn(async () => {
          throw new Error('fora');
        }),
      })
    );
    expect(r.status).toBe(200);
  });
  it('sem valor no evento, o aviso sai sem inventar número', () => {
    expect(dadosDaFatura({ subscription: {} }).centavos).toBeUndefined();
    expect(linhaDoAviso({ tipo: 'venda', produto: 'X' })).not.toContain('R$');
  });
  it('entrega ao Club com a chave dividida, e Club fora do ar não lança', async () => {
    vi.stubEnv('EMAIL_MODELO_SECRET', 'segredo');
    const f = vi.fn(async (_u: any, _i: any) => new Response('{}'));
    await avisarDono({ tipo: 'venda', produto: 'IA Labs' }, f as any);
    expect(String(f.mock.calls[0][0])).toMatch(/\/api\/avisos$/);
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer segredo');
    const fora = vi.fn(async () => {
      throw new Error('fora');
    });
    await expect(avisarDono({ tipo: 'venda', produto: 'X' }, fora as any)).resolves.toBeUndefined();
    vi.unstubAllEnvs();
  });
});
