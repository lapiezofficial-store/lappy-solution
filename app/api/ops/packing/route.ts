import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getOrderCargoMetrics, requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import { triggerPusherEvent } from '@/lib/pusher';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF']);
  if (!auth.ok) return auth.response;

  if (auth.actor.role === 'STAFF' && !auth.actor.permissions.pack_orders) {
    return NextResponse.json({ error: 'Permission denied for packing.' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const orderIdParam = searchParams.get('orderId')?.trim();

    if (orderIdParam) {
      const order = await prisma.order.findFirst({
        where: { OR: [{ orderId: orderIdParam }, { id: orderIdParam }] },
      });
      if (!order) {
        return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
      }
      if (
        auth.actor.role === 'STAFF' &&
        order.assignedStaffId &&
        order.assignedStaffId !== auth.actor.actorId
      ) {
        return NextResponse.json({ error: 'This order is assigned to another staff member.' }, { status: 403 });
      }

      const [cargo, record] = await Promise.all([
        getOrderCargoMetrics(order),
        prisma.packingRecord.findUnique({ where: { orderId: order.orderId } }),
      ]);

      return NextResponse.json({
        success: true,
        order: {
          id: order.id,
          orderId: order.orderId,
          customerName: order.customerName,
          phone: order.phone,
          address: order.address,
          orderStatus: order.orderStatus,
          paymentMethod: order.paymentMethod,
          paymentStatus: order.paymentStatus,
          totalAmount: order.totalAmount,
          deliveryFee: order.deliveryFee,
          assignedStaffId: order.assignedStaffId,
          assignedStaffName: order.assignedStaffName,
          packedWeightKg: order.packedWeightKg,
          packedLengthCm: order.packedLengthCm,
          packedWidthCm: order.packedWidthCm,
          packedHeightCm: order.packedHeightCm,
          dimensionMismatchFlagged: order.dimensionMismatchFlagged,
        },
        cargo,
        packingRecord: record,
      });
    }

    const whereOrder: {
      orderStatus: { in: string[] };
      OR?: Array<{ assignedStaffId: string | null }>;
    } = {
      orderStatus: {
        in: ['Pending', 'Confirmed', 'Assigned to Staff', 'Picking', 'Packing', 'Packed', 'Ready for Pickup', 'Ready'],
      },
    };
    if (auth.actor.role === 'STAFF') {
      whereOrder.OR = [{ assignedStaffId: auth.actor.actorId }, { assignedStaffId: null }];
    }

    const [orders, records] = await Promise.all([
      prisma.order.findMany({
        where: whereOrder,
        orderBy: { createdAt: 'desc' },
        take: 60,
      }),
      prisma.packingRecord.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 60,
      }),
    ]);

    const recordMap = new Map(records.map((r) => [r.orderId, r]));
    const queue = await Promise.all(
      orders.map(async (ord) => {
        const cargo = await getOrderCargoMetrics(ord);
        return {
          id: ord.id,
          orderId: ord.orderId,
          customerName: ord.customerName,
          orderStatus: ord.orderStatus,
          totalAmount: ord.totalAmount,
          deliveryFee: ord.deliveryFee,
          assignedStaffId: ord.assignedStaffId,
          assignedStaffName: ord.assignedStaffName,
          dimensionMismatchFlagged: ord.dimensionMismatchFlagged,
          cargo,
          packingRecord: recordMap.get(ord.orderId) || null,
        };
      })
    );

    return NextResponse.json({ success: true, queue });
  } catch {
    return NextResponse.json({ error: 'Failed to load packing queue.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF'], 'pack_orders');
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    if (!orderId) {
      return NextResponse.json({ error: 'orderId is required.' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: { OR: [{ orderId }, { id: orderId }] },
    });
    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }
    if (
      auth.actor.role === 'STAFF' &&
      order.assignedStaffId &&
      order.assignedStaffId !== auth.actor.actorId
    ) {
      return NextResponse.json({ error: 'Order is assigned to another staff member.' }, { status: 403 });
    }

    const cargo = await getOrderCargoMetrics(order);
    const checklist = Array.isArray(body.checklist) ? body.checklist : [];
    const nextPackingStatus = String(body.status || 'PACKING').toUpperCase();
    const markReadyForPickup = Boolean(body.markPacked) || nextPackingStatus === 'PACKED';

    const actualWeightKg =
      body.actualWeightKg !== undefined && Number(body.actualWeightKg) > 0
        ? Number(body.actualWeightKg)
        : null;
    const actualLengthCm =
      body.actualLengthCm !== undefined && Number(body.actualLengthCm) > 0
        ? Number(body.actualLengthCm)
        : null;
    const actualWidthCm =
      body.actualWidthCm !== undefined && Number(body.actualWidthCm) > 0
        ? Number(body.actualWidthCm)
        : null;
    const actualHeightCm =
      body.actualHeightCm !== undefined && Number(body.actualHeightCm) > 0
        ? Number(body.actualHeightCm)
        : null;

    // Detect weight/dimension variance without altering paid order totals
    const weightDiffers =
      actualWeightKg !== null &&
      cargo.totalActualWeightKg > 0 &&
      Math.abs(actualWeightKg - cargo.totalActualWeightKg) / cargo.totalActualWeightKg > 0.15;

    const dimensionMismatch = Boolean(body.dimensionMismatch) || weightDiffers;
    const mismatchNote = body.mismatchNote
      ? String(body.mismatchNote).trim()
      : weightDiffers
      ? `Packed weight (${actualWeightKg} kg) differs from catalog (${cargo.totalActualWeightKg} kg).`
      : null;

    const result = await prisma.$transaction(async (tx) => {
      const rec = await tx.packingRecord.upsert({
        where: { orderId: order.orderId },
        update: {
          staffId: auth.actor.actorId,
          staffName: auth.actor.actorName,
          checklistJson: JSON.stringify(checklist),
          totalExpectedWeightKg: cargo.totalActualWeightKg,
          actualWeightKg,
          actualLengthCm,
          actualWidthCm,
          actualHeightCm,
          recommendedVehicle: cargo.requiredVehicleName || null,
          dimensionMismatch,
          mismatchNote,
          damagedReported: Boolean(body.damagedReported),
          damageNotes: body.damageNotes ? String(body.damageNotes).trim() : null,
          status: markReadyForPickup ? 'PACKED' : ['PICKING', 'PACKING'].includes(nextPackingStatus) ? nextPackingStatus : 'PACKING',
          completedAt: markReadyForPickup ? new Date() : null,
        },
        create: {
          orderId: order.orderId,
          staffId: auth.actor.actorId,
          staffName: auth.actor.actorName,
          checklistJson: JSON.stringify(checklist),
          totalExpectedWeightKg: cargo.totalActualWeightKg,
          actualWeightKg,
          actualLengthCm,
          actualWidthCm,
          actualHeightCm,
          recommendedVehicle: cargo.requiredVehicleName || null,
          dimensionMismatch,
          mismatchNote,
          damagedReported: Boolean(body.damagedReported),
          damageNotes: body.damageNotes ? String(body.damageNotes).trim() : null,
          status: markReadyForPickup ? 'PACKED' : 'PICKING',
          completedAt: markReadyForPickup ? new Date() : null,
        },
      });

      const pmLower = String(order.paymentMethod || '').toLowerCase();
      const addrLower = String(order.address || '').toLowerCase();
      const isPickupOrder =
        pmLower.includes('pickup') ||
        pmLower.includes('counter') ||
        addrLower.includes('store pickup') ||
        addrLower.includes('counter pickup');

      const nextOrderStatus = markReadyForPickup
        ? (isPickupOrder ? 'Ready for Pickup' : 'Packed')
        : nextPackingStatus === 'PICKING'
        ? 'Picking'
        : 'Packing';

      // Never mutate totalAmount or deliveryFee on packing update
      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          orderStatus: nextOrderStatus,
          packedByStaffId: auth.actor.actorId,
          packedByStaffName: auth.actor.actorName,
          packedAt: markReadyForPickup ? new Date() : order.packedAt,
          packedWeightKg: actualWeightKg ?? order.packedWeightKg,
          packedLengthCm: actualLengthCm ?? order.packedLengthCm,
          packedWidthCm: actualWidthCm ?? order.packedWidthCm,
          packedHeightCm: actualHeightCm ?? order.packedHeightCm,
          dimensionMismatchFlagged: dimensionMismatch,
          dimensionMismatchNote: mismatchNote,
        },
      });

      return { rec, updatedOrder };
    });

    await Promise.allSettled([
      writeAuditLog({
        actorRole: auth.actor.role,
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: markReadyForPickup ? 'MARK_ORDER_PACKED' : 'UPDATE_PACKING',
        entityType: 'ORDER',
        entityId: order.orderId,
        details: {
          status: result.updatedOrder.orderStatus,
          dimensionMismatch,
          actualWeightKg,
        },
      }),
      broadcastOrderLifecycleEvent('order-updated', {
        orderId: result.updatedOrder.orderId,
        orderStatus: result.updatedOrder.orderStatus,
      }),
      ...(markReadyForPickup
        ? [
            notifyCustomerOnOrderUpdate(result.updatedOrder, 'STATUS'),
            ...(result.updatedOrder.orderStatus === 'Packed' && !result.updatedOrder.riderId
              ? [
                  triggerPusherEvent('riders-channel', 'new-order', {
                    id: result.updatedOrder.id,
                    orderId: result.updatedOrder.orderId,
                    customerName: result.updatedOrder.customerName,
                    phone: result.updatedOrder.phone,
                    address: result.updatedOrder.address,
                    totalAmount: result.updatedOrder.totalAmount,
                    paymentMethod: result.updatedOrder.paymentMethod,
                    createdAt: result.updatedOrder.createdAt,
                  }),
                ]
              : []),
          ]
        : []),
    ]);

    return NextResponse.json({
      success: true,
      packingRecord: result.rec,
      order: result.updatedOrder,
    });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save packing update.' }, { status: 500 });
  }
}
