import type { LegalDocument, MarketingChannel, TrialDocuments } from '../api/trialSignupApi';
import type { TrialSelections } from '../lib/trialSelections';

const titles: Record<LegalDocument['type'], string> = {
  USER_SERVICE_AGREEMENT: 'Kullanıcı ve Hizmet Sözleşmesi',
  FREE_TRIAL_TERMS: 'Ücretsiz Deneme Koşulları',
  KVKK_PRIVACY_NOTICE: 'KVKK Aydınlatma Metni',
  DATA_PROCESSING_AGREEMENT: 'Veri İşleme Sözleşmesi',
  COMMERCIAL_COMMUNICATION_CONSENT: 'Ticari Elektronik İleti İzni',
};

const channels: Record<MarketingChannel, string> = {
  EMAIL: 'E-posta',
  SMS: 'SMS',
  VOICE_CALL: 'Telefon araması',
};

function DocumentText({ document }: { document: LegalDocument }) {
  return (
    <details className="trial-legal-document">
      <summary>{titles[document.type]}</summary>
      <p className="trial-document-version">Sürüm {document.version} · Türkçe ({document.language})</p>
      <div className="trial-document-text" lang={document.language}>{document.content}</div>
    </details>
  );
}

interface Props {
  documents: TrialDocuments;
  selections: TrialSelections;
  onChange: (value: TrialSelections) => void;
}

export function TrialLegalFields({ documents, selections, onChange }: Props) {
  return (
    <>
      <fieldset className="trial-legal-fields">
        <legend>Kayıt belgeleri</legend>
        {documents.required.map(({ document, action, representativeRequired }) => (
          <div className="trial-legal-item" key={document.id}>
            <DocumentText document={document} />
            <label className="trial-consent">
              <input type="checkbox" required checked={selections.accepted.includes(document.id)}
                onChange={({ target }) => onChange({
                  ...selections,
                  accepted: target.checked ? [...selections.accepted, document.id] : selections.accepted.filter((id) => id !== document.id),
                })} />
              <span>{action === 'NOTICE_PRESENTATION'
                ? 'KVKK Aydınlatma Metni bana sunuldu.'
                : titles[document.type] + ' belgesini okudum ve kabul ediyorum.'}</span>
            </label>
            {representativeRequired && (
              <label className="trial-consent">
                <input type="checkbox" required checked={selections.representative}
                  onChange={({ target }) => onChange({ ...selections, representative: target.checked })} />
                <span>Kliniğim adına bu sözleşmeyi kabul etmeye yetkiliyim.</span>
              </label>
            )}
          </div>
        ))}
      </fieldset>
      {documents.optionalMarketing && (
        <fieldset className="trial-legal-fields">
          <legend>İletişim tercihleri (isteğe bağlı)</legend>
          <DocumentText document={documents.optionalMarketing} />
          {(Object.entries(channels) as [MarketingChannel, string][]).map(([channel, label]) => (
            <label className="trial-consent" key={channel}>
              <input type="checkbox" checked={selections.marketing.includes(channel)}
                onChange={({ target }) => onChange({
                  ...selections,
                  marketing: target.checked ? [...selections.marketing, channel] : selections.marketing.filter((item) => item !== channel),
                })} />
              <span>{label} ile ticari ileti almayı kabul ediyorum.</span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}
