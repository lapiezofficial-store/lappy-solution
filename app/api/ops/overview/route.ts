import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF', 'RIDER']);
  if (!auth.ok) return auth.response;

  const { actor } = auth;
  const todayStr = new Date().toISOString().slice(0, 10);

  try {
    if (actor.role === 'RIDER') {
      const [assignedOrders, readyCandidates, completedOrders, codRows, settlements, rider, cfgRow] = await Promise.all([
        prisma.order.findMany({
          where: {
            riderId: actor.actorId,
            orderStatus: { notIn: ['Delivered', 'Cancelled', 'Returned to Store'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        prisma.order.findMany({
          where: {
            riderId: null,
            orderStatus: { in: ['Ready', 'READY', 'Packed', 'PACKED', 'Ready for Pickup'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        prisma.order.findMany({
          where: {
            riderId: actor.actorId,
            orderStatus: { in: ['Delivered', 'Delivery Failed', 'Customer Unavailable', 'Returned to Store'] },
          },
          orderBy: { updatedAt: 'desc' },
          take: 50,
        }),
        prisma.codCollection.findMany({
          where: { riderId: actor.actorId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        prisma.codSettlement.findMany({
          where: { riderId: actor.actorId },
          orderBy: { createdAt: 'desc' },
          take: 25,
        }),
        prisma.rider.findUnique({
          where: { id: actor.actorId },
          select: {
            id: true,
            riderCode: true,
            name: true,
            phone: true,
            vehicleType: true,
            vehicleNumber: true,
            isOnline: true,
            commissionPerOrder: true,
            walletBalance: true,
            codCollectedBalance: true,
            codSubmittedTotal: true,
            salaryModel: true,
            monthlySalary: true,
            joiningDate: true,
          },
        }),
        prisma.customPage.findUnique({ where: { slug: '_system_ops_settings' } }),
      ]);

      const readyOrders = readyCandidates.filter((o) => {
        const pm = String(o.paymentMethod || '').toLowerCase();
        const addr = String(o.address || '').toLowerCase();
        return !pm.includes('pickup') && !pm.includes('counter') && !addr.includes('store pickup') && !addr.includes('counter pickup');
      });

      let requireDeliveryPhotoProof = false;
      if (cfgRow?.content) {
        try {
          requireDeliveryPhotoProof = Boolean(JSON.parse(cfgRow.content).requireDeliveryPhotoProof);
        } catch {}
      }

      const todayDelivered = completedOrders.filter(
        (o) =>
          o.orderStatus === 'Delivered' &&
          (o.deliveredAt ? new Date(o.deliveredAt).toISOString().slice(0, 10) : o.date) === todayStr
      );

      const pendingCod = codRows
        .filter((c) => c.status === 'COLLECTED')
        .reduce((s, c) => s + Number(c.collectedAmount || 0), 0);

      return NextResponse.json({
        success: true,
        role: actor.role,
        rider,
        metrics: {
          pendingDeliveries: assignedOrders.length,
          deliveredToday: todayDelivered.length,
          codToSubmit: pendingCod,
          walletBalance: Number(rider?.walletBalance || 0),
        },
        assignedOrders,
        readyOrders,
        completedOrders,
        codRows,
        settlements,
        requireDeliveryPhotoProof,
      });
    }

    if (actor.role === 'STAFF') {
      const [orders, packingRecords, tasks, returnsList] = await Promise.all([
        prisma.order.findMany({
          where: {
            OR: [
              { assignedStaffId: actor.actorId },
              { orderStatus: { in: ['Pending', 'Confirmed', 'Assigned to Staff', 'Picking', 'Packing', 'Packed', 'Ready for Pickup', 'Ready'] } },
            ],
            orderStatus: { not: 'Cancelled' },
          },
          orderBy: { createdAt: 'desc' },
          take: 60,
        }),
        prisma.packingRecord.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 60,
        }),
        prisma.staffTask.findMany({
          where: {
            OR: [{ assignedToId: actor.actorId }, { assignedToId: null }],
          },
          orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
          take: 50,
        }),
        prisma.returnRequest.findMany({
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
      ]);

      const toPack = orders.filter((o) =>
        ['Pending', 'Confirmed', 'Assigned to Staff', 'Picking', 'Packing'].includes(o.orderStatus)
      );
      const packed = orders.filter((o) =>
        ['Packed', 'Ready for Pickup', 'Ready'].includes(o.orderStatus)
      );
      const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED');

      return NextResponse.json({
        success: true,
        role: actor.role,
        permissions: actor.permissions,
        metrics: {
          assignedOrders: orders.length,
          toPack: toPack.length,
          packed: packed.length,
          pendingTasks: pendingTasks.length,
        },
        packingQueue: toPack.slice(0, 10),
        orders,
        packingRecords,
        tasks,
        returnsCount: returnsList.filter((r) => r.status === 'REQUESTED').length,
      });
    }

    // ADMIN & MANAGER Overview
    const [orders, staffList, ridersList, codCollections, expenses, returnsList, attPage] = await Promise.all([
      prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          rider: {
            select: { id: true, riderCode: true, name: true, phone: true, vehicleType: true },
          },
        },
      }),
      prisma.staffUser.findMany({
        where: { isBlocked: false, isActive: true },
        select: { id: true, staffCode: true, name: true, role: true },
      }),
      prisma.rider.findMany({
        where: { isBlocked: false, approvalStatus: 'APPROVED' },
        select: {
          id: true,
          riderCode: true,
          name: true,
          vehicleType: true,
          isOnline: true,
        },
      }),
      prisma.codCollection.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.expenseRecord.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.returnRequest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.customPage.findUnique({ where: { slug: '_system_staff_attendance' } }),
    ]);

    const todayOrders = orders.filter(
      (o) =>
        o.date === todayStr ||
        (o.createdAt && new Date(o.createdAt).toISOString().slice(0, 10) === todayStr)
    );
    const pendingOrders = orders.filter((o) =>
      ['Pending', 'Confirmed', 'Assigned to Staff', 'Picking', 'Packing', 'Packed', 'Ready for Pickup', 'Ready'].includes(
        o.orderStatus
      )
    );
    const activeDeliveries = orders.filter((o) =>
      ['Rider Assigned', 'Picked Up', 'Out For Delivery', 'Out for Delivery', 'Shipped'].includes(o.orderStatus)
    );
    const todaySales = todayOrders
      .filter((o) => o.orderStatus !== 'Cancelled')
      .reduce((s, o) => s + Number(o.totalAmount || 0), 0);

    // Count present staff today
    let staffOnDuty = 0;
    if (attPage?.content) {
      try {
        const parsed = JSON.parse(attPage.content) as Record<string, { date?: string; status?: string }>;
        staffOnDuty = Object.values(parsed).filter(
          (r) => r?.date === todayStr && (r?.status === 'PRESENT' || r?.status === 'HALF_DAY')
        ).length;
      } catch {}
    }

    const ridersAvailable = ridersList.filter((r) => r.isOnline).length;

    // 12-day Order Activity counts for chart
    const activityDays: Array<{ label: string; count: number; sales: number }> = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      const dayOrders = orders.filter(
        (o) => o.date === dayKey || (o.createdAt && new Date(o.createdAt).toISOString().slice(0, 10) === dayKey)
      );
      activityDays.push({
        label: dayKey.slice(5),
        count: dayOrders.length,
        sales: dayOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0),
      });
    }

    const codPendingTotal = codCollections
      .filter((c) => c.status !== 'RECONCILED')
      .reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
    const codReconciledTotal = codCollections
      .filter((c) => c.status === 'RECONCILED')
      .reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
    const todayExpenses = expenses
      .filter((e) => e.expenseDate === todayStr)
      .reduce((s, e) => s + Number(e.amount || 0), 0);

    return NextResponse.json({
      success: true,
      role: actor.role,
      permissions: actor.permissions,
      metrics: {
        todayOrders: todayOrders.length,
        pendingOrders: pendingOrders.length,
        activeDeliveries: activeDeliveries.length,
        todaySales,
        staffOnDuty,
        totalStaff: staffList.length,
        ridersAvailable,
        totalRiders: ridersList.length,
        codPendingTotal,
        codReconciledTotal,
        todayExpenses,
        pendingReturns: returnsList.filter((r) => ['REQUESTED', 'RECEIVED_BY_STAFF'].includes(r.status)).length,
      },
      orderActivity: activityDays,
      recentOrders: orders.slice(0, 12),
    });
  } catch (err: unknown) {
    console.error('Overview error:', err);
    return NextResponse.json({ error: 'Failed to load operational overview.' }, { status: 500 });
  }
}
