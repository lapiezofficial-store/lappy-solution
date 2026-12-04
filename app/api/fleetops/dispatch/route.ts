import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import {
  appendFleetEvent,
  haversineKm,
  resolveOrderCoordinates,
  SHOWROOM_HUBS,
} from '@/lib/fleetOps';

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  const auth = hasManagerOrAdminSession(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const explicitRiderId = body.riderId ? String(body.riderId).trim() : null;
    const autoAssign = Boolean(body.autoAssign);

    if (!orderId) {
      return NextResponse.json({ error: 'orderId required' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: { OR: [{ id: orderId }, { orderId }] },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    let selectedRider: any = null;
    let selectionReason = 'Manual dispatch';

    if (explicitRiderId) {
      selectedRider = await prisma.rider.findUnique({ where: { id: explicitRiderId } });
      if (!selectedRider) {
        return NextResponse.json({ error: 'Rider not found' }, { status: 404 });
      }
      if (selectedRider.isBlocked || selectedRider.approvalStatus !== 'APPROVED') {
        return NextResponse.json(
          { error: 'Selected rider is blocked or pending approval.' },
          { status: 400 }
        );
      }
    } else if (autoAssign) {
      const destCoords = await resolveOrderCoordinates(order.address);
      const candidates = await prisma.rider.findMany({
        where: {
          isBlocked: false,
          approvalStatus: 'APPROVED',
        },
        include: {
          orders: {
            where: {
              orderStatus: { notIn: ['Delivered', 'Cancelled'] },
            },
            select: { id: true },
          },
        },
      });

      if (candidates.length === 0) {
        return NextResponse.json(
          { error: 'No approved active rider available right now.' },
          { status: 400 }
        );
      }

      const defaultHub = SHOWROOM_HUBS[0];
      const scored = candidates
        .map((r) => {
          const rLat = r.currentLat ?? defaultHub.lat;
          const rLng = r.currentLng ?? defaultHub.lng;
          const distToDrop = haversineKm(rLat, rLng, destCoords.lat, destCoords.lng);
          const activeCount = r.orders.length;
          // Prioritize online riders, then shortest GPS distance, then fewer active stops
          const score =
            (r.isOnline ? 0 : 200) +
            distToDrop +
            activeCount * 8;
          return { rider: r, distToDrop, activeCount, score };
        })
        .sort((a, b) => a.score - b.score);

      selectedRider = scored[0].rider;
      selectionReason = `Auto-dispatched (${selectedRider.isOnline ? 'Online' : 'Standby'} • ${scored[0].distToDrop} km away • ${scored[0].activeCount} active drops)`;
    } else {
      return NextResponse.json({ error: 'Provide riderId or autoAssign: true' }, { status: 400 });
    }

    const updatedOrder = await prisma.order.update({
      where: { id: order.id },
      data: {
        riderId: selectedRider.id,
        orderStatus: body.orderStatus ? String(body.orderStatus) : 'Out For Delivery',
      },
    });

    await prisma.riderActivity
      .create({
        data: {
          riderId: selectedRider.id,
          orderId: updatedOrder.orderId,
          activityType: 'ORDER_DISPATCHED',
          title: `Fleet-Ops Dispatched #${updatedOrder.orderId}`,
          description: `${selectionReason} • Drop: ${updatedOrder.address}`,
          locationText: updatedOrder.address,
        },
      })
      .catch(() => {});

    await appendFleetEvent({
      orderId: updatedOrder.orderId,
      riderId: selectedRider.id,
      riderName: selectedRider.name,
      action: autoAssign ? 'AUTO_DISPATCHED' : 'DISPATCHED',
      note: selectionReason,
    });

    await Promise.allSettled([
      triggerPusherEvent('riders-channel', 'order-assigned', {
        orderId: updatedOrder.orderId,
        riderId: selectedRider.id,
        riderName: selectedRider.name,
        customerName: updatedOrder.customerName,
        address: updatedOrder.address,
        totalAmount: updatedOrder.totalAmount,
      }),
      broadcastOrderLifecycleEvent('order-updated', {
        orderId: updatedOrder.orderId,
        riderId: selectedRider.id,
        riderName: selectedRider.name,
        orderStatus: updatedOrder.orderStatus,
      }),
      notifyCustomerOnOrderUpdate({
        orderId: updatedOrder.orderId,
        customerName: updatedOrder.customerName,
        phone: updatedOrder.phone,
        customerEmail: updatedOrder.customerEmail,
        orderStatus: updatedOrder.orderStatus,
        riderName: selectedRider.name,
      }, 'RIDER'),
    ]);

    return NextResponse.json({
      success: true,
      order: updatedOrder,
      rider: {
        id: selectedRider.id,
        riderCode: selectedRider.riderCode,
        name: selectedRider.name,
        phone: selectedRider.phone,
      },
      reason: selectionReason,
    });
  } catch (error) {
    console.error('Error in Fleet-Ops dispatch:', error);
    return NextResponse.json({ error: 'Dispatch failed' }, { status: 500 });
  }
}
