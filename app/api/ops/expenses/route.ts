import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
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
    if (!title || isNaN(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Valid expense title and amount required.' }, { status: 400 });
    }

    const record = await prisma.expenseRecord.create({
      data: {
        title,
        category: String(body.category || 'Operations').trim(),
        amount,
        paymentMode: ['CASH', 'UPI', 'BANK'].includes(String(body.paymentMode || '').toUpperCase())
          ? String(body.paymentMode).toUpperCase()
          : 'CASH',
        expenseDate: body.expenseDate
          ? String(body.expenseDate).trim()
          : new Date().toISOString().slice(0, 10),
        notes: body.notes ? String(body.notes).trim() : null,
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
      details: { title: record.title, amount: record.amount },
    });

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
