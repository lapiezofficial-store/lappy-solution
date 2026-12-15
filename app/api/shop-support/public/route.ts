import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { normalizePhone10, signServiceBillAccessToken } from '@/lib/customerAuth';
import { notifyOpsAlert } from '@/lib/notificationService';
import {
  checkRateLimit,
  csrfForbiddenResponse,
  getClientIp,
  isSameOriginRequest,
  rateLimitErrorResponse,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function nextCode(prefix: string): string {
  const rnd = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `${prefix}-${rnd}`;
}

function clean10(raw?: string | null): string {
  return normalizePhone10(raw) || String(raw || '').replace(/\D/g, '').slice(-10);
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(`shop-support-public:${clientIp}`, 40, 10 * 60 * 1000, false);
  if (rl.isBlocked) {
    return rateLimitErrorResponse(rl.retryAfterSeconds);
  }

  try {
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action.trim() : '';

    if (action === 'CREATE_INQUIRY') {
      const name = String(body.name || '').trim();
      const rawPhone = String(body.phone || '').trim();
      const phoneDigits = rawPhone.replace(/\D/g, '');
      const phone = clean10(rawPhone);
      const inquiryType = String(body.inquiryType || 'Product').trim();
      const itemName = String(body.itemName || '').trim();
      const question = String(body.question || '').trim();

      if (!name) {
        return NextResponse.json({ error: 'Please enter your Name.' }, { status: 400 });
      }
      if (phoneDigits.length < 10 || phone.length < 10) {
        return NextResponse.json(
          { error: `Please enter a valid 10-digit Mobile Number (entered ${phoneDigits.length} digits).` },
          { status: 400 }
        );
      }
      if (!question) {
        return NextResponse.json({ error: 'Please enter your Inquiry question.' }, { status: 400 });
      }

      const inquiry = await prisma.shopInquiry.create({
        data: {
          inquiryCode: nextCode('INQ'),
          name,
          phone,
          inquiryType,
          itemName: itemName || null,
          question,
          status: 'New',
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketCode: inquiry.inquiryCode,
          actorRole: 'CUSTOMER',
          actorName: name,
          action: 'INQUIRY_RAISED',
          summary: `${inquiryType} inquiry${itemName ? ` (${itemName})` : ''}: ${question.slice(0, 120)}`,
        },
      });

      await notifyOpsAlert({
        type: 'SYSTEM',
        title: `New Shop Inquiry ${inquiry.inquiryCode}`,
        message: `${name} (${phone}) — ${inquiryType}${itemName ? ` · ${itemName}` : ''}: ${question.slice(0, 110)}`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'INQUIRY', code: inquiry.inquiryCode },
      }).catch(() => {});

      return NextResponse.json({ success: true, code: inquiry.inquiryCode, inquiry });
    }

    if (action === 'CREATE_SERVICE') {
      const serviceType = body.serviceType === 'Home' ? 'Home' : 'Bench';
      const customerName = String(body.customerName || '').trim();
      const rawPhone = String(body.customerPhone || '').trim();
      const phoneDigits = rawPhone.replace(/\D/g, '');
      const customerPhone = clean10(rawPhone);
      const customerAddress = String(body.customerAddress || '').trim();
      const serialNumber = String(body.serialNumber || '').trim();
      const itemName = String(body.itemName || '').trim();
      const product = String(body.product || '').trim();
      const reportedProblem = String(body.reportedProblem || '').trim();

      if (!customerName) {
        return NextResponse.json({ error: 'Please enter Customer Name.' }, { status: 400 });
      }
      if (phoneDigits.length < 10 || customerPhone.length < 10) {
        return NextResponse.json(
          { error: `Please enter a valid 10-digit Mobile Number (currently ${phoneDigits.length} digits).` },
          { status: 400 }
        );
      }
      if (!itemName) {
        return NextResponse.json({ error: 'Please enter Item Name.' }, { status: 400 });
      }
      if (!product) {
        return NextResponse.json({ error: 'Please select Product Category.' }, { status: 400 });
      }
      if (!serialNumber) {
        return NextResponse.json({ error: 'Please enter Serial Number.' }, { status: 400 });
      }
      if (!customerAddress) {
        return NextResponse.json({ error: 'Please enter Full Address.' }, { status: 400 });
      }
      if (!reportedProblem) {
        return NextResponse.json({ error: 'Please describe the Problem.' }, { status: 400 });
      }

      const ticketCode = nextCode(serviceType === 'Home' ? 'HS' : 'BS');
      const advanceRequired = serviceType === 'Home' ? 590 : 0;

      const ticket = await prisma.shopServiceTicket.create({
        data: {
          ticketCode,
          serviceType,
          customerName,
          customerPhone,
          customerAddress,
          serialNumber,
          itemName,
          product,
          reportedProblem,
          status: 'Quote Raised',
          advanceRequired,
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketId: ticket.id,
          ticketCode,
          actorRole: 'CUSTOMER',
          actorName: customerName,
          action: 'SERVICE_REQUEST_CREATED',
          summary: `${serviceType} service request raised for ${itemName} (${product}, S/N: ${serialNumber})${advanceRequired > 0 ? ' — ₹590 Home advance required' : ''}`,
        },
      });

      await notifyOpsAlert({
        type: 'SYSTEM',
        title: `New Shop ${serviceType} Service ${ticketCode}`,
        message: `${customerName} (${customerPhone}) — ${itemName} (${product}, S/N: ${serialNumber})${advanceRequired > 0 ? ' · ₹590 Home advance required' : ''}`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'SERVICE', serviceType, code: ticketCode },
      }).catch(() => {});

      const billToken = signServiceBillAccessToken(ticketCode);
      const billUrl = `/support/bill/${encodeURIComponent(ticketCode)}?token=${encodeURIComponent(billToken)}`;

      return NextResponse.json({ success: true, code: ticketCode, ticket, billToken, billUrl });
    }

    if (action === 'TRACK') {
      const code = String(body.code || '').trim().toUpperCase();
      const phone = clean10(String(body.phone || ''));
      if (!code || phone.length < 10) {
        return NextResponse.json({ error: 'Ticket/Inquiry ID and 10-digit Mobile Number are required.' }, { status: 400 });
      }

      const ticket = await prisma.shopServiceTicket.findUnique({ where: { ticketCode: code } });
      if (ticket) {
        if (clean10(ticket.customerPhone) !== phone) {
          return NextResponse.json({ error: 'No matching record found for this ID and mobile number.' }, { status: 404 });
        }
        const billToken = signServiceBillAccessToken(ticket.ticketCode);
        const billUrl = `/support/bill/${encodeURIComponent(ticket.ticketCode)}?token=${encodeURIComponent(billToken)}`;
        return NextResponse.json({
          kind: 'SERVICE',
          record: {
            code: ticket.ticketCode,
            serviceType: ticket.serviceType,
            customerName: ticket.customerName,
            itemName: ticket.itemName,
            product: ticket.product,
            serialNumber: ticket.serialNumber,
            reportedProblem: ticket.reportedProblem,
            status: ticket.status,
            advanceRequired: ticket.advanceRequired,
            paidAmount: ticket.paidAmount,
            quotedAmount: ticket.quotedAmount,
            finalAmount: ticket.finalAmount,
            partsCost: ticket.partsCost,
            balance: Math.max(0, Number(ticket.finalAmount ?? ticket.quotedAmount ?? ticket.advanceRequired) - ticket.paidAmount),
            assignedToName: ticket.assignedToName,
            expectedCompletion: ticket.expectedCompletion,
            actualProblem: ticket.actualProblem,
            partsUsed: ticket.partsUsed,
            completedByName: ticket.completedByName,
            completedAt: ticket.completedAt,
            createdAt: ticket.createdAt,
            billToken,
            billUrl,
          },
        });
      }

      const inquiry = await prisma.shopInquiry.findUnique({ where: { inquiryCode: code } });
      if (inquiry) {
        if (clean10(inquiry.phone) !== phone) {
          return NextResponse.json({ error: 'No matching record found for this ID and mobile number.' }, { status: 404 });
        }
        return NextResponse.json({
          kind: 'INQUIRY',
          record: {
            code: inquiry.inquiryCode,
            name: inquiry.name,
            inquiryType: inquiry.inquiryType,
            itemName: inquiry.itemName,
            question: inquiry.question,
            status: inquiry.status,
            response: inquiry.response,
            handledByName: inquiry.handledByName,
            createdAt: inquiry.createdAt,
          },
        });
      }

      return NextResponse.json({ error: 'No matching record found for this ID and mobile number.' }, { status: 404 });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[SHOP SUPPORT PUBLIC ERROR]', err);
    return NextResponse.json({ error: 'Request failed.' }, { status: 500 });
  }
}
