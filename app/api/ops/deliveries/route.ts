import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  evaluateVehicleSuitability,
  getOrderCargoMetrics,
  normalizeVehicleCategory,
  requireRoleAccess,
  writeAuditLog,
} from '@/lib/rbac';
import { getOrSeedDeliveryVehicles } from '@/lib/smartDeliveryDb';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const orderIdParam = searchParams.get('orderId')?.trim();

    const [vehicles, riders, staffMembers] = await Promise.all([
      getOrSeedDeliveryVehicles(),
      prisma.rider.findMany({
        where: { isBlocked: false, approvalStatus: 'APPROVED' },
        orderBy: [{ isOnline: 'desc' }, { name: 'asc' }],
        include: {
          orders: {
            where: {
              orderStatus: {
                in: ['Rider Assigned', 'Picked Up', 'Out For Delivery', 'Out for Delivery', 'Shipped'],
              },
            },
            select: { id: true, orderId: true },
          },
        },
      }),
      prisma.staffUser.findMany({
        where: { isBlocked: false, isActive: true, role: { not: 'MANAGER' } },
        select: { id: true, staffCode: true, name: true, role: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
    const vehicleByCategory = new Map(vehicles.map((v) => [v.vehicleCategory, v]));

    const buildEligibilityForOrder = async (order: {
      id: string;
      orderId: string;
      customerName: string;
      phone: string;
      address: string;
      totalAmount: number;
      deliveryFee: number;
      paymentMethod: string;
      paymentStatus: string;
      orderStatus: string;
      riderId: string | null;
      assignedStaffId: string | null;
      assignedStaffName: string | null;
      dimensionMismatchFlagged: boolean;
      itemsJson: string;
      deliveryBreakdownJson?: string | null;
      packedWeightKg?: number | null;
      packedLengthCm?: number | null;
      packedWidthCm?: number | null;
      packedHeightCm?: number | null;
    }) => {
      const cargo = await getOrderCargoMetrics(order);
      const riderOptions = riders.map((r) => {
        const vehicle =
          (r.assignedVehicleId ? vehicleById.get(r.assignedVehicleId) : null) ||
          vehicleByCategory.get(normalizeVehicleCategory(r.vehicleType)) ||
          vehicles[0];

        const evalRes = vehicle
          ? evaluateVehicleSuitability(vehicle, cargo)
          : { suitable: true };

        return {
          id: r.id,
          riderCode: r.riderCode,
          name: r.name,
          phone: r.phone,
          vehicleType: r.vehicleType,
          vehicleName: vehicle?.name || r.vehicleType,
          vehicleNumber: r.vehicleNumber,
          isOnline: r.isOnline,
          activeOrders: r.orders.length,
          eligible: evalRes.suitable,
          reason: evalRes.reason || null,
        };
      });

      const suggestedVehicle =
        vehicles.find((v) => v.isActive && evaluateVehicleSuitability(v, cargo).suitable) || null;

      return {
        orderId: order.orderId,
        id: order.id,
        customerName: order.customerName,
        phone: order.phone,
        address: order.address,
        totalAmount: order.totalAmount,
        deliveryFee: order.deliveryFee,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        orderStatus: order.orderStatus,
        riderId: order.riderId,
        assignedStaffId: order.assignedStaffId,
        assignedStaffName: order.assignedStaffName,
        dimensionMismatchFlagged: order.dimensionMismatchFlagged,
        cargo,
        requiredVehicle: cargo.requiredVehicleName || suggestedVehicle?.name || 'Special Vehicle',
        riders: riderOptions,
      };
    };

    if (orderIdParam) {
      const order = await prisma.order.findFirst({
        where: { OR: [{ orderId: orderIdParam }, { id: orderIdParam }] },
      });
      if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
      const assignment = await buildEligibilityForOrder(order);
      return NextResponse.json({ success: true, assignment, vehicles, staffMembers });
    }

    const readyOrders = await prisma.order.findMany({
      where: {
        orderStatus: {
          in: [
            'Pending',
            'Confirmed',
            'Assigned to Staff',
            'Picking',
            'Packing',
            'Packed',
            'Ready',
            'Ready for Pickup',
            'Rider Assigned',
            'Picked Up',
            'Out For Delivery',
            'Out for Delivery',
            'Shipped',
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });

    const assignments = await Promise.all(readyOrders.map(buildEligibilityForOrder));
    return NextResponse.json({ success: true, assignments, vehicles, staffMembers });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to load deliveries.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const action = String(body.action || 'assign_rider');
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

    if (action === 'confirm_and_assign_staff') {
      if (!auth.actor.permissions.confirm_orders) {
        return NextResponse.json({ error: 'Permission required to confirm orders.' }, { status: 403 });
      }
      const staffId = body.staffId ? String(body.staffId).trim() : null;
      let staffName = body.staffName ? String(body.staffName).trim() : null;
      if (staffId && !staffName) {
        const s = await prisma.staffUser.findUnique({ where: { id: staffId }, select: { name: true } });
        staffName = s?.name || null;
      }

      const nextStatus = staffId ? 'Assigned to Staff' : 'Confirmed';
      const updated = await prisma.$transaction(async (tx) => {
        const ord = await tx.order.update({
          where: { id: order.id },
          data: {
            orderStatus: nextStatus,
            assignedStaffId: staffId,
            assignedStaffName: staffName,
          },
        });
        if (staffId) {
          await tx.packingRecord.upsert({
            where: { orderId: order.orderId },
            update: { staffId, staffName: staffName || 'Staff' },
            create: {
              orderId: order.orderId,
              staffId,
              staffName: staffName || 'Staff',
              status: 'PENDING',
            },
          });
          const existingTask = await tx.staffTask.findFirst({
            where: { orderId: order.orderId, assignedToId: staffId },
            select: { id: true },
          });
          if (!existingTask) {
            await tx.staffTask.create({
              data: {
                title: `Pick & Pack Order #${order.orderId} (${order.customerName})`,
                taskType: 'PACKING',
                assignedToId: staffId,
                assignedToName: staffName || 'Staff',
                assignedById: auth.actor.actorId,
                assignedByName: auth.actor.actorName,
                orderId: order.orderId,
                priority: 'HIGH',
                dueDate: new Date().toISOString().slice(0, 10),
                status: 'PENDING',
              },
            });
          }
        }
        return ord;
      });

      await Promise.allSettled([
        writeAuditLog({
          actorRole: auth.actor.role,
          actorId: auth.actor.actorId,
          actorName: auth.actor.actorName,
          action: 'CONFIRM_ASSIGN_STAFF',
          entityType: 'ORDER',
          entityId: order.orderId,
          details: { staffId, staffName, status: nextStatus },
        }),
        broadcastOrderLifecycleEvent('order-updated', {
          orderId: updated.orderId,
          staffId,
          staffName,
          orderStatus: updated.orderStatus,
        }),
      ]);

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === 'assign_rider') {
      if (!auth.actor.permissions.assign_riders) {
        return NextResponse.json({ error: 'Permission required to assign riders.' }, { status: 403 });
      }
      const riderId = String(body.riderId || '').trim();
      const allowSpecialVehicle = Boolean(body.allowSpecialVehicle);
      if (!riderId) {
        return NextResponse.json({ error: 'riderId is required.' }, { status: 400 });
      }

      const rider = await prisma.rider.findUnique({ where: { id: riderId } });
      if (!rider || rider.isBlocked || rider.approvalStatus !== 'APPROVED') {
        return NextResponse.json({ error: 'Selected rider is unavailable.' }, { status: 400 });
      }

      const [vehicles, cargo] = await Promise.all([
        getOrSeedDeliveryVehicles(),
        getOrderCargoMetrics(order),
      ]);
      const vehicle =
        (rider.assignedVehicleId ? vehicles.find((v) => v.id === rider.assignedVehicleId) : null) ||
        vehicles.find((v) => v.vehicleCategory === normalizeVehicleCategory(rider.vehicleType)) ||
        vehicles[0];

      if (vehicle && !allowSpecialVehicle) {
        const evalRes = evaluateVehicleSuitability(vehicle, cargo);
        if (!evalRes.suitable) {
          return NextResponse.json(
            {
              error: `${rider.name} (${vehicle.name}): ${evalRes.reason}. Select a suitable vehicle or confirm special vehicle arrangement.`,
            },
            { status: 400 }
          );
        }
      }

      const updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          riderId: rider.id,
          orderStatus: 'Rider Assigned',
        },
      });

      await writeAuditLog({
        actorRole: auth.actor.role,
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: 'ASSIGN_RIDER',
        entityType: 'ORDER',
        entityId: order.orderId,
        details: { riderId: rider.id, riderName: rider.name, allowSpecialVehicle },
      });

      await Promise.allSettled([
        triggerPusherEvent('riders-channel', 'order-assigned', {
          orderId: updated.orderId,
          riderId: rider.id,
          riderName: rider.name,
          customerName: updated.customerName,
          address: updated.address,
        }),
        broadcastOrderLifecycleEvent('order-updated', {
          orderId: updated.orderId,
          riderId: rider.id,
          riderName: rider.name,
          orderStatus: updated.orderStatus,
        }),
      ]);

      await notifyCustomerOnOrderUpdate({ ...updated, riderName: rider.name }, 'RIDER').catch(() => {});

      return NextResponse.json({ success: true, order: updated });
    }

    return NextResponse.json({ error: 'Unsupported delivery action.' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to update delivery.' }, { status: 500 });
  }
}
