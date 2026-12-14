import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { notifyOpsAlert } from '@/lib/notificationService';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const expenses = await prisma.expenseRecord.findMany({
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 120,
    });
    const total = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    return NextResponse.json({ success: true, expenses, total });
  } catch {
    return NextResponse.json({ error: 'Failed to load expenses.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const title = String(body.title || '').trim();
    const amount = Number(body.amount || 0);
    const reason = String(body.reason || body.notes || '').trim();
    if (!title || isNaN(amount) || amount <= 0 || !reason) {
      return NextResponse.json(
        { error: 'Expense title, valid positive amount, and reason are required.' },
        { status: 400 }
      );
    }

    const category = String(body.category || 'Operations').trim();
    const paymentMode = ['CASH', 'UPI', 'BANK'].includes(String(body.paymentMode || '').toUpperCase())
      ? String(body.paymentMode).toUpperCase()
      : 'CASH';

    const record = await prisma.expenseRecord.create({
      data: {
        title,
        category,
        amount,
        paymentMode,
        expenseDate: body.expenseDate
          ? String(body.expenseDate).trim()
          : new Date().toISOString().slice(0, 10),
        notes: reason,
        recordedById: auth.actor.actorId,
        recordedByName: auth.actor.actorName,
      },
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'ADD_EXPENSE',
      entityType: 'EXPENSE',
      entityId: record.id,
      details: {
        title: record.title,
        category: record.category,
        amount: record.amount,
        paymentMode: record.paymentMode,
        reason,
      },
    });

    await notifyOpsAlert({
      type: 'SYSTEM',
      title: `Expense Recorded: ₹${record.amount}`,
      message: `${auth.actor.actorName} (${auth.actor.role}) — ${record.title} [${record.category} / ${record.paymentMode}] | Reason: ${reason}`,
      link: '/admin?tab=finance',
      metadata: { category: 'EXPENSE', expenseId: record.id, amount: record.amount, reason },
    }).catch(() => {});

    return NextResponse.json({ success: true, expense: record });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to save expense.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN']);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'Expense ID required.' }, { status: 400 });

    await prisma.expenseRecord.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Failed to delete expense.' }, { status: 500 });
  }
}
