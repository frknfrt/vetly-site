import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { LEGAL_DOCUMENTS_CHANGED, paidLegalApi } from '../api/paidLegalApi';
import { toPaidLegalSelection, type PaidLegalDocuments } from '../lib/paidLegalDocuments';
import { PaidLegalFields } from './PaidLegalFields';
import { signupApi, type BillingPartyType, type BillingPeriod, type SignupBilling, type SignupPlan } from '../api/signupApi';

const BILLING_FIELD_LABELS: Record<string, string> = {
  partyType: 'fatura türü',
  legalName: 'fatura unvanı / ad soyad',
  taxId: 'vergi / T.C. kimlik no',
  taxOffice: 'vergi dairesi',
  addressLine: 'fatura adresi',
  district: 'ilçe',
  city: 'fatura ili',
  postalCode: 'posta kodu',
  country: 'ülke',
  invoiceEmail: 'fatura e-postası',
};

/** VET-10: sunucunun fatura bilgisi hatasını yapılacak işi söyleyen mesaja çevirir (yalnız alan adları gelir). */
function billingErrorMessage(errorCode: string, message: string): string | null {
  if (errorCode === 'BILLING_PROFILE_REQUIRED') {
    return 'Fatura bilgilerini doldurun: fatura türü, unvan / ad soyad, adres ve il.';
  }
  if (errorCode !== 'BILLING_PROFILE_INVALID') return null;
  const labels = (message.split(':')[1] ?? '').split(',').map((f) => f.trim()).filter(Boolean)
    .map((f) => BILLING_FIELD_LABELS[f] ?? f);
  return labels.length > 0
    ? `Fatura bilgilerinde eksik ya da hatalı alanlar var: ${labels.join(', ')}.`
    : 'Fatura bilgileri eksik ya da hatalı; lütfen kontrol edin.';
}

function optional(formData: FormData, name: string): string | undefined {
  const value = String(formData.get(name) || '').trim();
  return value === '' ? undefined : value;
}

/** Fatura tarafı; "adres aynı" seçiliyse ödeme adresinden alınır. Ödeyenin kimlik numarası buraya KOPYALANMAZ. */
function billingFrom(formData: FormData, sameAddress: boolean): SignupBilling {
  return {
    partyType: String(formData.get('billingPartyType') || '') as BillingPartyType,
    legalName: String(formData.get('billingLegalName') || '').trim(),
    taxId: optional(formData, 'billingTaxId'),
    taxOffice: optional(formData, 'billingTaxOffice'),
    addressLine: String(formData.get(sameAddress ? 'address' : 'billingAddress') || '').trim(),
    district: sameAddress ? undefined : optional(formData, 'billingDistrict'),
    city: String(formData.get(sameAddress ? 'city' : 'billingCity') || '').trim(),
    postalCode: optional(formData, sameAddress ? 'zipCode' : 'billingZipCode'),
    invoiceEmail: optional(formData, 'billingEmail') ?? String(formData.get('adminEmail') || '').trim(),
  };
}

type FormStatus = 'idle' | 'submitting';
type LegalState = { status: 'loading' } | { status: 'unavailable' } | { status: 'ready'; documents: PaidLegalDocuments };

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
  const [legal, setLegal] = useState<LegalState>({ status: 'loading' });
  const [accepted, setAccepted] = useState<string[]>([]);
  const [legalAttempt, setLegalAttempt] = useState(0);
  const [sameBillingAddress, setSameBillingAddress] = useState(true);

  // Zorunlu belgeler ve sürümleri sunucudan gelir. Alınamazsa ya da yanıt beklenmedikse ödeme başlatılamaz (kapalı başarısız).
  // Belgeler yenilendiğinde önceki onay geçersizdir: müşteri yeni sürümleri yeniden onaylamadan ödeme başlatılamaz.
  useEffect(() => {
    const controller = new AbortController();
    setLegal({ status: 'loading' });
    setAccepted([]);
    paidLegalApi.documents(controller.signal)
      .then((documents) => setLegal({ status: 'ready', documents }))
      .catch(() => { if (!controller.signal.aborted) setLegal({ status: 'unavailable' }); });
    return () => controller.abort();
  }, [legalAttempt]);

  const legalSelection = toPaidLegalSelection(legal.status === 'ready' ? legal.documents : null, accepted);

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

    if (!legalSelection) {
      setError('Devam etmek için satın alma belgelerini okuyup onaylayın.');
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
        legal: legalSelection,
        billing: billingFrom(formData, sameBillingAddress),
      });
      window.location.href = session.checkoutFormUrl;
    } catch (err) {
      if (err instanceof ApiError && err.errorCode === LEGAL_DOCUMENTS_CHANGED) {
        // Ödeme tekrarlanmaz: belgeler yenilenir ve müşteri güncel sürümleri açıkça yeniden onaylar.
        setError('Satın alma belgeleri güncellendi. Güncel belgeleri okuyup yeniden onaylamadan ödeme başlatılamaz.');
        setLegalAttempt((attempt) => attempt + 1);
      } else if (err instanceof ApiError && err.errorCode === 'PAID_CHECKOUT_LEGAL_UNAVAILABLE') {
        setError('Ödeme şu anda başlatılamıyor: satın alma belgeleri hazır değil. Lütfen bizimle iletişime geçin.');
        setLegalAttempt((attempt) => attempt + 1);
      } else if (err instanceof ApiError && billingErrorMessage(err.errorCode, err.message)) {
        setError(billingErrorMessage(err.errorCode, err.message));
      } else if (err instanceof ApiError && err.errorCode === 'BUYER_PROFILE_INVALID') {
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
              <fieldset className="billing-fields" data-testid="billing-fields">
                <legend>Fatura bilgileri</legend>
                <p className="form-hint">Fatura bu bilgilerle kesilir; ödemeyi yapan kişiden farklı olabilir.</p>
                <div className="form-row">
                  <select name="billingPartyType" aria-label="Fatura türü" required defaultValue="">
                    <option value="" disabled>Fatura türü</option>
                    <option value="INDIVIDUAL">Bireysel</option>
                    <option value="SOLE_PROPRIETOR">Şahıs şirketi</option>
                    <option value="LIMITED">Limited şirket</option>
                    <option value="JOINT_STOCK">Anonim şirket</option>
                  </select>
                  <input type="text" name="billingLegalName" placeholder="Fatura unvanı / ad soyad" maxLength={200} minLength={2} required />
                </div>
                <div className="form-row">
                  <input
                    type="text" name="billingTaxId" placeholder="Vergi / T.C. kimlik no (opsiyonel)"
                    inputMode="numeric" pattern="[0-9]{10,11}" maxLength={11} autoComplete="off"
                  />
                  <input type="text" name="billingTaxOffice" placeholder="Vergi dairesi (opsiyonel)" maxLength={100} />
                </div>
                <div className="form-row">
                  <input type="email" name="billingEmail" placeholder="Fatura e-postası (boşsa yukarıdaki e-posta)" maxLength={200} />
                </div>
                <label className="checkbox-line">
                  <input type="checkbox" checked={sameBillingAddress} onChange={(e) => setSameBillingAddress(e.target.checked)} />
                  Fatura adresi yukarıdaki adresle aynı
                </label>
                {!sameBillingAddress && (
                  <>
                    <div className="form-row">
                      <input type="text" name="billingAddress" placeholder="Fatura adresi" minLength={5} maxLength={300} required />
                      <input type="text" name="billingDistrict" placeholder="İlçe (opsiyonel)" maxLength={80} />
                    </div>
                    <div className="form-row">
                      <input type="text" name="billingCity" placeholder="Fatura ili" maxLength={80} required />
                      <input type="text" name="billingZipCode" placeholder="Posta kodu (opsiyonel)" inputMode="numeric" maxLength={5} />
                    </div>
                  </>
                )}
              </fieldset>

              {showCoupon ? (
                  <div className="form-row">
                    <input type="text" name="couponCode" placeholder="Kupon Kodu" autoFocus />
                  </div>
              ) : (
                  <button type="button" className="coupon-toggle" onClick={() => setShowCoupon(true)}>
                    Kupon kodunuz var mı?
                  </button>
              )}

              {legal.status === 'loading' && <p className="form-status" role="status">Satın alma belgeleri yükleniyor...</p>}
              {legal.status === 'unavailable' && (
                <p className="form-status error" role="alert">
                  Ödeme şu anda başlatılamıyor: satın alma belgeleri hazır değil. Lütfen bizimle iletişime geçin.
                </p>
              )}
              {legal.status === 'ready' && (
                <PaidLegalFields documents={legal.documents} accepted={accepted} onChange={setAccepted} />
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

              <button type="submit" className="btn btn-primary btn-block" disabled={status === 'submitting' || !selectedPlanCode || selectedPrice == null || !legalSelection}>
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