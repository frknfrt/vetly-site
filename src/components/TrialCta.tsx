import { Link } from 'react-router-dom';
import { TRIAL_SIGNUP_ENABLED } from '../config/trialSignup';

/**
 * Online ödeme kapalıyken ödeme formunun yerini alır. Aynı "iletisim" kimliğini taşır: fiyat kartları ve
 * menüdeki bağlantılar ziyaretçiyi çalışmayan ödeme yerine buraya getirir.
 */
export function TrialCta() {
  return (
    <section className="section cta-band reveal" id="iletisim">
      <div className="wrap">
        <div>
          {TRIAL_SIGNUP_ENABLED ? (
            <>
              <span className="eyebrow">Hemen Başlayın</span>
              <h2>Vetly'yi 14 gün ücretsiz deneyin</h2>
              <p className="cta-sub">Kredi kartı gerekmez. Telefonunuzu doğrulayıp başvurunuzu gönderin. Deneme, hesabınız onayla açıldığında başlar.</p>
              <p><Link to="/deneme" className="btn btn-primary">14 Gün Ücretsiz Dene</Link></p>
            </>
          ) : <h2>Vetly hakkında bilgi alın</h2>}
          <p className="cta-fineprint">
            Online ödeme şu an kullanıma açık değil. Paket ve üyelik için{' '}
            <a href="mailto:info@vetly.com.tr?subject=Vetly%20%C3%BCyelik">info@vetly.com.tr</a> adresine yazın ya da{' '}
            <a href="tel:+905531656132">+90 553 165 61 32</a> numarasını arayın.
          </p>
        </div>
      </div>
    </section>
  );
}
