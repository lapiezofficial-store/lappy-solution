import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import {
  extractAccessTokenFromRequest,
  normalizePhone10,
  signServiceBillAccessToken,
  verifyServiceBillAccessToken,
} from '@/lib/customerAuth';
import { BRAND_ASSETS, normalizeBrandLogo, STORE_INFO } from '@/data/storeData';
import { computeServiceDuration } from '@/lib/serviceDuration';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = String(searchParams.get('code') || '').trim().toUpperCase();
    const phoneParam = normalizePhone10(searchParams.get('phone') || request.headers.get('x-verify-phone'));
    const serviceToken = extractAccessTokenFromRequest(request, 'x-service-token');

    if (!code) {
      return NextResponse.json({ error: 'Service Ticket ID is required.' }, { status: 400 });
    }

    const ticket = await prisma.shopServiceTicket.findUnique({
      where: { ticketCode: code },
    });

    if (!ticket) {
      return NextResponse.json({ error: 'Service bill record not found.' }, { status: 404 });
    }

    const ops = hasManagerOrAdminSession(request);
    const ticketPhone = normalizePhone10(ticket.customerPhone);
    const tokenOk = Boolean(serviceToken && verifyServiceBillAccessToken(ticket.ticketCode, serviceToken));
    const phoneOk = Boolean(phoneParam && ticketPhone && phoneParam === ticketPhone);

    if (!ops.authorized && !tokenOk && !phoneOk) {
      return NextResponse.json(
        { error: 'Please enter the registered 10-digit mobile number or open from your tracking link to view this Service Bill.' },
        { status: 401 }
      );
    }

    const [payments, settings, invSettingsPage] = await Promise.all([
      prisma.shopServicePayment.findMany({
        where: { ticketId: ticket.id },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.siteSettings.findUnique({ where: { id: 'default' } }).catch(() => null),
      prisma.customPage.findUnique({ where: { slug: '_system_invoice_settings' }, select: { content: true } }).catch(() => null),
    ]);

    let configuredGstin = '';
    if (invSettingsPage?.content) {
      try {
        const parsed = JSON.parse(invSettingsPage.content) as { gstin?: string; showGstin?: boolean };
        if (parsed.showGstin !== false && typeof parsed.gstin === 'string') {
          configuredGstin = parsed.gstin.trim();
        }
      } catch {}
    }

    const partsAmount = Number(Number(ticket.partsCost || 0).toFixed(2));
    const fallbackTotal =
      partsAmount > 0 ? partsAmount : Number(ticket.advanceRequired || 0);
    const totalBill = Number(
      Number(ticket.finalAmount ?? ticket.quotedAmount ?? fallbackTotal).toFixed(2)
    );
    const serviceCharge = Number(Math.max(0, totalBill - partsAmount).toFixed(2));
    const discountAdjustment =
      partsAmount > totalBill && totalBill > 0
        ? Number((partsAmount - totalBill).toFixed(2))
        : 0;
    const totalPaid = Number(Number(ticket.paidAmount || 0).toFixed(2));
    const balanceDue = Number(Math.max(0, totalBill - totalPaid).toFixed(2));

    const lineItems: Array<{ label: string; detail: string; amount: number; type: 'PART' | 'SERVICE' | 'ADJUSTMENT' }> = [];
    if (partsAmount > 0 || (ticket.partsUsed && ticket.partsUsed.trim())) {
      lineItems.push({
        label: 'Parts & Components Replaced',
        detail: ticket.partsUsed?.trim() || 'Service hardware / replacement component',
        amount: partsAmount,
        type: 'PART',
      });
    }
    if (serviceCharge > 0 || lineItems.length === 0) {
      lineItems.push({
        label:
          ticket.serviceType === 'Home' && ticket.finalAmount === null && ticket.quotedAmount === null
            ? 'Home Service Visit & Inspection Charge'
            : `${ticket.serviceType} Diagnosis, Repair & Labor Charge`,
        detail: `${ticket.itemName} (${ticket.product}) · S/N: ${ticket.serialNumber}`,
        amount: serviceCharge,
        type: 'SERVICE',
      });
    }
    if (discountAdjustment > 0) {
      lineItems.push({
        label: 'Service Package Discount / Adjustment',
        detail: 'Showroom final bill adjustment',
        amount: -discountAdjustment,
        type: 'ADJUSTMENT',
      });
    }

    const billToken = signServiceBillAccessToken(ticket.ticketCode);
    const turnaround = computeServiceDuration(
      ticket.createdAt,
      ticket.completedAt,
      ticket.deliveredAt,
      ticket.status
    );

    return NextResponse.json({
      success: true,
      viewerRole: ops.authorized ? ops.role : 'CUSTOMER',
      billNumber: `SRV-${ticket.ticketCode}`,
      billToken,
      billUrl: `/support/bill/${encodeURIComponent(ticket.ticketCode)}?token=${encodeURIComponent(billToken)}`,
      ticket,
      payments,
      breakdown: {
        partsAmount,
        serviceCharge,
        discountAdjustment,
        totalBill,
        totalPaid,
        balanceDue,
        isQuotedOnly: ticket.finalAmount === null && ticket.quotedAmount !== null,
        isPaidInFull: ticket.status !== 'Cancelled' && totalBill > 0 && balanceDue === 0,
        turnaroundDays: turnaround.days,
        turnaroundHours: turnaround.hours,
        turnaroundLabel: turnaround.label,
        turnaroundShortLabel: turnaround.shortLabel,
        turnaroundFinished: turnaround.isFinished,
        lineItems,
      },
      store: {
        name: settings?.siteName || STORE_INFO.name,
        address: settings?.address || `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`,
        phone: settings?.phone || STORE_INFO.phone,
        email: settings?.email || STORE_INFO.email,
        gstNumber: configuredGstin,
        logoUrl: normalizeBrandLogo(settings?.logo, BRAND_ASSETS.LOGO_URL),
      },
    });
  } catch (err) {
    console.error('[SHOP SUPPORT BILL ERROR]', err);
    return NextResponse.json({ error: 'Failed to generate service bill.' }, { status: 500 });
  }
}
