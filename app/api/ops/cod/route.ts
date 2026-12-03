import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'RIDER']);
  if (!auth.ok) return auth.response;

  const { actor } = auth;
  try {
    const whereCollection = actor.role === 'RIDER' ? { riderId: actor.actorId } : {};
    const whereSettlement = actor.role === 'RIDER' ? { riderId: actor.actorId } : {};

    const [collections, settlements, riders] = await Promise.all([
      prisma.codCollection.findMany({
        where: whereCollection,
        orderBy: { createdAt: 'desc' },
        take: 150,
      }),
      prisma.codSettlement.findMany({
        where: whereSettlement,
        orderBy: { createdAt: 'desc' },
        take: 80,
      }),
      actor.role === 'RIDER'
        ? Promise.resolve([])
        : prisma.rider.findMany({
            select: {
              id: true,
              riderCode: true,
              name: true,
              phone: true,
              codCollectedBalance: true,
              codSubmittedTotal: true,
              walletBalance: true,
            },
          }),
    ]);

    const totalCollected = collections.reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
    const pendingSubmission = collections
      .filter((c) => c.status !== 'RECONCILED')
      .reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
    const submitted = collections
      .filter((c) => c.status === 'RECONCILED')
      .reduce((s, c) => s + Number(c.collectedAmount || 0), 0);

    return NextResponse.json({
      success: true,
      summary: {
        totalCollected,
        pendingSubmission,
        submitted,
        pendingCount: collections.filter((c) => c.status !== 'RECONCILED').length,
      },
      collections,
      settlements,
      riders,
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load COD collections.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'RIDER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const collectionIds: string[] = Array.isArray(body.collectionIds)
      ? body.collectionIds.map((x: unknown) => String(x))
      : [];

    const targetRiderId =
      auth.actor.role === 'RIDER' ? auth.actor.actorId : String(body.riderId || '').trim();

    if (!targetRiderId) {
      return NextResponse.json({ error: 'riderId is required.' }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const pending = await tx.codCollection.findMany({
        where: {
          riderId: targetRiderId,
          status: 'COLLECTED',
          ...(collectionIds.length > 0 ? { id: { in: collectionIds } } : {}),
        },
      });

      if (pending.length === 0) {
        throw new Error('NO_PENDING_COD');
      }

      const rider = await tx.rider.findUnique({
        where: { id: targetRiderId },
        select: { name: true },
      });

      const amountSubmitted = pending.reduce((s, c) => s + Number(c.collectedAmount || 0), 0);
      const settlementNumber = `SET-${Date.now().toString().slice(-6)}`;
      const orderIds = pending.map((c) => c.orderId);

      const settlement = await tx.codSettlement.create({
        data: {
          settlementNumber,
          riderId: targetRiderId,
          riderName: rider?.name || auth.actor.actorName,
          amountSubmitted,
          amountConfirmed: 0,
          orderIdsJson: JSON.stringify(orderIds),
          status: 'SUBMITTED',
          notes: body.notes ? String(body.notes).trim() : null,
        },
      });

      await tx.codCollection.updateMany({
        where: { id: { in: pending.map((p) => p.id) } },
        data: {
          status: 'SUBMITTED',
          settlementId: settlement.id,
          submittedAt: new Date(),
        },
      });

      await tx.order.updateMany({
        where: { orderId: { in: orderIds } },
        data: { codStatus: 'SUBMITTED', codSettlementId: settlement.id },
      });

      return settlement;
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'SUBMIT_COD_SETTLEMENT',
      entityType: 'COD_SETTLEMENT',
      entityId: result.settlementNumber,
      details: { amountSubmitted: result.amountSubmitted },
    });

    return NextResponse.json({ success: true, settlement: result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NO_PENDING_COD') {
      return NextResponse.json({ error: 'No unsubmitted COD collections found.' }, { status: 400 });
    }
    return NextResponse.json({ error: msg || 'Failed to submit COD.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const settlementId = String(body.settlementId || '').trim();
    const collectionId = String(body.collectionId || '').trim();

    if (collectionId && !settlementId) {
      // Direct single-order COD confirmation by manager
      const res = await prisma.$transaction(async (tx) => {
        const col = await tx.codCollection.findUnique({ where: { id: collectionId } });
        if (!col) throw new Error('NOT_FOUND');
        if (col.status === 'RECONCILED') throw new Error('ALREADY_RECONCILED');

        const updated = await tx.codCollection.update({
          where: { id: col.id },
          data: {
            status: 'RECONCILED',
            reconciledAt: new Date(),
            reconciledById: auth.actor.actorId,
            reconciledByName: auth.actor.actorName,
          },
        });
        await tx.order.updateMany({
          where: { orderId: col.orderId },
          data: { codStatus: 'RECONCILED', paymentStatus: 'Paid' },
        });
        await tx.rider.updateMany({
          where: { id: col.riderId },
          data: {
            codSubmittedTotal: { increment: Number(col.collectedAmount || 0) },
          },
        });
        return updated;
      });

      await writeAuditLog({
        actorRole: auth.actor.role,
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: 'RECONCILE_COD_COLLECTION',
        entityType: 'COD_COLLECTION',
        entityId: res.orderId,
        details: { amount: res.collectedAmount },
      });

      return NextResponse.json({ success: true, collection: res });
    }

    if (!settlementId) {
      return NextResponse.json({ error: 'settlementId or collectionId is required.' }, { status: 400 });
    }

    const settlement = await prisma.$transaction(async (tx) => {
      const existing = await tx.codSettlement.findUnique({ where: { id: settlementId } });
      if (!existing) throw new Error('NOT_FOUND');
      if (existing.status === 'CONFIRMED') throw new Error('ALREADY_RECONCILED');

      const amountConfirmed =
        body.amountConfirmed !== undefined && Number(body.amountConfirmed) >= 0
          ? Number(body.amountConfirmed)
          : existing.amountSubmitted;

      const updated = await tx.codSettlement.update({
        where: { id: existing.id },
        data: {
          amountConfirmed,
          status: amountConfirmed >= existing.amountSubmitted ? 'CONFIRMED' : 'DISCREPANCY',
          confirmedById: auth.actor.actorId,
          confirmedByName: auth.actor.actorName,
          confirmedAt: new Date(),
          notes: body.notes ? String(body.notes).trim() : existing.notes,
        },
      });

      await tx.codCollection.updateMany({
        where: { settlementId: existing.id },
        data: {
          status: 'RECONCILED',
          reconciledAt: new Date(),
          reconciledById: auth.actor.actorId,
          reconciledByName: auth.actor.actorName,
        },
      });

      let orderIds: string[] = [];
      try {
        orderIds = JSON.parse(existing.orderIdsJson);
      } catch {}
      if (orderIds.length > 0) {
        await tx.order.updateMany({
          where: { orderId: { in: orderIds } },
          data: { codStatus: 'RECONCILED', paymentStatus: 'Paid' },
        });
      }

      await tx.rider.updateMany({
        where: { id: existing.riderId },
        data: {
          codSubmittedTotal: { increment: amountConfirmed },
          codCollectedBalance: { decrement: Math.min(amountConfirmed, existing.amountSubmitted) },
        },
      });

      return updated;
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'CONFIRM_COD_SETTLEMENT',
      entityType: 'COD_SETTLEMENT',
      entityId: settlement.settlementNumber,
      details: { amountConfirmed: settlement.amountConfirmed },
    });

    return NextResponse.json({ success: true, settlement });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Settlement record not found.' }, { status: 404 });
    }
    if (msg === 'ALREADY_RECONCILED') {
      return NextResponse.json({ error: 'Already reconciled.' }, { status: 400 });
    }
    return NextResponse.json({ error: msg || 'Failed to confirm COD.' }, { status: 500 });
  }
}
