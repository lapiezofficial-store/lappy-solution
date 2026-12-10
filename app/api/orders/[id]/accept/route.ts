import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { requireRiderSession, isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  const prefersRider = Boolean(req.headers.get('x-rider-token')) || req.url.includes('portal=rider');
  const directRiderAuth = requireRiderSession(req);
  const staffAuth = prefersRider && directRiderAuth.authorized ? { authorized: false as const } : hasManagerOrAdminSession(req);
  const riderAuth = staffAuth.authorized ? { authorized: false as const, riderId: undefined } : directRiderAuth;
  if (!staffAuth.authorized && !riderAuth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await params; // id can be db 'id' or 'orderId'
    const body = await req.json().catch(() => ({}));
    const riderId = staffAuth.authorized ? body?.riderId : riderAuth.riderId;

    if (!riderId) {
      return NextResponse.json({ error: 'Rider ID required' }, { status: 400 });
    }

    // Atomic transaction for Race Condition Protection
    const result = await prisma.$transaction(async (tx) => {
      // Find order by id or orderId
      const order = await tx.order.findFirst({
        where: {
          OR: [{ id: id }, { orderId: id }],
        },
      });

      if (!order) {
        throw new Error('ORDER_NOT_FOUND');
      }

      if (order.riderId) {
        throw new Error('ALREADY_TAKEN');
      }

      const rider = await tx.rider.findUnique({
        where: { id: riderId },
      });

      if (!rider) {
        throw new Error('RIDER_NOT_FOUND');
      }

      if (rider.isBlocked) {
        throw new Error('RIDER_BLOCKED');
      }

      // Assign to this rider & set status
      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          riderId: rider.id,
          orderStatus: 'Out For Delivery',
        },
      });

      return { order: updatedOrder, riderName: rider.name };
    });

    // Record in RiderActivity timeline
    await prisma.riderActivity.create({
      data: {
        riderId,
        orderId: result.order.orderId,
        activityType: 'ORDER_ACCEPTED',
        title: `Accepted Order #${result.order.orderId}`,
        description: `Order #${result.order.orderId} (${result.order.customerName}) accepted by rider. Status: Out For Delivery.`,
        metadata: JSON.stringify({
          orderId: result.order.orderId,
          customerName: result.order.customerName,
          customerPhone: result.order.phone,
          address: result.order.address,
          totalAmount: result.order.totalAmount,
        }),
      },
    }).catch(() => {});

    // 1. Notify Admin Panel
    await triggerPusherEvent('private-admin-channel', 'order-accepted', {
      orderId: result.order.orderId,
      dbId: result.order.id,
      riderId,
      riderName: result.riderName,
      status: 'Out For Delivery',
    });

    // 2. Remove from other riders' available list
    await triggerPusherEvent('private-riders-channel', 'order-taken', {
      orderId: result.order.orderId,
      dbId: result.order.id,
    });

    // 3. Notify Customer & cross-role dashboards
    await Promise.allSettled([
      notifyCustomerOnOrderUpdate({
        ...result.order,
        riderName: result.riderName,
      }, 'RIDER'),
      broadcastOrderLifecycleEvent('order-updated', {
        orderId: result.order.orderId,
        riderId,
        riderName: result.riderName,
        orderStatus: result.order.orderStatus,
      }),
    ]);

    return NextResponse.json({
      success: true,
      message: 'Order accepted successfully!',
      order: result.order,
    });
  } catch (error: any) {
    if (error.message === 'ALREADY_TAKEN') {
      return NextResponse.json({ error: 'This order has already been accepted by another rider.' }, { status: 409 });
    }
    if (error.message === 'RIDER_BLOCKED') {
      return NextResponse.json({ error: 'Rider account is blocked.' }, { status: 403 });
    }
    if (error.message === 'ORDER_NOT_FOUND') {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }
    console.error('Accept order error:', error);
    return NextResponse.json({ error: 'Failed to accept order: ' + error.message }, { status: 500 });
  }
}
