import { apiClient } from './client';
import type { PaidLegalSelection } from '../lib/paidLegalDocuments';
import { parsePurchaseOffer } from '../lib/purchaseOffer';

export type BillingPeriod = 'MONTHLY' | 'ANNUAL';

export interface SignupPlan {
  id: string;
  code: string;
  /** Satılan yayımlanmış sürüm; ödemeye bununla geçilir. */
  planVersionId: string;
  name: string;
  monthlyPrice: number;
  annualPrice: number | null;
  description: string | null;
  badge: string | null;
  imageUrl: string | null;
  features: string[];
  active: boolean;
  /** Paketteki modüller (ör. AI_ASSISTANT). */
  enabledFeatures?: string[];
  /** Aylık yapay zekâ hakkı; null = sınırsız. */
  monthlyAiQuota?: number | null;
  /** En fazla şube sayısı; null = sınırsız. */
  maxBranches?: number | null;
}

export interface CheckoutSession {
  checkoutFormUrl: string;
}

/** Ödemeyi yapan kişinin ek bilgileri. Ad-soyad, e-posta ve telefon kayıt formundan alınır; kimlik numarası saklanmaz. */
export interface SignupBuyer {
  identityNumber: string;
  address: string;
  city: string;
  zipCode?: string;
}

export type BillingPartyType = 'INDIVIDUAL' | 'SOLE_PROPRIETOR' | 'LIMITED' | 'JOINT_STOCK';

/**
 * VET-10: faturanın kesileceği taraf. Ödemeyi yapan kişiden (buyer) ayrıdır; ödeyenin kimlik numarası buraya
 * kopyalanmaz. Vergi kimliği ve vergi dairesi şimdilik isteğe bağlıdır (muhasebe kararı bekleniyor).
 */
export interface SignupBilling {
  partyType: BillingPartyType;
  legalName: string;
  taxId?: string;
  taxOffice?: string;
  addressLine: string;
  district?: string;
  city: string;
  postalCode?: string;
  invoiceEmail: string;
}

export interface SignupOfferPayload {
  clinicName: string;
  adminFullName: string;
  adminEmail: string;
  phone?: string;
  planCode: string;
  billingPeriod: BillingPeriod;
  planVersionId?: string;
  couponCode?: string;
  buyer: SignupBuyer;
  checkoutSessionId: string;
  /** Zorunlu; eksik ya da geçersizse sunucu ödemeyi başlatmaz (BILLING_PROFILE_REQUIRED / BILLING_PROFILE_INVALID). */
  billing: SignupBilling;
}

export interface SignupCheckoutPayload extends SignupOfferPayload {
  legal: PaidLegalSelection & { offerReference: string; offerSha256: string };
}

export const signupApi = {
  getPlans: () => apiClient.get<SignupPlan[]>('/api/v1/public/signup/plans'),
  previewOffer: async (payload: SignupOfferPayload) =>
    parsePurchaseOffer(await apiClient.post<unknown>('/api/v1/public/signup/offer', payload)),
  initiateCheckout: (payload: SignupCheckoutPayload) =>
    apiClient.post<CheckoutSession>('/api/v1/public/signup/checkout', payload),
};
