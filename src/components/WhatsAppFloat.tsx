import { Link } from 'react-router-dom';
import { TRIAL_SIGNUP_ENABLED } from '../config/trialSignup';

const WA_HREF = 'https://wa.me/905531656132?text=Merhaba%2C%20Vetly%20hakk%C4%B1nda%20bilgi%20almak%20istiyorum';

function WhatsAppIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8 20a9 9 0 1 0-4-4l-1 5 5-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8.4 7.3c-.8 0-1.4.8-1.4 1.8 0 3.2 4.7 7.7 7.9 7.7 1 0 1.8-.7 1.8-1.5v-.5l-2.9-1.4-1 1c-1.6-.6-2.8-1.8-3.4-3.4l1-1-1.4-2.7h-.6Z" fill="currentColor" />
    </svg>
  );
}

export function WhatsAppFloat() {
  return (
    <>
      <a className="wa-float" href={WA_HREF} target="_blank" rel="noopener" aria-label="WhatsApp'tan yazın">
        <WhatsAppIcon />
        <span>WhatsApp</span>
      </a>

      <div className="mobile-sticky-cta">
        <a className="mobile-cta-wa" href={WA_HREF} target="_blank" rel="noopener" aria-label="WhatsApp'tan yazın">
          <WhatsAppIcon />
        </a>
        {TRIAL_SIGNUP_ENABLED
          ? <Link to="/deneme" className="btn btn-primary" style={{ flex: 1 }}>14 Gün Ücretsiz Dene</Link>
          : <a href="#iletisim" className="btn btn-primary" style={{ flex: 1 }}>İletişime geçin</a>}
      </div>
    </>
  );
}
