import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { toPaidLegalSelection } from '../lib/paidLegalDocuments';
import type { PurchaseOffer } from '../lib/purchaseOffer';
import { PaidLegalFields } from './PaidLegalFields';
import { SignupOfferSummary } from './SignupOfferSummary';
import { signupApi, type BillingPartyType, type BillingPeriod, type SignupBilling, type SignupCheckoutPayload, type SignupPlan } from '../api/signupApi';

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

const expiredMessage = 'Teklifin süresi doldu. Devam etmek için yeni teklif alın.';

interface ContactCtaProps {
  selectedPlan: SignupPlan | null;
  billingPeriod: BillingPeriod;
}

const DEFINITIVE_CHECKOUT_CODES = [
  'LEGAL_DOCUMENTS_CHANGED', 'PLAN_OFFER_CHANGED', 'PURCHASE_OFFER_ALREADY_ACCEPTED', 'PAID_CHECKOUT_LEGAL_UNAVAILABLE',
];

/** Ödeme isteğinin sunucuda işlenip işlenmediği bilinmiyor mu? Kesin red (4xx) ve bilinen çakışmalar belirsiz sayılmaz. */
function isUncertainCheckoutFailure(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  if (DEFINITIVE_CHECKOUT_CODES.includes(err.errorCode)) return false;
  return err.status >= 500 || err.status === 408 || err.status === 409;
}

// REVIZE (2026-11-01, canli QA bulgusu): daha once sadece plan KODU
// geliyordu -- "Hemen Basla"ya basinca odeme butonu sessizce aktif
// oluyordu ama formda hangi plani secip odeyecegini gosteren hicbir sey
// yoktu. Artik tam plan nesnesi alinip acikca gosteriliyor.
export function ContactCta({ selectedPlan, billingPeriod }: ContactCtaProps) {
  const selectedPlanCode = selectedPlan?.code ?? null;
  const selectedPrice = billingPeriod === 'ANNUAL' ? selectedPlan?.annualPrice : selectedPlan?.monthlyPrice;
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const revision = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [showCoupon, setShowCoupon] = useState(false);
  const [quote, setQuote] = useState<{ offer: PurchaseOffer; checkoutSessionId: string } | null>(null);
  const [accepted, setAccepted] = useState<string[]>([]);
  // VET-78: sonucu belirsiz kalan ödeme isteğinin birebir kendisi (yalnız bellekte). Teklif süresi dolsa bile aynı
  // istek aynen gönderilirse sunucu mevcut ödeme sayfasını döndürür; yeni teklif/onay/tahsilat oluşturulmaz.
  const [resume, setResume] = useState<SignupCheckoutPayload | null>(null);
  const [sameBillingAddress, setSameBillingAddress] = useState(true);
  const offer = quote?.offer;

  function resetOffer() {
    revision.current += 1;
    setQuote(null);
    setAccepted([]);
  }

  useLayoutEffect(resetOffer, [selectedPlanCode, selectedPlan?.planVersionId, billingPeriod]);

  useEffect(() => {
    if (!offer) return;
    const timer = window.setTimeout(() => {
      resetOffer();
      setError(expiredMessage);
    }, Math.max(0, Date.parse(offer.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [offer]);

  const legalSelection = toPaidLegalSelection(offer?.documents ?? null, accepted);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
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

    if (quote && Date.parse(quote.offer.expiresAt) <= Date.now()) {
      resetOffer();
      setError(expiredMessage);
      return;
    }
    if (quote && !legalSelection) {
      setError('Devam etmek için satın alma belgelerini okuyup onaylayın.');
      return;
    }

    pending.current = true;
    setSubmitting(true);
    setError(null);
    const submittedRevision = revision.current;
    let redirecting = false;
    let sentRequest: SignupCheckoutPayload | null = null;

    try {
      const checkoutSessionId = quote?.checkoutSessionId ?? crypto.randomUUID();
      // Buyer and invoice data live only in the form and request body.
      const payload = {
        clinicName: String(formData.get('clinicName') || ''),
        adminFullName: String(formData.get('adminFullName') || ''),
        adminEmail: String(formData.get('adminEmail') || ''),
        phone: String(formData.get('phone') || ''),
        planCode,
        billingPeriod,
        planVersionId: selectedPlan?.planVersionId,
        couponCode: optional(formData, 'couponCode'),
        checkoutSessionId,
        buyer: {
          identityNumber: String(formData.get('identityNumber') || '').trim(),
          address: String(formData.get('address') || '').trim(),
          city: String(formData.get('city') || '').trim(),
          zipCode: String(formData.get('zipCode') || '').trim() || undefined,
        },
        billing: billingFrom(formData, sameBillingAddress),
      };

      if (!quote || !legalSelection) {
        const preview = await signupApi.previewOffer(payload);
        if (revision.current !== submittedRevision) return;
        if (Date.parse(preview.expiresAt) <= Date.now()) {
          setError(expiredMessage);
        } else if (preview.planCode !== planCode || preview.planVersionId !== selectedPlan?.planVersionId
          || preview.billingPeriod !== billingPeriod) {
          setError('Paket koşulları güncellendi. Sayfayı yenileyip paketi yeniden seçin.');
        } else {
          setQuote({ offer: preview, checkoutSessionId });
        }
        return;
      }

      const request: SignupCheckoutPayload = {
        ...payload,
        legal: { ...legalSelection, offerReference: quote.offer.reference, offerSha256: quote.offer.sha256 },
      };
      sentRequest = request;
      const session = await signupApi.initiateCheckout(request);
      // Yanıtta ödeme adresi yoksa sonuç belirsizdir; sayfayı "undefined"a yönlendirme, aynı oturumla tekrar dene.
      if (typeof session?.checkoutFormUrl !== 'string' || !session.checkoutFormUrl) throw new Error('missing checkoutFormUrl');
      window.location.href = session.checkoutFormUrl;
      redirecting = true;
    } catch (err) {
      if (!quote && revision.current !== submittedRevision) return;
      // Ödeme isteği gittiyse ama sonucu bilinmiyorsa (zaman aşımı, ağ kopması, 5xx, bilinmeyen 409) teklif ve
      // checkoutSessionId korunur: aynı oturumla tekrar deneme sunucuda mevcut ödemeyi döndürür, yeni tahsilat açmaz.
      if (quote && legalSelection && isUncertainCheckoutFailure(err)) {
        setResume(sentRequest);
        setError('Ödeme sonucu doğrulanamadı. Aynı teklifle "Ödemeye Geç" düğmesine tekrar basabilirsiniz; yeni bir ödeme başlatılmaz.');
        return;
      }
      resetOffer();
      setResume(null);
      if (err instanceof ApiError && err.errorCode === 'LEGAL_DOCUMENTS_CHANGED') {
        setError('Satın alma belgeleri güncellendi. Yeni teklif alıp güncel belgeleri onaylayın.');
      } else if (err instanceof ApiError && err.errorCode === 'PLAN_OFFER_CHANGED') {
        setError(quote ? 'Teklif koşulları değişti. Yeni teklif alın.'
          : 'Paket koşulları güncellendi. Sayfayı yenileyip paketi yeniden seçin.');
      } else if (err instanceof ApiError && err.errorCode === 'PURCHASE_OFFER_ALREADY_ACCEPTED') {
        setError('Bu teklif için ödeme isteği zaten kaydedildi. Mevcut ödeme işleminizi kontrol edin.');
      } else if (err instanceof ApiError && err.errorCode === 'PAID_CHECKOUT_LEGAL_UNAVAILABLE') {
        setError('Ödeme şu anda başlatılamıyor: satın alma belgeleri hazır değil. Lütfen bizimle iletişime geçin.');
      } else if (err instanceof ApiError && billingErrorMessage(err.errorCode, err.message)) {
        setError(billingErrorMessage(err.errorCode, err.message));
      } else if (err instanceof ApiError && err.errorCode === 'BUYER_PROFILE_INVALID') {
        setError('Ödeme için kişi bilgileriniz eksik ya da geçersiz. Ad soyad, T.C. kimlik no, cep telefonu, adres ve ili kontrol edin.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Bir şeyler ters gitti, lütfen tekrar deneyin.');
      }
    } finally {
      if (!redirecting) {
        pending.current = false;
        setSubmitting(false);
      }
    }
  }

  /** Belirsiz kalan ödeme isteğini AYNEN yeniden gönderir: yeni teklif, yeni onay ya da yeni oturum üretmez. */
  async function handleResume() {
    if (!resume || pending.current) return;
    pending.current = true;
    setSubmitting(true);
    setError(null);
    let redirecting = false;
    try {
      const session = await signupApi.initiateCheckout(resume);
      if (typeof session?.checkoutFormUrl !== 'string' || !session.checkoutFormUrl) throw new Error('missing checkoutFormUrl');
      window.location.href = session.checkoutFormUrl;
      redirecting = true;
    } catch (err) {
      if (isUncertainCheckoutFailure(err)) {
        setError('Önceki ödeme isteğinin sonucu doğrulanamadı. Biraz sonra "Önceki ödemeyi kontrol et" düğmesini tekrar deneyebilirsiniz.');
      } else {
        setResume(null);
        setError(err instanceof ApiError ? err.message : 'Bir şeyler ters gitti, lütfen tekrar deneyin.');
      }
    } finally {
      if (!redirecting) {
        pending.current = false;
        setSubmitting(false);
      }
    }
  }

  return (
      <section className="section cta-band reveal" id="iletisim">
        <div className="wrap">
          <div>
            <span className="eyebrow">Hemen Başlayın</span>
            <h2>Kliniğinizi bugün Vetly'ye taşıyın</h2>
            <p className="cta-sub">Formu doldurun, ödemenizi yapın, hesabınız hemen oluşsun.</p>

            <form className="real-cta-form" onSubmit={handleSubmit} onChange={(event) => {
              if ((event.target instanceof HTMLInputElement && event.target.name) || event.target instanceof HTMLSelectElement) {
                resetOffer();
                setError(null);
              }
            }}>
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
                  <input type="checkbox" name="sameBillingAddress" checked={sameBillingAddress}
                    onChange={(e) => setSameBillingAddress(e.target.checked)} />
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

              {offer ? (
                <>
                  <SignupOfferSummary offer={offer} />
                  <PaidLegalFields documents={offer.documents} accepted={accepted} onChange={setAccepted} />
                </>
              ) : selectedPlan ? (
                  <p className="form-status success">
                    Seçili plan: <strong>{selectedPlan.name}</strong> — {selectedPrice == null
                      ? 'Bu paket için yıllık ödeme sunulmuyor. Aylık ödeme veya başka bir paket seçin.'
                      : selectedPrice.toLocaleString('tr-TR') + '₺ / ' + (billingPeriod === 'ANNUAL' ? 'yıl (12 ay, tek ödeme)' : 'ay') + ' · KDV dahil'}
                  </p>
              ) : (
                  <p className="form-status">Devam etmek için yukarıdan bir plan seçin.</p>
              )}

              <button type="submit" className="btn btn-primary btn-block"
                disabled={submitting || !selectedPlanCode || selectedPrice == null || (offer !== undefined && !legalSelection)}>
                {submitting ? (offer ? 'Yönlendiriliyor...' : 'Teklif hazırlanıyor...') : (offer ? 'Ödemeye Geç' : 'Teklifi Gör')}
              </button>

              {error && <p className="form-status error" role="alert">{error}</p>}
              {resume && !offer && (
                <button type="button" className="btn btn-block" disabled={submitting} onClick={handleResume}>
                  Önceki ödemeyi kontrol et
                </button>
              )}
            </form>

            <p className="cta-fineprint">Ya da bizi arayın: +90 553 165 61 32</p>
          </div>
        </div>
      </section>
  );
}
