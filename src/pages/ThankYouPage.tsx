import React, { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { CheckCircle, Pickaxe, ArrowRight } from '@/lib/ui/icons';
import { GlitchLoader } from '../components/ui/GlitchLoader';
import { PremiumButton } from '../components/ui/PremiumButton';
import { useTranslation } from '@/hooks/useTranslation';
import { useLayout } from '@/hooks/useLayout';
import { subscriptionService } from '../services/subscriptionService';
import type { SubscriptionStatus } from '../services/subscriptionService';
import { trackPurchase } from '@/utils/analytics';
import { getUserLocale } from '@/utils/localeUtils';
import { PRICING_TIERS, yearlyTotal } from './pricing/pricingTiers';
import { useRef } from 'react';

interface ThankYouPageProps {
  planName?: string;
  planCredits?: number;
  interval?: string;
}

export const ThankYouPage: React.FC<ThankYouPageProps> = ({ planName, planCredits, interval }) => {
  const { t } = useTranslation();
  const { isAuthenticated, isCheckingAuth } = useLayout();
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const trackedRef = useRef(false);

  useEffect(() => {
    // Track purchase in Himetrica
    if (!trackedRef.current) {
      if (planName) {
        // Preço da tabela oficial dos planos (a mesma do /pricing), não de um mapa à parte.
        const name = planName.toLowerCase();
        const tier = PRICING_TIERS.find((t) => name.includes(t.id));
        const yearly = /anual|year/.test(name) || /year/.test(interval || '');
        const currency = getUserLocale().currency === 'USD' ? 'USD' : 'BRL';
        const monthly = tier?.monthlyList[currency] ?? 0;
        trackPurchase({
          product_id: name.replace(/\s+/g, '_'),
          price: yearly ? yearlyTotal(monthly) : monthly,
          currency,
          credits: planCredits,
        });
        trackedRef.current = true;
      } else {
        const pendingPurchaseJson = localStorage.getItem('credit_purchase_pending');
        if (pendingPurchaseJson) {
          try {
            const pendingPurchase = JSON.parse(pendingPurchaseJson);
            if (Date.now() - pendingPurchase.timestamp < 3600000) {
              trackPurchase({
                product_id: `credits_${pendingPurchase.credits}`,
                price: pendingPurchase.price || 0,
                credits: pendingPurchase.credits,
              });
              trackedRef.current = true;
            }
          } catch (e) {
            console.error('Failed to parse pending purchase in ThankYouPage', e);
          }
        }
      }
    }
  }, [planName, planCredits]);

  useEffect(() => {
    const loadData = async () => {
      // Check for pending credit purchase in localStorage first
      const pendingPurchaseJson = localStorage.getItem('credit_purchase_pending');
      if (pendingPurchaseJson) {
        try {
          const pendingPurchase = JSON.parse(pendingPurchaseJson);
          // Check if it's recent (within last hour)
          if (Date.now() - pendingPurchase.timestamp < 3600000) {
            // It's a recent purchase, use these credits for display
            // We don't clear it immediately in case user refreshes, but standard logic might dictate clearing.
            // For now, valid is good enough.
            if (pendingPurchase.credits) {
              // We'll trust this local storage value for the thank you message
              // Make sure to prioritize this over default subscription status if we are on the generic thank you page
              // (planName property check handles distinguishing subscription thank you pages)
            }
          }
        } catch (e) {
          console.error('Failed to parse pending purchase', e);
        }
      }

      // Wait for auth check to complete
      if (isCheckingAuth) {
        return;
      }

      if (isAuthenticated === true) {
        // User is authenticated, load subscription status
        try {
          const status = await subscriptionService.getSubscriptionStatus();
          setSubscriptionStatus(status);
        } catch (error) {
          console.error('Failed to load subscription status:', error);
        } finally {
          setIsLoading(false);
        }
      } else {
        // Not authenticated - still show page but without subscription details
        setIsLoading(false);
      }
    };

    // Only run when authentication state is known
    if (isCheckingAuth === false) {
      loadData();
    }
  }, [isAuthenticated, isCheckingAuth]);

  // Retrieve credits from localStorage for display
  const [purchasedCredits, setPurchasedCredits] = useState<number | null>(null);
  const [earnedBefore, setEarnedBefore] = useState<number | null>(null);

  useEffect(() => {
    try {
      const pendingPurchaseJson = localStorage.getItem('credit_purchase_pending');
      if (pendingPurchaseJson) {
        const pendingPurchase = JSON.parse(pendingPurchaseJson);
        // Valid for 1 hour
        if (Date.now() - pendingPurchase.timestamp < 3600000) {
          setPurchasedCredits(pendingPurchase.credits);
          if (typeof pendingPurchase.earnedBefore === 'number') {
            setEarnedBefore(pendingPurchase.earnedBefore);
          }
          // Optional: Clear it so it doesn't persist forever, but maybe keep for refresh?
          // localStorage.removeItem('credit_purchase_pending');
        }
      }
    } catch (e) {
      // ignore
    }
  }, []);

  // Crédito só é "ativo" quando o SALDO no servidor subiu em relação ao de antes da compra.
  // Antes bastava o aviso no localStorage: quem fechava o checkout sem pagar via "ativo".
  const creditsConfirmed =
    purchasedCredits != null &&
    earnedBefore != null &&
    (subscriptionStatus?.totalCreditsEarned ?? 0) > earnedBefore;
  const creditsProcessing = purchasedCredits != null && !creditsConfirmed && !planName;

  // Enquanto processa, reconsulta o saldo (3s × 20 = 1 min) pra virar "ativo" sozinho.
  useEffect(() => {
    if (!creditsProcessing || isAuthenticated !== true) return;
    let tries = 0;
    const id = setInterval(async () => {
      tries++;
      try {
        setSubscriptionStatus(await subscriptionService.getSubscriptionStatus());
      } catch {
        /* a próxima tentativa cobre */
      }
      if (tries >= 20) clearInterval(id);
    }, 3000);
    return () => clearInterval(id);
  }, [creditsProcessing, isAuthenticated]);

  const creditsUsagePercent =
    subscriptionStatus?.monthlyCredits && subscriptionStatus.monthlyCredits > 0
      ? Math.min(
          subscriptionStatus.totalCredits && subscriptionStatus.totalCredits > 0
            ? ((subscriptionStatus.monthlyCredits - (subscriptionStatus.creditsRemaining || 0)) /
                subscriptionStatus.monthlyCredits) *
                100
            : 0,
          100
        )
      : 0;
  const creditsUsageStyle = {
    '--progress': `${creditsUsagePercent}%`,
  } as CSSProperties;

  const handleGetStarted = () => {
    window.history.pushState({}, '', '/');
    window.location.reload();
  };

  return (
    <div className="min-h-screen bg-background text-foreground pt-12 md:pt-14 relative">
      <div className="fixed inset-0 z-0"></div>
      <div className="max-w-2xl mx-auto px-4 pt-[30px] pb-16 md:pb-24 relative z-10">
        <div className="text-center mb-12">
          <div className="flex justify-center mb-6">
            <div className="relative">
              <div className="absolute inset-0 bg-success/20 rounded-md blur-xl"></div>
              <CheckCircle size={80} className="text-success relative" />
            </div>
          </div>

          <h1 className="text-4xl md:text-5xl font-semibold text-foreground mb-4">
            {t('thankYou.title')}
          </h1>

          <p className="text-muted-foreground text-base md:text-lg mb-2">
            {t('thankYou.subtitle')}
          </p>

          {isCheckingAuth || isLoading ? (
            <div className="flex items-center justify-center gap-2 mt-4">
              <GlitchLoader size={20} className="text-muted-foreground" />
            </div>
          ) : creditsProcessing ? (
            <div className="mt-6 inline-block bg-warning/10 border border-warning/30 rounded-md px-4 py-2">
              <p className="text-warning text-sm">{t('creditsPackages.purchaseProcessing')}</p>
            </div>
          ) : subscriptionStatus?.hasActiveSubscription || planName || creditsConfirmed ? (
            <div className="mt-6 inline-block bg-success/10 border border-success/30 rounded-md px-4 py-2">
              <p className="text-success text-sm">
                {t('thankYou.subscriptionActive', {
                  plan:
                    planName ||
                    (creditsConfirmed && purchasedCredits
                      ? t('thankYou.creditsCount', { count: purchasedCredits })
                      : t('subscriptionStatus.premium')),
                })}
              </p>
            </div>
          ) : null}
        </div>

        {(subscriptionStatus?.hasActiveSubscription || planName || purchasedCredits) && (
          <div className="bg-card border border-border rounded-md p-6 mb-8">
            <div className="flex items-center gap-3 mb-4">
              <Pickaxe size={24} className="text-muted-foreground" />
              <h2 className="text-xl font-medium text-foreground">{t('thankYou.whatsNext')}</h2>
            </div>

            <ul className="space-y-3 text-sm text-foreground">
              <li className="flex items-start gap-3">
                <CheckCircle size={18} className="text-muted-foreground mt-0.5 flex-shrink-0" />
                <span>
                  {t('thankYou.benefit1', {
                    credits:
                      planCredits || purchasedCredits || subscriptionStatus?.monthlyCredits || 100,
                    interval: interval
                      ? t(`common.${interval}`)
                      : (planCredits || purchasedCredits) &&
                          (planCredits || purchasedCredits)! > 500
                        ? t('common.year')
                        : t('common.month'),
                  })}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <CheckCircle size={18} className="text-muted-foreground mt-0.5 flex-shrink-0" />
                <span>{t('thankYou.benefit2')}</span>
              </li>
              {planName?.toLowerCase().includes('pro') && (
                <li className="flex items-start gap-3">
                  <CheckCircle size={18} className="text-muted-foreground mt-0.5 flex-shrink-0" />
                  <span>{t('thankYou.benefitPro')}</span>
                </li>
              )}
              {planName?.toLowerCase().includes('vision') && (
                <li className="flex items-start gap-3">
                  <CheckCircle size={18} className="text-muted-foreground mt-0.5 flex-shrink-0" />
                  <span>{t('thankYou.benefitVision')}</span>
                </li>
              )}
              <li className="flex items-start gap-3">
                <CheckCircle size={18} className="text-muted-foreground mt-0.5 flex-shrink-0" />
                <span>{t('thankYou.benefit3')}</span>
              </li>
            </ul>

            {!planName && subscriptionStatus?.totalCredits !== undefined && (
              <div className="mt-6 pt-6 border-t border-border">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground text-sm">
                    {t('thankYou.creditsAvailable')}
                  </span>
                  <span className="text-foreground font-semibold tabular-nums">
                    {t('thankYou.creditsCount', { count: subscriptionStatus.totalCredits })}
                  </span>
                </div>
                <div className="mt-2 bg-muted rounded-md h-2 overflow-hidden">
                  <div
                    className="h-full bg-muted-foreground transition-colors duration-300 progress-fill"
                    style={creditsUsageStyle}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="text-center">
          <PremiumButton
            onClick={handleGetStarted}
            className="max-w-sm mx-auto h-12"
            icon={ArrowRight}
          >
            {t('thankYou.getStarted')}
          </PremiumButton>
        </div>

        <div className="mt-12 text-center">
          <p className="text-muted-foreground text-xs">{t('thankYou.support')}</p>
        </div>
      </div>
    </div>
  );
};
