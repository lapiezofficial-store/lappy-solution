import crypto from 'crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { prisma } from '@/lib/prisma';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';

export interface UpiIntentParams {
  merchantUpiId: string;
  merchantName: string;
  amount: number;
  refNote: string;
}

export type UpiAppId = 'gpay' | 'phonepe' | 'paytm';

export interface UpiAppLink {
  id: UpiAppId;
  name: string;
  uri: string;
}

export interface ParsedUPIAlert {
  bank: string;
  amount: number;
  utr: string;
  sender: string;
  remark?: string;
  accountEnding?: string;
  date: string;
  receivedAt: number;
  rawSnippet: string;
  isValid: boolean;
}

export type MatchTier =
  | 'TIER_0_CLAIMED_CONFIRMED'
  | 'TIER_1_REMARK'
  | 'TIER_2_MICRO_OFFSET'
  | 'TIER_3_UNIQUE_BASE';

export interface UpiPaymentSession {
  id: string;
  orderId: string;
  refNote: string;
  baseAmount: number;
  expectedAmount: number;
  status: 'PENDING' | 'CLAIMED' | 'VERIFIED' | 'EXPIRED';
  claimedUtr?: string;
  verifiedUtr?: string;
  verifiedBank?: string;
  verifiedSender?: string;
  verifiedAmount?: number;
  matchedTier?: MatchTier;
  createdAt: number;
  expiresAt: number;
  verifiedAt?: number;
}

export interface VerifiedAlertLog {
  id: string;
  bank: string;
  amount: number;
  utr: string;
  sender: string;
  remark?: string;
  matchedOrderId?: string;
  matchedTier?: string;
  receivedAt: number;
}

export interface UpiAutomationConfig {
  enabled: boolean;
  enableMicroOffset: boolean;
  allowUnauthenticatedEmails: boolean;
  gmailAddress: string;
  encryptedAppPassword?: string;
  lastSyncAt?: string;
  lastSyncStatus?: string;
  lastSyncCount?: number;
}

interface UpiStoreState {
  sessions: Record<string, UpiPaymentSession>;
  usedUtrs: Record<string, { orderId: string; amount: number; verifiedAt: number }>;
  processedUids: string[];
  recentAlerts: VerifiedAlertLog[];
}

const CONFIG_SLUG = '_system_upilerify_config';
const STATE_SLUG = '_system_upilerify_state';

const TRUSTED_BANK_DOMAINS: Record<string, string> = {
  'kotak.com': 'Kotak 811',
  'hdfcbank.net': 'HDFC Bank',
  'hdfcbank.com': 'HDFC Bank',
  'icicibank.com': 'ICICI Bank',
  'sbi.co.in': 'SBI',
  'axisbank.com': 'Axis Bank',
  'paytm.com': 'Paytm Payments Bank',
  'phonepe.com': 'PhonePe',
  'google.com': 'Google Pay',
  'cred.club': 'CRED UPI',
  'indusind.com': 'IndusInd Bank',
  'idfcfirstbank.com': 'IDFC FIRST Bank',
  'pnb.co.in': 'PNB',
  'bankofbaroda.com': 'Bank of Baroda',
  'bankofbaroda.co.in': 'Bank of Baroda',
  'canarabank.com': 'Canara Bank',
  'unionbankofindia.bank': 'Union Bank of India',
  'unionbankofindia.co.in': 'Union Bank of India',
  'federalbank.co.in': 'Federal Bank',
};

let lastImapSyncTimestamp = 0;

function getEncryptionKey(): Buffer {
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.JWT_SECRET ||
    'fallback-dev-only-secret-lapiez-2026';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload?: string): string {
  if (!payload) return '';
  try {
    const [ivHex, tagHex, dataHex] = payload.split(':');
    if (!ivHex || !tagHex || !dataHex) return '';
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return '';
  }
}

export function buildUpiQueryString(params: UpiIntentParams): string {
  const numericAmount = Number(params.amount);
  const safeAmount = Number.isFinite(numericAmount) && numericAmount > 0 ? numericAmount : 1;
  return [
    `pa=${encodeURIComponent(params.merchantUpiId.trim())}`,
    `pn=${encodeURIComponent(params.merchantName.trim())}`,
    `am=${safeAmount.toFixed(2)}`,
    'cu=INR',
    `tn=${encodeURIComponent(params.refNote.trim())}`,
  ].join('&');
}

export function buildUpiAppLinks(params: UpiIntentParams): {
  apps: UpiAppLink[];
  fallbackUri: string;
} {
  const q = buildUpiQueryString(params);
  return {
    apps: [
      { id: 'gpay', name: 'GPay', uri: `tez://upi/pay?${q}` },
      { id: 'phonepe', name: 'PhonePe', uri: `phonepe://pay?${q}` },
      { id: 'paytm', name: 'Paytm', uri: `paytmmp://pay?${q}` },
    ],
    fallbackUri: `upi://pay?${q}`,
  };
}

export function parseUPIEmail(
  subject = '',
  body = '',
  timestamp: number = Date.now(),
  bankHint?: string
): ParsedUPIAlert {
  const cleanBody = body
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8377;/g, '₹')
    .replace(/&#8360;/g, 'Rs')
    .replace(/\s+/g, ' ')
    .trim();

  const fullText = `${subject}\n${cleanBody}`;

  let detectedBank = bankHint || 'Generic UPI';
  let amount = 0;
  let utr = '';
  let sender = '';
  let remark = '';
  let accountEnding = '';

  if (/kotak|@kotak/i.test(fullText)) detectedBank = 'Kotak 811';
  else if (/hdfc/i.test(fullText)) detectedBank = 'HDFC Bank';
  else if (/icici/i.test(fullText)) detectedBank = 'ICICI Bank';
  else if (/sbi|state\s*bank/i.test(fullText)) detectedBank = 'SBI';
  else if (/axis/i.test(fullText)) detectedBank = 'Axis Bank';
  else if (/paytm|@paytm/i.test(fullText)) detectedBank = 'Paytm Payments Bank';
  else if (/phonepe|@ybl|@axl|@ibl/i.test(fullText)) detectedBank = 'PhonePe';
  else if (/google\s*pay|gpay|@okaxis|@oksbi|@okhdfcbank|@okicici/i.test(fullText)) detectedBank = 'Google Pay';
  else if (/union\s*bank|@uboi/i.test(fullText)) detectedBank = 'Union Bank of India';
  else if (/bank\s*of\s*baroda|bob/i.test(fullText)) detectedBank = 'Bank of Baroda';
  else if (/pnb|punjab\s*national/i.test(fullText)) detectedBank = 'PNB';
  else if (/canara|@cnrb/i.test(fullText)) detectedBank = 'Canara Bank';

  const amountPatterns = [
    /Amount\s*:\s*(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:UPI Credit Alert|credited by|credited with|received|credited)\s*:\s*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:A\/c\s+[x\d*]+\s+credited\s+(?:for|by|with)?)\s*(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /credited\s+with\s*(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)\s*(?:received|credited|has been credited)/i,
    /(?:credited\s+for|payment\s+of)\s*(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i,
  ];
  for (const regex of amountPatterns) {
    const match = fullText.match(regex);
    if (match?.[1]) {
      const parsed = parseFloat(match[1].replace(/,/g, ''));
      if (!isNaN(parsed) && parsed > 0) {
        amount = parsed;
        break;
      }
    }
  }

  const utrPatterns = [
    /(?:UPI Reference Number\s*(?:\(RRN\))?|RRN|UPI Ref(?:erence)?\s*(?:No|Number)?|UTR(?:\s*Number)?|Ref\s*no\.?|Reference\s*ID)\s*[:=]\s*(\d{12})/i,
    /(?:Txn\s*ID|Transaction\s*ID|UPI\s*Trans\s*ID|IMPS\s*Ref(?:\s*No)?)\s*[:=]?\s*(\d{12})/i,
    /(?:UPI\/|Ref:?\s*|RRN:?\s*)(\d{12})/i,
    /\b(\d{12})\b/,
  ];
  for (const regex of utrPatterns) {
    const match = fullText.match(regex);
    if (match?.[1]) {
      utr = match[1];
      break;
    }
  }

  const senderPatterns = [
    /Sender\s*:\s*([A-Za-z0-9\s.@_-]+?)(?=\s*(?:UPI Reference|RRN|View balance|Date|Amount|Ref|$|\.|\n))/i,
    /(?:received from|paid by|From)\s*:\s*([A-Za-z0-9\s.@_-]+?)(?=\s*(?:UTR|Ref|Note|Date|\.|\n|$))/i,
  ];
  for (const regex of senderPatterns) {
    const match = fullText.match(regex);
    if (match?.[1]) {
      const candidate = match[1].trim();
      if (candidate.length > 2 && !/^(the|a|an|your|account)$/i.test(candidate)) {
        sender = candidate;
        break;
      }
    }
  }

  const remarkPatterns = [
    /\b(LPZ-[\w\d]+)\b/i,
    /\b(ORD-[\w\d]+)\b/i,
    /(?:Remark[s]?|Note|Transaction Note|Message|Ref Note)\s*[:=]\s*([A-Za-z0-9_-]+)/i,
  ];
  for (const regex of remarkPatterns) {
    const match = fullText.match(regex);
    if (match?.[1]) {
      remark = match[1].trim();
      break;
    }
  }

  const accMatch = fullText.match(/(?:A\/c|Account|a\/c no)\s*(?:\(?(?:X+|\*+)?(\d{4})\)?)/i);
  if (accMatch?.[1]) accountEnding = accMatch[1];

  return {
    bank: detectedBank,
    amount,
    utr,
    sender: sender || 'UPI Customer',
    remark: remark || undefined,
    accountEnding: accountEnding || undefined,
    date: new Date(timestamp).toLocaleString('en-IN'),
    receivedAt: timestamp,
    rawSnippet: cleanBody.slice(0, 220),
    isValid: amount > 0 && utr.length === 12,
  };
}

function validateEmailSource(
  fromRaw: any,
  headers: any,
  allowUnauthenticated: boolean
): { valid: boolean; detectedBank?: string; reason?: string } {
  let address = '';
  if (typeof fromRaw === 'string') {
    const m = fromRaw.match(/<([^>]+)>/) || fromRaw.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    address = (m ? m[1] : fromRaw).toLowerCase().trim();
  } else if (fromRaw?.value?.[0]?.address) {
    address = String(fromRaw.value[0].address).toLowerCase().trim();
  } else if (fromRaw?.text) {
    const m = fromRaw.text.match(/<([^>]+)>/) || fromRaw.text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
    address = (m ? m[1] : fromRaw.text).toLowerCase().trim();
  }

  const domain = address.split('@')[1] || '';
  let bankName: string | undefined;
  for (const [trusted, label] of Object.entries(TRUSTED_BANK_DOMAINS)) {
    if (domain === trusted || domain.endsWith(`.${trusted}`)) {
      bankName = label;
      break;
    }
  }

  if (!bankName && !allowUnauthenticated) {
    return { valid: false, reason: `Untrusted domain: ${domain || 'unknown'}` };
  }

  if (!allowUnauthenticated && headers) {
    const authRes = String(
      typeof headers.get === 'function'
        ? headers.get('authentication-results') || ''
        : headers['authentication-results'] || ''
    ).toLowerCase();
    const spfRes = String(
      typeof headers.get === 'function'
        ? headers.get('received-spf') || ''
        : headers['received-spf'] || ''
    ).toLowerCase();
    const ok = /dkim=pass\b/.test(authRes) || /spf=pass\b/.test(authRes) || /dmarc=pass\b/.test(authRes) || spfRes.startsWith('pass');
    if (!ok) {
      return { valid: false, reason: 'Failed SPF/DKIM authentication header check' };
    }
  }

  return { valid: true, detectedBank: bankName };
}

export async function getUpiAutomationConfig(): Promise<UpiAutomationConfig> {
  const defaults: UpiAutomationConfig = {
    enabled: Boolean(process.env.GMAIL_ADDRESS && process.env.GMAIL_APP_PASSWORD),
    enableMicroOffset: true,
    allowUnauthenticatedEmails: false,
    gmailAddress: process.env.GMAIL_ADDRESS || '',
    encryptedAppPassword: process.env.GMAIL_APP_PASSWORD
      ? encryptSecret(process.env.GMAIL_APP_PASSWORD)
      : undefined,
  };
  try {
    const row = await prisma.customPage.findUnique({ where: { slug: CONFIG_SLUG } });
    if (row?.content) {
      const parsed = JSON.parse(row.content);
      return { ...defaults, ...parsed };
    }
  } catch {
    // ignore
  }
  return defaults;
}

export async function saveUpiAutomationConfig(
  patch: Partial<UpiAutomationConfig> & { plainAppPassword?: string }
): Promise<UpiAutomationConfig> {
  const current = await getUpiAutomationConfig();
  const next: UpiAutomationConfig = {
    ...current,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(patch.enableMicroOffset !== undefined ? { enableMicroOffset: Boolean(patch.enableMicroOffset) } : {}),
    ...(patch.allowUnauthenticatedEmails !== undefined
      ? { allowUnauthenticatedEmails: Boolean(patch.allowUnauthenticatedEmails) }
      : {}),
    ...(patch.gmailAddress !== undefined ? { gmailAddress: patch.gmailAddress.trim() } : {}),
    ...(patch.lastSyncAt !== undefined ? { lastSyncAt: patch.lastSyncAt } : {}),
    ...(patch.lastSyncStatus !== undefined ? { lastSyncStatus: patch.lastSyncStatus } : {}),
    ...(patch.lastSyncCount !== undefined ? { lastSyncCount: patch.lastSyncCount } : {}),
    ...(patch.plainAppPassword && patch.plainAppPassword.trim()
      ? { encryptedAppPassword: encryptSecret(patch.plainAppPassword.replace(/\s+/g, '').trim()) }
      : {}),
  };

  await prisma.customPage.upsert({
    where: { slug: CONFIG_SLUG },
    update: {
      title: 'System UPILerify Configuration',
      content: JSON.stringify(next),
      status: 'draft',
    },
    create: {
      slug: CONFIG_SLUG,
      title: 'System UPILerify Configuration',
      content: JSON.stringify(next),
      status: 'draft',
    },
  });

  return next;
}

async function getUpiStoreState(): Promise<UpiStoreState> {
  try {
    const row = await prisma.customPage.findUnique({ where: { slug: STATE_SLUG } });
    if (row?.content) {
      const parsed = JSON.parse(row.content);
      return {
        sessions: parsed.sessions || {},
        usedUtrs: parsed.usedUtrs || {},
        processedUids: Array.isArray(parsed.processedUids) ? parsed.processedUids : [],
        recentAlerts: Array.isArray(parsed.recentAlerts) ? parsed.recentAlerts : [],
      };
    }
  } catch {
    // ignore
  }
  return { sessions: {}, usedUtrs: {}, processedUids: [], recentAlerts: [] };
}

async function saveUpiStoreState(state: UpiStoreState): Promise<void> {
  const now = Date.now();
  // Prune sessions older than 24 hours so JSON remains compact
  const prunedSessions: Record<string, UpiPaymentSession> = {};
  for (const [id, sess] of Object.entries(state.sessions)) {
    if (now - sess.createdAt < 24 * 60 * 60 * 1000) {
      prunedSessions[id] = sess;
    }
  }

  const trimmed: UpiStoreState = {
    sessions: prunedSessions,
    usedUtrs: state.usedUtrs,
    processedUids: state.processedUids.slice(-300),
    recentAlerts: state.recentAlerts.slice(0, 60),
  };

  await prisma.customPage.upsert({
    where: { slug: STATE_SLUG },
    update: {
      title: 'System UPILerify Sessions & UTR State',
      content: JSON.stringify(trimmed),
      status: 'draft',
    },
    create: {
      slug: STATE_SLUG,
      title: 'System UPILerify Sessions & UTR State',
      content: JSON.stringify(trimmed),
      status: 'draft',
    },
  });
}

export async function createOrRefreshUpiSession(params: {
  orderId: string;
  baseAmount: number;
  merchantUpiId: string;
  merchantName: string;
}): Promise<{
  session: UpiPaymentSession;
  upiUri: string;
  apps: UpiAppLink[];
  automationActive: boolean;
  microOffsetEnabled: boolean;
}> {
  const config = await getUpiAutomationConfig();
  const state = await getUpiStoreState();
  const now = Date.now();
  const baseAmount = Math.max(1, Number(params.baseAmount) || 1);
  const appPass = decryptSecret(config.encryptedAppPassword);
  const automationActive = Boolean(config.enabled && config.gmailAddress && appPass);

  // Check if unexpired active session exists for same orderId & baseAmount
  const existing = Object.values(state.sessions).find(
    (s) =>
      s.orderId === params.orderId &&
      s.status !== 'EXPIRED' &&
      s.expiresAt > now &&
      Math.abs(s.baseAmount - baseAmount) < 0.009
  );
  if (existing) {
    const links = buildUpiAppLinks({
      merchantUpiId: params.merchantUpiId,
      merchantName: params.merchantName,
      amount: existing.expectedAmount,
      refNote: existing.refNote,
    });
    return {
      session: existing,
      upiUri: links.fallbackUri,
      apps: links.apps,
      automationActive,
      microOffsetEnabled: config.enableMicroOffset,
    };
  }

  let expectedAmount = baseAmount;
  if (automationActive && config.enableMicroOffset) {
    const reserved = new Set<string>();
    for (const s of Object.values(state.sessions)) {
      if (
        (s.status === 'PENDING' || s.status === 'CLAIMED') &&
        s.expiresAt > now &&
        Math.abs(s.baseAmount - baseAmount) < 0.009
      ) {
        reserved.add(s.expectedAmount.toFixed(2));
      }
    }
    for (let i = 1; i <= 99; i++) {
      const candidate = Number((baseAmount + i / 100).toFixed(2));
      if (!reserved.has(candidate.toFixed(2))) {
        expectedAmount = candidate;
        break;
      }
    }
  }

  const session: UpiPaymentSession = {
    id: `upi_${now}_${Math.random().toString(36).slice(2, 7)}`,
    orderId: params.orderId,
    refNote: params.orderId,
    baseAmount,
    expectedAmount,
    status: 'PENDING',
    createdAt: now,
    expiresAt: now + 5 * 60 * 1000,
  };

  state.sessions[session.id] = session;
  await saveUpiStoreState(state);

  const links = buildUpiAppLinks({
    merchantUpiId: params.merchantUpiId,
    merchantName: params.merchantName,
    amount: session.expectedAmount,
    refNote: session.refNote,
  });

  return {
    session,
    upiUri: links.fallbackUri,
    apps: links.apps,
    automationActive,
    microOffsetEnabled: config.enableMicroOffset,
  };
}

export async function getUpiSessionById(sessionId: string): Promise<UpiPaymentSession | null> {
  const state = await getUpiStoreState();
  const sess = state.sessions[sessionId];
  if (!sess) return null;
  if (sess.status === 'PENDING' && Date.now() > sess.expiresAt) {
    sess.status = 'EXPIRED';
    await saveUpiStoreState(state);
  }
  return sess;
}

export async function claimSessionUtr(params: {
  sessionId?: string;
  orderId?: string;
  utr: string;
}): Promise<{
  ok: boolean;
  verified?: boolean;
  error?: string;
  statusCode?: number;
  session?: UpiPaymentSession;
}> {
  const cleanUtr = params.utr.trim();
  if (!/^[A-Za-z0-9-]{6,40}$/.test(cleanUtr)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please enter a valid 6-40 character UPI UTR or Bank Reference number (e.g. 428172918273).',
    };
  }

  const state = await getUpiStoreState();
  if (state.usedUtrs[cleanUtr]) {
    const used = state.usedUtrs[cleanUtr];
    if (used.orderId !== params.orderId) {
      return {
        ok: false,
        statusCode: 409,
        error: `This UTR (${cleanUtr}) has already been used for Order #${used.orderId}. Please enter a new valid UTR.`,
      };
    }
  }

  // Also ensure UTR wasn't already saved on another DB order
  const existingOrder = await prisma.order.findFirst({
    where: {
      utrNumber: cleanUtr,
      ...(params.orderId ? { NOT: { orderId: params.orderId } } : {}),
    },
    select: { orderId: true },
  });
  if (existingOrder) {
    return {
      ok: false,
      statusCode: 409,
      error: `Duplicate UTR blocked: UTR ${cleanUtr} is already recorded on Order #${existingOrder.orderId}.`,
    };
  }

  let sess: UpiPaymentSession | undefined = params.sessionId
    ? state.sessions[params.sessionId]
    : undefined;
  if (!sess && params.orderId) {
    sess = Object.values(state.sessions).find((s) => s.orderId === params.orderId);
  }

  if (sess) {
    sess.claimedUtr = cleanUtr;
    if (sess.status === 'PENDING') {
      sess.status = 'CLAIMED';
    }
    await saveUpiStoreState(state);
  }

  // Trigger a short bounded IMAP check only if IMAP automation is actually enabled
  const cfg = await getUpiAutomationConfig();
  if (cfg.enabled && cfg.gmailAddress && cfg.encryptedAppPassword) {
    await Promise.race([
      syncMailboxAndMatch(true).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1200)),
    ]);
  }

  if (sess) {
    const refreshed = await getUpiSessionById(sess.id);
    if (refreshed?.status === 'VERIFIED') {
      return { ok: true, verified: true, session: refreshed };
    }
    return { ok: true, verified: false, session: refreshed || sess };
  }

  return { ok: true, verified: false };
}

export async function testImapConnection(
  email: string,
  appPassword: string
): Promise<{ success: boolean; message: string; mailboxCount?: number; error?: string }> {
  const cleanEmail = (email || '').trim();
  const cleanPass = (appPassword || '').replace(/\s+/g, '').trim();
  if (!cleanEmail || !cleanPass) {
    return { success: false, message: 'Both Gmail address and 16-character App Password are required.' };
  }

  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    connectionTimeout: 4500,
    greetingTimeout: 4000,
    socketTimeout: 5500,
    auth: { user: cleanEmail, pass: cleanPass },
    logger: false,
  });

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    const count =
      client.mailbox && typeof client.mailbox === 'object' && 'exists' in client.mailbox
        ? Number((client.mailbox as any).exists)
        : 0;
    lock.release();
    await client.logout();
    return {
      success: true,
      message: `Connected to ${cleanEmail}! Mailbox active (${count} messages).`,
      mailboxCount: count,
    };
  } catch (err: any) {
    const msg = String(err?.message || 'Connection failed');
    return {
      success: false,
      message: 'Gmail IMAP connection failed.',
      error:
        msg.includes('AUTHENTICATIONFAILED') || msg.includes('Invalid credentials')
          ? 'Invalid Gmail or App Password. Enable 2-Step Verification and generate a Google App Password.'
          : msg,
    };
  }
}

/**
 * Connects to Gmail IMAP, parses recent bank UPI credit alerts, and auto-matches:
 * 1) Active checkout UpiPaymentSessions (marking them VERIFIED)
 * 2) Pending DB Orders (`paymentStatus: 'Verification Pending'`) upgrading them to 'Paid'
 */
export async function syncMailboxAndMatch(force = false): Promise<{
  success: boolean;
  skipped?: boolean;
  newAlerts: number;
  matchedSessions: number;
  upgradedOrders: number;
  error?: string;
}> {
  const now = Date.now();
  if (!force && now - lastImapSyncTimestamp < 5000) {
    return { success: true, skipped: true, newAlerts: 0, matchedSessions: 0, upgradedOrders: 0 };
  }
  lastImapSyncTimestamp = now;

  const config = await getUpiAutomationConfig();
  const plainPass = decryptSecret(config.encryptedAppPassword);
  if (!config.enabled || !config.gmailAddress || !plainPass) {
    return { success: false, newAlerts: 0, matchedSessions: 0, upgradedOrders: 0, error: 'Automation not configured' };
  }

  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    connectionTimeout: 4500,
    greetingTimeout: 4000,
    socketTimeout: 5500,
    auth: { user: config.gmailAddress.trim(), pass: plainPass },
    logger: false,
  });

  let newAlertsCount = 0;
  let matchedSessions = 0;
  let upgradedOrders = 0;

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    const state = await getUpiStoreState();
    const processedSet = new Set(state.processedUids);
    const alerts: ParsedUPIAlert[] = [];

    try {
      const sinceDate = new Date(Date.now() - 30 * 60 * 1000);
      const messages = client.fetch(
        { or: [{ seen: false }, { since: sinceDate }] },
        { envelope: true, source: true, uid: true }
      );

      for await (const msg of messages) {
        const uidKey = `${config.gmailAddress}_${msg.uid}`;
        if (processedSet.has(uidKey) || !msg.source) continue;

        const parsedMail: any = await simpleParser(msg.source);
        const subject = parsedMail?.subject || '';
        const body = `${parsedMail?.text || ''} ${parsedMail?.html || ''}`;
        const looksLikeUpi = /upi|credited|received|payment|rrn|utr/i.test(`${subject} ${body}`);
        if (!looksLikeUpi) continue;

        const senderAuth = validateEmailSource(
          parsedMail?.from || msg.envelope?.from,
          parsedMail?.headers,
          config.allowUnauthenticatedEmails
        );
        if (!senderAuth.valid) continue;

        const ts = msg.envelope?.date ? new Date(msg.envelope.date).getTime() : Date.now();
        const alert = parseUPIEmail(subject, body, ts, senderAuth.detectedBank);
        if (alert.isValid) {
          alerts.push(alert);
          processedSet.add(uidKey);
        }
      }
    } finally {
      lock.release();
    }

    await client.logout();

    newAlertsCount = alerts.length;
    state.processedUids = Array.from(processedSet).slice(-300);

    // Fetch Verification Pending DB orders once for post-submit auto-verification
    const pendingDbOrders = await prisma.order.findMany({
      where: { paymentStatus: { in: ['Verification Pending', 'Pending'] } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    for (const alert of alerts) {
      if (state.usedUtrs[alert.utr]) continue;

      const activeSessions = Object.values(state.sessions).filter(
        (s) => (s.status === 'PENDING' || s.status === 'CLAIMED') && s.expiresAt > now
      );

      let matchedSession: UpiPaymentSession | undefined;
      let tier: MatchTier | undefined;

      // Tier 0: Claimed UTR + Amount
      const claimed = activeSessions.find(
        (s) => s.claimedUtr === alert.utr && Math.abs(s.expectedAmount - alert.amount) < 0.01
      );
      if (claimed) {
        matchedSession = claimed;
        tier = 'TIER_0_CLAIMED_CONFIRMED';
      }

      // Tier 1: Remark matches Order ID (e.g. LPZ-12345)
      if (!matchedSession && alert.remark) {
        const byRemark = activeSessions.find(
          (s) => s.refNote.toLowerCase() === alert.remark?.toLowerCase()
        );
        if (byRemark) {
          matchedSession = byRemark;
          tier = 'TIER_1_REMARK';
        }
      }

      // Tier 2: Micro-Offset exact expectedAmount match
      if (!matchedSession) {
        const byExpected = activeSessions.filter(
          (s) => Math.abs(s.expectedAmount - alert.amount) < 0.01
        );
        if (byExpected.length === 1) {
          matchedSession = byExpected[0];
          tier = 'TIER_2_MICRO_OFFSET';
        }
      }

      // Tier 3: Unique baseAmount match
      if (!matchedSession) {
        const byBase = activeSessions.filter(
          (s) => Math.abs(s.baseAmount - alert.amount) < 0.01
        );
        if (byBase.length === 1) {
          matchedSession = byBase[0];
          tier = 'TIER_3_UNIQUE_BASE';
        }
      }

      let matchedOrderId: string | undefined;

      if (matchedSession && tier) {
        matchedSession.status = 'VERIFIED';
        matchedSession.verifiedUtr = alert.utr;
        matchedSession.verifiedBank = alert.bank;
        matchedSession.verifiedSender = alert.sender;
        matchedSession.verifiedAmount = alert.amount;
        matchedSession.matchedTier = tier;
        matchedSession.verifiedAt = Date.now();

        state.usedUtrs[alert.utr] = {
          orderId: matchedSession.orderId,
          amount: alert.amount,
          verifiedAt: Date.now(),
        };
        matchedOrderId = matchedSession.orderId;
        matchedSessions++;
      } else {
        // Check if a recently placed DB order matches UTR + Amount or Unique Amount
        const dbMatch = pendingDbOrders.find(
          (o) =>
            (o.utrNumber && o.utrNumber === alert.utr && Math.abs(o.totalAmount - alert.amount) < 1.0) ||
            (!o.utrNumber && Math.abs(o.totalAmount - alert.amount) < 0.01)
        );
        if (dbMatch) {
          await prisma.order.update({
            where: { id: dbMatch.id },
            data: {
              paymentStatus: 'Paid',
              utrNumber: alert.utr,
            },
          });
          state.usedUtrs[alert.utr] = {
            orderId: dbMatch.orderId,
            amount: alert.amount,
            verifiedAt: Date.now(),
          };
          matchedOrderId = dbMatch.orderId;
          upgradedOrders++;

          await Promise.allSettled([
            triggerPusherEvent('admin-channel', 'payment-verified', {
              orderId: dbMatch.orderId,
              utr: alert.utr,
              amount: alert.amount,
              bank: alert.bank,
            }),
            broadcastOrderLifecycleEvent('order-updated', {
              orderId: dbMatch.orderId,
              paymentStatus: 'Paid',
              orderStatus: dbMatch.orderStatus,
            }),
            notifyCustomerOnOrderUpdate({
              orderId: dbMatch.orderId,
              customerName: dbMatch.customerName,
              phone: dbMatch.phone,
              customerEmail: dbMatch.customerEmail,
              orderStatus: dbMatch.orderStatus,
              paymentStatus: 'Paid',
              totalAmount: dbMatch.totalAmount,
            }, 'PAYMENT'),
          ]);
        }
      }

      state.recentAlerts.unshift({
        id: `alt_${Date.now()}_${alert.utr}`,
        bank: alert.bank,
        amount: alert.amount,
        utr: alert.utr,
        sender: alert.sender,
        remark: alert.remark,
        matchedOrderId,
        matchedTier: tier,
        receivedAt: alert.receivedAt,
      });
    }

    await saveUpiStoreState(state);
    await saveUpiAutomationConfig({
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: 'OK',
      lastSyncCount: newAlertsCount,
    });

    return { success: true, newAlerts: newAlertsCount, matchedSessions, upgradedOrders };
  } catch (err: any) {
    await saveUpiAutomationConfig({
      lastSyncAt: new Date().toISOString(),
      lastSyncStatus: `Error: ${err?.message || 'IMAP sync failed'}`,
    }).catch(() => {});
    return {
      success: false,
      newAlerts: 0,
      matchedSessions: 0,
      upgradedOrders: 0,
      error: err?.message || 'IMAP sync error',
    };
  }
}

export async function getUpiAutomationTelemetry() {
  const config = await getUpiAutomationConfig();
  const state = await getUpiStoreState();
  return {
    config: {
      enabled: config.enabled,
      enableMicroOffset: config.enableMicroOffset,
      allowUnauthenticatedEmails: config.allowUnauthenticatedEmails,
      gmailAddress: config.gmailAddress,
      hasAppPassword: Boolean(decryptSecret(config.encryptedAppPassword)),
      lastSyncAt: config.lastSyncAt || null,
      lastSyncStatus: config.lastSyncStatus || null,
      lastSyncCount: config.lastSyncCount ?? 0,
    },
    recentAlerts: state.recentAlerts,
    verifiedCount: Object.keys(state.usedUtrs).length,
    activeSessionsCount: Object.values(state.sessions).filter(
      (s) => s.status === 'PENDING' && s.expiresAt > Date.now()
    ).length,
  };
}
