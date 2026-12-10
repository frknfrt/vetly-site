import { paidDocumentTitles, type PaidLegalDocuments } from '../lib/paidLegalDocuments';

interface Props {
  documents: PaidLegalDocuments;
  accepted: string[];
  onChange: (accepted: string[]) => void;
}

/** Ücretli satın almada zorunlu belgeler: metin ve sürüm sunucudan gelir; onay sunucuda da doğrulanır. */
export function PaidLegalFields({ documents, accepted, onChange }: Props) {
  return (
    <fieldset className="trial-legal-fields" data-testid="paid-legal-fields">
      <legend>Satın alma belgeleri</legend>
      {documents.required.map(({ document, action, renderedContent }) => {
        const title = paidDocumentTitles[document.type];
        return (
          <div className="trial-legal-item" key={document.id}>
            <details className="trial-legal-document">
              <summary>{title}</summary>
              <p className="trial-document-version">Sürüm {document.version} · Türkçe ({document.language})</p>
              <div className="trial-document-text" lang={document.language}>{renderedContent ?? document.content}</div>
            </details>
            <label className="trial-consent">
              <input type="checkbox" required checked={accepted.includes(document.id)}
                onChange={({ target }) => onChange(target.checked
                  ? [...accepted, document.id] : accepted.filter((id) => id !== document.id))} />
              <span>{action === 'NOTICE_PRESENTATION'
                ? `${title} bana sunuldu.`
                : `${title} belgesini okudum ve kabul ediyorum.`}</span>
            </label>
          </div>
        );
      })}
    </fieldset>
  );
}
