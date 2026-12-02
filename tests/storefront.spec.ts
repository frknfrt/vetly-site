import { expect, test, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  agreement, apiOrigin, catalog, closedOrigin, createTrialFixture, dpa, legalPath, marketing, newAgreement,
  notice, panelOrigin, requestId, siteOrigin, terms, trialPath,
} from './trial-fixture';

const fixture = createTrialFixture();
const start = trialPath + '/start';
const verify = trialPath + '/verify';
const resend = trialPath + '/resend';
const unavailable = 'Deneme kaydı şu anda kullanılamıyor.';

test.beforeAll(() => fixture.start());
test.afterAll(() => fixture.stop());
test.beforeEach(() => fixture.reset());

async function openTrial(page: Page) {
  await page.goto('/deneme');
  await expect(page.getByRole('button', { name: 'Doğrulama Kodu Gönder' })).toBeVisible();
  await page.getByRole('button', { name: 'Reddet', exact: true }).click();
}

async function fillForm(page: Page) {
  await page.getByRole('combobox', { name: 'Meslek beyanı' }).selectOption('VETERINARIAN');
  await page.getByLabel('Ad Soyad').fill('Sentetik Kullanıcı');
  await page.getByLabel('Cep Telefonu').fill('05550000000');
  await page.getByLabel('E-posta', { exact: true }).fill('fixture@example.test');
  await page.getByRole('textbox', { name: 'Klinik Adı', exact: true }).fill('Sentetik Klinik');
  await page.locator('select[name="city"]').selectOption('İstanbul');
  await page.getByLabel('Veteriner Hekimler Odası Sicil No').fill('FIXTURE-001');
  await page.locator('input[name="password"]').fill('TestOnly!2026');
  await page.locator('input[name="passwordRepeat"]').fill('TestOnly!2026');
}

async function acceptRequired(page: Page) {
  const fields = page.getByRole('group', { name: 'Kayıt belgeleri' }).getByRole('checkbox');
  for (const field of await fields.all()) await field.check();
}

async function beginTrial(page: Page) {
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
}

async function submitOtp(page: Page) {
  await page.getByLabel('Doğrulama Kodu').fill('123456');
  await page.getByRole('button', { name: 'Doğrula ve Başvuruyu Gönder' }).click();
}

test('published document versions and required actions are separate and anonymous', async ({ page, context }) => {
  await context.addCookies([{ name: 'fixture_session', value: 'synthetic', domain: '127.0.0.1', path: '/' }]);
  await openTrial(page);
  const card = page.getByRole('group', { name: 'Kayıt belgeleri' });
  const serviceAgreement = card.locator('details').filter({ has: page.getByText('Kullanıcı ve Hizmet Sözleşmesi', { exact: true }) });
  await serviceAgreement.locator('summary').click();
  await expect(serviceAgreement.getByText('Sürüm fixture-1 · Türkçe (tr)')).toBeVisible();
  await expect(card.getByText(agreement.content, { exact: true })).toBeVisible();
  await expect(card.locator('.trial-document-text img')).toHaveCount(0);
  await expect(card.getByRole('checkbox', { name: 'KVKK Aydınlatma Metni bana sunuldu.' })).toBeVisible();
  await expect(card.getByRole('checkbox', { name: /yetkiliyim/ })).toHaveCount(0);

  await fillForm(page);
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  expect(fixture.requests('POST', start)).toHaveLength(0);
  await acceptRequired(page);
  const optional = page.getByRole('group', { name: /İletişim tercihleri/ });
  for (const field of await optional.getByRole('checkbox').all()) await expect(field).not.toBeChecked();
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();

  const [discovery] = fixture.requests('GET', legalPath);
  const [submission] = fixture.requests('POST', start);
  expect(discovery.headers.origin).toBe(siteOrigin);
  expect(discovery.headers['content-type']).toBeUndefined();
  expect(discovery.headers.cookie).toBeUndefined();
  expect(fixture.requests('OPTIONS', legalPath)).toHaveLength(0);
  expect(fixture.requests('OPTIONS', start)).toHaveLength(1);
  expect(submission.headers.cookie).toBeUndefined();
  expect(submission.headers.authorization).toBeUndefined();
  expect(submission.body).not.toHaveProperty('consentAccepted');
  expect(submission.body.submissionId).toMatch(/^[0-9a-f-]+-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  expect(submission.body.legal).toEqual({
    acceptedContracts: [agreement.id, terms.id], presentedNotice: notice.id,
    authorizedRepresentative: false, marketingChannels: [],
  });
  await expect(page.getByRole('link', { name: /ödeme|satın al/i })).toHaveCount(0);
});

test('the applicable DPA needs representation, and marketing choices remain independent', async ({ page }) => {
  fixture.useCatalog(catalog(true));
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  const representative = page.getByRole('checkbox', { name: /yetkiliyim/ });
  await representative.uncheck();
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  expect(fixture.requests('POST', start)).toHaveLength(0);
  await representative.check();
  await page.getByRole('checkbox', { name: /^E-posta ile/ }).check();
  await page.getByRole('checkbox', { name: /^Telefon araması/ }).check();
  await expect(page.getByRole('checkbox', { name: /^SMS ile/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  expect(fixture.requests('POST', start)[0].body.legal).toEqual({
    acceptedContracts: [agreement.id, terms.id, dpa.id], presentedNotice: notice.id,
    authorizedRepresentative: true, marketingDocument: marketing.id, marketingChannels: ['EMAIL', 'VOICE_CALL'],
  });
});

test('an absent optional marketing document still allows trial', async ({ page }) => {
  fixture.useCatalog(catalog(false, agreement, null));
  await beginTrial(page);
  expect(fixture.requests('POST', start)[0].body.legal).toMatchObject({ marketingChannels: [] });
  expect(fixture.requests('POST', start)[0].body.legal).not.toHaveProperty('marketingDocument');
});

for (const [label, status, body] of [
  ['old backend', 404, { errorCode: 'NOT_FOUND' }],
  ['VET-13C backend without approval capability', 200, { ...catalog(), signupMode: undefined }],
  ['unapproved catalog', 503, { errorCode: 'TRIAL_LEGAL_UNAVAILABLE' }],
  ['maintenance gate', 503, 'VETLY_TRIAL_GATE_CLOSED_FINAL_HOP'],
  ['empty catalog', 200, { required: [], optionalMarketing: null }],
  ['draft catalog', 200, { ...catalog(), required: catalog().required.map((r) => ({ ...r, document: { ...r.document, status: 'DRAFT' } })) }],
] as const) {
  test(`signup stays unavailable on ${label}`, async ({ page }) => {
    fixture.reply(legalPath, { status, body });
    await page.goto('/deneme');
    await expect(page.getByRole('status').filter({ hasText: unavailable })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Doğrulama Kodu Gönder' })).toBeHidden();
    expect(fixture.requests('POST', start)).toHaveLength(0);
  });
}

test('discovery network failure can be retried without sending OTP', async ({ page }) => {
  fixture.reply(legalPath, { status: 0, body: null, drop: true }, { status: 0, body: null, drop: true });
  await page.goto('/deneme');
  await expect(page.getByRole('status').filter({ hasText: unavailable })).toBeVisible();
  await page.getByRole('button', { name: 'Reddet', exact: true }).click();
  fixture.reply(legalPath);
  await page.getByRole('button', { name: 'Tekrar dene', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Doğrulama Kodu Gönder' })).toBeVisible();
  expect(fixture.requests('POST', start)).toHaveLength(0);
});

test('older storefront request is rejected by the contract fixture', async ({ request }) => {
  const response = await request.post(apiOrigin + start, {
    data: {
      fullName: 'Sentetik Kullanıcı', phone: '05550000000', email: 'fixture@example.test',
      clinicName: 'Sentetik Klinik', city: 'İstanbul', chamberRegistrationNo: 'FIXTURE-001',
      password: 'TestOnly!2026', consentAccepted: true,
    },
  });
  expect(response.status()).toBe(400);
  expect(await response.json()).not.toHaveProperty('requestId');
});

test('legal conflict refreshes affected choices, preserves inputs and restarts only on explicit submit', async ({ page }) => {
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  await page.getByRole('checkbox', { name: /^SMS ile/ }).check();
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  fixture.useCatalog(catalog(false, newAgreement));
  fixture.reply(verify,
    { status: 503, body: { errorCode: 'LEGAL_DOCUMENTS_CHANGED' } },
    { status: 409, body: { errorCode: 'LEGAL_DOCUMENTS_CHANGED' } },
  );
  await submitOtp(page);
  await expect(page.getByRole('alert')).toContainText('Doğrulama sonucu alınamadı');
  await page.getByRole('button', { name: 'Doğrula ve Başvuruyu Gönder' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Kayıt belgeleri güncellendi' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Klinik Adı', exact: true })).toHaveValue('Sentetik Klinik');
  await expect(page.getByRole('checkbox', { name: /Kullanıcı ve Hizmet Sözleşmesi belgesini/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Ücretsiz Deneme Koşulları belgesini/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^SMS ile/ })).toBeChecked();
  expect(fixture.requests('POST', start)).toHaveLength(1);
  await acceptRequired(page);
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  const [first, second] = fixture.requests('POST', start);
  expect(second.body.submissionId).not.toBe(first.body.submissionId);
  expect(second.body.legal).toMatchObject({ acceptedContracts: [newAgreement.id, terms.id], marketingChannels: ['SMS'] });
});

test('a new marketing document requires new opt-in after start returns a legal conflict', async ({ page }) => {
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  await page.getByRole('checkbox', { name: /^E-posta ile/ }).check();
  fixture.useCatalog(catalog(false, agreement, {
    ...marketing, id: '00000000-0000-4000-8000-000000000007', version: 'fixture-2',
  }));
  fixture.reply(start, { status: 409, body: { errorCode: 'LEGAL_DOCUMENTS_CHANGED' } });
  const sendCode = page.getByRole('button', { name: 'Doğrulama Kodu Gönder' });
  await sendCode.click();
  await expect(page.getByRole('status').filter({ hasText: 'Kayıt belgeleri güncellendi' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^E-posta ile/ })).not.toBeChecked();
  const required = page.getByRole('group', { name: 'Kayıt belgeleri' }).getByRole('checkbox');
  for (const field of await required.all()) await expect(field).toBeChecked();
  expect(fixture.requests('POST', start)).toHaveLength(1);
  await sendCode.click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  const [first, second] = fixture.requests('POST', start);
  expect(first.body.legal).toMatchObject({ marketingDocument: marketing.id, marketingChannels: ['EMAIL'] });
  expect(second.body.legal).toMatchObject({ marketingChannels: [] });
  expect(second.body.legal).not.toHaveProperty('marketingDocument');
  expect(second.body.submissionId).not.toBe(first.body.submissionId);
});

test('pending and ambiguous start retries prevent duplicate submission IDs', async ({ page }) => {
  fixture.reply(start, { status: 200, body: null, delay: 600, truncate: true });
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  await page.locator('form.trial-form').evaluate((form) => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('alert')).toContainText('Bağlantınızı kontrol');
  expect(fixture.requests('POST', start)).toHaveLength(1);
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  const [first, repositioned] = fixture.requests('POST', start);
  expect(repositioned.body.submissionId).toBe(first.body.submissionId);
});

test('a gateway 503 after processing reuses the submission ID without sending another OTP', async ({ page }) => {
  fixture.replyAfterStart({ status: 503, body: 'upstream unavailable' });
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  const sendCode = page.getByRole('button', { name: 'Doğrulama Kodu Gönder' });
  await sendCode.click();
  await expect(page.getByRole('status').filter({ hasText: unavailable })).toBeVisible();
  expect(fixture.otpOperations()).toBe(1);
  await page.getByRole('button', { name: 'Tekrar dene', exact: true }).click();
  await sendCode.click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  const submissions = fixture.requests('POST', start);
  expect(submissions).toHaveLength(2);
  expect(fixture.otpOperations()).toBe(1);
  expect(submissions[1].body.submissionId).toBe(submissions[0].body.submissionId);
});

for (const failure of ['network failure', 'timeout', 'gateway 502', 'malformed success'] as const) {
  test(`a ${failure} after processing preserves the OTP submission ID`, async ({ page }) => {
    if (failure === 'network failure') {
      await page.route(apiOrigin + start, async (route) => {
        await route.fetch({ maxRetries: 0 });
        await route.abort('failed');
      }, { times: 1 });
    } else if (failure === 'timeout') {
      await page.addInitScript(() => {
        const timeout = AbortSignal.timeout;
        AbortSignal.timeout = (milliseconds) => timeout(Math.min(milliseconds, 800));
      });
      fixture.replyAfterStart({ status: 200, body: { requestId, resendAvailableInSeconds: 1 }, delay: 3000 });
    } else if (failure === 'gateway 502') {
      fixture.replyAfterStart({ status: 502, body: 'bad gateway' });
    } else {
      fixture.replyAfterStart({ status: 200, body: { requestId: 'invalid ID' } });
    }

    await openTrial(page);
    await fillForm(page);
    await acceptRequired(page);
    const sendCode = page.getByRole('button', { name: 'Doğrulama Kodu Gönder' });
    await sendCode.click();
    await expect(page.getByRole('alert')).toContainText('Bağlantınızı kontrol');
    expect(fixture.otpOperations()).toBe(1);
    await sendCode.click();
    await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
    const submissions = fixture.requests('POST', start);
    expect(submissions).toHaveLength(2);
    expect(fixture.otpOperations()).toBe(1);
    expect(submissions[1].body.submissionId).toBe(submissions[0].body.submissionId);
  });
}

for (const failure of ['gateway 503', 'gateway 502', 'timeout', 'network failure', 'malformed success'] as const) {
  test(`verification retries the same OTP after a ${failure}`, async ({ page }) => {
    if (failure === 'timeout') {
      await page.addInitScript(() => {
        const nativeTimeout = AbortSignal.timeout;
        AbortSignal.timeout = (milliseconds) => nativeTimeout(Math.min(milliseconds, 800));
      });
      fixture.reply(verify, { status: 200, body: { status: 'PENDING_APPROVAL' }, delay: 3000 });
    } else if (failure === 'network failure') {
      await page.route(apiOrigin + verify, async (route) => {
        await route.fetch({ maxRetries: 0 });
        await route.abort('failed');
      }, { times: 1 });
    } else if (failure === 'malformed success') {
      fixture.reply(verify, { status: 200, body: '{invalid JSON' });
    } else {
      fixture.reply(verify, { status: failure === 'gateway 503' ? 503 : 502, body: 'Synthetic gateway failure' });
    }

    await beginTrial(page);
    await submitOtp(page);
    await expect(page.getByRole('alert')).toContainText('Doğrulama sonucu alınamadı');
    const code = page.getByLabel('Doğrulama Kodu', { exact: true });
    await expect(code).toHaveValue('123456');
    await expect(code).not.toBeEditable();
    await expect(page.getByRole('button', { name: 'Bilgileri düzelt' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Kodu tekrar gönder', exact: true })).toBeDisabled();
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);

    await page.getByRole('button', { name: 'Doğrula ve Başvuruyu Gönder' }).click();
    await expect(page.getByRole('heading', { name: 'Başvurunuz incelemede' })).toBeVisible();
    await expect(page.locator('input[name="password"], input[name="passwordRepeat"], input[name="code"]')).toHaveCount(0);
    expect(fixture.requests('POST', verify).map(({ body }) => body)).toEqual([
      { requestId, code: '123456' }, { requestId, code: '123456' },
    ]);
    expect(fixture.requests('POST', start)).toHaveLength(1);
    expect(fixture.requests('POST', resend)).toHaveLength(0);
    expect(fixture.otpOperations()).toBe(1);
  });
}

test('locks an in-flight OTP and retries the submitted payload after a delayed 503', async ({ page }) => {
  let releaseResponse!: () => void;
  const responsePending = new Promise<void>((resolve) => { releaseResponse = resolve; });
  let firstVerification = true;
  let failedOtpAttempts = 0;
  await page.route(apiOrigin + verify, async (route) => {
    const first = firstVerification;
    firstVerification = false;
    const upstream = await route.fetch({ maxRetries: 0 });
    if (route.request().postDataJSON().code !== '123456') {
      failedOtpAttempts++;
      await route.fulfill({ status: 422, json: { errorCode: 'TRIAL_CODE_INVALID' } });
    } else if (first) {
      await responsePending;
      await route.fulfill({ status: 503, headers: { 'access-control-allow-origin': siteOrigin }, body: 'Synthetic gateway failure' });
    } else {
      await route.fulfill({ response: upstream });
    }
  });

  await beginTrial(page);
  try {
    await submitOtp(page);
    await expect.poll(() => fixture.requests('POST', verify).length).toBe(1);
    const code = page.getByLabel('Doğrulama Kodu', { exact: true });
    await code.press('ControlOrMeta+A');
    await code.pressSequentially('654321');
    await expect(code).toHaveValue('123456');
    await expect(code).not.toBeEditable();

    // Exercise the synchronous submit guard independently of the disabled button.
    await page.locator('form.trial-form-narrow').evaluate((form) => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    const gateway = page.waitForResponse((response) => response.url() === apiOrigin + verify && response.status() === 503);
    releaseResponse();
    await gateway;
  } finally {
    releaseResponse();
  }

  await expect(page.getByRole('alert')).toContainText('Doğrulama sonucu alınamadı');
  await expect(page.getByLabel('Doğrulama Kodu', { exact: true })).not.toBeEditable();
  await page.getByRole('button', { name: 'Doğrula ve Başvuruyu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Başvurunuz incelemede' })).toBeVisible();
  expect(fixture.requests('POST', verify).map(({ body }) => body)).toEqual([
    { requestId, code: '123456' }, { requestId, code: '123456' },
  ]);
  expect(failedOtpAttempts).toBe(0);
  expect(fixture.requests('POST', start)).toHaveLength(1);
  expect(fixture.requests('POST', resend)).toHaveLength(0);
});

test('OTP handles invalid, expired and throttled requests before generic unavailable state', async ({ page }) => {
  await beginTrial(page);
  fixture.reply(verify,
    { status: 503, body: 'Synthetic gateway failure' },
    { status: 429, body: { errorCode: 'TRIAL_RATE_LIMITED' } },
    { status: 422, body: { errorCode: 'TRIAL_CODE_INVALID', message: 'fixture@example.test' } },
    { status: 503, body: 'Synthetic gateway failure' },
    { status: 422, body: { errorCode: 'TRIAL_CODE_EXPIRED' } },
    { status: 200, body: { status: 'UNAVAILABLE' } },
  );
  await submitOtp(page);
  await expect(page.getByRole('alert')).toContainText('Doğrulama sonucu alınamadı');
  const verifyButton = page.getByRole('button', { name: 'Doğrula ve Başvuruyu Gönder' });
  await verifyButton.click();
  await expect(page.getByRole('alert')).toContainText('Çok fazla deneme');
  await expect(page.getByRole('button', { name: 'Bilgileri düzelt' })).toBeDisabled();
  await verifyButton.click();
  await expect(page.getByRole('alert')).toHaveText('Doğrulama kodu geçersiz. Kodu kontrol edin.');
  const code = page.getByLabel('Doğrulama Kodu', { exact: true });
  await expect(code).toBeEditable();
  await expect(code).toHaveValue('');
  await code.fill('654321');
  await verifyButton.click();
  await expect(page.getByRole('alert')).toContainText('Doğrulama sonucu alınamadı');
  await verifyButton.click();
  await expect(page.getByRole('alert')).toContainText('Kodun süresi doldu');
  await expect(code).toBeEditable();
  await expect(code).toHaveValue('');
  fixture.reply(resend, { status: 429, body: { errorCode: 'TRIAL_RATE_LIMITED' } });
  const resendButton = page.getByRole('button', { name: 'Kodu tekrar gönder', exact: true });
  await resendButton.click();
  await expect(page.getByRole('alert')).toContainText('Çok fazla deneme');
  await resendButton.click();
  await expect(page.getByRole('status').filter({ hasText: 'Yeni kod gönderildi.' })).toBeVisible();
  expect(fixture.requests('POST', resend).map((r) => r.body)).toEqual([{ requestId }, { requestId }]);
  await submitOtp(page);
  await expect(page.getByRole('heading', { name: 'Bu doğrulama isteği artık kullanılamıyor' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'giriş yapın' })).toHaveAttribute('href', panelOrigin + '/login');
  await expect(page).toHaveURL(siteOrigin + '/deneme');
  const verifications = fixture.requests('POST', verify).map(({ body }) => body);
  expect(verifications.slice(3)).toEqual([
    { requestId, code: '654321' }, { requestId, code: '654321' }, { requestId, code: '123456' },
  ]);
});

test('verified clinic staff can apply without chamber number and wait for approval', async ({ page }) => {
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  const profession = page.locator('select[name="profession"]');
  await expect(profession.locator('option')).toHaveText([
    'Mesleğinizi seçin', 'Veteriner hekim', 'Yetkili klinik çalışanı veya asistan',
  ]);
  await profession.selectOption('AUTHORIZED_CLINIC_STAFF');
  await page.locator('input[name="chamberRegistrationNo"]').clear();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  await expect(page.getByRole('heading', { name: 'Telefonunuzu doğrulayın' })).toBeVisible();
  const [submission] = fixture.requests('POST', start);
  expect(submission.body.profession).toBe('AUTHORIZED_CLINIC_STAFF');
  expect(submission.body).not.toHaveProperty('chamberRegistrationNo');
  await submitOtp(page);
  await expect(page.getByRole('heading', { name: 'Başvurunuz incelemede' })).toBeVisible();
  await expect(page.getByRole('status').getByText('Hesabınız onaydan sonra açılır', { exact: false })).toBeVisible();
  await expect(page).toHaveURL(siteOrigin + '/deneme');
  await expect(page.locator('input[name="password"], input[name="code"]')).toHaveCount(0);
  expect(fixture.requests('POST', resend)).toHaveLength(0);
});

test('a missing or injected profession cannot start a trial application', async ({ page, request }) => {
  await openTrial(page);
  await fillForm(page);
  await acceptRequired(page);
  await page.locator('select[name="profession"]').evaluate((element) => {
    (element as HTMLSelectElement).selectedIndex = 0;
  });
  await page.getByRole('button', { name: 'Doğrulama Kodu Gönder' }).click();
  expect(fixture.requests('POST', start)).toHaveLength(0);
  const blocked = await request.post(apiOrigin + start, {
    data: { submissionId: 'synthetic', legal: {}, profession: 'STUDENT' },
  });
  expect(blocked.status()).toBe(400);
  expect(fixture.otpOperations()).toBe(0);
});

test('an old verification response cannot redirect to the clinic login', async ({ page }) => {
  await beginTrial(page);
  fixture.reply(verify, { status: 200, body: { loginUrl: panelOrigin + '/login?deneme=1' } });
  await submitOtp(page);
  await expect(page.getByRole('alert')).toContainText('Doğrulama sonucu alınamadı');
  await expect(page).toHaveURL(siteOrigin + '/deneme');
});

test('OTP submission stops if the deployment gate closes mid-flow', async ({ page }) => {
  await beginTrial(page);
  fixture.reply(resend, { status: 503, body: 'VETLY_TRIAL_GATE_CLOSED_FINAL_HOP' });
  await page.getByRole('button', { name: 'Kodu tekrar gönder', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: unavailable })).toBeVisible();
  expect(fixture.requests('POST', start)).toHaveLength(1);
  expect(fixture.requests('POST', verify)).toHaveLength(0);
});

test('the default release build keeps both trial and paid checkout closed', async ({ page }) => {
  await page.goto(closedOrigin + '/deneme');
  await expect(page.getByRole('status').filter({ hasText: unavailable })).toBeVisible();
  expect(fixture.requests('GET', legalPath)).toHaveLength(0);
  await expect(page.locator('form.trial-form')).toHaveCount(0);
  fixture.reply('/api/v1/public/signup/plans', {
    status: 200,
    body: [{ id: 'fixture', planVersionId: 'fixture-1', code: 'FIXTURE', name: 'Sentetik Plan', monthlyPrice: 1,
      annualPrice: null, description: null, badge: null, imageUrl: null, features: [], active: true }],
  });
  await page.goto(closedOrigin + '/#fiyatlandirma');
  await expect(page.getByText('Sentetik Plan', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /hemen satın al|ödeme yap/i })).toHaveCount(0);
  await expect(page.locator('form input[name="adminEmail"]')).toHaveCount(0);
  expect(fixture.requests('POST', '/api/v1/public/signup/checkout')).toHaveLength(0);
  await expect(page.locator('a[href="/deneme"]')).toHaveCount(0);
  await expect(page.locator('header').getByRole('link', { name: 'Giriş Yap' })).toBeVisible();
  for (const section of ['.hero', '#iletisim']) {
    await expect(page.locator(section).getByRole('link', { name: '14 Gün Ücretsiz Deneyin' }))
      .toHaveAttribute('href', 'https://uygulama.vetly.com.tr/deneme');
  }
  await expect(page.locator('#fiyatlandirma').getByRole('button', { name: 'İletişime geçin' })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.mobile-sticky-cta').getByRole('link', { name: 'İletişime geçin' })).toHaveAttribute('href', '#iletisim');
  await expect(page.locator('footer').getByRole('link', { name: 'Gizlilik Politikası' })).toBeVisible();
  await expect(page.locator('footer').getByRole('link', { name: 'Instagram' }))
    .toHaveAttribute('href', 'https://www.instagram.com/vetly.tr/');
  await expect(page.locator('footer').getByRole('link', { name: 'Zora Yazılım' }))
    .toHaveAttribute('href', 'https://zorayazilim.com/');
});

test('cookie reject, accept, withdrawal and font loading stay first-party', async ({ page, context }) => {
  const observed = new Set<string>();
  page.on('request', (request) => observed.add(request.url()));
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  expect(await context.cookies()).toHaveLength(0);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  const preferences = async () => {
    const cookies = await context.cookies();
    expect(cookies.map(({ name }) => name)).toEqual(['vetly_cookie_consent']);
    return JSON.parse(decodeURIComponent(cookies[0].value));
  };
  await page.getByRole('button', { name: 'Reddet', exact: true }).click();
  expect(await preferences()).toMatchObject({ version: 2, analytics: false, marketing: false });
  await page.reload();
  await expect(page.getByRole('region', { name: 'Çerez bildirimi' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Çerez Ayarları', exact: true }).click();
  await page.getByRole('button', { name: 'Tümünü kabul et', exact: true }).click();
  expect(await preferences()).toMatchObject({ analytics: true, marketing: true });
  await page.getByRole('button', { name: 'Çerez Ayarları', exact: true }).click();
  await page.getByRole('button', { name: 'Tümünü reddet', exact: true }).click();
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  expect(await preferences()).toMatchObject({ analytics: false, marketing: false });
  expect([...observed].filter((url) => new URL(url).origin !== siteOrigin)).toEqual([apiOrigin + '/api/v1/public/signup/plans']);
  expect([...observed].some((url) => /inter-.+\.woff2$/.test(url))).toBe(true);
  expect([...observed].some((url) => /plus-jakarta-sans-.+\.woff2$/.test(url))).toBe(true);
});

test('mobile form and long legal text fit the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTrial(page);
  await page.getByText('Kullanıcı ve Hizmet Sözleşmesi', { exact: true }).click();
  const layout = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    visible: document.documentElement.clientWidth,
  }));
  expect(layout.scroll).toBeLessThanOrEqual(layout.visible);
  await expect(page.getByLabel('Ad Soyad')).toBeVisible();
  await expect(page.getByText(agreement.content, { exact: true })).toBeVisible();
});

test('public routes preserve canonical URL, sitemap, robots and content-bearing local snapshots', async ({ page, request, browser }, info) => {
  await mkdir(info.outputDir, { recursive: true });
  const staticContext = await browser.newContext({ javaScriptEnabled: false });
  await staticContext.route('**/*', (route) => route.abort('blockedbyclient'));
  const staticPage = await staticContext.newPage();
  const external = new Set<string>();
  page.on('request', (r) => { if (new URL(r.url()).origin !== closedOrigin) external.add(r.url()); });
  try {
    for (const path of ['/', '/gizlilik-politikasi', '/kullanim-sartlari', '/deneme']) {
      await page.goto(closedOrigin + path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.vetly.com.tr' + path);
      const heading = page.locator('h1');
      await expect(heading).toBeVisible();
      const html = await page.content();
      await staticPage.setContent(html);
      await expect(staticPage.locator('h1')).toHaveText(await heading.innerText());
      await expect(staticPage.locator('a[href="/deneme"]')).toHaveCount(0);
      if (path === '/deneme') await expect(staticPage.getByText(unavailable, { exact: false })).toBeVisible();
      await writeFile(info.outputPath(path === '/' ? 'index.html' : path.slice(1) + '.html'), html);
    }
  } finally {
    await staticContext.close();
  }
  expect([...external]).toEqual([apiOrigin + '/api/v1/public/signup/plans']);
  const sitemap = await (await request.get(closedOrigin + '/sitemap.xml')).text();
  expect(sitemap).toContain('https://www.vetly.com.tr/gizlilik-politikasi');
  expect(sitemap).not.toContain('<loc>https://www.vetly.com.tr/deneme</loc>');
  const robots = await (await request.get(closedOrigin + '/robots.txt')).text();
  expect(robots).toContain('https://www.vetly.com.tr/sitemap.xml');
});

test('the enabled build keeps desktop and mobile trial links, prerendered links and the sitemap entry', async ({ page, request, browser }, info) => {
  await page.goto(siteOrigin + '/');
  for (const section of ['header', 'footer']) {
    await expect(page.locator(section).getByRole('link', { name: /14 Gün Ücretsiz/ })).toHaveAttribute('href', '/deneme');
  }
  for (const section of ['.hero', '#iletisim']) {
    await expect(page.locator(section).getByRole('link', { name: '14 Gün Ücretsiz Deneyin' }))
      .toHaveAttribute('href', 'https://uygulama.vetly.com.tr/deneme');
  }
  await expect(page.locator('form input[name="adminEmail"]')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.mobile-sticky-cta').getByRole('link', { name: '14 Gün Ücretsiz Dene' })).toBeVisible();
  const html = await page.content();
  const staticContext = await browser.newContext({ javaScriptEnabled: false });
  try {
    await staticContext.route('**/*', (route) => route.abort('blockedbyclient'));
    const staticPage = await staticContext.newPage();
    await staticPage.setContent(html);
    await expect(staticPage.locator('header a[href="/deneme"]')).toHaveCount(1);
    await expect(staticPage.locator('footer a[href="/deneme"]')).toHaveCount(1);
  } finally {
    await staticContext.close();
  }
  await mkdir(info.outputDir, { recursive: true });
  await writeFile(info.outputPath('enabled-index.html'), html);
  const sitemap = await request.get(siteOrigin + '/sitemap.xml');
  expect(sitemap.ok()).toBe(true);
  expect(await sitemap.text()).toContain('<loc>https://www.vetly.com.tr/deneme</loc>');
  expect(fixture.requests('POST', '/api/v1/public/signup/checkout')).toHaveLength(0);
});
