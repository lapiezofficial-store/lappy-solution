import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  hasAdminSession,
  validatePasswordPolicy,
  hashPassword,
  setRuntimeAdminPassword,
  createAdminSession,
  adminSessionCookie,
} from '@/lib/adminAuth';
import { MAX_PASSWORD_LENGTH, isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { loadCredentialVault, saveVaultEntries } from '@/lib/credentialVault';
import { writeAuditLog } from '@/lib/rbac';
import { updateOwnerPinsInStore, syncDevicesFromDb } from '@/lib/deviceSecurity';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized. Super Admin session required.' }, { status: 401 });
  }

  try {
    await syncDevicesFromDb();
    const [vault, settings, staffRows, riderRows] = await Promise.all([
      loadCredentialVault(),
      prisma.siteSettings.findUnique({
        where: { id: 'default' },
        select: { staffPin: true, adminPassword: true },
      }).catch(() => null),
      prisma.staffUser.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          staffCode: true,
          name: true,
          phone: true,
          role: true,
          isBlocked: true,
        },
      }),
      prisma.rider.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          riderCode: true,
          name: true,
          phone: true,
          city: true,
          approvalStatus: true,
          isBlocked: true,
        },
      }),
    ]);

    let resolvedAdminPassword = vault.adminPassword || '';
    if (!resolvedAdminPassword && settings?.adminPassword) {
      const matchesDefault = await bcrypt.compare('Lapiez@2026#', settings.adminPassword).catch(() => false);
      if (matchesDefault) {
        resolvedAdminPassword = 'Lapiez@2026#';
      }
    } else if (!resolvedAdminPassword && process.env.ADMIN_PASSWORD) {
      resolvedAdminPassword = process.env.ADMIN_PASSWORD;
    }

    return NextResponse.json({
      success: true,
      adminPassword: resolvedAdminPassword || null,
      staffPin: vault.staffPin || settings?.staffPin || '1234',
      ownerMasterPin: vault.ownerMasterPin || process.env.OWNER_MASTER_PIN || '960882',
      ownerCoPin: vault.ownerCoPin || process.env.OWNER_CO_PIN || '822114',
      staffAccounts: staffRows.map((s) => ({
        ...s,
        savedPassword: vault.staffPasswords[s.id] || null,
      })),
      riderAccounts: riderRows.map((r) => ({
        ...r,
        savedPassword: vault.riderPasswords[r.id] || null,
      })),
    });
  } catch (err) {
    console.error('Error loading admin credentials vault:', err);
    return NextResponse.json({ error: 'Failed to load credential vault' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized. Super Admin session required.' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    const targetType = typeof body?.targetType === 'string' ? body.targetType : '';
    const targetId = typeof body?.targetId === 'string' ? body.targetId.trim() : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    if (targetType === 'ADMIN') {
      const policy = validatePasswordPolicy(newPassword);
      if (!policy.isValid) {
        return NextResponse.json({ error: policy.error }, { status: 400 });
      }
      const hashed = await hashPassword(newPassword);
      await prisma.siteSettings.upsert({
        where: { id: 'default' },
        update: { adminPassword: hashed },
        create: { id: 'default', adminPassword: hashed },
      });
      setRuntimeAdminPassword(hashed);
      await saveVaultEntries({ adminPassword: newPassword }).catch((e) => console.warn('Vault write warning:', e));
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Super Admin',
        action: 'UPDATE_ADMIN_PASSWORD',
        entityType: 'CREDENTIALS',
        entityId: 'ADMIN',
      }).catch(() => {});

      const sessionToken = createAdminSession();
      const response = NextResponse.json({
        success: true,
        message: 'Master Admin Password updated without requiring old password!',
      });
      response.cookies.set(adminSessionCookie.name, sessionToken, adminSessionCookie.options);
      return response;
    }

    if (targetType === 'STAFF_PIN') {
      if (!newPassword || newPassword.length < 4 || newPassword.length > 32) {
        return NextResponse.json({ error: 'Counter Staff PIN must be 4 to 32 characters.' }, { status: 400 });
      }
      await prisma.siteSettings.upsert({
        where: { id: 'default' },
        update: { staffPin: newPassword },
        create: { id: 'default', staffPin: newPassword },
      });
      await saveVaultEntries({ staffPin: newPassword }).catch((e) => console.warn('Vault write warning:', e));
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Super Admin',
        action: 'UPDATE_STAFF_PIN',
        entityType: 'CREDENTIALS',
        entityId: 'STAFF_PIN',
      }).catch(() => {});
      return NextResponse.json({ success: true, message: 'Counter Staff PIN updated!' });
    }

    if (targetType === 'OWNER_PINS') {
      const ownerMasterPin = typeof body?.ownerMasterPin === 'string' ? body.ownerMasterPin.trim() : '';
      const ownerCoPin = typeof body?.ownerCoPin === 'string' ? body.ownerCoPin.trim() : '';
      if ((!ownerMasterPin || ownerMasterPin.length < 4) && (!ownerCoPin || ownerCoPin.length < 4)) {
        return NextResponse.json({ error: 'Enter valid 4+ character Owner PIN(s).' }, { status: 400 });
      }
      await updateOwnerPinsInStore({
        ownerMasterPin: ownerMasterPin || undefined,
        ownerCoPin: ownerCoPin || undefined,
      });
      await saveVaultEntries({
        ...(ownerMasterPin ? { ownerMasterPin } : {}),
        ...(ownerCoPin ? { ownerCoPin } : {}),
      }).catch((e) => console.warn('Vault write warning:', e));
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Super Admin',
        action: 'UPDATE_OWNER_PINS',
        entityType: 'CREDENTIALS',
        entityId: 'OWNER_PINS',
      }).catch(() => {});
      return NextResponse.json({ success: true, message: 'Owner 2FA PINs updated!' });
    }

    if (targetType === 'STAFF') {
      if (!targetId || !newPassword || newPassword.length < 3 || newPassword.length > MAX_PASSWORD_LENGTH) {
        return NextResponse.json({ error: 'Valid staff ID and password (3-128 chars) required.' }, { status: 400 });
      }
      const hashed = await bcrypt.hash(newPassword, 10);
      const updated = await prisma.staffUser.update({
        where: { id: targetId },
        data: { password: hashed },
        select: { id: true, name: true, staffCode: true },
      });
      await saveVaultEntries({ staffPasswords: { [updated.id]: newPassword } }).catch((e) =>
        console.warn('Vault write warning:', e)
      );
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Super Admin',
        action: 'RESET_STAFF_PASSWORD',
        entityType: 'STAFF',
        entityId: updated.staffCode,
      }).catch(() => {});
      return NextResponse.json({
        success: true,
        message: `${updated.name} (${updated.staffCode}) password updated!`,
      });
    }

    if (targetType === 'RIDER') {
      if (!targetId || !newPassword || newPassword.length < 4 || newPassword.length > MAX_PASSWORD_LENGTH) {
        return NextResponse.json({ error: 'Valid rider ID and password (4-128 chars) required.' }, { status: 400 });
      }
      const hashed = await bcrypt.hash(newPassword, 10);
      const updated = await prisma.rider.update({
        where: { id: targetId },
        data: { password: hashed },
        select: { id: true, name: true, riderCode: true },
      });
      await saveVaultEntries({ riderPasswords: { [updated.id]: newPassword } }).catch((e) =>
        console.warn('Vault write warning:', e)
      );
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: 'ADMIN',
        actorName: 'Super Admin',
        action: 'RESET_RIDER_PASSWORD',
        entityType: 'RIDER',
        entityId: updated.riderCode || updated.id,
      }).catch(() => {});
      return NextResponse.json({
        success: true,
        message: `Rider ${updated.name} (${updated.riderCode}) password updated!`,
      });
    }

    return NextResponse.json({ error: 'Invalid credential targetType.' }, { status: 400 });
  } catch (err: any) {
    console.error('Error updating credential:', err);
    if (err?.code === 'P2025') {
      return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
    }
    return NextResponse.json({ error: err?.message || 'Failed to update password.' }, { status: 500 });
  }
}
