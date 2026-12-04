import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

export const siteOrigin = 'http://127.0.0.1:4173';
export const closedOrigin = 'http://127.0.0.1:4175';
export const paidOrigin = 'http://127.0.0.1:4176';
export const panelOrigin = 'https://uygulama.vetly.com.tr';
export const apiOrigin = 'http://127.0.0.1:4174';
export const trialPath = '/api/v1/public/signup/trial';
export const legalPath = '/api/v1/public/legal/trial';
export const requestId = '6d9e76a3-0d48-4428-ae62-c854fb8d4267';

function doc(type: string, index: number, version = 'fixture-1') {
  const content = `Sentetik belge ${index}. <img src="https://example.test/synthetic.png">`;
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    type, language: 'tr', version, content,
    contentSha256: createHash('sha256').update(content).digest('hex'),
    status: 'PUBLISHED', effectiveAt: '2026-01-01T00:00:00Z', publishedAt: '2026-01-01T00:00:00Z', retiredAt: null,
  };
}

export const agreement = doc('USER_SERVICE_AGREEMENT', 1);
export const terms = doc('FREE_TRIAL_TERMS', 2);
export const notice = doc('KVKK_PRIVACY_NOTICE', 3);
export const dpa = doc('DATA_PROCESSING_AGREEMENT', 4);
export const marketing = doc('COMMERCIAL_COMMUNICATION_CONSENT', 5);
export const newAgreement = doc('USER_SERVICE_AGREEMENT', 6, 'fixture-2');
// Ucretli satin alma belgeleri sentetiktir; hukuki metin degildir.
export const salesAgreement = doc('SUBSCRIPTION_SALES_AGREEMENT', 7);
export const refundPolicy = doc('CANCELLATION_REFUND_POLICY', 8);
export const newSalesAgreement = doc('SUBSCRIPTION_SALES_AGREEMENT', 9, 'fixture-2');

export function catalog(withDpa = false, contract = agreement, marketingDocument: ReturnType<typeof doc> | null = marketing) {
  return {
    signupMode: 'ADMIN_APPROVAL',
    required: [
      { document: contract, action: 'CONTRACT_ACCEPTANCE', representativeRequired: false },
      { document: terms, action: 'CONTRACT_ACCEPTANCE', representativeRequired: false },
      { document: notice, action: 'NOTICE_PRESENTATION', representativeRequired: false },
      ...(withDpa ? [{ document: dpa, action: 'CONTRACT_ACCEPTANCE', representativeRequired: true }] : []),
    ],
    optionalMarketing: marketingDocument,
  };
}

interface RecordedRequest {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown>;
}
type Reply = { status: number; body: unknown; delay?: number; drop?: boolean; truncate?: boolean };

export function createTrialFixture() {
  const traffic: RecordedRequest[] = [];
  const replies = new Map<string, Reply[]>();
  const processedStartIds = new Set<string>();
  const postProcessingReplies: Reply[] = [];
  let current = catalog();

  function send(response: ServerResponse, reply: Reply) {
    if (reply.drop) {
      response.destroy();
      return;
    }
    if (reply.truncate) {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': 50, Connection: 'close' });
      response.end('{');
      return;
    }
    const plainText = typeof reply.body === 'string';
    response.writeHead(reply.status, { 'Content-Type': plainText ? 'text/plain' : 'application/json', 'Cache-Control': 'no-store' });
    response.end(plainText ? reply.body : JSON.stringify(reply.body));
  }

  const server = createServer(async (request, response) => {
    const method = request.method ?? '';
    const path = request.url ?? '';
    const origin = request.headers.origin;
    if (origin === siteOrigin || origin === closedOrigin || origin === paidOrigin) response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    const data = [];
    for await (const chunk of request) data.push(chunk);
    const raw = Buffer.concat(data).toString('utf8');
    const body = raw ? JSON.parse(raw) : {};
    traffic.push({ method, path, headers: request.headers, body });
    if (method === 'OPTIONS') {
      response.writeHead(204).end();
      return;
    }

    const override = replies.get(path)?.shift();
    if (override) {
      if (override.delay) setTimeout(() => send(response, override), override.delay);
      else send(response, override);
    } else if (path === legalPath && method === 'GET') {
      send(response, { status: 200, body: current });
    } else if (path === trialPath + '/start' && method === 'POST') {
      if (typeof body.submissionId !== 'string' || !body.legal || body.consentAccepted !== undefined
        || (body.profession !== 'VETERINARIAN' && body.profession !== 'AUTHORIZED_CLINIC_STAFF')) {
        send(response, { status: 400, body: { errorCode: 'VALIDATION_ERROR' } });
        return;
      }
      const replay = processedStartIds.has(body.submissionId);
      processedStartIds.add(body.submissionId);
      const result = (!replay && postProcessingReplies.shift())
        || { status: 200, body: { requestId, resendAvailableInSeconds: 1 } };
      if (result.delay) setTimeout(() => send(response, result), result.delay);
      else send(response, result);
    } else if (path === trialPath + '/resend' && method === 'POST') {
      send(response, { status: 200, body: { resendAvailableInSeconds: 1 } });
    } else if (path === trialPath + '/verify' && method === 'POST') {
      send(response, { status: 200, body: { status: 'PENDING_APPROVAL' } });
    } else {
      send(response, { status: 404, body: { errorCode: 'NOT_FOUND' } });
    }
  });

  return {
    start: () => new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(4174, '127.0.0.1', resolve);
    }),
    stop: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
    reset() {
      traffic.length = 0;
      replies.clear();
      processedStartIds.clear();
      postProcessingReplies.length = 0;
      current = catalog();
    },
    useCatalog(documents: ReturnType<typeof catalog>) { current = documents; },
    reply(path: string, ...values: Reply[]) { replies.set(path, values); },
    replyAfterStart(reply: Reply) { postProcessingReplies.push(reply); },
    otpOperations() { return processedStartIds.size; },
    requests(method: string, path: string) { return traffic.filter((r) => r.method === method && r.path === path); },
  };
}
