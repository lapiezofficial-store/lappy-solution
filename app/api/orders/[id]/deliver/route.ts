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
  const managerAuth = prefersRider && directRiderAuth.authorized ? { authorized: false as const } : hasManagerOrAdminSession(req);
  const riderAuth = managerAuth.authorized ? { authorized: false as const, riderId: undefined } : directRiderAuth;
  if (!managerAuth.authorized && !riderAuth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: {
          OR: [{ id: id }, { orderId: id }],
        },
      });

      if (!order) {
        throw new Error('ORDER_NOT_FOUND');
      }

      if (order.orderStatus === 'Delivered') {
        throw new Error('ALREADY_DELIVERED');
      }

      if (!order.riderId) {
        throw new Error('NO_RIDER_ASSIGNED');
      }

      if (!managerAuth.authorized && order.riderId !== riderAuth.riderId) {
        throw new Error('FORBIDDEN_RIDER');
      }

      // Strictly use Rider's configured commissionPerOrder rate from DB (never trust client payoutAmount)
      const assignedRider = await tx.rider.findUnique({
        where: { id: order.riderId },
        select: { commissionPerOrder: true },
      });
      const earnedAmount = Number(assignedRider?.commissionPerOrder) || 25;

      // Mark order delivered
      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          orderStatus: 'Delivered',
          paymentStatus: order.paymentMethod === 'COD' ? 'Paid' : order.paymentStatus,
          deliveredAt: new Date(),
        },
      });

      // Add commission to Rider wallet & update lastDeliveryAt
      const updatedRider = await tx.rider.update({
        where: { id: order.riderId },
        data: {
          walletBalance: { increment: earnedAmount },
          lastDeliveryAt: new Date(),
        },
      });

      return { order: updatedOrder, rider: updatedRider, earned: earnedAmount };
    });

    // Record in RiderActivity timeline
    await prisma.riderActivity.create({
      data: {
        riderId: result.rider.id,
        orderId: result.order.orderId,
        activityType: 'ORDER_DELIVERED',
        title: `Delivered Order #${result.order.orderId}`,
        description: `Order #${result.order.orderId} delivered successfully. Commission: +₹${result.earned}. Payment: ${result.order.paymentMethod} (${result.order.paymentStatus}).`,
        metadata: JSON.stringify({
          orderId: result.order.orderId,
          customerName: result.order.customerName,
          totalAmount: result.order.totalAmount,
          commissionEarned: result.earned,
          newWalletBalance: result.rider.walletBalance,
        }),
      },
    }).catch(() => {});

    // Notify Admin Panel
    await triggerPusherEvent('private-admin-channel', 'order-delivered', {
      orderId: result.order.orderId,
      dbId: result.order.id,
      riderId: result.rider.id,
      riderName: result.rider.name,
      walletBalance: result.rider.walletBalance,
    });

    // Notify Customer, Admin, Manager & Staff about successful delivery
    await Promise.allSettled([
      notifyCustomerOnOrderUpdate(result.order, 'STATUS'),
      broadcastOrderLifecycleEvent('order-updated', {
        orderId: result.order.orderId,
        orderStatus: 'Delivered',
        riderId: result.rider.id,
        riderName: result.rider.name,
      }),
    ]);

    return NextResponse.json({
      success: true,
      message: `Delivery completed! ₹${result.earned} credited to wallet.`,
      order: result.order,
      walletBalance: result.rider.walletBalance,
    });
  } catch (error: any) {
    if (error.message === 'FORBIDDEN_RIDER') {
      return NextResponse.json({ error: 'This order is not assigned to you.' }, { status: 403 });
    }
    if (error.message === 'ALREADY_DELIVERED') {
      return NextResponse.json({ error: 'Order is already delivered.' }, { status: 400 });
    }
    console.error('Deliver order error:', error);
    return NextResponse.json({ error: 'Failed to deliver: ' + error.message }, { status: 500 });
  }
}
