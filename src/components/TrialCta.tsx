import { TRIAL_SIGNUP_URL } from '../config/trialSignup';

/**
 * Online ödeme kapalıyken ödeme formunun yerini alır. Aynı "iletisim" kimliğini taşır: fiyat kartları ve
 * menüdeki bağlantılar ziyaretçiyi çalışmayan ödeme yerine buraya getirir.
 */
export function TrialCta() {
  return (
    <section className="section cta-band reveal" id="iletisim">
      <div className="wrap">
        <div>
          <h2>Vetly’yi kliniğinizde deneyin</h2>
          <p className="cta-sub">Randevudan muayeneye, kliniğinizin günlük işlerini tek panelde yönetmeyi keşfedin.</p>
          <p><a href={TRIAL_SIGNUP_URL} className="btn btn-primary">14 Gün Ücretsiz Deneyin</a></p>
          <p className="cta-fineprint">
            Paket ve üyelik hakkında bilgi almak için{' '}
            <a href="mailto:info@vetly.com.tr?subject=Vetly%20%C3%BCyelik">info@vetly.com.tr</a> adresine yazın ya da{' '}
            <a href="tel:+905531656132">+90 553 165 61 32</a> numarasını arayın.
          </p>
        </div>
      </div>
    </section>
  );
}
