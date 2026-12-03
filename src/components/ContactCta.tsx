import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { signupApi, type BillingPeriod, type SignupPlan } from '../api/signupApi';

type FormStatus = 'idle' | 'submitting';

interface ContactCtaProps {
  selectedPlan: SignupPlan | null;
  billingPeriod: BillingPeriod;
}

// REVIZE (2026-11-01, canli QA bulgusu): daha once sadece plan KODU
// geliyordu -- "Hemen Basla"ya basinca odeme butonu sessizce aktif
// oluyordu ama formda hangi plani secip odeyecegini gosteren hicbir sey
// yoktu. Artik tam plan nesnesi alinip acikca gosteriliyor.
export function ContactCta({ selectedPlan, billingPeriod }: ContactCtaProps) {
  const selectedPlanCode = selectedPlan?.code ?? null;
  const selectedPrice = billingPeriod === 'ANNUAL' ? selectedPlan?.annualPrice : selectedPlan?.monthlyPrice;
  const [status, setStatus] = useState<FormStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [showCoupon, setShowCoupon] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const planCode = String(formData.get('planCode') || '');

    if (!planCode) {
      setError('Lütfen yukarıdaki fiyatlandırma bölümünden bir plan seçin.');
      return;
    }

    if (selectedPrice == null) {
      setError('Bu paket için seçtiğiniz ödeme dönemi kullanılamıyor.');
      return;
    }

    setStatus('submitting');
    setError(null);

    try {
      const couponCode = String(formData.get('couponCode') || '');
      const session = await signupApi.initiateCheckout({
        clinicName: String(formData.get('clinicName') || ''),
        adminFullName: String(formData.get('adminFullName') || ''),
        adminEmail: String(formData.get('adminEmail') || ''),
        phone: String(formData.get('phone') || ''),
        planCode,
        billingPeriod,
        planVersionId: selectedPlan?.planVersionId,
        couponCode: couponCode === '' ? undefined : couponCode,
        // Kimlik numarası yalnız bu istekte gider; durumda, depoda ya da günlükte tutulmaz.
        buyer: {
          identityNumber: String(formData.get('identityNumber') || '').trim(),
          address: String(formData.get('address') || '').trim(),
          city: String(formData.get('city') || '').trim(),
          zipCode: String(formData.get('zipCode') || '').trim() || undefined,
        },
      });
      window.location.href = session.checkoutFormUrl;
    } catch (err) {
      if (err instanceof ApiError && err.errorCode === 'BUYER_PROFILE_INVALID') {
        setError('Ödeme için kişi bilgileriniz eksik ya da geçersiz. Ad soyad, T.C. kimlik no, cep telefonu, adres ve ili kontrol edin.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Bir şeyler ters gitti, lütfen tekrar deneyin.');
      }
      setStatus('idle');
    }
  }

  return (
      <section className="section cta-band reveal" id="iletisim">
        <div className="wrap">
          <div>
            <span className="eyebrow">Hemen Başlayın</span>
            <h2>Kliniğinizi bugün Vetly'ye taşıyın</h2>
            <p className="cta-sub">Formu doldurun, ödemenizi yapın, hesabınız hemen oluşsun.</p>

            <form className="real-cta-form" onSubmit={handleSubmit}>
              <input type="hidden" name="planCode" value={selectedPlanCode ?? ''} />

              <div className="form-row">
                <input type="text" name="clinicName" placeholder="Klinik Adı" required />
                <input type="text" name="adminFullName" placeholder="Adınız Soyadınız" required />
              </div>
              <div className="form-row">
                <input type="email" name="adminEmail" placeholder="E-posta" required />
                <input type="tel" name="phone" placeholder="Cep telefonu" autoComplete="tel" required />
              </div>
              <div className="form-row">
                <input
                  type="text" name="identityNumber" placeholder="T.C. kimlik numarası (ödeme için, saklanmaz)"
                  inputMode="numeric" pattern="[1-9][0-9]{10}" maxLength={11} autoComplete="off" required
                />
                <input type="text" name="city" placeholder="İl" autoComplete="address-level1" required />
              </div>
              <div className="form-row">
                <input type="text" name="address" placeholder="Adres" autoComplete="street-address" minLength={10} required />
                <input type="text" name="zipCode" placeholder="Posta kodu (opsiyonel)" inputMode="numeric" maxLength={5} autoComplete="postal-code" />
              </div>
              {showCoupon ? (
                  <div className="form-row">
                    <input type="text" name="couponCode" placeholder="Kupon Kodu" autoFocus />
                  </div>
              ) : (
                  <button type="button" className="coupon-toggle" onClick={() => setShowCoupon(true)}>
                    Kupon kodunuz var mı?
                  </button>
              )}

              {selectedPlan ? (
                  <p className="form-status success">
                    Seçili plan: <strong>{selectedPlan.name}</strong> — {selectedPrice == null
                      ? 'Bu paket için yıllık ödeme sunulmuyor. Aylık ödeme veya başka bir paket seçin.'
                      : selectedPrice.toLocaleString('tr-TR') + '₺ / ' + (billingPeriod === 'ANNUAL' ? 'yıl (12 ay, tek ödeme)' : 'ay') + ' · KDV dahil'}
                  </p>
              ) : (
                  <p className="form-status">Devam etmek için yukarıdan bir plan seçin.</p>
              )}

              <button type="submit" className="btn btn-primary btn-block" disabled={status === 'submitting' || !selectedPlanCode || selectedPrice == null}>
                {status === 'submitting' ? 'Yönlendiriliyor...' : 'Ödemeye Geç'}
              </button>

              {error && <p className="form-status error">{error}</p>}
            </form>

            <p className="cta-fineprint">Ya da bizi arayın: +90 553 165 61 32</p>
          </div>
        </div>
      </section>
  );
}