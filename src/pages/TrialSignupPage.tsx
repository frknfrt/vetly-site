import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { PANEL_LOGIN_URL, trialSignupApi, type TrialDocuments, type TrialSignupPayload } from '../api/trialSignupApi';
import { LegalHeader } from '../components/LegalHeader';
import { LegalFooter } from '../components/LegalFooter';
import { TRIAL_SIGNUP_ENABLED } from '../config/trialSignup';
import { TrialLegalFields } from '../components/TrialLegalFields';
import { emptyTrialSelections, legalEvidence, retainCurrentSelections } from '../lib/trialSelections';
import { usePageMeta } from '../hooks/usePageMeta';
import { TURKISH_CITIES } from '../lib/turkishCities';

const unavailableMessage = 'Deneme kaydı şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.';
const rateLimited = 'Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.';

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return rateLimited;
    switch (error.errorCode) {
      case 'SIGNUP_EMAIL_ALREADY_REGISTERED':
        return 'Bu e-posta ile zaten bir hesap var. Giriş yapmayı deneyin.';
      case 'TRIAL_PHONE_ALREADY_USED':
        return 'Bu telefon numarasıyla daha önce deneme başlatılmış.';
      case 'TRIAL_CODE_INVALID':
        return 'Doğrulama kodu geçersiz. Kodu kontrol edin.';
      case 'TRIAL_CODE_EXPIRED':
        return 'Kodun süresi doldu. Yeni kod isteyin.';
      case 'TRIAL_RATE_LIMITED':
        return rateLimited;
      case 'TRIAL_SMS_UNAVAILABLE':
        return 'Şu anda doğrulama kodu gönderilemiyor. Lütfen daha sonra tekrar deneyin.';
      case 'LEGAL_ACCEPTANCE_REQUIRED':
        return 'Kayıt belgelerindeki zorunlu alanları tamamlayın.';
      case 'TRIAL_SIGNUP_REQUEST_NOT_FOUND':
        return 'Kayıt isteği bulunamadı. Formu kontrol edip yeniden gönderin.';
    }
    if (error.status === 400 || error.status === 422) {
      return 'Girilen bilgileri kontrol edip tekrar deneyin.';
    }
  }
  return 'İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin.';
}

export function TrialSignupPage() {
  usePageMeta({
    title: TRIAL_SIGNUP_ENABLED ? '14 Gün Ücretsiz Deneyin | Vetly' : 'Deneme Kaydı | Vetly',
    description: TRIAL_SIGNUP_ENABLED
      ? 'Vetly veteriner klinik yönetim yazılımını 14 gün ücretsiz deneyin. Kredi kartı gerekmez; telefonunuzu doğrulayın ve başvurunuzu incelemeye gönderin.'
      : unavailableMessage,
    path: '/deneme',
  });

  const [step, setStep] = useState<'form' | 'code' | 'pending' | 'unavailable'>('form');
  const [action, setAction] = useState<'start' | 'resend' | 'verify' | null>(null);
  const actionLock = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'unavailable'>(TRIAL_SIGNUP_ENABLED ? 'loading' : 'unavailable');
  const [documents, setDocuments] = useState<TrialDocuments | null>(null);
  const latestDocuments = useRef<TrialDocuments | null>(null);
  const [selections, setSelections] = useState(emptyTrialSelections);

  const attempt = useRef<{ payload: string; submissionId: string } | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [verificationUncertain, setVerificationUncertain] = useState(false);
  const verificationAttempt = useRef<Readonly<{ requestId: string; code: string }> | null>(null);
  const [resendIn, setResendIn] = useState(0);

  const loadDocuments = useCallback((signal?: AbortSignal) => {
    return trialSignupApi.documents(signal).then((next) => {
      if (signal?.aborted) return;
      const previous = latestDocuments.current;
      latestDocuments.current = next;
      setDocuments(next);
      setSelections((current) => retainCurrentSelections(previous, next, current));
      setAvailability('ready');
    }, () => {
      if (!signal?.aborted) setAvailability('unavailable');
    });
  }, []);

  useEffect(() => {
    if (!TRIAL_SIGNUP_ENABLED) return;
    const lifecycle = new AbortController();
    void loadDocuments(lifecycle.signal);
    return () => lifecycle.abort();
  }, [loadDocuments]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  function clearVerificationAttempt() {
    verificationAttempt.current = null;
    setVerificationUncertain(false);
  }

  function backToForm() {
    clearVerificationAttempt();
    setStep('form');
    setRequestId(null);
    setCode('');
    setResendIn(0);
    setError(null);
    setNotice(null);
  }

  async function submit(kind: NonNullable<typeof action>, perform: () => Promise<void>) {
    if (!TRIAL_SIGNUP_ENABLED || availability !== 'ready' || actionLock.current) return;
    actionLock.current = true;
    setAction(kind);
    setError(null);
    setNotice(null);
    try {
      await perform();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 409 && failure.errorCode === 'LEGAL_DOCUMENTS_CHANGED') {
        attempt.current = null;
        backToForm();
        setNotice('Kayıt belgeleri güncellendi. Değişen belgeleri inceleyip onayınızı yenileyin.');
        setAvailability('loading');
        await loadDocuments();
      } else if (failure instanceof ApiError && (
        (failure.status === 409 && failure.errorCode === 'TRIAL_SUBMISSION_CONFLICT')
        || (failure.status === 404 && failure.errorCode === 'TRIAL_SIGNUP_REQUEST_NOT_FOUND')
      )) {
        attempt.current = null;
        backToForm();
        setError('Önceki istek kullanılamıyor. Bilgilerinizi kontrol edip yeni bir kod isteyin.');
      } else if (kind === 'verify') {
        // A committed verification can be retried with the same request ID after a lost response.
        if (!(failure instanceof ApiError) || failure.status >= 500 || failure.status === 408 || failure.status === 404) {
          setVerificationUncertain(true);
          setError('Doğrulama sonucu alınamadı. Aynı kodla tekrar deneyin.');
        } else {
          const rejectedCode = failure.status === 422
            && (failure.errorCode === 'TRIAL_CODE_INVALID' || failure.errorCode === 'TRIAL_CODE_EXPIRED');
          const usedPhone = failure.status === 409 && failure.errorCode === 'TRIAL_PHONE_ALREADY_USED';
          if (!verificationUncertain || rejectedCode || usedPhone) clearVerificationAttempt();
          if (rejectedCode || usedPhone) setCode('');
          setError(messageFor(failure));
        }
      } else if (failure instanceof ApiError && (failure.status === 404 || failure.status === 503)
        && failure.errorCode !== 'TRIAL_SMS_UNAVAILABLE') {
        // A gateway can report 503 after start commits. Keep the ID through the availability check.
        backToForm();
        setAvailability('unavailable');
      } else {
        setError(messageFor(failure));
      }
    } finally {
      actionLock.current = false;
      setAction(null);
    }
  }

  function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (actionLock.current || !documents || availability !== 'ready') return;
    const legal = legalEvidence(documents, selections);
    if (!legal) {
      setError('Kayıt belgelerindeki zorunlu alanları tamamlayın.');
      return;
    }
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim();
    const profession = field('profession');
    if (profession !== 'VETERINARIAN' && profession !== 'AUTHORIZED_CLINIC_STAFF') {
      setError('Başvuru için geçerli bir meslek beyanı seçin.');
      return;
    }
    const chamberNumber = field('chamberRegistrationNo');
    const password = String(data.get('password') ?? '');
    if (password !== String(data.get('passwordRepeat') ?? '')) {
      setError('Şifreler birbiriyle aynı olmalı.');
      return;
    }
    const payload: Omit<TrialSignupPayload, 'submissionId'> = {
      fullName: field('fullName'), phone: field('phone'), email: field('email'),
      clinicName: field('clinicName'), city: field('city'), profession,
      ...(chamberNumber ? { chamberRegistrationNo: chamberNumber } : {}),
      password, legal,
    };

    void submit('start', async () => {
      // Hold retry state only in memory. An ambiguous network result reuses the same submission ID.
      const serialized = JSON.stringify(payload);
      const previous = attempt.current;
      const submissionId = previous?.payload === serialized ? previous.submissionId : crypto.randomUUID();
      attempt.current = { payload: serialized, submissionId };
      const started = await trialSignupApi.start({ ...payload, submissionId });
      setRequestId(started.requestId);
      setPhone(payload.phone);
      setResendIn(started.resendAvailableInSeconds);
      setCode('');
      setStep('code');
    });
  }

  function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requestId || actionLock.current) return;
    const submitted = verificationAttempt.current ?? Object.freeze({ requestId, code });
    if (!/^\d{6}$/.test(submitted.code)) return;
    void submit('verify', async () => {
      verificationAttempt.current = submitted;
      const result = await trialSignupApi.verify(submitted);
      clearVerificationAttempt();
      attempt.current = null;
      setRequestId(null);
      setPhone('');
      setCode('');
      setResendIn(0);
      setStep(result === 'PENDING_APPROVAL' ? 'pending' : 'unavailable');
    });
  }

  function handleResend() {
    if (!requestId || resendIn > 0 || verificationAttempt.current) return;
    void submit('resend', async () => {
      const cooldown = await trialSignupApi.resendCode({ requestId });
      setResendIn(cooldown);
      setCode('');
      setNotice('Yeni kod gönderildi.');
    });
  }

  function retryDocuments() {
    setAvailability('loading');
    void loadDocuments();
  }

  const submitting = action !== null;

  return (
    <>
      <a className="skip-link" href="#main-content">İçeriğe atla</a>
      <div id="app">
        <LegalHeader />

        <section className="legal-hero wrap" id="main-content">
          {TRIAL_SIGNUP_ENABLED ? (
            <>
              <span className="eyebrow">14 Gün Ücretsiz</span>
              <h1>Vetly'yi kendi kliniğinizde deneyin</h1>
              <p className="updated">Kredi kartı gerekmez. 14 günlük deneme, başvurunuz onaylanıp hesabınız açıldığında başlar.</p>
            </>
          ) : <h1>Deneme kaydı</h1>}
        </section>

        <section className="trial-signup wrap">
          {availability !== 'ready' && (
            <div className="trial-form" role="status">
              {availability === 'loading' ? <p>Kayıt belgeleri yükleniyor…</p> : (
                <>
                  <p>{unavailableMessage}</p>
                  {TRIAL_SIGNUP_ENABLED && (
                    <button type="button" className="trial-link-button" disabled={submitting}
                      onClick={retryDocuments}>Tekrar dene</button>
                  )}
                  <p className="trial-fineprint">Zaten hesabınız var mı? <a href={PANEL_LOGIN_URL}>Giriş yapın</a></p>
                </>
              )}
            </div>
          )}
          {/* Keep inputs during OTP and catalog recovery, then unmount the form. */}
          {TRIAL_SIGNUP_ENABLED && (step === 'form' || step === 'code') && <div hidden={step !== 'form' || availability !== 'ready'}>
            <form className="trial-form" onSubmit={handleStart}>
              <fieldset className="trial-fields" disabled={submitting || availability !== 'ready'}>
              <div className="trial-field">
                <label htmlFor="trial-profession">Meslek beyanı</label>
                <select id="trial-profession" name="profession" aria-describedby="trial-profession-description" required defaultValue="">
                  <option value="" disabled>Mesleğinizi seçin</option>
                  <option value="VETERINARIAN">Veteriner hekim</option>
                  <option value="AUTHORIZED_CLINIC_STAFF">Yetkili klinik çalışanı veya asistan</option>
                </select>
                <small id="trial-profession-description">Başvuru için klinik adına yetkili olmanız gerekir. Beyanınız incelemede doğrulanır.</small>
              </div>
              <div className="trial-row">
                <label className="trial-field">
                  <span>Ad Soyad</span>
                  <input type="text" name="fullName" autoComplete="name" required maxLength={120} />
                </label>
                <label className="trial-field">
                  <span>Cep Telefonu</span>
                  <input type="tel" name="phone" autoComplete="tel" placeholder="05XX XXX XX XX" required maxLength={30} />
                </label>
              </div>
              <div className="trial-row">
                <label className="trial-field">
                  <span>E-posta</span>
                  <input type="email" name="email" autoComplete="email" required maxLength={200} />
                </label>
                <label className="trial-field">
                  <span>Klinik Adı</span>
                  <input type="text" name="clinicName" autoComplete="organization" required maxLength={160} />
                </label>
              </div>
              <div className="trial-row">
                <label className="trial-field">
                  <span>İl</span>
                  <select name="city" required defaultValue="">
                    <option value="" disabled>İl seçin</option>
                    {TURKISH_CITIES.map((city) => (
                      <option key={city} value={city}>{city}</option>
                    ))}
                  </select>
                </label>
                <label className="trial-field">
                  <span>Veteriner Hekimler Odası Sicil No (isteğe bağlı)</span>
                  <input type="text" name="chamberRegistrationNo" maxLength={30} />
                </label>
              </div>
              <div className="trial-row">
                <label className="trial-field">
                  <span>Şifre</span>
                  <input type="password" name="password" autoComplete="new-password" required minLength={8} maxLength={100} />
                  <small>En az 8 karakter. Panele bu şifreyle giriş yapacaksınız.</small>
                </label>
                <label className="trial-field">
                  <span>Şifre (tekrar)</span>
                  <input type="password" name="passwordRepeat" autoComplete="new-password" required minLength={8} maxLength={100} />
                </label>
              </div>

              {notice && !error && <p className="trial-status success" role="status">{notice}</p>}
              {documents && <TrialLegalFields documents={documents} selections={selections} onChange={setSelections} />}
              </fieldset>

              {error && <p className="trial-status error" role="alert">{error}</p>}

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting || !documents || availability !== 'ready'}>
                {action === 'start' ? 'Gönderiliyor...' : 'Doğrulama Kodu Gönder'}
              </button>
              <p className="trial-fineprint">
                Telefonunuza SMS ile 6 haneli bir kod göndereceğiz. Zaten hesabınız var mı?{' '}
                <a href={PANEL_LOGIN_URL}>Giriş yapın</a>
              </p>
            </form>
          </div>}
          {step === 'code' && availability === 'ready' && (
            <form className="trial-form trial-form-narrow" onSubmit={handleVerify}>
              <h2>Telefonunuzu doğrulayın</h2>
              <p className="trial-lede">
                <strong>{phone}</strong> numarasına gönderdiğimiz 6 haneli kodu girin. Kod 5 dakika geçerlidir.
              </p>
              <label className="trial-field">
                <span>Doğrulama Kodu</span>
                <input
                  type="text"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  className="trial-code-input"
                  readOnly={action === 'verify' || verificationUncertain}
                  value={code}
                  onChange={(event) => {
                    if (!verificationAttempt.current) setCode(event.target.value.replace(/[^0-9]/g, ''));
                  }}
                />
              </label>

              {error && <p className="trial-status error" role="alert">{error}</p>}
              {notice && !error && <p className="trial-status success" role="status">{notice}</p>}

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting || code.length !== 6}>
                {action === 'verify' ? 'Kod doğrulanıyor...' : 'Doğrula ve Başvuruyu Gönder'}
              </button>

              <div className="trial-code-actions">
                <button type="button" className="trial-link-button" onClick={handleResend} disabled={resendIn > 0 || submitting || verificationUncertain}>
                  {action === 'resend' ? 'Kod gönderiliyor...' : resendIn > 0 ? `Kodu tekrar gönder (${resendIn} sn)` : 'Kodu tekrar gönder'}
                </button>
                <button type="button" className="trial-link-button" onClick={backToForm} disabled={submitting || verificationUncertain}>
                  Bilgileri düzelt
                </button>
              </div>
            </form>
          )}
          {(step === 'pending' || step === 'unavailable') && (
            <div className="trial-form" role="status">
              {step === 'pending' ? (
                <>
                  <h2>Başvurunuz incelemede</h2>
                  <p>Hesabınız onaydan sonra açılır ve 14 günlük denemeniz o gün başlar.</p>
                </>
              ) : (
                <>
                  <h2>Bu doğrulama isteği artık kullanılamıyor</h2>
                  <p>Mevcut hesabınız varsa <a href={PANEL_LOGIN_URL}>giriş yapın</a>. Başvurunuzla ilgili sorular için bize yazın.</p>
                </>
              )}
              <p><a href="mailto:info@vetly.com.tr">info@vetly.com.tr</a></p>
            </div>
          )}
        </section>

        <LegalFooter />
      </div>
    </>
  );
}
