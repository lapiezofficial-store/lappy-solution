import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasAdminSession, syncAdminRevocationState } from '@/lib/adminAuth';
import { hasManagerOrAdminSession, syncStaffRevocationState } from '@/lib/staffAuth';
import { resolveAuthenticatedActor, writeAuditLog } from '@/lib/rbac';
import {
  extractAccessTokenFromRequest,
  normalizePhone10,
  signQuotationAccessToken,
  verifyQuotationAccessToken,
} from '@/lib/customerAuth';
import { notifyOpsAlert } from '@/lib/notificationService';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { BRAND_ASSETS, normalizeBrandLogo, STORE_INFO } from '@/data/storeData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const QT_PREFIX = '_system_qt_';

export interface QuotationLineItem {
  name: string;
  description: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ShopQuotationRecord {
  quoteCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  subject: string;
  ticketCode: string | null;
  items: QuotationLineItem[];
  serviceCharge: number;
  discount: number;
  gstPercent: number;
  itemsSubtotal: number;
  taxableSubtotal: number;
  gstAmount: number;
  totalAmount: number;
  validityDays: number;
  validUntil: string;
  estimatedDays: string;
  status: 'Draft' | 'Sent' | 'Approved' | 'Converted' | 'Expired';
  notes: string;
  terms: string;
  createdByRole: string;
  createdById: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

function nextQuoteCode(): string {
  return `QT-${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

function parseQuotationRow(row: { slug: string; content: string; createdAt: Date; updatedAt: Date }): ShopQuotationRecord | null {
  try {
    const parsed = JSON.parse(row.content) as ShopQuotationRecord;
    if (!parsed || !parsed.quoteCode) return null;
    return {
      ...parsed,
      createdAt: parsed.createdAt || row.createdAt.toISOString(),
      updatedAt: parsed.updatedAt || row.updatedAt.toISOString(),
    };
  } catch {
    return null;
  }
}

async function getStoreHeader() {
  const [settings, invSettingsPage] = await Promise.all([
    prisma.siteSettings.findUnique({ where: { id: 'default' } }).catch(() => null),
    prisma.customPage.findUnique({ where: { slug: '_system_invoice_settings' }, select: { content: true } }).catch(() => null),
  ]);
  let gstNumber = '';
  if (invSettingsPage?.content) {
    try {
      const parsed = JSON.parse(invSettingsPage.content) as { gstin?: string; showGstin?: boolean };
      if (parsed.showGstin !== false && typeof parsed.gstin === 'string') {
        gstNumber = parsed.gstin.trim();
      }
    } catch {}
  }
  return {
    name: settings?.siteName || STORE_INFO.name,
    address: settings?.address || `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`,
    phone: settings?.phone || STORE_INFO.phone,
    email: settings?.email || STORE_INFO.email,
    gstNumber,
    logoUrl: normalizeBrandLogo(settings?.logo, BRAND_ASSETS.LOGO_URL),
  };
}

export async function GET(request: NextRequest) {
  await Promise.all([syncAdminRevocationState(), syncStaffRevocationState()]);
  const { searchParams } = new URL(request.url);
  const code = String(searchParams.get('code') || '').trim().toUpperCase();

  if (code) {
    const row = await prisma.customPage.findUnique({
      where: { slug: `${QT_PREFIX}${code}` },
    });
    const quote = row ? parseQuotationRow(row) : null;
    if (!quote) {
      return NextResponse.json({ error: 'Quotation not found.' }, { status: 404 });
    }

    const ops = hasManagerOrAdminSession(request);
    const quoteToken = extractAccessTokenFromRequest(request, 'x-quote-token');
    const phoneParam = normalizePhone10(searchParams.get('phone') || request.headers.get('x-verify-phone'));
    const quotePhone = normalizePhone10(quote.customerPhone);

    const tokenOk = Boolean(quoteToken && verifyQuotationAccessToken(quote.quoteCode, quoteToken));
    const phoneOk = Boolean(phoneParam && quotePhone && phoneParam === quotePhone);

    if (!ops.authorized && !tokenOk && !phoneOk) {
      return NextResponse.json(
        { error: 'Please enter the 10-digit customer mobile number or open from your quotation link.' },
        { status: 401 }
      );
    }

    const freshToken = signQuotationAccessToken(quote.quoteCode);
    const store = await getStoreHeader();
    return NextResponse.json({
      success: true,
      viewerRole: ops.authorized ? ops.role : 'CUSTOMER',
      quote,
      quoteToken: freshToken,
      quoteUrl: `/support/quote/${encodeURIComponent(quote.quoteCode)}?token=${encodeURIComponent(freshToken)}`,
      store,
    });
  }

  const actor = await resolveAuthenticatedActor(request);
  if (!actor || actor.role === 'RIDER') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rows = await prisma.customPage.findMany({
    where: { slug: { startsWith: QT_PREFIX }, status: 'draft' },
    orderBy: { updatedAt: 'desc' },
    take: 300,
  });

  const quotations = rows
    .map(parseQuotationRow)
    .filter((q): q is ShopQuotationRecord => Boolean(q))
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map((q) => {
      const token = signQuotationAccessToken(q.quoteCode);
      return {
        ...q,
        quoteToken: token,
        quoteUrl: `/support/quote/${encodeURIComponent(q.quoteCode)}?token=${encodeURIComponent(token)}`,
      };
    });

  return NextResponse.json({
    success: true,
    actor: {
      role: actor.role,
      actorId: actor.actorId,
      actorName: actor.actorName,
      isAdmin: actor.role === 'ADMIN',
    },
    quotations,
  });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  await Promise.all([syncAdminRevocationState(), syncStaffRevocationState()]);
  const actor = await resolveAuthenticatedActor(request);
  if (!actor || actor.role === 'RIDER') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action.trim().toUpperCase() : 'SAVE';

    if (action === 'UPDATE_STATUS') {
      const quoteCode = String(body.quoteCode || '').trim().toUpperCase();
      const nextStatus = String(body.status || '').trim() as ShopQuotationRecord['status'];
      if (!quoteCode || !['Draft', 'Sent', 'Approved', 'Converted', 'Expired'].includes(nextStatus)) {
        return NextResponse.json({ error: 'Valid quoteCode and status are required.' }, { status: 400 });
      }
      const slug = `${QT_PREFIX}${quoteCode}`;
      const existingRow = await prisma.customPage.findUnique({ where: { slug } });
      const existing = existingRow ? parseQuotationRow(existingRow) : null;
      if (!existing) {
        return NextResponse.json({ error: 'Quotation not found.' }, { status: 404 });
      }

      const updated: ShopQuotationRecord = {
        ...existing,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      await prisma.customPage.update({
        where: { slug },
        data: { content: JSON.stringify(updated) },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketCode: existing.ticketCode || quoteCode,
          actorRole: actor.role,
          actorId: actor.actorId,
          actorName: actor.actorName,
          action: 'QUOTATION_STATUS_UPDATED',
          summary: `${quoteCode} (${existing.customerName}) status changed to ${nextStatus}`,
        },
      }).catch(() => {});

      await writeAuditLog({
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: 'SHOP_QUOTATION_STATUS',
        entityType: 'SHOP_QUOTATION',
        entityId: quoteCode,
        details: { status: nextStatus, customerName: existing.customerName },
      }).catch(() => {});

      const quoteToken = signQuotationAccessToken(quoteCode);
      return NextResponse.json({
        success: true,
        quotation: {
          ...updated,
          quoteToken,
          quoteUrl: `/support/quote/${encodeURIComponent(quoteCode)}?token=${encodeURIComponent(quoteToken)}`,
        },
      });
    }

    const customerName = String(body.customerName || '').trim();
    const rawPhone = String(body.customerPhone || '').trim();
    const phoneDigits = rawPhone.replace(/\D/g, '');
    const customerPhone = normalizePhone10(rawPhone);
    const customerAddress = String(body.customerAddress || '').trim() || 'Garhwa, Jharkhand';
    const subject = String(body.subject || '').trim();
    const ticketCode = typeof body.ticketCode === 'string' && body.ticketCode.trim()
      ? body.ticketCode.trim().toUpperCase()
      : null;

    if (!customerName) {
      return NextResponse.json({ error: 'Customer Name is required.' }, { status: 400 });
    }
    if (phoneDigits.length < 10 || !customerPhone || customerPhone.length < 10) {
      return NextResponse.json({ error: 'Valid 10-digit Customer Mobile Number is required.' }, { status: 400 });
    }
    if (!subject) {
      return NextResponse.json({ error: 'Quotation Subject / Device / Requirement is required.' }, { status: 400 });
    }

    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items: QuotationLineItem[] = rawItems
      .map((item: unknown) => {
        const rec = item as Record<string, unknown>;
        const name = String(rec?.name || '').trim();
        const description = String(rec?.description || '').trim();
        const qty = Math.max(1, Math.min(999, Math.round(Number(rec?.qty || 1))));
        const unitPrice = Math.max(0, Number(rec?.unitPrice || 0));
        if (!name || !Number.isFinite(unitPrice)) return null;
        return {
          name,
          description,
          qty,
          unitPrice: Number(unitPrice.toFixed(2)),
          lineTotal: Number((qty * unitPrice).toFixed(2)),
        };
      })
      .filter((x: QuotationLineItem | null): x is QuotationLineItem => Boolean(x));

    if (items.length === 0) {
      return NextResponse.json({ error: 'At least one quotation line item is required.' }, { status: 400 });
    }

    const serviceCharge = Math.max(0, Number(Number(body.serviceCharge || 0).toFixed(2)));
    const discount = Math.max(0, Number(Number(body.discount || 0).toFixed(2)));
    const gstPercent = [0, 5, 12, 18, 28].includes(Number(body.gstPercent)) ? Number(body.gstPercent) : 0;
    const validityDays = Math.max(1, Math.min(90, Math.round(Number(body.validityDays || 7))));
    const estimatedDays = String(body.estimatedDays || '').trim() || '1-2 Days';
    const notes = String(body.notes || '').trim();
    const terms =
      String(body.terms || '').trim() ||
      '1. Quotation prices are subject to stock availability after validity expires.\n2. Parts warranty as per manufacturer / Lapiez showroom policy.';
    const status: ShopQuotationRecord['status'] = ['Draft', 'Sent', 'Approved', 'Converted', 'Expired'].includes(
      String(body.status)
    )
      ? (String(body.status) as ShopQuotationRecord['status'])
      : 'Sent';

    const itemsSubtotal = Number(items.reduce((s, it) => s + it.lineTotal, 0).toFixed(2));
    const taxableSubtotal = Number(Math.max(0, itemsSubtotal + serviceCharge - discount).toFixed(2));
    const gstAmount = Number(((taxableSubtotal * gstPercent) / 100).toFixed(2));
    const totalAmount = Number((taxableSubtotal + gstAmount).toFixed(2));

    const existingQuoteCode =
      typeof body.quoteCode === 'string' && body.quoteCode.trim()
        ? body.quoteCode.trim().toUpperCase()
        : '';
    const existingRow = existingQuoteCode
      ? await prisma.customPage.findUnique({ where: { slug: `${QT_PREFIX}${existingQuoteCode}` } })
      : null;
    const existingRecord = existingRow ? parseQuotationRow(existingRow) : null;

    const quoteCode = existingRecord ? existingRecord.quoteCode : nextQuoteCode();
    const now = new Date();
    const validUntilDate = new Date(now.getTime() + validityDays * 86400000);

    const record: ShopQuotationRecord = {
      quoteCode,
      customerName,
      customerPhone,
      customerAddress,
      subject,
      ticketCode,
      items,
      serviceCharge,
      discount,
      gstPercent,
      itemsSubtotal,
      taxableSubtotal,
      gstAmount,
      totalAmount,
      validityDays,
      validUntil: validUntilDate.toISOString(),
      estimatedDays,
      status,
      notes,
      terms,
      createdByRole: existingRecord ? existingRecord.createdByRole : actor.role,
      createdById: existingRecord ? existingRecord.createdById : actor.actorId,
      createdByName: existingRecord ? existingRecord.createdByName : actor.actorName,
      createdAt: existingRecord ? existingRecord.createdAt : now.toISOString(),
      updatedAt: now.toISOString(),
    };

    const slug = `${QT_PREFIX}${quoteCode}`;
    await prisma.customPage.upsert({
      where: { slug },
      update: {
        title: `Quotation ${quoteCode} — ${customerName}`,
        content: JSON.stringify(record),
        status: 'draft',
      },
      create: {
        slug,
        title: `Quotation ${quoteCode} — ${customerName}`,
        content: JSON.stringify(record),
        status: 'draft',
      },
    });

    await prisma.shopManagerActivityLog.create({
      data: {
        ticketCode: ticketCode || quoteCode,
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: existingRecord ? 'QUOTATION_UPDATED' : 'QUOTATION_CREATED',
        summary: `${existingRecord ? 'Updated' : 'Created'} quotation ${quoteCode} for ${customerName} (${subject}) — ₹${totalAmount}`,
        detailsJson: JSON.stringify({ quoteCode, customerName, subject, totalAmount, itemsCount: items.length }),
      },
    }).catch(() => {});

    await writeAuditLog({
      actorRole: actor.role,
      actorId: actor.actorId,
      actorName: actor.actorName,
      action: existingRecord ? 'SHOP_QUOTATION_UPDATED' : 'SHOP_QUOTATION_CREATED',
      entityType: 'SHOP_QUOTATION',
      entityId: quoteCode,
      details: {
        customerName,
        customerPhone,
        subject,
        totalAmount,
        summary: `${existingRecord ? 'Updated' : 'Created'} quotation ${quoteCode} for ${customerName} — ₹${totalAmount}`,
      },
    }).catch(() => {});

    await notifyOpsAlert({
      type: 'SYSTEM',
      title: `Quotation ${quoteCode} ${existingRecord ? 'Updated' : 'Created'}`,
      message: `${actor.actorName} (${actor.role}) prepared ₹${totalAmount} quotation for ${customerName} (${subject})`,
      link: '/admin?tab=quotations',
      metadata: { category: 'SHOP_QUOTATION', quoteCode, totalAmount },
    }).catch(() => {});

    const quoteToken = signQuotationAccessToken(quoteCode);
    return NextResponse.json({
      success: true,
      quotation: {
        ...record,
        quoteToken,
        quoteUrl: `/support/quote/${encodeURIComponent(quoteCode)}?token=${encodeURIComponent(quoteToken)}`,
      },
    });
  } catch (err) {
    console.error('[SHOP QUOTATIONS POST ERROR]', err);
    return NextResponse.json({ error: 'Failed to save quotation.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  await syncAdminRevocationState();
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Only Admin can delete quotations.' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const code = String(searchParams.get('code') || '').trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ error: 'Quotation code is required.' }, { status: 400 });
  }

  const slug = `${QT_PREFIX}${code}`;
  const existing = await prisma.customPage.findUnique({ where: { slug } });
  if (!existing) {
    return NextResponse.json({ error: 'Quotation not found.' }, { status: 404 });
  }

  await prisma.customPage.delete({ where: { slug } });
  await writeAuditLog({
    actorRole: 'ADMIN',
    actorId: 'ADMIN',
    actorName: 'Admin',
    action: 'SHOP_QUOTATION_DELETED',
    entityType: 'SHOP_QUOTATION',
    entityId: code,
    details: { summary: `Deleted quotation ${code}` },
  }).catch(() => {});

  return NextResponse.json({ success: true });
}
