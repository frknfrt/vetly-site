/**
 * Ücretli satın alma için zorunlu belgeler. Belge listesi, metni ve sürümü sunucudan gelir; burada yalnız yanıtın
 * biçimi doğrulanır. Beklenmeyen ya da eksik bir yanıt belge yokmuş gibi ele alınır: ödeme başlatılmaz.
 */
export type PaidDocumentType =
  | 'USER_SERVICE_AGREEMENT' | 'KVKK_PRIVACY_NOTICE' | 'PRIVACY_POLICY' | 'COOKIE_POLICY' | 'DATA_PROCESSING_AGREEMENT'
  | 'AI_TERMS' | 'FREE_TRIAL_TERMS' | 'PRE_CONTRACTUAL_INFORMATION' | 'SUBSCRIPTION_SALES_AGREEMENT'
  | 'CANCELLATION_REFUND_POLICY' | 'DIGITAL_SERVICE_DELIVERY_TERMS';

export interface PaidLegalDocument {
  id: string;
  type: PaidDocumentType;
  language: string;
  version: string;
  content: string;
  contentSha256: string;
}

export interface PaidLegalRequirement {
  document: PaidLegalDocument;
  action: 'CONTRACT_ACCEPTANCE' | 'NOTICE_PRESENTATION';
  renderedContent?: string | null;
}

export interface PaidLegalDocuments {
  required: PaidLegalRequirement[];
}

/** Ödeme isteğine eklenen onay: gösterilen ve onaylanan belge sürümlerinin kimlikleri. */
export interface PaidLegalSelection {
  documents: string[];
}

export const paidDocumentTitles: Record<PaidDocumentType, string> = {
  USER_SERVICE_AGREEMENT: 'Kullanıcı ve Hizmet Sözleşmesi',
  KVKK_PRIVACY_NOTICE: 'KVKK Aydınlatma Metni',
  PRIVACY_POLICY: 'Gizlilik Politikası',
  COOKIE_POLICY: 'Çerez Politikası',
  DATA_PROCESSING_AGREEMENT: 'Veri İşleme Sözleşmesi',
  AI_TERMS: 'Yapay Zekâ Kullanım Koşulları',
  FREE_TRIAL_TERMS: 'Ücretsiz Deneme Koşulları',
  PRE_CONTRACTUAL_INFORMATION: 'Ön Bilgilendirme Formu',
  SUBSCRIPTION_SALES_AGREEMENT: 'Mesafeli Satış Sözleşmesi',
  CANCELLATION_REFUND_POLICY: 'İptal ve İade Koşulları',
  DIGITAL_SERVICE_DELIVERY_TERMS: 'Dijital Hizmet Teslim Koşulları',
};

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const maxDocuments = 12;

export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPublishedDocument(value: unknown): value is PaidLegalDocument {
  return isObject(value) && value.status === 'PUBLISHED'
    && typeof value.id === 'string' && uuid.test(value.id)
    && typeof value.type === 'string' && Object.hasOwn(paidDocumentTitles, value.type)
    && value.language === 'tr' && typeof value.version === 'string' && value.version.trim().length > 0
    && typeof value.content === 'string' && value.content.trim().length > 0
    && typeof value.contentSha256 === 'string' && /^[0-9a-f]{64}$/.test(value.contentSha256);
}

function isRequirement(value: unknown): value is PaidLegalRequirement {
  return isObject(value) && isPublishedDocument(value.document)
    && (value.renderedContent == null || (typeof value.renderedContent === 'string' && value.renderedContent.trim().length > 0))
    && (value.action === 'CONTRACT_ACCEPTANCE' || value.action === 'NOTICE_PRESENTATION');
}

export function parsePaidLegalDocuments(value: unknown): PaidLegalDocuments {
  if (!isObject(value) || !Array.isArray(value.required) || value.required.length === 0
    || value.required.length > maxDocuments || !value.required.every(isRequirement)) {
    throw new TypeError('Invalid paid checkout legal document response');
  }
  const required = value.required as PaidLegalRequirement[];
  if (new Set(required.map(({ document }) => document.id)).size !== required.length) {
    throw new TypeError('Duplicate paid checkout legal document');
  }
  return { required };
}

/** Tüm zorunlu belgeler onaylandıysa seçimi, aksi halde null döner (ödeme başlatılamaz). */
export function toPaidLegalSelection(documents: PaidLegalDocuments | null, accepted: readonly string[]): PaidLegalSelection | null {
  if (!documents) return null;
  const ids = documents.required.map(({ document }) => document.id);
  return ids.every((id) => accepted.includes(id)) ? { documents: ids } : null;
}
