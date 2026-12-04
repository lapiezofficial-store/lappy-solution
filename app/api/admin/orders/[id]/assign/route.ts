import { after, NextResponse } from 'next/server';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { writeAuditLog } from '@/lib/rbac';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || (body.riderId !== null && typeof body.riderId !== 'string')) {
      return NextResponse.json({ error: 'Select a valid rider.' }, { status: 400 });
    }
    const riderId = body.riderId?.trim() || null;

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ id }, { orderId: id }],
      },
      select: { id: true, orderStatus: true, updatedAt: true },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }
    if (['Delivered', 'Cancelled'].includes(order.orderStatus)) {
      return NextResponse.json({ error: 'This order is already closed.' }, { status: 409 });
    }

    if (!riderId) {
      // Unassign rider
      const updated = await prisma.order.update({
        where: { id: order.id, updatedAt: order.updatedAt },
        data: {
          riderId: null,
          orderStatus: 'Ready',
        },
      });
      after(() => broadcastOrderLifecycleEvent('order-updated', {
        orderId: updated.orderId,
        riderId: null,
        orderStatus: updated.orderStatus,
      }));
      return NextResponse.json({ success: true, message: 'Rider unassigned', order: updated });
    }

    const rider = await prisma.rider.findUnique({
      where: { id: riderId },
      select: { id: true, name: true, phone: true, isBlocked: true, approvalStatus: true },
    });

    if (!rider) {
      return NextResponse.json({ error: 'Rider not found' }, { status: 404 });
    }

    if (rider.isBlocked || rider.approvalStatus !== 'APPROVED') {
      return NextResponse.json({ error: 'This rider is unavailable for assignment.' }, { status: 400 });
    }

    const updatedOrder = await prisma.order.update({
      where: { id: order.id, updatedAt: order.updatedAt },
      data: {
        riderId: rider.id,
        orderStatus: 'Out For Delivery',
      },
    });

    after(async () => {
      await Promise.allSettled([
        triggerPusherEvent('riders-channel', 'order-assigned', {
          orderId: updatedOrder.orderId,
          riderId: rider.id,
          customerName: updatedOrder.customerName,
          address: updatedOrder.address,
        }),
        triggerPusherEvent('admin-channel', 'order-updated', {
          orderId: updatedOrder.orderId,
          riderId: rider.id,
          riderName: rider.name,
        }),
        notifyCustomerOnOrderUpdate({
          ...updatedOrder,
          riderName: rider.name,
        }, 'RIDER'),
        broadcastOrderLifecycleEvent('order-updated', {
          orderId: updatedOrder.orderId,
          riderId: rider.id,
          riderName: rider.name,
          orderStatus: updatedOrder.orderStatus,
        }),
        writeAuditLog({
          actorRole: 'ADMIN',
          actorId: 'admin',
          actorName: 'Admin',
          action: 'ASSIGN_RIDER',
          entityType: 'ORDER',
          entityId: updatedOrder.orderId,
          details: { riderId: rider.id, riderName: rider.name, orderStatus: updatedOrder.orderStatus },
        }),
      ]);
    });

    return NextResponse.json({
      success: true,
      message: `Order #${updatedOrder.orderId} assigned to rider ${rider.name}!`,
      order: updatedOrder,
      rider: { id: rider.id, name: rider.name, phone: rider.phone },
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025') {
      return NextResponse.json({ error: 'The order changed. Refresh and try again.' }, { status: 409 });
    }
    console.error('Assign rider error:', error);
    return NextResponse.json(
      { error: sanitizeDbErrorMessage(error, 'Failed to assign rider. Please try again.') },
      { status: 500 }
    );
  }
}
