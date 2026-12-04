import { apiClient } from './client';
import type { PaidLegalSelection } from '../lib/paidLegalDocuments';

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

export interface SignupCheckoutPayload {
  clinicName: string;
  adminFullName: string;
  adminEmail: string;
  phone?: string;
  planCode: string;
  billingPeriod: BillingPeriod;
  planVersionId?: string;
  couponCode?: string;
  buyer: SignupBuyer;
  /** Onaylanan zorunlu belge sürümleri; eksik ya da eskiyse sunucu ödemeyi başlatmaz. */
  legal: PaidLegalSelection;
}

export const signupApi = {
  getPlans: () => apiClient.get<SignupPlan[]>('/api/v1/public/signup/plans'),
  initiateCheckout: (payload: SignupCheckoutPayload) =>
    apiClient.post<CheckoutSession>('/api/v1/public/signup/checkout', payload),
};
