import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireRoleAccess, writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF']);
  if (!auth.ok) return auth.response;

  const { actor } = auth;
  try {
    const { searchParams } = new URL(req.url);
    const filterStaffId = searchParams.get('staffId');

    const where =
      actor.role === 'STAFF'
        ? { OR: [{ assignedToId: actor.actorId }, { assignedToId: null }] }
        : filterStaffId
        ? { assignedToId: filterStaffId }
        : {};

    const tasks = await prisma.staffTask.findMany({
      where,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 150,
    });

    return NextResponse.json({ success: true, tasks });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to load tasks.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const title = String(body.title || '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Task title is required.' }, { status: 400 });
    }

    let assignedToName = body.assignedToName ? String(body.assignedToName).trim() : null;
    const assignedToId = body.assignedToId ? String(body.assignedToId).trim() : null;
    if (assignedToId && !assignedToName) {
      const emp = await prisma.staffUser.findUnique({
        where: { id: assignedToId },
        select: { name: true },
      });
      assignedToName = emp?.name || null;
    }

    const task = await prisma.staffTask.create({
      data: {
        title,
        description: body.description ? String(body.description).trim() : null,
        taskType: String(body.taskType || 'GENERAL').toUpperCase(),
        orderId: body.orderId ? String(body.orderId).trim() : null,
        assignedToId,
        assignedToName,
        assignedById: auth.actor.actorId,
        assignedByName: auth.actor.actorName,
        priority: ['LOW', 'NORMAL', 'HIGH'].includes(String(body.priority || '').toUpperCase())
          ? String(body.priority).toUpperCase()
          : 'NORMAL',
        dueDate: body.dueDate ? String(body.dueDate).trim() : new Date().toISOString().slice(0, 10),
        status: 'PENDING',
      },
    });

    await writeAuditLog({
      actorRole: auth.actor.role,
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'CREATE_TASK',
      entityType: 'STAFF_TASK',
      entityId: task.id,
      details: { title: task.title, assignedToId: task.assignedToId },
    });

    return NextResponse.json({ success: true, task });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to create task.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN', 'MANAGER', 'STAFF']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const taskId = String(body.taskId || body.id || '').trim();
    const status = String(body.status || '').toUpperCase();

    if (!taskId || !['PENDING', 'IN_PROGRESS', 'COMPLETED'].includes(status)) {
      return NextResponse.json({ error: 'Valid taskId and status required.' }, { status: 400 });
    }

    const existing = await prisma.staffTask.findUnique({ where: { id: taskId } });
    if (!existing) {
      return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
    }

    if (
      auth.actor.role === 'STAFF' &&
      existing.assignedToId &&
      existing.assignedToId !== auth.actor.actorId
    ) {
      return NextResponse.json({ error: 'You can only update your own assigned tasks.' }, { status: 403 });
    }

    const updated = await prisma.staffTask.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === 'COMPLETED' ? new Date() : null,
      },
    });

    return NextResponse.json({ success: true, task: updated });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to update task.' }, { status: 500 });
  }
}
