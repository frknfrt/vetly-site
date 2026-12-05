import { expect, test, type Page } from '@playwright/test';
import { parsePaidLegalDocuments, toPaidLegalSelection } from '../src/lib/paidLegalDocuments';
import {
  createTrialFixture, newSalesAgreement, paidOrigin, refundPolicy, salesAgreement,
} from './trial-fixture';

const fixture = createTrialFixture();
const documentsPath = '/api/v1/public/legal/paid-checkout';
const checkoutPath = '/api/v1/public/signup/checkout';
const plansPath = '/api/v1/public/signup/plans';
const plan = {
  id: 'plan-1', planVersionId: 'version-1', code: 'FIXTURE', name: 'Sentetik Plan', monthlyPrice: 100, annualPrice: 1000,
  description: null, badge: null, imageUrl: null, features: [], active: true,
};
const catalog = (...documents: (typeof salesAgreement)[]) => ({
  required: documents.map((document) => ({ document, action: 'CONTRACT_ACCEPTANCE' })),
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

test.describe('paid checkout legal consent (browser)', () => {
  test.beforeEach(() => fixture.reply(plansPath, { status: 200, body: [plan] }));

  test('payment stays closed until every document is accepted, then sends the accepted versions', async ({ page }) => {
    fixture.reply(documentsPath, { status: 200, body: catalog(salesAgreement, refundPolicy) });
    fixture.reply(checkoutPath, { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    const pay = form.getByRole('button', { name: 'Ödemeye Geç' });
    const boxes = page.getByTestId('paid-legal-fields').getByRole('checkbox');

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
    expect(fixture.requests('POST', checkoutPath)[0].body.legal).toEqual({ documents: [salesAgreement.id, refundPolicy.id] });
  });

  test('payment fails closed when the documents are unavailable or malformed', async ({ page }) => {
    fixture.reply(documentsPath, { status: 503, body: { errorCode: 'PAID_CHECKOUT_LEGAL_UNAVAILABLE', message: 'hazır değil' } });
    const form = await openPaidForm(page);
    await expect(page.getByRole('alert').filter({ hasText: 'satın alma belgeleri hazır değil' })).toBeVisible();
    await expect(page.getByTestId('paid-legal-fields')).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Ödemeye Geç' })).toBeDisabled();
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(0);

    fixture.reply(documentsPath, { status: 200, body: { required: [] } });
    fixture.reply(plansPath, { status: 200, body: [plan] });
    await page.reload();
    await page.locator('#fiyatlandirma').getByRole('button', { name: 'Hemen Başla' }).first().click();
    await expect(page.getByRole('alert').filter({ hasText: 'satın alma belgeleri hazır değil' })).toBeVisible();
    await expect(page.locator('form.real-cta-form').getByRole('button', { name: 'Ödemeye Geç' })).toBeDisabled();
  });

  test('a changed document version voids the acceptance and is never retried automatically', async ({ page }) => {
    fixture.reply(documentsPath,
      { status: 200, body: catalog(salesAgreement) },
      { status: 200, body: catalog(newSalesAgreement) });
    fixture.reply(checkoutPath,
      { status: 409, body: { errorCode: 'LEGAL_DOCUMENTS_CHANGED', message: 'Güncel yasal belgeleri yeniden inceleyin.' } },
      { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    const pay = form.getByRole('button', { name: 'Ödemeye Geç' });
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await pay.click();

    await expect(form.getByText('Satın alma belgeleri güncellendi')).toBeVisible();
    await expect(page.getByText('Sürüm fixture-2')).toBeAttached();
    await expect(page.getByTestId('paid-legal-fields').getByRole('checkbox')).not.toBeChecked();
    await expect(pay).toBeDisabled();
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(1);

    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await pay.click();
    await expect.poll(() => fixture.requests('POST', checkoutPath).length).toBe(2);
    expect(fixture.requests('POST', checkoutPath)[1].body.legal).toEqual({ documents: [newSalesAgreement.id] });
  });
});

test.describe('paid checkout billing party (VET-10)', () => {
  test.beforeEach(() => fixture.reply(plansPath, { status: 200, body: [plan] }));

  test('sends the billing party separately from the payer and never copies the payer identity number', async ({ page }) => {
    fixture.reply(documentsPath, { status: 200, body: catalog(salesAgreement) });
    fixture.reply(checkoutPath, { status: 200, body: { checkoutFormUrl: paidOrigin + '/odeme-sayfasi' } });
    const form = await openPaidForm(page);
    await form.locator('input[name="billingTaxId"]').fill('1234567890');
    await form.getByLabel('Fatura adresi yukarıdaki adresle aynı').uncheck();
    await form.locator('input[name="billingAddress"]').fill('Fatura Caddesi No 5');
    await form.locator('input[name="billingCity"]').fill('Ankara');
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
    fixture.reply(documentsPath, { status: 200, body: catalog(salesAgreement) });
    fixture.reply(checkoutPath, {
      status: 422, body: { errorCode: 'BILLING_PROFILE_INVALID', message: 'Fatura bilgileri eksik ya da geçersiz: legalName, city' },
    });
    const form = await openPaidForm(page);
    await page.getByTestId('paid-legal-fields').getByRole('checkbox').check();
    await form.getByRole('button', { name: 'Ödemeye Geç' }).click();

    await expect(form.getByText('Fatura bilgilerinde eksik ya da hatalı alanlar var: fatura unvanı / ad soyad, fatura ili.'))
      .toBeVisible();
    expect(fixture.requests('POST', checkoutPath)).toHaveLength(1);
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
