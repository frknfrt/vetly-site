import { apiClient } from './client';
import { parsePaidLegalDocuments } from '../lib/paidLegalDocuments';

export const LEGAL_DOCUMENTS_CHANGED = 'LEGAL_DOCUMENTS_CHANGED';

export const paidLegalApi = {
  /** Yapılandırma ya da yayın eksikse sunucu 503 döner; beklenmeyen yanıt da hata sayılır (ödeme kapalı kalır). */
  documents: async (signal?: AbortSignal) =>
    parsePaidLegalDocuments(await apiClient.get<unknown>('/api/v1/public/legal/paid-checkout', { cache: 'no-store', signal })),
};
