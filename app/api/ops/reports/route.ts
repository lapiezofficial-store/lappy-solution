import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER'], 'view_sales_reports');
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || 'daily'; // daily | weekly | monthly

    const now = new Date();
    const start = new Date(now);
    if (period === 'monthly') {
      start.setDate(now.getDate() - 30);
    } else if (period === 'weekly') {
      start.setDate(now.getDate() - 7);
    } else {
      start.setHours(0, 0, 0, 0);
    }

    const [orders, expenses, codCollections, returnsList, auditLogs, shopManagerActivities] = await Promise.all([
      prisma.order.findMany({
        where: { createdAt: { gte: start } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.expenseRecord.findMany({
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        take: 150,
      }),
      prisma.codCollection.findMany({
        where: { createdAt: { gte: start } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.returnRequest.findMany({
        where: { createdAt: { gte: start } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      prisma.shopManagerActivityLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
    ]);

    const periodExpenses = expenses.filter((e) => e.createdAt >= start);
    const activeOrders = orders.filter((o) => o.orderStatus !== 'Cancelled');
    const grossSales = activeOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0);
    const deliveredOrders = orders.filter((o) => o.orderStatus === 'Delivered');
    const failedOrders = orders.filter((o) =>
      ['Delivery Failed', 'Customer Unavailable', 'Returned to Store'].includes(o.orderStatus)
    );
    const totalExpenses = periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const codCollected = codCollections.reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
    const codReconciled = codCollections
      .filter((c) => c.status === 'RECONCILED')
      .reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
    const refundsApproved = returnsList
      .filter((r) => r.status === 'APPROVED')
      .reduce((s, r) => s + Number(r.refundAmount || 0), 0);

    const parsedAuditLogs = (auth.actor.role === 'ADMIN' ? auditLogs : auditLogs.slice(0, 15)).map((log) => {
      let details: Record<string, unknown> | null = null;
      if (log.detailsJson) {
        try {
          details = JSON.parse(log.detailsJson) as Record<string, unknown>;
        } catch {
          details = null;
        }
      }
      return { ...log, details };
    });

    return NextResponse.json({
      success: true,
      period,
      summary: {
        totalOrders: orders.length,
        deliveredCount: deliveredOrders.length,
        deliveredOrders: deliveredOrders.length,
        failedCount: failedOrders.length,
        cancelledCount: orders.filter((o) => o.orderStatus === 'Cancelled').length,
        grossSales,
        totalExpenses,
        codCollected,
        codReconciled,
        refundsApproved,
        netOperational: grossSales - totalExpenses - refundsApproved,
      },
      expenses: auth.actor.role === 'ADMIN' ? expenses : undefined,
      auditLogs: parsedAuditLogs,
      shopManagerActivities: auth.actor.role === 'ADMIN' ? shopManagerActivities : undefined,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to generate operational report.' }, { status: 500 });
  }
}
