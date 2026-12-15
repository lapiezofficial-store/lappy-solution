import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { resolveAuthenticatedActor, writeAuditLog } from '@/lib/rbac';
import { syncAdminRevocationState } from '@/lib/adminAuth';
import { syncStaffRevocationState } from '@/lib/staffAuth';
import { normalizePhone10, signServiceBillAccessToken } from '@/lib/customerAuth';
import { notifyOpsAlert } from '@/lib/notificationService';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function nextCode(prefix: string): string {
  const rnd = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `${prefix}-${rnd}`;
}

function clean10(raw?: string | null): string {
  return normalizePhone10(raw) || String(raw || '').replace(/\D/g, '').slice(-10);
}

export async function GET(request: NextRequest) {
  await Promise.all([syncAdminRevocationState(), syncStaffRevocationState()]);
  const actor = await resolveAuthenticatedActor(request);
  if (!actor || actor.role === 'RIDER') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let effectiveRole: 'ADMIN' | 'MANAGER' | 'ENGINEER' | 'STAFF' = 'STAFF';
  if (actor.role === 'ADMIN') effectiveRole = 'ADMIN';
  else if (actor.role === 'MANAGER') effectiveRole = 'MANAGER';
  else if (actor.actorId) {
    const staffRec = await prisma.staffUser
      .findUnique({ where: { id: actor.actorId }, select: { role: true } })
      .catch(() => null);
    if (staffRec?.role === 'TECHNICIAN') effectiveRole = 'ENGINEER';
    else if (staffRec?.role === 'MANAGER') effectiveRole = 'MANAGER';
  }

  const isAdmin = effectiveRole === 'ADMIN';
  const isEngineer = effectiveRole === 'ENGINEER';

  const [inquiries, tickets, payments, activityLogs, staffList] = await Promise.all([
    isEngineer
      ? Promise.resolve([])
      : prisma.shopInquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.shopServiceTicket.findMany({
      where: isEngineer
        ? { OR: [{ assignedToId: actor.actorId }, { assignedToName: actor.actorName }] }
        : undefined,
      orderBy: { createdAt: 'desc' },
      take: 400,
    }),
    isEngineer
      ? Promise.resolve([])
      : prisma.shopServicePayment.findMany({ orderBy: { createdAt: 'desc' }, take: 400 }),
    isEngineer
      ? Promise.resolve([])
      : prisma.shopManagerActivityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 400 }),
    prisma.staffUser.findMany({
      where: { isActive: true, isBlocked: false },
      select: { id: true, staffCode: true, name: true, phone: true, role: true },
      orderBy: { name: 'asc' },
    }),
  ]);

  // Compute Admin Manager Summary
  const totalCollected = payments.reduce((sum, p) => sum + p.amount, 0);
  const cashCollected = payments.filter((p) => p.mode === 'Cash').reduce((sum, p) => sum + p.amount, 0);
  const upiCollected = payments.filter((p) => p.mode === 'UPI').reduce((sum, p) => sum + p.amount, 0);
  const cardBankCollected = payments
    .filter((p) => p.mode === 'Card' || p.mode === 'Bank')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalPartsCost = tickets.reduce((sum, t) => sum + Number(t.partsCost || 0), 0);
  const benchCount = tickets.filter((t) => t.serviceType === 'Bench').length;
  const homeCount = tickets.filter((t) => t.serviceType === 'Home').length;
  const completedCount = tickets.filter((t) => ['Completed', 'Delivered'].includes(t.status)).length;
  const pendingCount = tickets.filter((t) => !['Completed', 'Delivered', 'Cancelled'].includes(t.status)).length;

  const ticketsWithBillLinks = tickets.map((t) => {
    const billToken = signServiceBillAccessToken(t.ticketCode);
    return {
      ...t,
      billToken,
      billUrl: `/support/bill/${encodeURIComponent(t.ticketCode)}?token=${encodeURIComponent(billToken)}`,
    };
  });

  return NextResponse.json({
    actor: {
      role: effectiveRole,
      actorId: actor.actorId,
      actorCode: actor.actorCode,
      actorName: actor.actorName,
      isAdmin,
    },
    inquiries,
    tickets: ticketsWithBillLinks,
    payments,
    activityLogs,
    staffList,
    summary: {
      totalInquiries: inquiries.length,
      openInquiries: inquiries.filter((i) => i.status === 'New').length,
      totalTickets: tickets.length,
      benchCount,
      homeCount,
      completedCount,
      pendingCount,
      totalCollected: Number(totalCollected.toFixed(2)),
      cashCollected: Number(cashCollected.toFixed(2)),
      upiCollected: Number(upiCollected.toFixed(2)),
      cardBankCollected: Number(cardBankCollected.toFixed(2)),
      totalPartsCost: Number(totalPartsCost.toFixed(2)),
      netServiceRevenue: Number((totalCollected - totalPartsCost).toFixed(2)),
    },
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

  let effectiveRole: 'ADMIN' | 'MANAGER' | 'ENGINEER' | 'STAFF' = 'STAFF';
  if (actor.role === 'ADMIN') effectiveRole = 'ADMIN';
  else if (actor.role === 'MANAGER') effectiveRole = 'MANAGER';
  else if (actor.actorId) {
    const staffRec = await prisma.staffUser
      .findUnique({ where: { id: actor.actorId }, select: { role: true } })
      .catch(() => null);
    if (staffRec?.role === 'TECHNICIAN') effectiveRole = 'ENGINEER';
    else if (staffRec?.role === 'MANAGER') effectiveRole = 'MANAGER';
  }

  const isManagerOrAdmin = effectiveRole === 'ADMIN' || effectiveRole === 'MANAGER';

  try {
    const body = await request.json().catch(() => null);
    const action = typeof body?.action === 'string' ? body.action.trim() : '';

    if (action === 'RESPOND_INQUIRY') {
      if (effectiveRole === 'ENGINEER') {
        return NextResponse.json({ error: 'Only Staff/Manager/Admin can respond to inquiries.' }, { status: 403 });
      }
      const inq = await prisma.shopInquiry.findUnique({ where: { id: String(body.id || '') } });
      if (!inq) return NextResponse.json({ error: 'Inquiry not found.' }, { status: 404 });
      const responseText = String(body.response || '').trim();
      const status = body.status === 'Resolved' ? 'Resolved' : 'Responded';
      if (!responseText) return NextResponse.json({ error: 'Response text is required.' }, { status: 400 });

      const updated = await prisma.shopInquiry.update({
        where: { id: inq.id },
        data: {
          response: responseText,
          status,
          handledById: actor.actorId,
          handledByName: actor.actorName,
          handledByRole: effectiveRole,
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketCode: inq.inquiryCode,
          actorRole: effectiveRole,
          actorId: actor.actorId,
          actorName: actor.actorName,
          action: 'INQUIRY_HANDLED',
          summary: `${inq.inquiryCode} (${inq.name}) marked ${status}: ${responseText.slice(0, 120)}`,
        },
      });

      await writeAuditLog({
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: 'SHOP_INQUIRY_HANDLED',
        entityType: 'SHOP_INQUIRY',
        entityId: inq.inquiryCode,
        details: {
          customerName: inq.name,
          status,
          response: responseText.slice(0, 200),
          summary: `${inq.inquiryCode} (${inq.name}) marked ${status}: ${responseText.slice(0, 120)}`,
        },
      }).catch(() => {});

      await notifyOpsAlert({
        type: 'SYSTEM',
        title: `Shop Inquiry ${inq.inquiryCode} ${status}`,
        message: `${actor.actorName} (${effectiveRole}) replied to ${inq.name}: ${responseText.slice(0, 100)}`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'INQUIRY', code: inq.inquiryCode },
      }).catch(() => {});

      return NextResponse.json({ success: true, inquiry: updated });
    }

    if (action === 'CREATE_TICKET_AT_DESK') {
      if (effectiveRole === 'ENGINEER') {
        return NextResponse.json({ error: 'Only Staff/Manager/Admin can create service tickets.' }, { status: 403 });
      }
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
      const quotedAmount =
        body.quotedAmount !== undefined && body.quotedAmount !== '' ? Number(body.quotedAmount) : null;

      if (!customerName) return NextResponse.json({ error: 'Customer Name is required.' }, { status: 400 });
      if (phoneDigits.length < 10 || customerPhone.length < 10) {
        return NextResponse.json(
          { error: `Valid 10-digit Mobile Number is required (currently ${phoneDigits.length} digits).` },
          { status: 400 }
        );
      }
      if (!itemName || !product || !serialNumber || !customerAddress || !reportedProblem) {
        return NextResponse.json(
          { error: 'Item Name, Product, Serial Number, Address, and Problem are required.' },
          { status: 400 }
        );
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
          quotedAmount: quotedAmount !== null && Number.isFinite(quotedAmount) ? quotedAmount : null,
          managerId: isManagerOrAdmin ? actor.actorId : null,
          managerName: isManagerOrAdmin ? actor.actorName : null,
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketId: ticket.id,
          ticketCode,
          actorRole: effectiveRole,
          actorId: actor.actorId,
          actorName: actor.actorName,
          action: 'TICKET_CREATED',
          summary: `Created ${serviceType} ticket ${ticketCode} for ${customerName} (${itemName}, S/N: ${serialNumber})`,
        },
      });

      await writeAuditLog({
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: 'SHOP_SERVICE_TICKET_CREATED',
        entityType: 'SHOP_SERVICE',
        entityId: ticketCode,
        details: {
          serviceType,
          customerName,
          itemName,
          serialNumber,
          quotedAmount: ticket.quotedAmount,
          summary: `Created ${serviceType} ticket ${ticketCode} for ${customerName} (${itemName}, S/N: ${serialNumber})`,
        },
      }).catch(() => {});

      await notifyOpsAlert({
        type: 'SYSTEM',
        title: `New Shop ${serviceType} Service ${ticketCode}`,
        message: `${actor.actorName} (${effectiveRole}) created ${serviceType} ticket for ${customerName} — ${itemName}`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'SERVICE', serviceType, code: ticketCode },
      }).catch(() => {});

      return NextResponse.json({ success: true, ticket });
    }

    if (action === 'COLLECT_PAYMENT') {
      if (effectiveRole === 'ENGINEER') {
        return NextResponse.json({ error: 'Only Manager/Staff/Admin can collect payment.' }, { status: 403 });
      }
      const ticket = await prisma.shopServiceTicket.findUnique({ where: { id: String(body.ticketId || '') } });
      if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
      if (ticket.status === 'Cancelled') {
        return NextResponse.json({ error: 'Cannot collect payment on a cancelled ticket.' }, { status: 400 });
      }

      const amount = Number(body.amount);
      const mode = ['Cash', 'UPI', 'Card', 'Bank'].includes(String(body.mode)) ? String(body.mode) : 'Cash';
      const utrRef = typeof body.utrRef === 'string' ? body.utrRef.trim() : '';
      const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

      if (!Number.isFinite(amount) || amount <= 0) {
        return NextResponse.json({ error: 'Valid positive amount is required.' }, { status: 400 });
      }
      if (ticket.finalAmount !== null && ticket.finalAmount > 0) {
        const remaining = Number(Math.max(0, ticket.finalAmount - ticket.paidAmount).toFixed(2));
        if (remaining <= 0) {
          return NextResponse.json({ error: 'This ticket is already paid in full.' }, { status: 400 });
        }
        if (amount > remaining + 0.01) {
          return NextResponse.json({ error: `Amount exceeds remaining balance of ₹${remaining}.` }, { status: 400 });
        }
      }
      if (mode !== 'Cash' && !utrRef) {
        return NextResponse.json({ error: 'Transaction / UTR number is required for UPI, Card or Bank payments.' }, { status: 400 });
      }
      if (utrRef) {
        const dup = await prisma.shopServicePayment.findFirst({ where: { utrRef } });
        if (dup) {
          return NextResponse.json({ error: 'This UTR / Transaction reference was already used.' }, { status: 409 });
        }
      }

      const payment = await prisma.shopServicePayment.create({
        data: {
          receiptCode: nextCode('PAY'),
          ticketId: ticket.id,
          ticketCode: ticket.ticketCode,
          amount: Number(amount.toFixed(2)),
          mode,
          utrRef: utrRef || null,
          notes: notes || null,
          collectedById: actor.actorId,
          collectedByName: actor.actorName,
          collectedByRole: effectiveRole,
        },
      });

      const nextPaid = Number((ticket.paidAmount + amount).toFixed(2));
      const nextStatus =
        ticket.status === 'Quote Raised' && (ticket.serviceType === 'Bench' || nextPaid >= 590)
          ? 'Advance Paid'
          : ticket.status;

      const updated = await prisma.shopServiceTicket.update({
        where: { id: ticket.id },
        data: {
          paidAmount: nextPaid,
          status: nextStatus,
          managerId: isManagerOrAdmin ? actor.actorId : ticket.managerId,
          managerName: isManagerOrAdmin ? actor.actorName : ticket.managerName,
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketId: ticket.id,
          ticketCode: ticket.ticketCode,
          actorRole: effectiveRole,
          actorId: actor.actorId,
          actorName: actor.actorName,
          action: 'PAYMENT_COLLECTED',
          summary: `Collected ₹${amount} via ${mode}${utrRef ? ` (UTR: ${utrRef})` : ''} on ${ticket.ticketCode}`,
        },
      });

      await writeAuditLog({
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: 'SHOP_SERVICE_PAYMENT_COLLECTED',
        entityType: 'SHOP_SERVICE_PAYMENT',
        entityId: ticket.ticketCode,
        details: {
          receiptCode: payment.receiptCode,
          customerName: ticket.customerName,
          amount,
          mode,
          utrRef: utrRef || null,
          notes: notes || null,
          summary: `Collected ₹${amount} via ${mode}${utrRef ? ` (UTR: ${utrRef})` : ''} on ${ticket.ticketCode}`,
        },
      }).catch(() => {});

      await notifyOpsAlert({
        type: 'PAYMENT_STATUS',
        title: `Service Payment ${ticket.ticketCode}`,
        message: `₹${amount} collected via ${mode}${utrRef ? ` (UTR: ${utrRef})` : ''} by ${actor.actorName} (${effectiveRole}) for ${ticket.customerName}`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'PAYMENT', code: ticket.ticketCode, amount, mode },
      }).catch(() => {});

      return NextResponse.json({ success: true, payment, ticket: updated });
    }

    if (action === 'ASSIGN_ENGINEER') {
      if (!isManagerOrAdmin) {
        return NextResponse.json({ error: 'Only Manager or Admin can assign work to Staff/Engineer.' }, { status: 403 });
      }
      const ticket = await prisma.shopServiceTicket.findUnique({ where: { id: String(body.ticketId || '') } });
      if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });

      if (ticket.serviceType === 'Home' && ticket.paidAmount < 590) {
        return NextResponse.json(
          { error: 'Home service me ₹590 advance jama karna zaroori hai before assigning Engineer.' },
          { status: 400 }
        );
      }

      const assignedToId = typeof body.assignedToId === 'string' ? body.assignedToId.trim() : '';
      let assignedToName = String(body.assignedToName || '').trim();
      const expectedCompletion = String(body.expectedCompletion || '').trim();
      const quotedAmount =
        body.quotedAmount !== undefined && body.quotedAmount !== '' ? Number(body.quotedAmount) : ticket.quotedAmount;

      if (assignedToId) {
        const staffMember = await prisma.staffUser.findUnique({
          where: { id: assignedToId },
          select: { id: true, name: true },
        });
        if (staffMember) assignedToName = staffMember.name;
      }

      if (!assignedToName || !expectedCompletion) {
        return NextResponse.json({ error: 'Engineer/Staff name and expected completion date/time are required.' }, { status: 400 });
      }

      const updated = await prisma.shopServiceTicket.update({
        where: { id: ticket.id },
        data: {
          assignedToId: assignedToId || ticket.assignedToId,
          assignedToName,
          expectedCompletion,
          quotedAmount: quotedAmount !== null && Number.isFinite(quotedAmount) ? quotedAmount : ticket.quotedAmount,
          status: 'Assigned',
          managerId: actor.actorId,
          managerName: actor.actorName,
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketId: ticket.id,
          ticketCode: ticket.ticketCode,
          actorRole: effectiveRole,
          actorId: actor.actorId,
          actorName: actor.actorName,
          action: 'ENGINEER_ASSIGNED',
          summary: `Assigned ${ticket.ticketCode} to ${assignedToName} (Expected: ${expectedCompletion})`,
        },
      });

      await writeAuditLog({
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: 'SHOP_ENGINEER_ASSIGNED',
        entityType: 'SHOP_SERVICE',
        entityId: ticket.ticketCode,
        details: {
          customerName: ticket.customerName,
          assignedToName,
          expectedCompletion,
          quotedAmount: updated.quotedAmount,
          summary: `Assigned ${ticket.ticketCode} to ${assignedToName} (Expected: ${expectedCompletion})`,
        },
      }).catch(() => {});

      await notifyOpsAlert({
        type: 'SYSTEM',
        title: `Engineer Assigned ${ticket.ticketCode}`,
        message: `${ticket.customerName}'s ${ticket.itemName} assigned to ${assignedToName} by ${actor.actorName} (Expected: ${expectedCompletion})`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'ASSIGNMENT', code: ticket.ticketCode, assignedToName },
      }).catch(() => {});

      const billToken = signServiceBillAccessToken(updated.ticketCode);
      const billUrl = `/support/bill/${encodeURIComponent(updated.ticketCode)}?token=${encodeURIComponent(billToken)}`;

      return NextResponse.json({
        success: true,
        ticket: { ...updated, billToken, billUrl },
        billToken,
        billUrl,
      });
    }

    if (action === 'UPDATE_SERVICE_WORK') {
      const ticket = await prisma.shopServiceTicket.findUnique({ where: { id: String(body.ticketId || '') } });
      if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });

      if (
        effectiveRole === 'ENGINEER' &&
        ticket.assignedToId !== actor.actorId &&
        ticket.assignedToName !== actor.actorName
      ) {
        return NextResponse.json({ error: 'You can update only your assigned tickets.' }, { status: 403 });
      }

      const nextStatus = String(body.status || ticket.status).trim();
      const actualProblem =
        typeof body.actualProblem === 'string' ? body.actualProblem.trim() : ticket.actualProblem;
      const partsUsed = typeof body.partsUsed === 'string' ? body.partsUsed.trim() : ticket.partsUsed;
      const partsCost =
        body.partsCost !== undefined && body.partsCost !== '' ? Number(body.partsCost) : ticket.partsCost;
      const workSummary = typeof body.workSummary === 'string' ? body.workSummary.trim() : ticket.workSummary;
      const expectedCompletion =
        typeof body.expectedCompletion === 'string' && body.expectedCompletion.trim()
          ? body.expectedCompletion.trim()
          : ticket.expectedCompletion;
      const quotedAmount =
        body.quotedAmount !== undefined && body.quotedAmount !== '' ? Number(body.quotedAmount) : ticket.quotedAmount;
      const finalAmount =
        body.finalAmount !== undefined && body.finalAmount !== '' ? Number(body.finalAmount) : ticket.finalAmount;
      const completedByName =
        typeof body.completedByName === 'string' && body.completedByName.trim()
          ? body.completedByName.trim()
          : nextStatus === 'Completed' || nextStatus === 'Delivered'
            ? ticket.completedByName || ticket.assignedToName || actor.actorName
            : ticket.completedByName;

      const updated = await prisma.shopServiceTicket.update({
        where: { id: ticket.id },
        data: {
          status: nextStatus,
          actualProblem: actualProblem || null,
          partsUsed: partsUsed || null,
          partsCost: Number.isFinite(partsCost) && partsCost >= 0 ? partsCost : ticket.partsCost,
          workSummary: workSummary || null,
          expectedCompletion: expectedCompletion || null,
          quotedAmount: quotedAmount !== null && Number.isFinite(quotedAmount) ? quotedAmount : ticket.quotedAmount,
          finalAmount: finalAmount !== null && Number.isFinite(finalAmount) ? finalAmount : ticket.finalAmount,
          completedByName: completedByName || null,
          completedAt: nextStatus === 'Completed' && !ticket.completedAt ? new Date() : ticket.completedAt,
          deliveredAt: nextStatus === 'Delivered' && !ticket.deliveredAt ? new Date() : ticket.deliveredAt,
          managerId: isManagerOrAdmin ? actor.actorId : ticket.managerId,
          managerName: isManagerOrAdmin ? actor.actorName : ticket.managerName,
        },
      });

      await prisma.shopManagerActivityLog.create({
        data: {
          ticketId: ticket.id,
          ticketCode: ticket.ticketCode,
          actorRole: effectiveRole,
          actorId: actor.actorId,
          actorName: actor.actorName,
          action: 'WORK_UPDATED',
          summary: `${ticket.ticketCode} → ${nextStatus}${actualProblem ? ` | Problem: ${actualProblem}` : ''}${partsUsed ? ` | Parts: ${partsUsed}` : ''}${finalAmount !== null ? ` | Bill: ₹${finalAmount}` : ''}`,
          detailsJson: JSON.stringify({
            status: nextStatus,
            actualProblem,
            partsUsed,
            partsCost: updated.partsCost,
            finalAmount: updated.finalAmount,
            completedByName: updated.completedByName,
          }),
        },
      });

      await writeAuditLog({
        actorRole: actor.role,
        actorId: actor.actorId,
        actorName: actor.actorName,
        action: 'SHOP_SERVICE_WORK_UPDATED',
        entityType: 'SHOP_SERVICE',
        entityId: ticket.ticketCode,
        details: {
          status: nextStatus,
          actualProblem,
          partsUsed,
          partsCost: updated.partsCost,
          finalAmount: updated.finalAmount,
          completedByName: updated.completedByName,
          summary: `${ticket.ticketCode} → ${nextStatus}${actualProblem ? ` | Problem: ${actualProblem}` : ''}${partsUsed ? ` | Parts: ${partsUsed}` : ''}${finalAmount !== null ? ` | Bill: ₹${finalAmount}` : ''}`,
        },
      }).catch(() => {});

      await notifyOpsAlert({
        type: 'SYSTEM',
        title: `Shop Service ${ticket.ticketCode} — ${nextStatus}`,
        message: `${actor.actorName} (${effectiveRole}) updated ${ticket.itemName}${actualProblem ? ` · Problem: ${actualProblem}` : ''}${finalAmount !== null ? ` · Bill: ₹${finalAmount}` : ''}`,
        link: '/admin?tab=support',
        metadata: { category: 'SHOP_SUPPORT', kind: 'WORK_UPDATE', code: ticket.ticketCode, status: nextStatus },
      }).catch(() => {});

      const billToken = signServiceBillAccessToken(updated.ticketCode);
      const billUrl = `/support/bill/${encodeURIComponent(updated.ticketCode)}?token=${encodeURIComponent(billToken)}`;

      return NextResponse.json({
        success: true,
        ticket: { ...updated, billToken, billUrl },
        billToken,
        billUrl,
      });
    }

    return NextResponse.json({ error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    console.error('[SHOP SUPPORT OPS ERROR]', err);
    return NextResponse.json({ error: 'Operation failed.' }, { status: 500 });
  }
}
