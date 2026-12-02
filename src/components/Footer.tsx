import { Link } from 'react-router-dom';
import { TRIAL_SIGNUP_ENABLED } from '../config/trialSignup';
import { openCookieSettings } from '../lib/cookieConsent';
import logoMark from '../assets/logo-mark.png';
import { SIGNUP_CHECKOUT_ENABLED } from '../config/paymentFlows';

export function Footer() {
  return (
    <footer>
      <div className="wrap footer-grid">
        <div className="footer-brand">
          <div className="brand">
            <div className="brand-mark" style={{ height: '26px' }}>
              <img src={logoMark} alt="Vetly" />
            </div>
            <span className="brand-name" style={{ fontSize: '17px' }}>Vetly</span>
          </div>
          <p>Veteriner klinikleri için tek ekranda randevu, hasta, laboratuvar ve stok yönetimi.</p>
        </div>
        <div className="footer-links">
          <div className="footer-col">
            <h4>Ürün</h4>
            <a href="#ozellikler">Özellikler</a>
            <a href="#ai-merkezi">AI Merkezi</a>
            <a href="#nasil-calisir">Nasıl Çalışır</a>
            <a href="#fiyatlandirma">Fiyatlandırma</a>
            <a href="#sss">SSS</a>
          </div>
          <div className="footer-col">
            <h4>İletişim</h4>
            <a href="mailto:info@vetly.com.tr">info@vetly.com.tr</a>
            <a href="https://www.instagram.com/vetly.tr/">Instagram <span aria-hidden="true">↗</span></a>
            {/* REVIZE (2026-11-01, canli QA bulgusu): bu link #iletisim'e, yani
                ContactCta'daki ODEME/KAYIT formuna gidiyor -- gercek bir "bize
                soru sorun" formu DEGIL. Eskiden "Iletisim Formu" diye etiketliydi,
                bu da soru sormak isteyen bir ziyaretciyi yaniltiyordu. Etiket,
                linkin gercekte gotürdugu yeri yansitacak sekilde duzeltildi. */}
            {TRIAL_SIGNUP_ENABLED && <Link to="/deneme">14 Gün Ücretsiz Deneme</Link>}
            {SIGNUP_CHECKOUT_ENABLED && <a href="#iletisim">Kayıt / Üyelik Formu</a>}
          </div>
          <div className="footer-col">
            <h4>Yasal</h4>
            <Link to="/gizlilik-politikasi">Gizlilik Politikası</Link>
            <Link to="/kullanim-sartlari">Kullanım Şartları</Link>
            <button type="button" className="footer-link-btn" onClick={openCookieSettings}>Çerez Ayarları</button>
          </div>
        </div>
      </div>
      <div className="wrap footer-bottom">
        <span>© 2026 Vetly. Tüm hakları saklıdır.</span>
        <span>Geliştiren <a className="footer-credit" href="https://zorayazilim.com/"><strong>Zora Yazılım</strong> <span aria-hidden="true">↗</span></a></span>
      </div>
    </footer>
  );
}
