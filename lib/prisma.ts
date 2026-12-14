import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Normalizes PostgreSQL connection strings for serverless/Supabase PgBouncer pools
 * so concurrent Vercel lambdas do not exhaust max client connections (EMAXCONN).
 */
export function buildPooledDatasourceUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return rawUrl;
  const trimmed = rawUrl.trim();
  if (!/^postgres(ql)?:\/\//i.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    const isPooler = parsed.port === '6543';

    if (isPooler && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
    }
    if (isPooler) {
      // Every warm serverless instance has its own client pool.
      parsed.searchParams.set('connection_limit', '1');
      parsed.searchParams.set('max_idle_connection_lifetime', '15');
    } else if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '3');
    }
    if (!parsed.searchParams.has('pool_timeout') || Number(parsed.searchParams.get('pool_timeout')) < 30) {
      parsed.searchParams.set('pool_timeout', '30');
    }
    if (!parsed.searchParams.has('connect_timeout')) {
      parsed.searchParams.set('connect_timeout', '15');
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Prevents raw Prisma/database internals (such as EMAXCONN or SQL connector errors)
 * from leaking to customer-facing API responses.
 */
export function sanitizeDbErrorMessage(
  err: unknown,
  fallback = 'Service is temporarily busy. Please try again in a moment.'
): string {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!msg) return fallback;
  if (/prisma|emaxconn|max client connections|error in connector|invocation|p20\d{2}|econnrefused|etimedout/i.test(msg)) {
    return fallback;
  }
  return msg;
}

const rawDbUrl = process.env.DATABASE_URL || process.env.DIRECT_URL;
const dbUrl = buildPooledDatasourceUrl(rawDbUrl);

const existingClient = globalForPrisma.prisma;
const hasLatestModels = Boolean(
  existingClient &&
    'shopServiceTicket' in existingClient &&
    'shopInquiry' in existingClient &&
    'shopServicePayment' in existingClient
);

export const prisma =
  (hasLatestModels ? existingClient : undefined) ??
  new PrismaClient({
    datasourceUrl: dbUrl,
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

globalForPrisma.prisma = prisma;

export default prisma;
