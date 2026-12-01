# VET-8 and VET-13C storefront integration

## Gap analysis before implementation

Storefront base `72dc4e8442363038566ae91a3d3d6d06f80b76c1` on `master`. The backend contract is pinned to MyVet PR #33, merged at `3459a54e0597e3d06f1b378cbf6aab57b358a7a0` from reviewed head `6997f9a65843c59f0b5d01896a531a86cd7fb275`.

| Existing behavior | Integration gap |
|---|---|
| `src/pages/TrialSignupPage.tsx` renders the 14-day, card-free form and calls start, resend and verify through `src/api/trialSignupApi.ts`. | The client sends a single `consentAccepted` boolean. It needs versioned legal discovery, explicit evidence, idempotent start retries and OTP restart handling. |
| `PrivacyPage.tsx` and `TermsPage.tsx` are independent public pages. | Preserve both routes and their content. Trial legal text must come from the effective published catalog. |
| `src/lib/cookieConsent.ts` stores versioned preferences. `CookieBanner.tsx` exposes reject, accept and settings. | `index.html` loads Google Fonts before consent. No analytics or advertising runtime was found in the source audit. Verify network and storage behavior in a browser. |
| `src/hooks/usePageMeta.ts`, `public/sitemap.xml`, `public/robots.txt` and `deploy/htaccess.example` use the canonical www origin. | `npm run build` emits a single SPA entry. The documented hosting prerender process is external to this repo. Keep the existing deployment and backup requirements and test content-bearing snapshots locally. |
| `src/api/client.ts` adds a JSON header to every request. Production URL is `https://uygulama.vetly.com.tr`. | Use a simple anonymous legal GET and explicit credentials omission. The merged MyVet public API CORS configuration requires `VETLY_SITE_ORIGIN=https://www.vetly.com.tr`. |
| `src/config/paymentFlows.ts` leaves checkout disabled by default in production. | Pin both paid checkout and public trial off in the release candidate. Local synthetic trials need an explicit test build flag. |
| The form requires the veterinary chamber number. | The merged backend has `@NotBlank @Size(max = 30)` in `StartTrialSignupRequest.java`. The `TrialSignupRequest` entity and V103 declare `chamber_registration_no` nonnull. Keep the input required until the coordinated backend change is deployed. |

Jira dependencies for hosting, SMS and approved legal evidence. [VET-8](https://firattfurkann.atlassian.net/browse/VET-8) · [VET-9](https://firattfurkann.atlassian.net/browse/VET-9) · [VET-13](https://firattfurkann.atlassian.net/browse/VET-13)

## VET-20 compatibility

The VET-20 storefront admits applicants only if legal discovery declares `signupMode: ADMIN_APPROVAL`. The applicant declares an eligible profession and may omit the chamber registration number. OTP verification queues the application. The platform administrator verifies the clinic and authority before opening the account and starting the 14-day trial. If a required legal version changes during approval, the applicant submits and verifies a fresh application. Earlier evidence is retained by MyVet. Both release flags stay closed until the coordinated rollout is approved.

## API contract and recovery

| Request | Storefront behavior |
|---|---|
| `GET /api/v1/public/legal/trial` | Anonymous and uncached. Show published Turkish text and versions. Require both contracts and the KVKK notice acknowledgement. Show the DPA and a representative attestation only when required by the catalog. |
| `POST /api/v1/public/signup/trial/start` | Send the backend's version references and evidence object. Marketing is opt-in per channel. Reuse the submission ID for an unchanged retry after an ambiguous result. |
| `POST /api/v1/public/signup/trial/resend`, `/verify` | Respect the resend cooldown and backend decisions. A successful verify confirms that review is pending. The applicant stays on the storefront without an account or an authenticated session. |
| `409 LEGAL_DOCUMENTS_CHANGED` | Fetch the current catalog, keep registration fields, and clear choices for documents whose ID, version, or hash changed. Restart OTP only after the user reviews and resubmits. |

| Combination | Expected outcome | Evidence |
|---|---|---|
| Compatible storefront and MyVet VET-13C | Required evidence can be submitted. Marketing can be declined. | Merged backend contract and isolated browser/API fixture. |
| New storefront and older backend | Missing discovery makes signup unavailable. | Local HTTP 404 regression. |
| Old storefront and VET-13C | The legacy boolean lacks the required submission ID and evidence. Keep the ingress gate closed throughout mixed-version operation. | Merged DTO validation and fixture rejection of the legacy payload. |
| Closed gate, empty/unapproved catalog or temporary network failure | Signup is unavailable. Discovery can be retried without sending OTP. | Local 503, invalid catalog and connection failure regressions. |

## Coordinated rollout and rollback checklist

1. Keep `VITE_TRIAL_SIGNUP_ENABLED=false` and `VITE_SIGNUP_CHECKOUT_ENABLED=false` in the release build. Keep the effective signup ingress gate closed through upgrade and rollback. Existing clinic login, subscription access and readiness remain available.
2. Before installing ingress changes, have the authorized production operator inventory all routes to the application. Include vhosts, aliases, rewrites, upstream URI changes, internal redirects, CDN/proxy paths and IPv4/IPv6 listeners. Keep the inventory in the protected operator environment.
3. After the approved Nginx reload, wait for old workers to drain and check the private final-hop listener, loopback application listeners, local TLS and authorized external probes. Every signup alias must reach the closed gate. Verify clinic login, subscription access and readiness before changing the backend. Use the approved backend rollout and rollback procedure. [MyVet ingress runbook](https://github.com/frknfrt/MyVet/blob/3459a54e0597e3d06f1b378cbf6aab57b358a7a0/docs/deployment-automation.md#vet-13c-deneme-kaydı-dağıtım-kapısı)
4. Use the hosting operator's verified document root, upload method and prerender command. Follow [the hosting runbook](../DEPLOY.md) for the existing tree and hidden-file backup, staging restore, hash comparison, initial 302 verification and transition to 301. Preserve content-bearing HTML, canonical metadata and hashed assets. Browser snapshots from the test suite are evidence only. The hosting operator must reproduce the actual prerender in staging.
5. Set the backend public origin to `VETLY_SITE_ORIGIN=https://www.vetly.com.tr` in the approved change window. Verify successful anonymous legal GET and start/resend/verify preflights for that exact origin only in restricted staging with the compatible backend and effective test catalog. Verify 403 for a disallowed staging origin. On closed public ingress, verify the final-hop 503 response for the gated routes and aliases, including preflights. The browser omits credentials. Local browser evidence uses a separate loopback API origin and cannot establish the live CORS or ingress topology.
6. Before a separately approved launch, complete VET-9 SMS and proxy acceptance, VET-13 legal approval and publication, and VET-14 clinical OCR acceptance. Verify the applicable documents and authorized customer flow in staging. Keep paid checkout, marketing and AI credit enforcement disabled. Optional chamber registration requires the VET-20 backend and V123 migration.
7. On release failure, retain the ingress closure and restore the verified storefront tree and rules from the hosting backup. Follow the backend operator runbook for any backend or database rollback and verify the closed gate before and after it. Recheck routing, canonical URLs, assets, gated 503 responses, existing user access and disabled checkout. Verify successful CORS in restricted staging. Signup reopens only after all prerequisites pass and an operator explicitly approves reopening.

## Local verification

Run `npm ci`, `npm run build`, `npm run lint`, `npx playwright install chromium` and `npm test`. Playwright builds both a default-closed release candidate and a loopback-only test candidate with trial enabled. The tests cover the consent and OTP flows, cookie storage and withdrawal, same-site font assets, browser CORS requests and static snapshots. They intercept panel login locally and use synthetic records. No provider or production access is needed. The PR workflow runs the same application checks and has no deployment step.

The Apache fixture verifies redirects, query preservation, static HTML, and hash restoration of the original tree. The existing Spring CORS evidence and hosting checks are documented in [the VET-8 hosting runbook](../DEPLOY.md#5-vet-8-test-kanıtı).
