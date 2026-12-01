import { apiClient } from './client';

const trialActions = {
  USER_SERVICE_AGREEMENT: 'CONTRACT_ACCEPTANCE',
  FREE_TRIAL_TERMS: 'CONTRACT_ACCEPTANCE',
  KVKK_PRIVACY_NOTICE: 'NOTICE_PRESENTATION',
  DATA_PROCESSING_AGREEMENT: 'CONTRACT_ACCEPTANCE',
} as const;

type RequiredDocument = keyof typeof trialActions;
type DocumentType = RequiredDocument | 'COMMERCIAL_COMMUNICATION_CONSENT';
export type MarketingChannel = 'EMAIL' | 'SMS' | 'VOICE_CALL';

export interface LegalDocument {
  id: string;
  type: DocumentType;
  language: string;
  version: string;
  content: string;
  contentSha256: string;
}

export interface TrialRequirement {
  document: LegalDocument;
  action: 'CONTRACT_ACCEPTANCE' | 'NOTICE_PRESENTATION';
  representativeRequired: boolean;
}

export interface TrialDocuments {
  required: TrialRequirement[];
  optionalMarketing: LegalDocument | null;
}

export interface TrialSignupLegalEvidence {
  acceptedContracts: string[];
  presentedNotice: string;
  authorizedRepresentative: boolean;
  marketingDocument?: string;
  marketingChannels: MarketingChannel[];
}

export interface TrialSignupPayload {
  fullName: string;
  phone: string;
  email: string;
  clinicName: string;
  city: string;
  chamberRegistrationNo: string;
  password: string;
  submissionId: string;
  legal: TrialSignupLegalEvidence;
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const trialPath = '/api/v1/public/signup/trial';
const startTimeoutMs = 15_000;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPublishedDocument(value: unknown): value is LegalDocument {
  return isObject(value) && value.status === 'PUBLISHED'
    && typeof value.id === 'string' && uuid.test(value.id)
    && typeof value.type === 'string'
    && (Object.hasOwn(trialActions, value.type) || value.type === 'COMMERCIAL_COMMUNICATION_CONSENT')
    && value.language === 'tr' && typeof value.version === 'string' && value.version.trim().length > 0
    && typeof value.content === 'string' && value.content.trim().length > 0
    && typeof value.contentSha256 === 'string' && /^[0-9a-f]{64}$/.test(value.contentSha256);
}

function isRequirement(value: unknown): value is TrialRequirement {
  if (!isObject(value) || !isPublishedDocument(value.document)) return false;
  const type = value.document.type;
  return type !== 'COMMERCIAL_COMMUNICATION_CONSENT'
    && value.action === trialActions[type]
    && value.representativeRequired === (type === 'DATA_PROCESSING_AGREEMENT');
}

function parseTrialDocuments(value: unknown): TrialDocuments {
  if (!isObject(value) || !Array.isArray(value.required) || !value.required.every(isRequirement)) {
    throw new TypeError('Invalid trial legal document response');
  }
  const { required, optionalMarketing } = value;
  const types = new Set(required.map(({ document }) => document.type));
  const ids = new Set(required.map(({ document }) => document.id));
  if (types.size !== required.length || ids.size !== required.length
    || !types.has('USER_SERVICE_AGREEMENT') || !types.has('FREE_TRIAL_TERMS') || !types.has('KVKK_PRIVACY_NOTICE')
    || required.length > 4 || (optionalMarketing !== null && (!isPublishedDocument(optionalMarketing)
      || optionalMarketing.type !== 'COMMERCIAL_COMMUNICATION_CONSENT' || ids.has(optionalMarketing.id)))) {
    throw new TypeError('Incomplete trial legal document response');
  }
  return { required, optionalMarketing };
}

function parseCooldown(value: unknown): number {
  if (!isObject(value) || typeof value.resendAvailableInSeconds !== 'number'
    || !Number.isSafeInteger(value.resendAvailableInSeconds) || value.resendAvailableInSeconds < 0) {
    throw new TypeError('Invalid trial resend period');
  }
  return value.resendAvailableInSeconds;
}

export const PANEL_LOGIN_URL = 'https://uygulama.vetly.com.tr/login';

function parseLogin(value: unknown): string {
  if (!isObject(value) || typeof value.loginUrl !== 'string') {
    throw new TypeError('Invalid trial login response');
  }
  const url = new URL(value.loginUrl);
  const acceptedOrigin = url.origin === new URL(PANEL_LOGIN_URL).origin
    || (import.meta.env.DEV && url.origin === 'http://localhost:5173');
  if (!acceptedOrigin || url.pathname !== '/login' || url.username || url.password || url.hash
    || (url.search !== '' && url.search !== '?deneme=1')) {
    throw new TypeError('Unexpected trial login location');
  }
  return url.href;
}

export const trialSignupApi = {
  documents: async (signal?: AbortSignal) =>
    parseTrialDocuments(await apiClient.get<unknown>('/api/v1/public/legal/trial', { cache: 'no-store', signal })),
  start: async (payload: TrialSignupPayload) => {
    const result = await apiClient.post<unknown>(trialPath + '/start', payload, AbortSignal.timeout(startTimeoutMs));
    if (!isObject(result) || typeof result.requestId !== 'string' || !uuid.test(result.requestId)) {
      throw new TypeError('Invalid trial request response');
    }
    return { requestId: result.requestId, resendAvailableInSeconds: parseCooldown(result) };
  },
  verify: async (payload: { requestId: string; code: string }) =>
    parseLogin(await apiClient.post<unknown>(trialPath + '/verify', payload)),
  resendCode: async (payload: { requestId: string }) =>
    parseCooldown(await apiClient.post<unknown>(trialPath + '/resend', payload)),
};
