import { expect, test, type Page } from '@playwright/test';
import { parsePaidLegalDocuments, toPaidLegalSelection, type PaidLegalDocuments } from '../src/lib/paidLegalDocuments';
import {
  createTrialFixture, newSalesAgreement, paidOrigin, refundPolicy, salesAgreement,
} from './trial-fixture';

const fixture = createTrialFixture();
const offerPath = '/api/v1/public/signup/offer';
const checkoutPath = '/api/v1/public/signup/checkout';
const plansPath = '/api/v1/public/signup/plans';
const plan = {
  id: 'plan-1', planVersionId: '87654321-1234-4321-8123-123456789abc',
  code: 'FIXTURE', name: 'Sentetik Plan', monthlyPrice: 100, annualPrice: 1000,
  description: null, badge: null, imageUrl: null, features: [], active: true,
};
const catalog = (...documents: (typeof salesAgreement)[]) => ({
  required: documents.map((document) => ({ document, action: 'CONTRACT_ACCEPTANCE' as const })),
});
const reference = '12345678-1234-4321-8123-123456789abc';
const renewedReference = '12345678-1234-4321-8123-123456789abd';
const sha256 = 'a'.repeat(64);
const quote = (documents: PaidLegalDocuments = catalog(salesAgreement), offerReference = reference) => ({
  reference: offerReference, sha256, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  planCode: plan.code, planVersionId: plan.planVersionId, planName: plan.name,
  billingPeriod: 'MONTHLY', currency: 'TRY', totalAmount: 80,
  terms: { staffUsers: 4, branches: 2, monthlyAiQuota: null, monthlyMessageQuota: 20,
    monthlyAiCreditAllowance: null, features: ['AI_ASSISTANT'] },
  documents,
});

test.beforeAll(() => fixture.start());
test.afterAll(() => fixture.stop());
test.beforeEach(() => fixture.reset());

async function openPaidForm(page: Page) {
  await page.goto(paidOrigin + '/');
  await page.locator('#fiyatlandirma').getByRole('button', { name: 'Hemen Başla' }).first().click();
  const form = page.locator('form.real-cta-form');
  await form.locator('input[name="clinicName"]').fill('Sentetik Klinik');
  await form.locator('input[name="adminFullName"]').fill('Sentetik Kullanıcı');
  await form.locator('input[name="adminEmail"]').fill('fixture@example.test');
  await form.locator('input[name="phone"]').fill('05550000000');
  await form.locator('input[name="identityNumber"]').fill('19283746550');
  await form.locator('input[name="city"]').fill('İzmir');
  await form.locator('input[name="address"]').fill('Sentetik Mahalle Sokak No 1');
  // VET-10: faturanın kesileceği taraf (ödeyenden ayrı).
  await form.locator('select[name="billingPartyType"]').selectOption('LIMITED');
  await form.locator('input[name="billingLegalName"]').fill('Sentetik Klinik Ltd.');
  return form;
}

async function requestOffer(form: Awaited<ReturnType<typeof openPaidForm>>) {
  await form.getByRole('button', { name: 'Teklifi Gör' }).click();
}

test.describe('paid checkout legal consent (browser)', () => {
  test.beforeEach(() => fixture.reply(plansPath, { status: 200, body: [plan] }));

  test('payment stays closed until every document is accepted, then sends the accepted versions', async ({ page }) => {
    const documents = catalog(salesAgreement, refundPolicy);
    fixture.reply(offerPath, { status: 200, body: quote({
      required: [{ ...documents.required[0], renderedContent: 'Bu işleme özel sözleşme metni.' }, documents.required[1]],
    }) });
    fixture.reply(checkoutPath, { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    await form.getByRole('button', { name: 'Kupon kodunuz var mı?' }).click();
    await form.locator('[name="couponCode"]').fill('TEST20');
    expect(fixture.requests('POST', offerPath)).toHaveLength(0);
    await requestOffer(form);
    const pay = form.getByRole('button', { name: 'Ödemeye Geç' });
    const boxes = page.getByTestId('paid-legal-fields').getByRole('checkbox');

    const summary = form.getByRole('group', { name: 'Satın alma teklifi' });
    await expect(summary).toContainText('Sentetik Plan');
    await expect(summary).toContainText('Aylık');
    await expect(summary).toContainText(/TRY\s+80,00/);
    await expect(summary).toContainText('Personel kullanıcıları: 4');
    await expect(summary).toContainText('Yapay zekâ asistanı');
    await expect(summary).toContainText(reference);
    await expect(summary.locator('time')).toHaveAttribute('datetime', /T/);
    await form.locator('summary').filter({ hasText: 'Mesafeli Satış Sözleşmesi' }).click();
    await expect(form.getByText('Bu işleme özel sözleşme metni.')).toBeVisible();
    await form.locator('summary').filter({ hasText: 'İptal ve İade Koşulları' }).click();
    await expect(form.getByText(refundPolicy.content)).toBeVisible();
    await expect(boxes).toHaveCount(2);
    await expect(pay).toBeDisabled();
    await boxes.first().check();
    await expect(pay).toBeDisabled();
    await boxes.last().check();
    await expect(pay).toBeEnabled();
    await boxes.last().uncheck();
    await expect(pay).toBeDisabled();
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(0);

    await boxes.last().check();
    await pay.click();
    await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(1);
    const preview = fixture.requests('POST', offerPath)[0].body;
    expect(preview.checkoutSessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(preview.couponCode).toBe('TEST20');
    expect(fixture.requests('POST', checkoutPath)[0].body).toEqual({
      ...preview, legal: { documents: [salesAgreement.id, refundPolicy.id], offerReference: reference, offerSha256: sha256 },
    });
  });

  test('payment fails closed when the documents are unavailable or malformed', async ({ page }) => {
    fixture.reply(offerPath,
      { status: 503, body: { errorCode: 'PAID_CHECKOUT_LEGAL_UNAVAILABLE', message: 'hazır değil' } },
      { status: 200, body: quote(catalog()) });
    const form = await openPaidForm(page);
    await requestOffer(form);
    await expect(page.getByRole('alert').filter({ hasText: 'satın alma belgeleri hazır değil' })).toBeVisible();
    await expect(page.getByTestId('paid-legal-fields')).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Ödemeye Geç' })).toHaveCount(0);
    await requestOffer(form);
    await expect(form.getByRole('alert')).toBeVisible();
    await expect(form.getByRole('button', { name: 'Ödemeye Geç' })).toHaveCount(0);
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(0);
  });

  test('a changed document version voids the acceptance and is never retried automatically', async ({ page }) => {
    fixture.reply(offerPath,
      { status: 200, body: quote() },
      { status: 200, body: quote(catalog(newSalesAgreement), renewedReference) });
    fixture.reply(checkoutPath,
      { status: 409, body: { errorCode: 'LEGAL_DOCUMENTS_CHANGED', message: 'Güncel yasal belgeleri yeniden inceleyin.' } },
      { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    await requestOffer(form);
    const pay = form.getByRole('button', { name: 'Ödemeye Geç' });
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await pay.click();

    await expect(form.getByText('Satın alma belgeleri güncellendi')).toBeVisible();
    await expect(page.getByTestId('paid-legal-fields')).toHaveCount(0);
    expect(fixture.requests('POST', offerPath)).toHaveLength(1);
    await requestOffer(form);
    await expect(page.getByText('Sürüm fixture-2')).toBeAttached();
    await expect(page.getByTestId('paid-legal-fields').getByRole('checkbox')).not.toBeChecked();
    await expect(pay).toBeDisabled();
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(1);

    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await pay.click();
    await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(2);
    expect(fixture.requests('POST', checkoutPath)[1].body.legal).toEqual({
      documents: [newSalesAgreement.id], offerReference: renewedReference, offerSha256: sha256,
    });
  });

  test('editing billing details or changing the billing period discards the acceptance', async ({ page }) => {
    fixture.reply(offerPath,
      { status: 200, body: quote() },
      { status: 200, body: quote(catalog(salesAgreement), renewedReference) });
    const form = await openPaidForm(page);
    const legal = page.getByTestId('paid-legal-fields');
    await requestOffer(form);
    await legal.getByRole('checkbox').check();
    await form.locator('[name="billingLegalName"]').fill('Yeni Fatura Unvanı Ltd.');
    await expect(legal).toHaveCount(0);
    await requestOffer(form);
    await expect(legal.getByRole('checkbox')).not.toBeChecked();
    await legal.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Yıllık', exact: true }).click();
    await expect(legal).toHaveCount(0);
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(0);
  });

  test('expiry discards the accepted offer before payment', async ({ page }) => {
    await page.clock.install();
    fixture.reply(offerPath, { status: 200, body: quote() });
    const form = await openPaidForm(page);
    await requestOffer(form);
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await page.clock.fastForward(15 * 60_000 + 1);
    await expect(form.getByRole('alert')).toContainText('Teklifin süresi doldu');
    await expect(page.getByTestId('paid-legal-fields')).toHaveCount(0);
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(0);
  });

  for (const [errorCode, message] of [
    ['PLAN_OFFER_CHANGED', 'Teklif koşulları değişti'],
    ['PURCHASE_OFFER_ALREADY_ACCEPTED', 'Bu teklif için ödeme isteği zaten kaydedildi'],
  ]) {
    test(`${errorCode} discards the offer without retrying checkout`, async ({ page }) => {
      fixture.reply(offerPath, { status: 200, body: quote() });
      fixture.reply(checkoutPath, { status: 409, body: { errorCode } });
      const form = await openPaidForm(page);
      await requestOffer(form);
      await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
      await form.getByRole('button', { name: 'Ödemeye Geç' }).click();
      await expect(form.getByRole('alert')).toContainText(message);
      await expect(page.getByTestId('paid-legal-fields')).toHaveCount(0);
      expect(fixture.requests('POST', offerPath)).toHaveLength(1);
      expect(fixture.requests('POST', checkoutPath)).toHaveLength(1);
    });
  }
});

test.describe('uncertain checkout result keeps the same payment session (VET-78)', () => {
  test.beforeEach(() => fixture.reply(plansPath, { status: 200, body: [plan] }));

  const uncertain = [
    ['5xx', { status: 503, body: { errorCode: 'PAYMENT_UNAVAILABLE', message: 'gecici hata' } }],
    ['unknown 409', { status: 409, body: { errorCode: 'CHECKOUT_IN_PROGRESS', message: 'devam ediyor' } }],
    ['response without payment address', { status: 200, body: {} }],
  ] as const;

  for (const [name, firstReply] of uncertain) {
    test(`${name}: retry reuses offer, acceptance and checkoutSessionId, then redirects`, async ({ page }) => {
      fixture.reply(offerPath, { status: 200, body: quote() });
      fixture.reply(checkoutPath, firstReply,
        { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
      const form = await openPaidForm(page);
      await requestOffer(form);
      await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
      const pay = form.getByRole('button', { name: 'Ödemeye Geç' });
      await pay.click();

      await expect(form.getByRole('alert')).toContainText('Ödeme sonucu doğrulanamadı');
      await expect(page.getByTestId('paid-legal-fields').getByRole('checkbox')).toBeChecked();
      await expect(pay).toBeEnabled();
      await pay.click();
      await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(2);

      const [first, second] = fixture.requests('POST', checkoutPath);
      expect(second.body.checkoutSessionId).toBe(first.body.checkoutSessionId);
      expect(second.body.legal).toEqual(first.body.legal);
      expect(fixture.requests('POST', offerPath)).toHaveLength(1);
      await expect(page).toHaveURL(paidOrigin + '/odeme-sayfasi');
    });
  }
  test('offer expiry after an uncertain result resumes the SAME request, without a new offer or acceptance', async ({ page }) => {
    await page.clock.install();
    fixture.reply(offerPath, { status: 200, body: quote() });
    fixture.reply(checkoutPath, { status: 503, body: { errorCode: 'PAYMENT_UNAVAILABLE', message: 'gecici hata' } },
      { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    await requestOffer(form);
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Ödemeye Geç' }).click();
    await expect(form.getByRole('alert')).toContainText('Ödeme sonucu doğrulanamadı');

    await page.clock.fastForward(15 * 60_000 + 1);
    await expect(form.getByRole('alert')).toContainText('Teklifin süresi doldu');
    await expect(page.getByTestId('paid-legal-fields')).toHaveCount(0);
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(1);
    await form.getByRole('button', { name: 'Önceki ödemeyi kontrol et' }).click();

    await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(2);
    const [first, second] = fixture.requests('POST', checkoutPath);
    expect(second.body).toEqual(first.body);
    expect(fixture.requests('POST', offerPath)).toHaveLength(1);
    await expect(page).toHaveURL(paidOrigin + '/odeme-sayfasi');
  });

  test('a definitive rejection of the resumed request removes the resume option', async ({ page }) => {
    await page.clock.install();
    fixture.reply(offerPath, { status: 200, body: quote() });
    fixture.reply(checkoutPath, { status: 503, body: { errorCode: 'PAYMENT_UNAVAILABLE', message: 'gecici hata' } },
      { status: 409, body: { errorCode: 'PLAN_OFFER_CHANGED', message: 'degisti' } });
    const form = await openPaidForm(page);
    await requestOffer(form);
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Ödemeye Geç' }).click();
    await expect(form.getByRole('alert')).toContainText('Ödeme sonucu doğrulanamadı');
    await page.clock.fastForward(15 * 60_000 + 1);
    await form.getByRole('button', { name: 'Önceki ödemeyi kontrol et' }).click();
    await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(2);
    await expect(form.getByRole('button', { name: 'Önceki ödemeyi kontrol et' })).toHaveCount(0);
    expect(fixture.requests('POST', offerPath)).toHaveLength(1);
  });
});

test.describe('paid checkout billing party (VET-10)', () => {
  test.beforeEach(() => fixture.reply(plansPath, { status: 200, body: [plan] }));

  test('sends the billing party separately from the payer and never copies the payer identity number', async ({ page }) => {
    fixture.reply(offerPath, { status: 200, body: quote() });
    fixture.reply(checkoutPath, { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    await form.locator('input[name="billingTaxId"]').fill('1234567890');
    await form.getByLabel('Fatura adresi yukarıdaki adresle aynı').uncheck();
    await form.locator('input[name="billingAddress"]').fill('Fatura Caddesi No 5');
    await form.locator('input[name="billingCity"]').fill('Ankara');
    await requestOffer(form);
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Ödemeye Geç' }).click();

    await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(1);
    const body = fixture.requests('POST', checkoutPath)[0].body;
    expect(body.billing).toEqual({
      partyType: 'LIMITED', legalName: 'Sentetik Klinik Ltd.', taxId: '1234567890', addressLine: 'Fatura Caddesi No 5',
      city: 'Ankara', invoiceEmail: 'fixture@example.test',
    });
    expect(body.buyer.identityNumber).toBe('19283746550');
    expect(JSON.stringify(body.billing)).not.toContain('19283746550');
  });

  test('an incomplete billing party gets an actionable message and payment is not retried', async ({ page }) => {
    fixture.reply(offerPath, {
      status: 422, body: { errorCode: 'BILLING_PROFILE_INVALID', message: 'Fatura bilgileri eksik ya da geçersiz: legalName, city' },
    });
    const form = await openPaidForm(page);
    await requestOffer(form);

    await expect(form.getByText('Fatura bilgilerinde eksik ya da hatalı alanlar var: fatura unvanı / ad soyad, fatura ili.'))
      .toBeVisible();
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(0);
  });
});

test.describe('paid checkout legal response parsing', () => {
  test('accepts only published, well-formed, unique documents', () => {
    const ok = catalog(salesAgreement, refundPolicy);
    expect(parsePaidLegalDocuments(ok).required).toHaveLength(2);
    expect(() => parsePaidLegalDocuments({ required: [] })).toThrow();
    expect(() => parsePaidLegalDocuments(null)).toThrow();
    expect(() => parsePaidLegalDocuments(catalog(salesAgreement, salesAgreement))).toThrow();
    expect(() => parsePaidLegalDocuments(catalog({ ...salesAgreement, status: 'DRAFT' } as never))).toThrow();
    expect(() => parsePaidLegalDocuments(catalog({ ...salesAgreement, type: 'COMMERCIAL_COMMUNICATION_CONSENT' } as never))).toThrow();
    expect(() => parsePaidLegalDocuments(catalog({ ...salesAgreement, contentSha256: 'zz' } as never))).toThrow();
    expect(() => parsePaidLegalDocuments({ required: [{ document: salesAgreement, action: 'SOMETHING' }] })).toThrow();
  });

  test('selection exists only when every required document is accepted', () => {
    const documents = parsePaidLegalDocuments(catalog(salesAgreement, refundPolicy));
    expect(toPaidLegalSelection(null, [salesAgreement.id])).toBeNull();
    expect(toPaidLegalSelection(documents, [salesAgreement.id])).toBeNull();
    expect(toPaidLegalSelection(documents, [salesAgreement.id, refundPolicy.id]))
      .toEqual({ documents: [salesAgreement.id, refundPolicy.id] });
  });
});
