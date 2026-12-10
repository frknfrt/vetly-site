import type { BillingPeriod } from '../api/signupApi';
import { isObject, parsePaidLegalDocuments, uuid, type PaidLegalDocuments } from './paidLegalDocuments';

export interface PurchaseOffer {
  reference: string;
  sha256: string;
  expiresAt: string;
  planCode: string;
  planVersionId: string;
  planName: string;
  billingPeriod: BillingPeriod;
  totalAmount: number;
  currency: string;
  terms: {
    staffUsers: number | null;
    branches: number | null;
    monthlyAiQuota: number | null;
    monthlyMessageQuota: number | null;
    monthlyAiCreditAllowance: number | null;
    features: string[];
  };
  documents: PaidLegalDocuments;
}

export function parsePurchaseOffer(value: unknown): PurchaseOffer {
  if (!isObject(value) || typeof value.reference !== 'string' || !uuid.test(value.reference)
    || typeof value.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(value.sha256)
    || typeof value.expiresAt !== 'string' || !Number.isFinite(Date.parse(value.expiresAt))
    || typeof value.planCode !== 'string' || !value.planCode.trim()
    || typeof value.planVersionId !== 'string' || !uuid.test(value.planVersionId)
    || typeof value.planName !== 'string' || !value.planName.trim()
    || (value.billingPeriod !== 'MONTHLY' && value.billingPeriod !== 'ANNUAL')
    || typeof value.totalAmount !== 'number' || !Number.isFinite(value.totalAmount) || value.totalAmount < 0
    || typeof value.currency !== 'string' || !/^[A-Z]{3}$/.test(value.currency)
    || !isObject(value.terms) || !Array.isArray(value.terms.features)
    || !value.terms.features.every((feature) => typeof feature === 'string')
    || !['staffUsers', 'branches', 'monthlyAiQuota', 'monthlyMessageQuota', 'monthlyAiCreditAllowance']
      .every((key) => {
        const limit = (value.terms as Record<string, unknown>)[key];
        return limit === null || (typeof limit === 'number' && Number.isSafeInteger(limit) && limit >= 0);
      })) {
    throw new TypeError('Invalid purchase offer response');
  }
  return { ...(value as unknown as PurchaseOffer), documents: parsePaidLegalDocuments(value.documents) };
}
