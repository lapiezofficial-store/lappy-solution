import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession, revokeStaffUserSessions } from '@/lib/staffAuth';
import { writeAuditLog } from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { saveVaultEntries } from '@/lib/credentialVault';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  const sess = hasManagerOrAdminSession(request);
  if (!sess.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const isAdmin = sess.role === 'ADMIN';
  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!body) return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });

    const existingTarget = await prisma.staffUser.findUnique({ where: { id }, select: { role: true } });
    if (!existingTarget) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (!isAdmin && (existingTarget.role === 'MANAGER' || body.role === 'MANAGER')) {
      return NextResponse.json({ error: 'Only Admin can modify Manager accounts or assign Manager role.' }, { status: 403 });
    }

    const updateData: any = {};
    if (typeof body.name === 'string' && body.name.trim()) updateData.name = body.name.trim();
    if (typeof body.phone === 'string' && body.phone.trim()) {
      updateData.phone = body.phone.trim().replace(/\D/g, '').slice(-10);
    }
    if (typeof body.role === 'string' && ['COUNTER', 'TECHNICIAN', 'MANAGER'].includes(body.role)) {
      updateData.role = body.role;
    }
    if (typeof body.canHandleOrders === 'boolean') updateData.canHandleOrders = body.canHandleOrders;
    if (typeof body.canHandleWarranty === 'boolean') updateData.canHandleWarranty = body.canHandleWarranty;
    if (typeof body.isBlocked === 'boolean') updateData.isBlocked = body.isBlocked;
    if (typeof body.password === 'string' && body.password.trim().length > 0) {
      updateData.password = await bcrypt.hash(body.password.trim(), 10);
    }

    const updated = await prisma.staffUser.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        staffCode: true,
        name: true,
        phone: true,
        role: true,
        canHandleOrders: true,
        canHandleWarranty: true,
        isBlocked: true,
        lastActiveAt: true,
        createdAt: true,
      },
    });

    if (typeof body.password === 'string' && body.password.trim().length > 0) {
      await saveVaultEntries({ staffPasswords: { [updated.id]: body.password.trim() } }).catch(() => {});
    }

    // Revoke active sessions immediately whenever role, block status, permissions, or password change
    if (
      body.isBlocked !== undefined ||
      body.role !== undefined ||
      body.canHandleOrders !== undefined ||
      body.canHandleWarranty !== undefined ||
      (typeof body.password === 'string' && body.password.trim().length > 0)
    ) {
      await revokeStaffUserSessions(updated.id);
      await writeAuditLog({
        actorRole: sess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
        actorId: sess.staffId || 'ADMIN',
        actorName: sess.staffName || 'Admin',
        action: 'STAFF_SECURITY_UPDATED',
        entityType: 'STAFF_USER',
        entityId: updated.id,
        details: { role: updated.role, isBlocked: updated.isBlocked },
      }).catch(() => {});
    }

    return NextResponse.json({ success: true, staff: updated });
  } catch (error: any) {
    console.error('Error updating staff:', error);
    return NextResponse.json({ error: 'Failed to update staff account.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  const sess = hasManagerOrAdminSession(request);
  if (!sess.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const isAdmin = sess.role === 'ADMIN';
  try {
    const { id } = await params;
    const cleanId = (id || '').trim();

    if (!cleanId) {
      return NextResponse.json({ error: 'Staff ID required.' }, { status: 400 });
    }

    const existing = await prisma.staffUser.findFirst({
      where: {
        OR: [
          { id: cleanId },
          { staffCode: cleanId },
          { phone: cleanId },
        ],
      },
    });
    if (existing && existing.role === 'MANAGER' && !isAdmin) {
      return NextResponse.json({ error: 'Only Admin can delete Manager accounts.' }, { status: 403 });
    }

    if (!existing) {
      return NextResponse.json({ success: true, message: 'Staff already removed or not found.' });
    }

    await prisma.staffUser.delete({ where: { id: existing.id } });
    await revokeStaffUserSessions(existing.id);
    await writeAuditLog({
      actorRole: sess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: sess.staffId || 'ADMIN',
      actorName: sess.staffName || 'Admin',
      action: 'STAFF_USER_DELETED',
      entityType: 'STAFF_USER',
      entityId: existing.id,
    }).catch(() => {});
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting staff:', error);
    return NextResponse.json({ error: 'Failed to delete staff: ' + error.message }, { status: 500 });
  }
}

