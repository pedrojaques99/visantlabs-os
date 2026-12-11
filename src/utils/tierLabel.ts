/**
 * Nome do plano pra tela. `premium` é o id legado do Vision; vazio/free = Free;
 * o resto (pro, club, fundador, agency, starter) só ganha a inicial maiúscula.
 * Usado no menu do usuário e no modal de créditos.
 */
export function tierLabel(tier?: string | null): string {
  if (!tier || tier === 'free') return 'Free';
  if (tier === 'premium') return 'Vision';
  return tier.charAt(0).toUpperCase() + tier.slice(1);
}
