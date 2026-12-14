import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function nextCode(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

export async function GET(req: NextRequest) {
  if (!hasAdminSession(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner Admin access required' }, { status: 401 });
  }

  try {
    const [auditLogsRaw, shopActivities, inquiries, tickets, payments, expenses, managers] = await Promise.all([
      prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
      prisma.shopManagerActivityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
      prisma.shopInquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
      prisma.shopServiceTicket.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
      prisma.shopServicePayment.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }),
      prisma.expenseRecord.findMany({ orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }], take: 300 }),
      prisma.staffUser.findMany({
        where: { role: 'MANAGER' },
        select: { id: true, staffCode: true, name: true, phone: true, isActive: true, isBlocked: true, lastActiveAt: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const auditLogs = auditLogsRaw.map((log) => {
      let details: Record<string, unknown> | null = null;
      if (log.detailsJson) {
        try {
          details = JSON.parse(log.detailsJson) as Record<string, unknown>;
        } catch {
          details = null;
        }
      }
      return { ...log, details };
    });

    return NextResponse.json({
      success: true,
      auditLogs,
      shopActivities,
      inquiries,
      tickets,
      payments,
      expenses,
      managers,
      summary: {
        totalAuditLogs: auditLogs.length,
        totalShopActivities: shopActivities.length,
        totalInquiries: inquiries.length,
        totalTickets: tickets.length,
        totalPayments: payments.length,
        totalExpenses: expenses.length,
        expensesAmount: expenses.reduce((s, e) => s + Number(e.amount || 0), 0),
        serviceCollected: payments.reduce((s, p) => s + Number(p.amount || 0), 0),
        activeManagers: managers.filter((m) => m.isActive && !m.isBlocked).length,
      },
    });
  } catch (err) {
    console.error('[ADMIN MANAGER ACTIVITY GET ERROR]', err);
    return NextResponse.json({ error: 'Failed to load manager activity.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  if (!hasAdminSession(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner Admin access required' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const entity = typeof body?.entity === 'string' ? body.entity.trim().toUpperCase() : '';

    if (entity === 'AUDIT_LOG') {
      const action = String(body.action || 'ADMIN_NOTE').trim().toUpperCase();
      const actorName = String(body.actorName || 'Admin').trim();
      const actorRole = String(body.actorRole || 'ADMIN').trim().toUpperCase();
      const entityType = String(body.entityType || 'MANAGER_MONITOR').trim().toUpperCase();
      const entityId = body.entityId ? String(body.entityId).trim() : 'MANUAL';
      const summary = String(body.summary || '').trim();
      if (!summary) return NextResponse.json({ error: 'Summary / details required.' }, { status: 400 });

      const log = await prisma.auditLog.create({
        data: {
          actorRole,
          actorId: 'ADMIN',
          actorName,
          action,
          entityType,
          entityId,
          detailsJson: JSON.stringify({ summary, createdByAdmin: true }),
        },
      });
      return NextResponse.json({ success: true, log });
    }

    if (entity === 'SHOP_LOG') {
      const action = String(body.action || 'ADMIN_ENTRY').trim().toUpperCase();
      const actorName = String(body.actorName || 'Admin').trim();
      const actorRole = String(body.actorRole || 'ADMIN').trim().toUpperCase();
      const ticketCode = body.ticketCode ? String(body.ticketCode).trim().toUpperCase() : null;
      const summary = String(body.summary || '').trim();
      if (!summary) return NextResponse.json({ error: 'Activity summary is required.' }, { status: 400 });

      const log = await prisma.shopManagerActivityLog.create({
        data: { ticketCode, actorRole, actorId: 'ADMIN', actorName, action, summary },
      });
      return NextResponse.json({ success: true, log });
    }

    if (entity === 'EXPENSE') {
      const title = String(body.title || '').trim();
      const amount = Number(body.amount || 0);
      const reason = String(body.reason || body.notes || '').trim();
      const category = String(body.category || 'Operations').trim();
      const paymentMode = ['CASH', 'UPI', 'BANK'].includes(String(body.paymentMode || '').toUpperCase())
        ? String(body.paymentMode).toUpperCase()
        : 'CASH';
      const expenseDate = String(body.expenseDate || new Date().toISOString().slice(0, 10)).trim();
      const recordedByName = String(body.recordedByName || 'Admin').trim();
      if (!title || isNaN(amount) || amount <= 0 || !reason) {
        return NextResponse.json({ error: 'Title, positive amount, and reason are required.' }, { status: 400 });
      }
      const expense = await prisma.expenseRecord.create({
        data: {
          title,
          category,
          amount,
          paymentMode,
          expenseDate,
          notes: reason,
          recordedById: 'ADMIN',
          recordedByName,
        },
      });
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Admin',
        action: 'ADMIN_CREATE_EXPENSE',
        entityType: 'EXPENSE',
        entityId: expense.id,
        details: { title, category, amount, paymentMode, reason, recordedByName },
      }).catch(() => {});
      return NextResponse.json({ success: true, expense });
    }

    if (entity === 'INQUIRY') {
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
      const inquiryType = String(body.inquiryType || 'Product').trim();
      const itemName = body.itemName ? String(body.itemName).trim() : null;
      const question = String(body.question || '').trim();
      const response = String(body.response || '').trim();
      const status = String(body.status || 'New').trim();
      if (!name || phone.length < 10 || !question) {
        return NextResponse.json({ error: 'Name, 10-digit phone, and question are required.' }, { status: 400 });
      }
      const inquiry = await prisma.shopInquiry.create({
        data: {
          inquiryCode: nextCode('INQ'),
          name,
          phone,
          inquiryType,
          itemName,
          question,
          response,
          status,
          handledById: response ? 'ADMIN' : null,
          handledByName: response ? 'Admin' : null,
          handledByRole: response ? 'ADMIN' : null,
        },
      });
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Admin',
        action: 'ADMIN_CREATE_INQUIRY',
        entityType: 'SHOP_INQUIRY',
        entityId: inquiry.inquiryCode,
        details: { name, inquiryType, status, summary: `Admin created inquiry ${inquiry.inquiryCode}` },
      }).catch(() => {});
      return NextResponse.json({ success: true, inquiry });
    }

    if (entity === 'TICKET') {
      const serviceType = body.serviceType === 'Home' ? 'Home' : 'Bench';
      const customerName = String(body.customerName || '').trim();
      const customerPhone = String(body.customerPhone || '').replace(/\D/g, '').slice(-10);
      const customerAddress = String(body.customerAddress || 'Showroom Counter').trim();
      const serialNumber = String(body.serialNumber || 'N/A').trim();
      const itemName = String(body.itemName || '').trim();
      const product = String(body.product || 'Laptop').trim();
      const reportedProblem = String(body.reportedProblem || '').trim();
      const quotedAmount =
        body.quotedAmount !== undefined && body.quotedAmount !== '' ? Number(body.quotedAmount) : null;
      if (!customerName || customerPhone.length < 10 || !itemName || !reportedProblem) {
        return NextResponse.json(
          { error: 'Customer name, 10-digit phone, item name, and problem are required.' },
          { status: 400 }
        );
      }
      const ticketCode = nextCode(serviceType === 'Home' ? 'HS' : 'BS');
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
          status: String(body.status || 'Quote Raised').trim(),
          advanceRequired: serviceType === 'Home' ? 590 : 0,
          quotedAmount: quotedAmount !== null && Number.isFinite(quotedAmount) ? quotedAmount : null,
          assignedToName: body.assignedToName ? String(body.assignedToName).trim() : null,
          managerId: 'ADMIN',
          managerName: 'Admin',
        },
      });
      await prisma.shopManagerActivityLog.create({
        data: {
          ticketId: ticket.id,
          ticketCode,
          actorRole: 'ADMIN',
          actorId: 'ADMIN',
          actorName: 'Admin',
          action: 'TICKET_CREATED',
          summary: `Admin created ${serviceType} ticket ${ticketCode} for ${customerName} (${itemName})`,
        },
      });
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Admin',
        action: 'ADMIN_CREATE_TICKET',
        entityType: 'SHOP_SERVICE',
        entityId: ticketCode,
        details: { customerName, itemName, serviceType, summary: `Admin created ${ticketCode}` },
      }).catch(() => {});
      return NextResponse.json({ success: true, ticket });
    }

    return NextResponse.json({ error: 'Unsupported entity.' }, { status: 400 });
  } catch (err) {
    console.error('[ADMIN MANAGER ACTIVITY POST ERROR]', err);
    return NextResponse.json({ error: 'Create failed.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  if (!hasAdminSession(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner Admin access required' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const entity = typeof body?.entity === 'string' ? body.entity.trim().toUpperCase() : '';
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) return NextResponse.json({ error: 'Record ID required.' }, { status: 400 });

    if (entity === 'AUDIT_LOG') {
      const existing = await prisma.auditLog.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Audit log not found.' }, { status: 404 });
      let detailsObj: Record<string, unknown> = {};
      if (existing.detailsJson) {
        try {
          detailsObj = JSON.parse(existing.detailsJson) as Record<string, unknown>;
        } catch {
          detailsObj = {};
        }
      }
      if (typeof body.summary === 'string') detailsObj.summary = body.summary.trim();
      const updated = await prisma.auditLog.update({
        where: { id },
        data: {
          ...(typeof body.action === 'string' && body.action.trim() ? { action: body.action.trim().toUpperCase() } : {}),
          ...(typeof body.actorName === 'string' && body.actorName.trim() ? { actorName: body.actorName.trim() } : {}),
          ...(typeof body.entityType === 'string' && body.entityType.trim() ? { entityType: body.entityType.trim().toUpperCase() } : {}),
          ...(body.entityId !== undefined ? { entityId: String(body.entityId || '').trim() || 'MANUAL' } : {}),
          detailsJson: JSON.stringify(detailsObj),
        },
      });
      return NextResponse.json({ success: true, log: updated });
    }

    if (entity === 'SHOP_LOG') {
      const updated = await prisma.shopManagerActivityLog.update({
        where: { id },
        data: {
          ...(typeof body.action === 'string' && body.action.trim() ? { action: body.action.trim().toUpperCase() } : {}),
          ...(typeof body.actorName === 'string' && body.actorName.trim() ? { actorName: body.actorName.trim() } : {}),
          ...(body.ticketCode !== undefined ? { ticketCode: body.ticketCode ? String(body.ticketCode).trim() : null } : {}),
          ...(typeof body.summary === 'string' ? { summary: body.summary.trim() } : {}),
        },
      });
      return NextResponse.json({ success: true, log: updated });
    }

    if (entity === 'EXPENSE') {
      const updated = await prisma.expenseRecord.update({
        where: { id },
        data: {
          ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(typeof body.category === 'string' && body.category.trim() ? { category: body.category.trim() } : {}),
          ...(body.amount !== undefined && Number(body.amount) > 0 ? { amount: Number(body.amount) } : {}),
          ...(typeof body.paymentMode === 'string' ? { paymentMode: body.paymentMode.trim().toUpperCase() } : {}),
          ...(typeof body.expenseDate === 'string' && body.expenseDate.trim() ? { expenseDate: body.expenseDate.trim() } : {}),
          ...(body.reason !== undefined || body.notes !== undefined
            ? { notes: String(body.reason ?? body.notes ?? '').trim() }
            : {}),
        },
      });
      return NextResponse.json({ success: true, expense: updated });
    }

    if (entity === 'INQUIRY') {
      const updated = await prisma.shopInquiry.update({
        where: { id },
        data: {
          ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
          ...(typeof body.phone === 'string' && body.phone.trim() ? { phone: body.phone.replace(/\D/g, '').slice(-10) } : {}),
          ...(typeof body.inquiryType === 'string' ? { inquiryType: body.inquiryType.trim() } : {}),
          ...(body.itemName !== undefined ? { itemName: body.itemName ? String(body.itemName).trim() : null } : {}),
          ...(typeof body.question === 'string' ? { question: body.question.trim() } : {}),
          ...(typeof body.response === 'string' ? { response: body.response.trim() } : {}),
          ...(typeof body.status === 'string' && body.status.trim() ? { status: body.status.trim() } : {}),
        },
      });
      return NextResponse.json({ success: true, inquiry: updated });
    }

    if (entity === 'TICKET') {
      const numOrUndef = (v: unknown) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
      const updated = await prisma.shopServiceTicket.update({
        where: { id },
        data: {
          ...(body.serviceType === 'Home' || body.serviceType === 'Bench' ? { serviceType: body.serviceType } : {}),
          ...(typeof body.customerName === 'string' && body.customerName.trim() ? { customerName: body.customerName.trim() } : {}),
          ...(typeof body.customerPhone === 'string' && body.customerPhone.trim()
            ? { customerPhone: body.customerPhone.replace(/\D/g, '').slice(-10) }
            : {}),
          ...(typeof body.customerAddress === 'string' ? { customerAddress: body.customerAddress.trim() } : {}),
          ...(typeof body.serialNumber === 'string' ? { serialNumber: body.serialNumber.trim() } : {}),
          ...(typeof body.itemName === 'string' ? { itemName: body.itemName.trim() } : {}),
          ...(typeof body.product === 'string' ? { product: body.product.trim() } : {}),
          ...(typeof body.reportedProblem === 'string' ? { reportedProblem: body.reportedProblem.trim() } : {}),
          ...(body.actualProblem !== undefined ? { actualProblem: body.actualProblem ? String(body.actualProblem).trim() : null } : {}),
          ...(body.partsUsed !== undefined ? { partsUsed: body.partsUsed ? String(body.partsUsed).trim() : null } : {}),
          ...(numOrUndef(body.partsCost) !== undefined ? { partsCost: numOrUndef(body.partsCost) } : {}),
          ...(numOrUndef(body.quotedAmount) !== undefined ? { quotedAmount: numOrUndef(body.quotedAmount) } : {}),
          ...(numOrUndef(body.finalAmount) !== undefined ? { finalAmount: numOrUndef(body.finalAmount) } : {}),
          ...(numOrUndef(body.paidAmount) !== undefined ? { paidAmount: numOrUndef(body.paidAmount) } : {}),
          ...(typeof body.status === 'string' && body.status.trim() ? { status: body.status.trim() } : {}),
          ...(body.assignedToName !== undefined ? { assignedToName: body.assignedToName ? String(body.assignedToName).trim() : null } : {}),
          ...(body.expectedCompletion !== undefined
            ? { expectedCompletion: body.expectedCompletion ? String(body.expectedCompletion).trim() : null }
            : {}),
          ...(body.workSummary !== undefined ? { workSummary: body.workSummary ? String(body.workSummary).trim() : null } : {}),
        },
      });
      return NextResponse.json({ success: true, ticket: updated });
    }

    if (entity === 'PAYMENT') {
      const updated = await prisma.shopServicePayment.update({
        where: { id },
        data: {
          ...(body.amount !== undefined && Number(body.amount) > 0 ? { amount: Number(body.amount) } : {}),
          ...(typeof body.mode === 'string' && body.mode.trim() ? { mode: body.mode.trim() } : {}),
          ...(body.utrRef !== undefined ? { utrRef: body.utrRef ? String(body.utrRef).trim() : null } : {}),
          ...(body.notes !== undefined ? { notes: body.notes ? String(body.notes).trim() : null } : {}),
        },
      });
      return NextResponse.json({ success: true, payment: updated });
    }

    return NextResponse.json({ error: 'Unsupported entity.' }, { status: 400 });
  } catch (err) {
    console.error('[ADMIN MANAGER ACTIVITY PATCH ERROR]', err);
    return NextResponse.json({ error: 'Update failed.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  if (!hasAdminSession(req)) {
    return NextResponse.json({ error: 'Unauthorized: Owner Admin access required' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const entity = String(searchParams.get('entity') || '').trim().toUpperCase();
    const id = String(searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID required.' }, { status: 400 });

    if (entity === 'AUDIT_LOG') {
      await prisma.auditLog.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }
    if (entity === 'SHOP_LOG') {
      await prisma.shopManagerActivityLog.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }
    if (entity === 'EXPENSE') {
      await prisma.expenseRecord.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }
    if (entity === 'INQUIRY') {
      await prisma.shopInquiry.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }
    if (entity === 'TICKET') {
      await prisma.$transaction([
        prisma.shopServicePayment.deleteMany({ where: { ticketId: id } }),
        prisma.shopManagerActivityLog.deleteMany({ where: { ticketId: id } }),
        prisma.shopServiceTicket.delete({ where: { id } }),
      ]);
      return NextResponse.json({ success: true });
    }
    if (entity === 'PAYMENT') {
      const existing = await prisma.shopServicePayment.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ error: 'Payment not found.' }, { status: 404 });
      await prisma.shopServicePayment.delete({ where: { id } });
      const remaining = await prisma.shopServicePayment.aggregate({
        where: { ticketId: existing.ticketId },
        _sum: { amount: true },
      });
      await prisma.shopServiceTicket.update({
        where: { id: existing.ticketId },
        data: { paidAmount: Number((remaining._sum.amount || 0).toFixed(2)) },
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unsupported entity.' }, { status: 400 });
  } catch (err) {
    console.error('[ADMIN MANAGER ACTIVITY DELETE ERROR]', err);
    return NextResponse.json({ error: 'Delete failed.' }, { status: 500 });
  }
}
