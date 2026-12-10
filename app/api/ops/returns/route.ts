import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const returnsList = await prisma.returnRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ success: true, returns: returnsList });
  } catch {
    return NextResponse.json({ error: 'Failed to load returns.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const reason = String(body.reason || '').trim();
    if (!orderId || !reason) {
      return NextResponse.json({ error: 'Order ID and reason are required.' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: { OR: [{ orderId }, { id: orderId }] },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    const activeReturn = await prisma.returnRequest.findFirst({
      where: { orderId: order.orderId, status: { not: 'REJECTED' } },
      select: { returnNumber: true, status: true },
    });
    if (activeReturn) {
      return NextResponse.json(
        { error: `An active return/refund request (#${activeReturn.returnNumber}) already exists for this order.` },
        { status: 409 }
      );
    }

    const reqTypeUpper = ['RETURN', 'EXCHANGE', 'FAILED_DELIVERY'].includes(String(body.returnType || '').toUpperCase())
      ? String(body.returnType).toUpperCase()
      : 'RETURN';
    if (reqTypeUpper === 'RETURN' && order.orderStatus === 'Cancelled') {
      return NextResponse.json({ error: 'Cannot create a refund return for an already cancelled order.' }, { status: 409 });
    }

    const returnNumber = `RET-${Date.now().toString().slice(-6)}`;
    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.returnRequest.create({
        data: {
          returnNumber,
          orderId: order.orderId,
          customerName: order.customerName,
          customerPhone: order.phone,
          returnType: ['RETURN', 'EXCHANGE', 'FAILED_DELIVERY'].includes(String(body.returnType || '').toUpperCase())
            ? String(body.returnType).toUpperCase()
            : 'RETURN',
          reason,
          itemsJson: order.itemsJson,
          refundAmount: Math.min(Number(order.totalAmount || 0), Math.max(0, Number(body.refundAmount ?? order.totalAmount) || 0)),
          status: auth.actor.role === 'STAFF' ? 'RECEIVED_BY_STAFF' : 'REQUESTED',
          receivedById: auth.actor.role === 'STAFF' ? auth.actor.actorId : null,
          receivedByName: auth.actor.role === 'STAFF' ? auth.actor.actorName : null,
          notes: body.notes ? String(body.notes).trim() : null,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          returnStatus: auth.actor.role === 'STAFF' ? 'RETURNED_TO_STORE' : 'RETURN_REQUESTED',
        },
      });
      return created;
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'CREATE_RETURN_REQUEST',
      entityType: 'RETURN',
      entityId: record.returnNumber,
      details: { orderId: order.orderId, reason },
    });

    return NextResponse.json({ success: true, returnRequest: record });
  } catch {
    return NextResponse.json({ error: 'Failed to create return request.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    const action = String(body.action || '').toLowerCase();

    const existing = await prisma.returnRequest.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Return request not found.' }, { status: 404 });
    }

    if (action === 'receive') {
      const updated = await prisma.$transaction(async (tx) => {
        const ret = await tx.returnRequest.update({
          where: { id },
          data: {
            status: 'RECEIVED_BY_STAFF',
            receivedById: auth.actor.actorId,
            receivedByName: auth.actor.actorName,
            notes: body.notes ? String(body.notes).trim() : existing.notes,
          },
        });
        await tx.order.updateMany({
          where: { orderId: existing.orderId },
          data: { returnStatus: 'RETURNED_TO_STORE' },
        });
        return ret;
      });
      await writeAuditLog({
        actorRole: auth.actor.role,
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: 'RECEIVE_RETURN_STOCK',
        entityType: 'RETURN',
        entityId: existing.returnNumber,
      });
      return NextResponse.json({ success: true, returnRequest: updated });
    }

    if (action === 'approve' || action === 'reject' || action === 'exchange') {
      if (auth.actor.role === 'STAFF' || !auth.actor.permissions.approve_refunds) {
        return NextResponse.json(
          { error: 'Permission required to approve returns or refunds.' },
          { status: 403 }
        );
      }
      if (['APPROVED', 'REJECTED', 'EXCHANGED'].includes(existing.status)) {
        return NextResponse.json(
          { error: `Return request is already finalized (${existing.status}).` },
          { status: 409 }
        );
      }

      const nextStatus =
        action === 'reject' ? 'REJECTED' : action === 'exchange' ? 'EXCHANGED' : 'APPROVED';

      const updated = await prisma.$transaction(async (tx) => {
        const ret = await tx.returnRequest.update({
          where: { id },
          data: {
            status: nextStatus,
            approvedById: auth.actor.actorId,
            approvedByName: auth.actor.actorName,
            notes: body.notes ? String(body.notes).trim() : existing.notes,
          },
        });

        if (nextStatus === 'APPROVED') {
          const order = await tx.order.findFirst({ where: { orderId: existing.orderId } });
          if (order && order.inventoryStatus !== 'restored') {
            let items: Array<{ id?: string; productId?: string; quantity?: number }> = [];
            try {
              items = JSON.parse(order.itemsJson);
            } catch {}
            for (const it of items) {
              const pid = it.productId || it.id;
              const qty = Math.max(1, Number(it.quantity) || 1);
              if (pid) {
                await tx.product.updateMany({
                  where: { id: pid },
                  data: { stockQuantity: { increment: qty }, inStock: true },
                });
              }
            }
            await tx.order.update({
              where: { id: order.id },
              data: {
                returnStatus: 'REFUND_APPROVED',
                inventoryStatus: 'restored',
              },
            });
          }
        }
        return ret;
      });

      await writeAuditLog({
        actorRole: auth.actor.role,
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: `RETURN_${nextStatus}`,
        entityType: 'RETURN',
        entityId: existing.returnNumber,
        details: { orderId: existing.orderId, refundAmount: existing.refundAmount },
      });

      return NextResponse.json({ success: true, returnRequest: updated });
    }

    return NextResponse.json({ error: 'Invalid return action.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Failed to update return request.' }, { status: 500 });
  }
}

