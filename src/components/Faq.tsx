import { Link } from 'react-router-dom';
import { TRIAL_SIGNUP_ENABLED } from '../config/trialSignup';

export function Faq() {
  return (
      <section className="section" id="sss">
        <div className="wrap">
          <div className="section-head reveal">
            <span className="eyebrow">Sıkça Sorulan Sorular</span>
            <h2>Aklınıza takılanlar</h2>
          </div>
          <div className="faq-list">
            <details className="faq-item reveal">
              <summary className="faq-question">Aylık ve yıllık ödeme nasıl çalışır?<span className="plus">+</span></summary>
              <div className="faq-answer">Fiyatlandırma bölümünden ödeme döneminizi seçebilirsiniz. Aylık ödeme 1 aylık, yıllık ödeme 12 aylık üyeliği kapsar. Yıllık toplam tutar iyzico üzerinden tek seferde alınır. Yıllık ödeme, yıllık fiyatı belirtilen paketlerde sunulur.</div>
            </details>
            <details className="faq-item reveal">
              <summary className="faq-question">Verilerim ne kadar güvende?<span className="plus">+</span></summary>
              <div className="faq-answer">Verileriniz şifrelenerek saklanır ve iletilir; sunucularımız Türkiye'de barındırılır. Yetkisiz erişime karşı makul teknik önlemler alıyoruz.</div>
            </details>
            <details className="faq-item reveal">
              <summary className="faq-question">Mevcut sistemimden (Excel, kağıt veya başka bir yazılım) geçiş nasıl oluyor?<span className="plus">+</span></summary>
              <div className="faq-answer">Kurulum aşamasında ekibimiz kliniğinizi sisteme tanımlamanıza, hizmet ve ilaç kataloğunuzu aktarmanıza yardımcı olur. Çoğu klinik aynı gün içinde kullanmaya başlıyor.</div>
            </details>
            <details className="faq-item reveal">
              <summary className="faq-question">Kaç şube ve kullanıcı dahil?<span className="plus">+</span></summary>
              <div className="faq-answer">Bu, seçtiğiniz pakete göre değişir: Başlangıç paketi tek şube, Profesyonel paketi ise 3 şubeye kadar destekler. Daha büyük klinik zincirleri için bizimle <a href="mailto:info@vetly.com.tr?subject=Vetly%20klinik%20zinciri%20teklif%20talebi">iletişime</a> geçebilirsiniz.</div>
            </details>
            <details className="faq-item reveal">
              <summary className="faq-question">Vetly'yi kullanmak için özel bir kurulum gerekiyor mu?<span className="plus">+</span></summary>
              <div className="faq-answer">Hayır, Vetly tarayıcı üzerinden çalışır; internet bağlantısı olan bir cihazdan doğrudan erişebilirsiniz.</div>
            </details>
            <details className="faq-item reveal">
              <summary className="faq-question">Bir sorum olursa nasıl destek alabilirim?<span className="plus">+</span></summary>
              <div className="faq-answer"><a href="mailto:info@vetly.com.tr">info@vetly.com.tr</a> adresinden bize ulaşabilir veya sağ alttaki WhatsApp butonunu kullanabilirsiniz.</div>
            </details>
            {TRIAL_SIGNUP_ENABLED && <details className="faq-item reveal">
              <summary className="faq-question">Ücretsiz deneme nasıl işliyor?<span className="plus">+</span></summary>
              <div className="faq-answer"><Link to="/deneme">Deneme formunu</Link> doldurup telefonunuzu doğrulayın. 14 günlük denemeniz, başvurunuz incelenip hesabınız açıldığında başlar; kredi kartı gerekmez ve tüm modüller açıktır. Süre bitince panel kapanır, girdiğiniz veriler silinmez; üyelik için bizimle iletişime geçmeniz yeterli.</div>
            </details>}
          </div>
        </div>
      </section>
  );
}