import type { LegalDocument, MarketingChannel, TrialDocuments, TrialSignupLegalEvidence } from '../api/trialSignupApi';

export interface TrialSelections {
  accepted: string[];
  representative: boolean;
  marketing: MarketingChannel[];
}

export const emptyTrialSelections: TrialSelections = { accepted: [], representative: false, marketing: [] };

function sameVersion(a: LegalDocument | null | undefined, b: LegalDocument | null | undefined) {
  return !!a && !!b && a.id === b.id && a.version === b.version && a.contentSha256 === b.contentSha256;
}

export function retainCurrentSelections(previous: TrialDocuments | null, next: TrialDocuments, selections: TrialSelections): TrialSelections {
  const current = next.required.filter((requirement) =>
    previous?.required.some((old) => old.action === requirement.action
      && old.representativeRequired === requirement.representativeRequired && sameVersion(old.document, requirement.document)));
  return {
    accepted: selections.accepted.filter((id) => current.some(({ document }) => document.id === id)),
    representative: selections.representative && current.some(({ representativeRequired }) => representativeRequired),
    marketing: sameVersion(previous?.optionalMarketing, next.optionalMarketing) ? selections.marketing : [],
  };
}

export function legalEvidence(documents: TrialDocuments, selection: TrialSelections): TrialSignupLegalEvidence | null {
  if (documents.required.some(({ document, representativeRequired }) =>
    !selection.accepted.includes(document.id) || (representativeRequired && !selection.representative))) return null;

  const notice = documents.required.find(({ action }) => action === 'NOTICE_PRESENTATION');
  if (!notice) return null;
  const marketingChannels = documents.optionalMarketing ? [...selection.marketing].sort() : [];
  return {
    acceptedContracts: documents.required.filter(({ action }) => action === 'CONTRACT_ACCEPTANCE').map(({ document }) => document.id),
    presentedNotice: notice.document.id,
    authorizedRepresentative: documents.required.some(({ representativeRequired }) => representativeRequired) && selection.representative,
    ...(marketingChannels.length && documents.optionalMarketing ? { marketingDocument: documents.optionalMarketing.id } : {}),
    marketingChannels,
  };
}
