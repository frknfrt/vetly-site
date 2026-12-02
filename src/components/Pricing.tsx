import { useEffect, useState } from 'react';
import { signupApi, type BillingPeriod, type SignupPlan } from '../api/signupApi';
import { SIGNUP_CHECKOUT_ENABLED } from '../config/paymentFlows';
import { TRIAL_SIGNUP_ENABLED } from '../config/trialSignup';
import { planLimitLines, visibleFeatures } from '../lib/planLimits';

interface PricingProps {
  billingPeriod: BillingPeriod;
  onBillingPeriodChange: (period: BillingPeriod) => void;
  onSelectPlan: (plan: SignupPlan) => void;
}

export function Pricing({ onSelectPlan, billingPeriod, onBillingPeriodChange }: PricingProps) {
  const signupAction = TRIAL_SIGNUP_ENABLED || SIGNUP_CHECKOUT_ENABLED ? 'Hemen Başla' : 'İletişime geçin';
  const [plans, setPlans] = useState<SignupPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [cardsVisible, setCardsVisible] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    signupApi
      .getPlans()
      .then((fetched) => {
        if (!cancelled) {
          setPlans([...fetched].sort((a, b) => a.monthlyPrice - b.monthlyPrice));
        }
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [attempt]);

  function retryPlans() {
    setLoading(true);
    setLoadFailed(false);
    setAttempt((current) => current + 1);
  }

  useEffect(() => {
    // Plan kartlari backend'den veri geldikten SONRA DOM'a ekleniyor; sayfa
    // acilisinda bir kerelik calisan global .reveal gozlemcisi (useScrollReveal)
    // bu kartlari hic gormuyor ve opacity:0'da kaliyorlar -- fiyatlar "gelmiyor"
    // gibi gorunuyordu. Kartlar render oldugunda kendi gorunurlugunu tetikliyoruz.
    if (plans.length === 0) return;
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => setCardsVisible(true));
      return () => cancelAnimationFrame(raf2);
    });
    return () => cancelAnimationFrame(raf1);
  }, [plans]);

  function handleSelect(plan: SignupPlan) {
    onSelectPlan(plan);
    document.getElementById('iletisim')?.scrollIntoView({ behavior: 'smooth' });
  }

  return (
    <section className="section pricing" id="fiyatlandirma">
      <div className="wrap">
        <div className="section-head reveal">
          <span className="eyebrow">Fiyatlandırma</span>
          <h2>Kliniğinizin büyüklüğüne uygun paket</h2>
          <p>Kliniğinize uygun paketi ve ödeme dönemini seçin. Fiyatlara KDV dahildir.</p>
        </div>

        <div className="pricing-period" role="group" aria-label="Ödeme dönemi">
          <button type="button" className={billingPeriod === 'MONTHLY' ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
            aria-pressed={billingPeriod === 'MONTHLY'} onClick={() => onBillingPeriodChange('MONTHLY')}>
            Aylık
          </button>{' '}
          <button type="button" className={billingPeriod === 'ANNUAL' ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
            aria-pressed={billingPeriod === 'ANNUAL'} onClick={() => onBillingPeriodChange('ANNUAL')}>
            Yıllık
          </button>
        </div>

        {loading ? (
          <p className="pricing-footnote" role="status">Planlar yükleniyor...</p>
        ) : loadFailed ? (
          <div className="pricing-footnote">
            <p role="alert">Planlar şu anda yüklenemedi. Lütfen tekrar deneyin.</p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={retryPlans}>
              Yeniden Dene
            </button>
          </div>
        ) : plans.length === 0 ? (
          <p className="pricing-footnote">Şu anda satın alınabilir bir plan bulunmuyor.</p>
        ) : (
          <div className="pricing-grid">
            {plans.map((plan) => {
              const price = billingPeriod === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice;
              return (
              <div
                key={plan.code}
                className={["price-card", plan.badge ? "popular" : "", "reveal", cardsVisible ? "is-visible" : ""].filter(Boolean).join(" ")}
              >
                {plan.badge && <span className="price-badge">{plan.badge}</span>}
                <div>
                  <div className="price-plan-name">{plan.name}</div>
                  {plan.description && <p className="price-plan-desc">{plan.description}</p>}
                </div>
                <div>
                  <div className="price-amount" key={billingPeriod}>
                    <span className="num">{price == null ? '—' : price.toLocaleString('tr-TR')}</span>
                    {price != null && <span className="unit">₺ / {billingPeriod === 'ANNUAL' ? 'yıl' : 'ay'}</span>}
                  </div>
                </div>
                {billingPeriod === 'ANNUAL' && price != null && (
                  <p className="price-annual">
                    12 aylık üyelik için tek ödeme.
                    {Math.round(price * 100) === Math.round(plan.monthlyPrice * 100) * 10 && plan.monthlyPrice > 0 && (
                      <span className="price-save"> 2 ay ücretsiz</span>
                    )}
                  </p>
                )}
                {(plan.features.length > 0 || planLimitLines(plan).length > 0) && (
                  <div className="price-feature-list">
                    {planLimitLines(plan).map((line) => (
                      <div className="price-feature price-limit" key={line}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 12l5 5L20 6" />
                        </svg>
                        <span>{line}</span>
                      </div>
                    ))}
                    {visibleFeatures(plan).map((feature) => (
                      <div className="price-feature" key={feature}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 12l5 5L20 6" />
                        </svg>
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  className={plan.badge ? 'btn btn-primary btn-block' : 'btn btn-ghost btn-block'}
                  onClick={() => handleSelect(plan)}
                  disabled={price == null}
                >
                  {price == null ? 'Yıllık ödeme sunulmuyor' : signupAction}
                </button>
              </div>
              );
            })}
          </div>
        )}

        <p className="pricing-footnote">
          Daha büyük bir klinik zinciri misiniz? <a href="mailto:info@vetly.com.tr?subject=Vetly%20klinik%20zinciri%20teklif%20talebi">Özel teklif alın</a>.
        </p>
      </div>
    </section>
  );
}
