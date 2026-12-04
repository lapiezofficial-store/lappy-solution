import { after, NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_RIDER_ORDER_STATUSES = [
  'Picked Up',
  'Out for Delivery',
  'Delivered',
  'Customer Unavailable',
  'Delivery Failed',
  'Returned to Store',
] as const;

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'RIDER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const targetRiderId =
      auth.actor.role === 'RIDER' ? auth.actor.actorId : String(body.riderId || '').trim();
    if (!targetRiderId) {
      return NextResponse.json({ error: 'riderId required.' }, { status: 400 });
    }

    const updated = await prisma.rider.update({
      where: { id: targetRiderId },
      data: {
        isOnline: Boolean(body.isOnline),
        lastActiveAt: new Date(),
      },
      select: { id: true, isOnline: true },
    });

    return NextResponse.json({ success: true, rider: updated });
  } catch {
    return NextResponse.json({ error: 'Failed to update availability.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'RIDER'], 'update_delivery');
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const requestedStatus = String(body.status || '').trim();
    const nextStatus = requestedStatus === 'Out For Delivery' ? 'Out for Delivery' : requestedStatus;
    const failureReason = body.failureReason ? String(body.failureReason).trim() : null;
    const deliveryPhotoUrl = body.deliveryPhotoUrl ? String(body.deliveryPhotoUrl).trim() : null;
    const collectionMethod = String(body.collectionMethod || 'CASH').toUpperCase() === 'UPI' ? 'UPI' : 'CASH';

    if (!orderId || !ALLOWED_RIDER_ORDER_STATUSES.includes(nextStatus as (typeof ALLOWED_RIDER_ORDER_STATUSES)[number])) {
      return NextResponse.json({ error: 'Valid orderId and delivery status are required.' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: { OR: [{ orderId }, { id: orderId }] },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    // Strict record ownership enforcement for Rider role
    if (auth.actor.role === 'RIDER' && order.riderId !== auth.actor.actorId) {
      return NextResponse.json({ error: 'You can only update orders assigned to you.' }, { status: 403 });
    }

    if (
      (nextStatus === 'Customer Unavailable' || nextStatus === 'Delivery Failed' || nextStatus === 'Returned to Store') &&
      !failureReason
    ) {
      return NextResponse.json({ error: 'Please specify a delivery failure or return reason.' }, { status: 400 });
    }

    const opsSettingsPage = await prisma.customPage.findUnique({ where: { slug: '_system_ops_settings' } }).catch(() => null);
    let requirePhotoProof = false;
    if (opsSettingsPage?.content) {
      try {
        requirePhotoProof = Boolean(JSON.parse(opsSettingsPage.content).requireDeliveryPhotoProof);
      } catch {}
    }

    if (nextStatus === 'Delivered' && requirePhotoProof && auth.actor.role === 'RIDER' && !deliveryPhotoUrl && !order.deliveryPhotoUrl) {
      return NextResponse.json({ error: 'Delivery photo proof is required.' }, { status: 400 });
    }

    const isCodOrder =
      order.paymentStatus !== 'Paid' &&
      (String(order.paymentMethod || '').toLowerCase().includes('cod') ||
        String(order.paymentMethod || '').toLowerCase().includes('cash'));

    const result = await prisma.$transaction(async (tx) => {
      const freshOrder = await tx.order.findUnique({ where: { id: order.id } });
      if (!freshOrder) throw new Error('ORDER_NOT_FOUND');
      if (auth.actor.role === 'RIDER' && freshOrder.riderId !== auth.actor.actorId) {
        throw new Error('ORDER_REASSIGNED');
      }

      if (freshOrder.orderStatus === 'Delivered' && nextStatus === 'Delivered') {
        throw new Error('ALREADY_DELIVERED');
      }

      const riderId = freshOrder.riderId || auth.actor.actorId;
      const rider = await tx.rider.findUnique({
        where: { id: riderId },
        select: { id: true, name: true, commissionPerOrder: true, salaryModel: true },
      });

      const updateData: Record<string, unknown> = {
        orderStatus: nextStatus === 'Out for Delivery' ? 'Out For Delivery' : nextStatus,
        ...(deliveryPhotoUrl ? { deliveryPhotoUrl } : {}),
      };

      if (nextStatus === 'Picked Up') {
        updateData.pickedUpAt = freshOrder.pickedUpAt || new Date();
      } else if (nextStatus === 'Out for Delivery') {
        updateData.pickedUpAt = freshOrder.pickedUpAt || new Date();
        updateData.outForDeliveryAt = freshOrder.outForDeliveryAt || new Date();
      } else if (
        nextStatus === 'Customer Unavailable' ||
        nextStatus === 'Delivery Failed' ||
        nextStatus === 'Returned to Store'
      ) {
        updateData.failureReason = failureReason;
        if (nextStatus === 'Returned to Store') {
          updateData.returnStatus = 'RETURNED_TO_STORE';
        }
      } else if (nextStatus === 'Delivered') {
        updateData.deliveredAt = new Date();
        updateData.failureReason = null;
        if (isCodOrder) {
          updateData.paymentStatus = 'Paid';
          updateData.codStatus = 'COLLECTED';
          updateData.codCollectedAmount = Number(freshOrder.totalAmount || 0);
          updateData.codCollectedAt = new Date();
        }
      }

      const updatedOrder = await tx.order.update({
        where: { id: freshOrder.id, updatedAt: freshOrder.updatedAt },
        data: updateData,
      });

      if (nextStatus === 'Delivered' && rider) {
        const incentive =
          rider.salaryModel === 'FIXED_MONTHLY' ? 0 : Number(rider.commissionPerOrder || 25);

        await tx.rider.update({
          where: { id: rider.id },
          data: {
            walletBalance: incentive > 0 ? { increment: incentive } : undefined,
            deliveriesCount: { increment: 1 },
            lastDeliveryAt: new Date(),
            ...(isCodOrder
              ? { codCollectedBalance: { increment: Number(freshOrder.totalAmount || 0) } }
              : {}),
          },
        });

        if (isCodOrder) {
          const existingCod = await tx.codCollection.findUnique({
            where: { orderId: freshOrder.orderId },
          });
          if (!existingCod) {
            await tx.codCollection.create({
              data: {
                orderId: freshOrder.orderId,
                riderId: rider.id,
                riderName: rider.name,
                payableAmount: Number(freshOrder.totalAmount || 0),
                collectedAmount: Number(freshOrder.totalAmount || 0),
                collectionMethod,
                status: 'COLLECTED',
              },
            });
          }
        }
      } else if (nextStatus === 'Delivery Failed' && rider) {
        await tx.rider.update({
          where: { id: rider.id },
          data: { failedCount: { increment: 1 } },
        });
      }

      return { updatedOrder, rider };
    });

    after(async () => {
      await Promise.allSettled([
        writeAuditLog({
          actorRole: auth.actor.role,
          actorId: auth.actor.actorId,
          actorName: auth.actor.actorName,
          action: `RIDER_STATUS_${nextStatus.toUpperCase().replace(/\s+/g, '_')}`,
          entityType: 'ORDER',
          entityId: result.updatedOrder.orderId,
          details: {
            failureReason,
            codCollected: nextStatus === 'Delivered' && isCodOrder ? result.updatedOrder.totalAmount : 0,
          },
        }),
        notifyCustomerOnOrderUpdate(result.updatedOrder, 'STATUS'),
        broadcastOrderLifecycleEvent('order-updated', {
          orderId: result.updatedOrder.orderId,
          orderStatus: result.updatedOrder.orderStatus,
          paymentStatus: result.updatedOrder.paymentStatus,
        }),
      ]);
    });

    return NextResponse.json({ success: true, order: result.updatedOrder });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'ALREADY_DELIVERED') {
      return NextResponse.json({ error: 'Order has already been delivered.' }, { status: 400 });
    }
    if (msg === 'ORDER_REASSIGNED') {
      return NextResponse.json({ error: 'This order was reassigned.' }, { status: 403 });
    }
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2025') {
      return NextResponse.json({ error: 'The order changed. Refresh and try again.' }, { status: 409 });
    }
    console.error('Rider status update failed:', err);
    return NextResponse.json({ error: 'Failed to update delivery status.' }, { status: 500 });
  }
}
