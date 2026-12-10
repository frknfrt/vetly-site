import type { PurchaseOffer } from '../lib/purchaseOffer';

const featureLabels: Record<string, string> = {
  AI_ASSISTANT: 'Yapay zekâ asistanı',
  IMAGING: 'Görüntüleme',
  LAB_INTEGRATION: 'Laboratuvar entegrasyonu',
  BOARDING: 'Konaklama',
  INVENTORY: 'Stok yönetimi',
  E_FATURA: 'E-fatura',
};

export function SignupOfferSummary({ offer }: { offer: PurchaseOffer }) {
  const { terms } = offer;
  const limits = [
    ['Personel kullanıcıları', terms.staffUsers],
    ['Şubeler', terms.branches],
    ['Aylık yapay zekâ önerileri', terms.monthlyAiQuota],
    ['Aylık mesajlar', terms.monthlyMessageQuota],
  ] as const;
  const total = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: offer.currency, currencyDisplay: 'code' })
    .format(offer.totalAmount);
  const expiry = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' })
    .format(new Date(offer.expiresAt));

  return (
    <fieldset className="billing-fields">
      <legend>Satın alma teklifi</legend>
      <p><strong>{offer.planName}</strong> · {offer.billingPeriod === 'ANNUAL' ? 'Yıllık' : 'Aylık'}</p>
      <p>KDV dahil toplam <strong>{total}</strong></p>
      <ul>
        {limits.map(([label, quantity]) => <li key={label}>{label}: {quantity?.toLocaleString('tr-TR') ?? 'Sınırsız'}</li>)}
        {terms.monthlyAiCreditAllowance !== null && <li>Aylık yapay zekâ kredisi: {terms.monthlyAiCreditAllowance}</li>}
      </ul>
      {terms.features.length > 0 && <p>{terms.features.map((feature) => featureLabels[feature] ?? feature).join(' · ')}</p>}
      <p>Teklif referansı: {offer.reference}</p>
      <p>Son geçerlilik: <time dateTime={offer.expiresAt}>{expiry} (Türkiye saati)</time></p>
    </fieldset>
  );
}
