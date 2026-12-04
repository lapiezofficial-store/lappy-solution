import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { requireRiderSession, isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { saveVaultEntries } from '@/lib/credentialVault';
import { writeAuditLog } from '@/lib/rbac';
import { broadcastOrderLifecycleEvent } from '@/lib/notificationService';

// PATCH: Update rider status (Approve/Reject, Block/Unblock, Online/Offline, Edit Details)
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  try {
    const { id } = await params;
    const body = await req.json();
    const { 
      isBlocked, blockReason, 
      approvalStatus, rejectionReason,
      isOnline, name, phone, email, 
      vehicleType, vehicleNumber, dlNumber, city, emergencyContact,
      commissionPerOrder, password, 
      bankAccountNo, bankIfsc, bankUpi 
    } = body;

    const riderAllowedKeys = ['bankAccountNo', 'bankIfsc', 'bankUpi', 'isOnline'];
    const bodyKeys = Object.keys(body || {});
    const nonSelfKeys = bodyKeys.filter((k) => !riderAllowedKeys.includes(k));
    const managerSess = hasManagerOrAdminSession(req);
    if (!managerSess.authorized) {
      if (nonSelfKeys.length > 0) {
        return NextResponse.json({ error: 'Unauthorized: Manager or Admin access required' }, { status: 403 });
      }
      const riderAuth = requireRiderSession(req);
      if (!riderAuth.authorized || riderAuth.riderId !== id) {
        return NextResponse.json({ error: 'Unauthorized rider session' }, { status: 401 });
      }
    }

    const updateData: any = {};
    if (typeof isBlocked === 'boolean') {
      updateData.isBlocked = isBlocked;
      if (blockReason !== undefined) updateData.blockReason = blockReason;
    }
    if (approvalStatus) {
      updateData.approvalStatus = approvalStatus;
      if (rejectionReason !== undefined) updateData.rejectionReason = rejectionReason;
    }
    if (typeof isOnline === 'boolean') updateData.isOnline = isOnline;
    if (name) updateData.name = name.trim();
    if (phone) updateData.phone = phone.trim().replace(/[^0-9]/g, '');
    if (email !== undefined) updateData.email = email ? email.trim() : null;
    if (vehicleType) updateData.vehicleType = vehicleType;
    if (vehicleNumber !== undefined) updateData.vehicleNumber = vehicleNumber ? vehicleNumber.trim().toUpperCase() : null;
    if (dlNumber !== undefined) updateData.dlNumber = dlNumber ? dlNumber.trim().toUpperCase() : null;
    if (city !== undefined) updateData.city = city ? city.trim() : 'Garhwa';
    if (emergencyContact !== undefined) updateData.emergencyContact = emergencyContact;
    if (commissionPerOrder !== undefined) updateData.commissionPerOrder = Number(commissionPerOrder);
    
    if (bankAccountNo !== undefined) updateData.bankAccountNo = bankAccountNo;
    if (bankIfsc !== undefined) updateData.bankIfsc = bankIfsc;
    if (bankUpi !== undefined) updateData.bankUpi = bankUpi;

    if (password && password.trim().length > 0) {
      updateData.password = await bcrypt.hash(password.trim(), 10);
    }

    const updated = await prisma.rider.update({
      where: { id },
      data: updateData,
    });

    if (password && password.trim().length > 0) {
      await saveVaultEntries({ riderPasswords: { [updated.id]: password.trim() } }).catch(() => {});
    }

    if (managerSess.authorized) {
      await writeAuditLog({
        actorRole: managerSess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
        actorId: managerSess.staffId || 'ADMIN',
        actorName: managerSess.staffName || 'Manager',
        action: 'UPDATE_RIDER',
        entityType: 'RIDER',
        entityId: updated.riderCode || updated.id,
        details: { approvalStatus, isBlocked },
      });
    }

    if (approvalStatus) {
      await broadcastOrderLifecycleEvent('rider-updated', {
        riderId: updated.id,
        riderCode: updated.riderCode,
        approvalStatus: updated.approvalStatus,
        isBlocked: updated.isBlocked,
      }).catch(() => {});
    }

    const { password: _, ...sanitized } = updated;
    return NextResponse.json({ success: true, rider: sanitized });
  } catch (error: any) {
    console.error('Error updating rider:', error);
    return NextResponse.json({ error: 'Failed to update rider: ' + error.message }, { status: 500 });
  }
}

// DELETE: Remove Rider
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { id } = await params;
    const cleanId = (id || '').trim();

    if (!cleanId) {
      return NextResponse.json({ error: 'Rider ID required.' }, { status: 400 });
    }

    // Find rider by id, riderCode, or phone
    const existing = await prisma.rider.findFirst({
      where: {
        OR: [
          { id: cleanId },
          { riderCode: cleanId },
          { phone: cleanId },
        ],
      },
    });

    if (!existing) {
      return NextResponse.json({ success: true, message: 'Rider already removed or not found.' });
    }

    // Check if rider has active undelivered orders
    const activeOrders = await prisma.order.count({
      where: {
        riderId: existing.id,
        orderStatus: { in: ['Out For Delivery', 'Ready'] },
      },
    });

    if (activeOrders > 0) {
      return NextResponse.json({ 
        error: `Cannot delete this rider while they have ${activeOrders} active undelivered order(s). Unassign the orders first.` 
      }, { status: 400 });
    }

    // Unlink any completed orders to maintain order history
    await prisma.order.updateMany({
      where: { riderId: existing.id },
      data: { riderId: null },
    });

    // Delete dependent payouts and documents
    await prisma.riderPayout.deleteMany({ where: { riderId: existing.id } }).catch(() => {});
    await prisma.riderDocument.deleteMany({ where: { riderId: existing.id } }).catch(() => {});

    // Delete Rider
    await prisma.rider.delete({
      where: { id: existing.id },
    });

    return NextResponse.json({ success: true, message: 'Rider removed successfully!' });
  } catch (error: any) {
    console.error('Error deleting rider:', error);
    return NextResponse.json({ error: 'Failed to delete rider: ' + error.message }, { status: 500 });
  }
}
