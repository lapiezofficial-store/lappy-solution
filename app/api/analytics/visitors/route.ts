import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { getClientIp, checkRateLimit, recordRateLimitFailure } from '@/lib/security';
import { writeAuditLog } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ANALYTICS_SLUG = '_system_visitor_analytics';
const MAX_STORED_SESSIONS = 150;
const ACTIVE_WINDOW_MS = 90 * 1000;

export interface VisitorStep {
  path: string;
  label: string;
  section?: string;
  scrollPercent?: number;
  at: string;
}

export interface VisitorSessionRecord {
  sessionId: string;
  visitorId: string;
  city: string;
  region: string;
  country: string;
  locationLabel: string;
  ipMasked: string;
  device: 'Mobile' | 'Tablet' | 'Desktop';
  browser: string;
  referrer: string;
  firstSeenAt: string;
  lastSeenAt: string;
  durationSec: number;
  entryPath: string;
  lastPath: string;
  lastPageLabel: string;
  lastSection: string;
  maxScrollPercent: number;
  stoppedAt: string;
  exited: boolean;
  cartCount: number;
  cartTotal: number;
  orderPlaced: boolean;
  customerLabel?: string;
  productsViewed: Array<{ id: string; name: string; price?: number; at: string }>;
  journey: VisitorStep[];
}

function maskIp(rawIp: string): string {
  const clean = (rawIp || '').split(',')[0].trim();
  if (!clean) return 'Unknown';
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (clean.includes(':')) {
    const parts = clean.split(':').filter(Boolean);
    return `${parts.slice(0, 2).join(':')}:*`;
  }
  return clean;
}

function parseDeviceInfo(ua: string): { device: 'Mobile' | 'Tablet' | 'Desktop'; browser: string } {
  const lower = (ua || '').toLowerCase();
  const device: 'Mobile' | 'Tablet' | 'Desktop' = /ipad|tablet/.test(lower)
    ? 'Tablet'
    : /mobi|android|iphone|ipod/.test(lower)
    ? 'Mobile'
    : 'Desktop';

  let browser = 'Browser';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('chrome') && !lower.includes('edg')) browser = 'Chrome';
  else if (lower.includes('safari') && !lower.includes('chrome')) browser = 'Safari';
  else if (lower.includes('firefox')) browser = 'Firefox';

  return { device, browser };
}

function safeDecodeHeader(val: string | null): string {
  if (!val) return '';
  try {
    return decodeURIComponent(val).trim();
  } catch {
    return val.trim();
  }
}

function resolveServerGeo(req: NextRequest, cityOverride?: string) {
  const hdrCity =
    safeDecodeHeader(req.headers.get('x-vercel-ip-city')) ||
    safeDecodeHeader(req.headers.get('cf-ipcity')) ||
    '';
  const hdrRegion =
    safeDecodeHeader(req.headers.get('x-vercel-ip-country-region')) ||
    safeDecodeHeader(req.headers.get('cf-region')) ||
    '';
  const hdrCountry =
    safeDecodeHeader(req.headers.get('x-vercel-ip-country')) ||
    safeDecodeHeader(req.headers.get('cf-ipcountry')) ||
    '';

  const city = (cityOverride || hdrCity || 'Unknown City').slice(0, 80);
  const region = (hdrRegion || '').slice(0, 60);
  const country = (hdrCountry || (hdrCity ? 'IN' : '')).slice(0, 40);

  const parts = [city, region, country].filter((p) => p && p !== 'Unknown City');
  const locationLabel = parts.length > 0 ? parts.join(', ') : 'Direct / Local Network';

  return { city, region, country, locationLabel };
}

function cleanPathLabel(path: string, pageTitle?: string): string {
  const cleanTitle = (pageTitle || '').split('|')[0].trim();
  if (cleanTitle && cleanTitle.length <= 60) return cleanTitle;
  if (!path || path === '/') return 'Homepage';
  if (path.startsWith('/product/')) return 'Product Detail';
  if (path.startsWith('/shop')) return 'Shop Catalog';
  if (path.startsWith('/categories')) return 'Categories';
  if (path.startsWith('/cart')) return 'Shopping Cart';
  if (path.startsWith('/checkout')) return 'Checkout';
  if (path.startsWith('/warranty')) return 'Warranty Desk';
  if (path.startsWith('/blogs')) return 'Tech Blogs';
  if (path.startsWith('/contact')) return 'Contact Showroom';
  if (path.startsWith('/account')) return 'Customer Account';
  if (path.startsWith('/track')) return 'Order Tracking';
  if (path.startsWith('/order-success')) return 'Order Confirmed';
  return path.slice(0, 50);
}

async function readSessions(): Promise<VisitorSessionRecord[]> {
  try {
    const rec = await prisma.customPage.findUnique({ where: { slug: ANALYTICS_SLUG } });
    if (rec?.content) {
      const parsed = JSON.parse(rec.content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('Visitor analytics read fallback:', err);
  }
  return [];
}

async function writeSessions(sessions: VisitorSessionRecord[]): Promise<void> {
  const trimmed = sessions
    .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime())
    .slice(0, MAX_STORED_SESSIONS);

  await prisma.customPage.upsert({
    where: { slug: ANALYTICS_SLUG },
    update: {
      content: JSON.stringify(trimmed),
      updatedAt: new Date(),
    },
    create: {
      slug: ANALYTICS_SLUG,
      title: 'System Live Visitor Analytics Store',
      content: JSON.stringify(trimmed),
      status: 'draft',
    },
  });
}

// GET: Admin / Manager Dashboard reads visitor insights
export async function GET(req: NextRequest) {
  const auth = hasManagerOrAdminSession(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const sessions = await readSessions();
    const now = Date.now();

    const enriched = sessions.map((s) => {
      const lastMs = new Date(s.lastSeenAt).getTime();
      const isActive = !s.exited && now - lastMs <= ACTIVE_WINDOW_MS;
      return {
        ...s,
        isActive,
      };
    });

    const activeNow = enriched.filter((s) => s.isActive).length;

    const dropoffCounts: Record<string, number> = {};
    const locationCounts: Record<string, number> = {};
    const productCounts: Record<string, { name: string; views: number }> = {};

    for (const s of enriched) {
      if (!s.orderPlaced && s.lastPageLabel) {
        const key = s.lastSection
          ? `${s.lastPageLabel} → ${s.lastSection}`
          : s.lastPageLabel;
        dropoffCounts[key] = (dropoffCounts[key] || 0) + 1;
      }
      const locKey = s.locationLabel || 'Unknown';
      locationCounts[locKey] = (locationCounts[locKey] || 0) + 1;
      for (const pv of s.productsViewed || []) {
        if (!pv?.name) continue;
        const pKey = pv.id || pv.name;
        if (!productCounts[pKey]) {
          productCounts[pKey] = { name: pv.name, views: 0 };
        }
        productCounts[pKey].views += 1;
      }
    }

    const topDropoffs = Object.entries(dropoffCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([point, count]) => ({ point, count }));

    const topLocations = Object.entries(locationCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([location, count]) => ({ location, count }));

    const topProducts = Object.values(productCounts)
      .sort((a, b) => b.views - a.views)
      .slice(0, 6);

    return NextResponse.json({
      success: true,
      summary: {
        activeNow,
        totalSessions: enriched.length,
        ordersCompleted: enriched.filter((s) => s.orderPlaced).length,
        topDropoffs,
        topLocations,
        topProducts,
      },
      visitors: enriched,
    });
  } catch (err: any) {
    console.error('Visitor analytics GET error:', err);
    return NextResponse.json({ error: 'Failed to load visitor analytics.' }, { status: 500 });
  }
}

// POST: Lightweight storefront visitor heartbeat / page & drop-off capture
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const preLimit = await checkRateLimit(`vis-track:${ip}`, 90, 5 * 60 * 1000, false);
  if (preLimit.isBlocked) {
    return NextResponse.json({ ok: true, skipped: 'rate' });
  }
  await recordRateLimitFailure(`vis-track:${ip}`, 5 * 60 * 1000, false);

  try {
    const rawText = await req.text();
    if (!rawText || rawText.length > 8192) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }
    const body = JSON.parse(rawText);

    const sessionId = String(body.sessionId || '').trim().slice(0, 64);
    const visitorId = String(body.visitorId || sessionId || '').trim().slice(0, 64);
    const path = String(body.path || '/').trim().slice(0, 180);

    // Ignore admin/staff/manager/rider internal panels
    if (
      !sessionId ||
      path.startsWith('/admin') ||
      path.startsWith('/manager') ||
      path.startsWith('/staff') ||
      path.startsWith('/rider')
    ) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const nowIso = new Date().toISOString();
    const { device, browser } = parseDeviceInfo(req.headers.get('user-agent') || '');
    const geo = resolveServerGeo(
      req,
      typeof body.cityOverride === 'string' && body.cityOverride.trim()
        ? body.cityOverride.trim()
        : undefined
    );
    const pageLabel = cleanPathLabel(path, body.pageTitle);
    const section = typeof body.lastSection === 'string' ? body.lastSection.trim().slice(0, 90) : '';
    const scrollPercent = Math.max(0, Math.min(100, Math.round(Number(body.scrollPercent) || 0)));
    const durationSec = Math.max(0, Math.min(86400, Math.round(Number(body.durationSec) || 0)));
    const eventType = String(body.eventType || 'page_view').slice(0, 32);
    const exited = eventType === 'exit' || Boolean(body.exited);

    const sessions = await readSessions();
    const existingIdx = sessions.findIndex((s) => s.sessionId === sessionId);

    const stoppedSummary = section
      ? `${pageLabel} • ${section} (${scrollPercent}%)`
      : `${pageLabel} (${scrollPercent}%)`;

    if (existingIdx === -1) {
      const initialProducts: VisitorSessionRecord['productsViewed'] = [];
      if (body.product?.name) {
        initialProducts.push({
          id: String(body.product.id || '').slice(0, 64),
          name: String(body.product.name).slice(0, 120),
          price: Number(body.product.price) || undefined,
          at: nowIso,
        });
      }

      const fresh: VisitorSessionRecord = {
        sessionId,
        visitorId,
        city: geo.city,
        region: geo.region,
        country: geo.country,
        locationLabel: geo.locationLabel,
        ipMasked: maskIp(ip),
        device,
        browser,
        referrer: String(body.referrer || 'Direct').slice(0, 120) || 'Direct',
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
        durationSec,
        entryPath: path,
        lastPath: path,
        lastPageLabel: pageLabel,
        lastSection: section,
        maxScrollPercent: scrollPercent,
        stoppedAt: stoppedSummary,
        exited,
        cartCount: Math.max(0, Number(body.cartCount) || 0),
        cartTotal: Math.max(0, Number(body.cartTotal) || 0),
        orderPlaced: path.startsWith('/order-success'),
        customerLabel: body.customerLabel ? String(body.customerLabel).slice(0, 80) : undefined,
        productsViewed: initialProducts,
        journey: [
          {
            path,
            label: pageLabel,
            section: section || undefined,
            scrollPercent,
            at: nowIso,
          },
        ],
      };

      await writeSessions([fresh, ...sessions]);
      return NextResponse.json({ ok: true });
    }

    const curr = { ...sessions[existingIdx] };
    curr.lastSeenAt = nowIso;
    curr.durationSec = Math.max(curr.durationSec || 0, durationSec);
    curr.lastPath = path;
    curr.lastPageLabel = pageLabel;
    if (section) curr.lastSection = section;
    curr.maxScrollPercent =
      curr.lastPath === path ? Math.max(curr.maxScrollPercent || 0, scrollPercent) : scrollPercent;
    curr.stoppedAt = stoppedSummary;
    curr.exited = exited;
    if (body.cartCount !== undefined) curr.cartCount = Math.max(0, Number(body.cartCount) || 0);
    if (body.cartTotal !== undefined) curr.cartTotal = Math.max(0, Number(body.cartTotal) || 0);
    if (path.startsWith('/order-success')) curr.orderPlaced = true;
    if (body.customerLabel) curr.customerLabel = String(body.customerLabel).slice(0, 80);

    // Upgrade location if checkout/customer pin gave explicit city
    if (typeof body.cityOverride === 'string' && body.cityOverride.trim()) {
      curr.city = body.cityOverride.trim().slice(0, 80);
      curr.locationLabel = [curr.city, curr.region, curr.country].filter(Boolean).join(', ');
    } else if (curr.city === 'Unknown City' && geo.city !== 'Unknown City') {
      curr.city = geo.city;
      curr.region = geo.region;
      curr.country = geo.country;
      curr.locationLabel = geo.locationLabel;
    }

    // Record product view (dedupe if same product logged consecutively)
    if (body.product?.name) {
      const list = Array.isArray(curr.productsViewed) ? [...curr.productsViewed] : [];
      const pid = String(body.product.id || '').slice(0, 64);
      const pname = String(body.product.name).slice(0, 120);
      const already = list.find((p) => (pid && p.id === pid) || p.name === pname);
      if (!already) {
        list.unshift({
          id: pid,
          name: pname,
          price: Number(body.product.price) || undefined,
          at: nowIso,
        });
      }
      curr.productsViewed = list.slice(0, 15);
    }

    // Update ordered journey steps
    const journey = Array.isArray(curr.journey) ? [...curr.journey] : [];
    const lastStep = journey[journey.length - 1];
    if (!lastStep || lastStep.path !== path) {
      journey.push({
        path,
        label: pageLabel,
        section: section || undefined,
        scrollPercent,
        at: nowIso,
      });
    } else {
      journey[journey.length - 1] = {
        ...lastStep,
        section: section || lastStep.section,
        scrollPercent: Math.max(lastStep.scrollPercent || 0, scrollPercent),
        at: nowIso,
      };
    }
    curr.journey = journey.slice(-20);

    sessions[existingIdx] = curr;
    await writeSessions(sessions);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.warn('Visitor tracking POST error:', err);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

// DELETE: Clear visitor logs (Admin / Manager only)
export async function DELETE(req: NextRequest) {
  const auth = hasManagerOrAdminSession(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    await writeSessions([]);
    await writeAuditLog({
      actorRole: auth.role || 'ADMIN',
      actorId: auth.staffId || 'ADMIN',
      actorName: auth.staffName || 'Admin',
      action: 'CLEAR_VISITOR_ANALYTICS',
      entityType: 'ANALYTICS',
      entityId: ANALYTICS_SLUG,
    }).catch(() => {});
    return NextResponse.json({ success: true, message: 'Visitor logs cleared.' });
  } catch {
    return NextResponse.json({ error: 'Failed to clear visitor analytics.' }, { status: 500 });
  }
}
