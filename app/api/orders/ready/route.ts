import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { requireRiderSession, isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';

// GET: Fetch available ready orders for riders / manager / admin
export async function GET(req: Request) {
  if (!hasManagerOrAdminSession(req).authorized && !requireRiderSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const candidates = await prisma.order.findMany({
      where: {
        orderStatus: { in: ['Ready', 'READY', 'Packed', 'PACKED', 'Ready for Pickup'] },
        riderId: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const readyOrders = candidates.filter((o) => {
      const pm = (o.paymentMethod || '').toLowerCase();
      const addr = (o.address || '').toLowerCase();
      return (
        !pm.includes('pickup') &&
        !pm.includes('counter') &&
        !addr.includes('store pickup') &&
        !addr.includes('counter pickup')
      );
    });

    return NextResponse.json(readyOrders);
  } catch (error: any) {
    console.error('Error fetching ready orders:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}

// POST: Mark order as READY from Admin/Staff and broadcast to riders
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized: Manager or Admin access required' }, { status: 403 });
  }
  try {
    const { orderId } = await req.json();

    const order = await prisma.order.update({
      where: { orderId: orderId },
      data: {
        orderStatus: 'Ready',
      },
    });

    // Notify all online riders
    await triggerPusherEvent('riders-channel', 'new-order', {
      id: order.id,
      orderId: order.orderId,
      customerName: order.customerName,
      phone: order.phone,
      address: order.address,
      totalAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      createdAt: order.createdAt,
    });

    await Promise.allSettled([
      notifyCustomerOnOrderUpdate(order, 'STATUS'),
      broadcastOrderLifecycleEvent('order-updated', {
        orderId: order.orderId,
        orderStatus: order.orderStatus,
      }),
    ]);

    return NextResponse.json({ success: true, order });
  } catch (error: any) {
    console.error('Error setting order to ready:', error);
    return NextResponse.json({ error: 'Failed to mark ready: ' + error.message }, { status: 500 });
  }
}
