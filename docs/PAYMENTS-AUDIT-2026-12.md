# Auditoria pagamento / compra / créditos — 2026-12-11

Leitura completa (sem edição). Confiança: **H** = caminho verificado no código; **M** = depende de config do provedor (Stripe/AbacatePay) que não dá pra ver daqui.

## Já corrigido nesta rodada

- Modal "Quanto rende": só modelos principais com logo e selo, via `getFeaturedCreditYields()` (src/utils/creditCalculator.ts).
- Veo fixo em 15 no modal (o preço real é 24, Fast) → agora vem da conta.
- GPT Image 2 2K: tela mostrava 3, servidor cobrava 4 → servidor delega pra `creditCalculator`; o guarda `creditPricingGuard.test.ts` agora cobre imagem.
- Links PIX do modal saem de `abacateBillId` (o mapa antigo tinha um pacote de 50 que não existe).

## P0: dinheiro

1. **H. Estorno sem `deductionSource` devolve em dobro.** `server/lib/credits.ts` ~197-218 soma em `totalCreditsEarned` E abate de `creditsUsed`. Chamadas sem fonte: ai.ts, node-builder.ts, playground.ts (vários), campaign.ts, contentStudio.ts, benchmark.ts, platform-mcp.ts.
2. **H. Playground gera crédito.** `playground.ts` estorna em todo "clarification", inclusive pra quem nunca foi cobrado (admin/BYOK) → +1 por prompt vago.
3. **M→H. O webhook do Stripe libera crédito sem checar `payment_status==='paid'`**, e não existe handler async. Com `allow_promotion_codes`, um cupom de 100% dá o pacote cheio de graça. O PIX do Stripe pode creditar sem ter sido pago.
4. **H. Concessão que falha responde 200 pro Stripe**, que então não reenvia. O usuário paga e fica sem crédito.
5. **M. `pending_payments` sem índice único**: um evento duplicado gera 2 linhas e 2 resgates. Uma linha com email null pula a checagem de dono.
6. **H. Reembolso e chargeback de pacote/assinatura não retiram os créditos** (decisão de negócio).
7. **M. Reset mensal pode pular** quando a assinatura fica `past_due` e é paga depois.

## P0/P1: compra que deixa o pagante sem nada

8. **Modal usa Payment Link estático sem `client_reference_id`/`prefilled_email`** (a PricingPage passa os dois). Email diferente ou com outra caixa → crédito preso em pending, ou conta nova sem senha.
9. **PIX = 1 cobrança AbacatePay estática por pacote, compartilhada por todos os compradores.** Depois do primeiro, todo pagamento parece duplicado. O fluxo certo (`/create-abacate-pix` + `PixPaymentModal`) existe, mas nenhuma tela usa o `PixPaymentModal`.
10. **Preço mostrado ≠ cobrado em en-US**: aparece "$9.90" e cobra R$ 9,90. `/create-credit-checkout` em USD cobra o valor em BRL como se fosse dólar.
11. **M. Pacote casado pelo valor é frouxo demais** (R$ 0,01 vira 20 créditos).
12. **L.** `/abacate-webhook` aceita requisição sem segredo quando a env não está setada.

## P1: experiência

- Detecção de retorno do checkout: o polling morre na navegação pra /thank-you, a linha de base do saldo é lida tarde, a flag some em 10s sem aviso e o PIX abre em outra aba.
- ThankYou e RechargeSuccess dizem "sucesso" sem confirmar no servidor.
- Becos sem saída: sem link de pagamento → só console.error; USD sem link → o clique não faz nada; falha ao carregar planos aparece como "nenhum plano" (erro virando vazio).
- Botão PIX escondido pra brasileiro com a UI em inglês (a moeda vem do locale).
- AuthButton: planos vision/club/fundador/agency/starter aparecem como "Free"; saldo 0 não acende o aviso.
- O modal lê `CREDIT_PACKAGES` estático; /pricing lê os produtos do banco. Mudança feita no admin não chega no modal.

## P2: visual e acessibilidade

- CreditPackagesModal: sem focus trap / aria-labelledby; bolinhas de 6px; toggle mensal/anual feito à mão (já existe `SegmentedControl`); `grid-cols-2` fixo no celular; `text-black` cru no PIX; som de clique sem mudo.
- StorageLimitModal sem role=dialog. PricingPage: toggle sem aria-pressed, `text-black` cru.

## Ordem de correção proposta

1. Estorno (1-2): sem fonte → só devolve uma vez; só estorna se cobrou.
2. Webhook (3-4): exigir `paid` + handlers async; responder 5xx quando a concessão falhar.
3. Compra (8-9): `client_reference_id` + email no modal; PIX via `/create-abacate-pix` + `PixPaymentModal`.
4. Moeda (10): não mostrar USD quando cobra BRL.
5. P1 e P2.
