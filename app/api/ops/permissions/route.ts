import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import {
  normalizeRole,
  PERMISSION_KEYS,
  PERMISSION_LABELS,
  requireRoleAccess,
  resolvePermissions,
  ROLE_DEFAULT_PERMISSIONS,
  writeAuditLog,
} from '@/lib/rbac';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { saveVaultEntries } from '@/lib/credentialVault';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const OPS_SETTINGS_SLUG = '_system_ops_settings';

async function getOpsSettings() {
  try {
    const rec = await prisma.customPage.findUnique({ where: { slug: OPS_SETTINGS_SLUG } });
    if (rec?.content) return JSON.parse(rec.content);
  } catch {}
  return { requireDeliveryPhotoProof: false, defaultDeliveryIncentive: 25 };
}

export async function GET(req: NextRequest) {
  const auth = await requireRoleAccess(req, ['ADMIN'], 'role_permissions');
  if (!auth.ok) return auth.response;

  try {
    const [staff, riders, vehicles, opsSettings] = await Promise.all([
      prisma.staffUser.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          staffCode: true,
          name: true,
          phone: true,
          email: true,
          role: true,
          canHandleOrders: true,
          canHandleWarranty: true,
          permissionsJson: true,
          assignedStore: true,
          joiningDate: true,
          salaryModel: true,
          monthlySalary: true,
          perDeliveryIncentive: true,
          isActive: true,
          isBlocked: true,
          createdAt: true,
        },
      }),
      prisma.rider.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          riderCode: true,
          name: true,
          phone: true,
          email: true,
          vehicleType: true,
          vehicleNumber: true,
          assignedVehicleId: true,
          approvalStatus: true,
          isOnline: true,
          isBlocked: true,
          salaryModel: true,
          monthlySalary: true,
          commissionPerOrder: true,
          joiningDate: true,
          assignedStore: true,
          permissionsJson: true,
          createdAt: true,
        },
      }),
      prisma.deliveryVehicle.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        select: { id: true, name: true, code: true, vehicleCategory: true, maxPayloadWeightKg: true },
      }),
      getOpsSettings(),
    ]);

    return NextResponse.json({
      success: true,
      permissionKeys: PERMISSION_KEYS,
      permissionLabels: PERMISSION_LABELS,
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
      opsSettings,
      vehicles,
      staff: staff.map((s) => {
        const appRole = normalizeRole(s.role);
        return {
          ...s,
          appRole,
          effectivePermissions: resolvePermissions(appRole, s.permissionsJson, {
            canHandleOrders: s.canHandleOrders,
            canHandleWarranty: s.canHandleWarranty,
          }),
        };
      }),
      riders: riders.map((r) => ({
        ...r,
        appRole: 'RIDER' as const,
        effectivePermissions: resolvePermissions('RIDER', r.permissionsJson),
      })),
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load roles & permissions.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN'], 'role_permissions');
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const accountType = String(body.accountType || 'STAFF').toUpperCase(); // STAFF | MANAGER | RIDER
    const name = String(body.name || '').trim();
    const rawPhone = String(body.phone || '').replace(/\D/g, '').slice(-10);
    const email = body.email ? String(body.email).trim() : null;
    const password = String(body.password || '').trim();

    if (!name || !rawPhone || rawPhone.length < 10 || !password) {
      return NextResponse.json(
        { error: 'Full name, 10-digit phone number, and initial password are required.' },
        { status: 400 }
      );
    }

    if (password.length < 4) {
      return NextResponse.json(
        { error: 'Password must be at least 4 characters long.' },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const joiningDate = body.joiningDate
      ? String(body.joiningDate).trim()
      : new Date().toISOString().slice(0, 10);
    const assignedStore = String(body.assignedStore || 'LAPIEZ_GARHWA').trim();
    const salaryModel = ['FIXED_MONTHLY', 'PER_DELIVERY', 'FIXED_PLUS_INCENTIVE'].includes(
      String(body.salaryModel || '')
    )
      ? String(body.salaryModel)
      : accountType === 'RIDER'
      ? 'PER_DELIVERY'
      : 'FIXED_MONTHLY';
    const monthlySalary = Math.max(0, Number(body.monthlySalary || 0));
    const perDeliveryIncentive = Math.max(0, Number(body.perDeliveryIncentive || (accountType === 'RIDER' ? 25 : 0)));
    const permissionsJson =
      body.permissions && typeof body.permissions === 'object'
        ? JSON.stringify(body.permissions)
        : '{}';

    if (accountType === 'RIDER') {
      const existing = await prisma.rider.findFirst({
        where: {
          OR: [
            { phone: rawPhone },
            { phone: `0${rawPhone}` },
            { phone: `+91${rawPhone}` },
            { phone: `91${rawPhone}` },
          ],
        },
      });
      if (existing) {
        return NextResponse.json({ error: 'A rider already exists with this phone number.' }, { status: 409 });
      }
      const existingRiders = await prisma.rider.findMany({ select: { riderCode: true } });
      const usedCodes = new Set(existingRiders.map((r) => (r.riderCode || '').trim().toUpperCase()).filter(Boolean));
      let nextNum = 1;
      for (const code of usedCodes) {
        const m = code.match(/LAP-RD-(\d+)/i);
        if (m) nextNum = Math.max(nextNum, parseInt(m[1], 10) + 1);
      }
      let riderCode = `LAP-RD-${String(nextNum).padStart(3, '0')}`;
      while (usedCodes.has(riderCode)) {
        nextNum++;
        riderCode = `LAP-RD-${String(nextNum).padStart(3, '0')}`;
      }

      let rider: any = null;
      for (let attempt = 0; attempt < 7; attempt++) {
        try {
          rider = await prisma.rider.create({
            data: {
              riderCode,
              name,
              phone: rawPhone,
              email,
              password: hashedPassword,
              vehicleType: String(body.vehicleType || 'BIKE').toUpperCase(),
              vehicleNumber: body.vehicleNumber ? String(body.vehicleNumber).trim().toUpperCase() : null,
              assignedVehicleId: body.assignedVehicleId ? String(body.assignedVehicleId) : null,
              approvalStatus: 'APPROVED',
              salaryModel,
              monthlySalary,
              commissionPerOrder: perDeliveryIncentive || 25,
              joiningDate,
              assignedStore,
              permissionsJson,
            },
          });
          break;
        } catch (err: any) {
          if (err?.code === 'P2002') {
            riderCode = `LAP-RD-${Math.floor(100 + Math.random() * 900)}`;
            continue;
          }
          throw err;
        }
      }
      if (!rider) {
        return NextResponse.json({ error: 'Could not generate unique Rider ID. Please try again.' }, { status: 409 });
      }
      await saveVaultEntries({ riderPasswords: { [rider.id]: password } }).catch(() => {});
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: 'CREATE_RIDER_ACCOUNT',
        entityType: 'RIDER',
        entityId: rider.riderCode || rider.id,
      }).catch(() => {});
      return NextResponse.json({ success: true, rider });
    }

    const existingStaff = await prisma.staffUser.findFirst({
      where: {
        OR: [
          { phone: rawPhone },
          { phone: `0${rawPhone}` },
          { phone: `+91${rawPhone}` },
          { phone: `91${rawPhone}` },
        ],
      },
    });
    if (existingStaff) {
      return NextResponse.json({ error: 'An employee already exists with this phone number.' }, { status: 409 });
    }

    const role = accountType === 'MANAGER' ? 'MANAGER' : 'COUNTER';
    const prefix = role === 'MANAGER' ? 'LAP-MGR' : 'LAP-STF';
    const existingStaffRows = await prisma.staffUser.findMany({ select: { staffCode: true } });
    const usedStaffCodes = new Set(existingStaffRows.map((s) => (s.staffCode || '').trim().toUpperCase()).filter(Boolean));
    let nextStaffNum = 1;
    for (const code of usedStaffCodes) {
      const m = code.match(/(\d+)$/);
      if (m) nextStaffNum = Math.max(nextStaffNum, parseInt(m[1], 10) + 1);
    }
    let staffCode = `${prefix}-${String(nextStaffNum).padStart(3, '0')}`;
    while (usedStaffCodes.has(staffCode)) {
      nextStaffNum++;
      staffCode = `${prefix}-${String(nextStaffNum).padStart(3, '0')}`;
    }

    let staff: any = null;
    for (let attempt = 0; attempt < 7; attempt++) {
      try {
        staff = await prisma.staffUser.create({
          data: {
            staffCode,
            name,
            phone: rawPhone,
            email,
            password: hashedPassword,
            role,
            canHandleOrders: body.canHandleOrders !== false,
            canHandleWarranty: body.canHandleWarranty !== false,
            permissionsJson,
            assignedStore,
            joiningDate,
            salaryModel,
            monthlySalary: monthlySalary || (role === 'MANAGER' ? 22000 : 12000),
            perDeliveryIncentive,
            isActive: true,
          },
          select: {
            id: true,
            staffCode: true,
            name: true,
            phone: true,
            email: true,
            role: true,
            salaryModel: true,
            monthlySalary: true,
          },
        });
        break;
      } catch (err: any) {
        if (err?.code === 'P2002') {
          staffCode = `${prefix}-${Math.floor(100 + Math.random() * 900)}`;
          continue;
        }
        throw err;
      }
    }
    if (!staff) {
      return NextResponse.json({ error: 'Could not generate unique Staff ID. Please try again.' }, { status: 409 });
    }

    await saveVaultEntries({ staffPasswords: { [staff.id]: password } }).catch(() => {});

    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'CREATE_EMPLOYEE_ACCOUNT',
      entityType: 'STAFF',
      entityId: staff.staffCode,
      details: { role },
    }).catch(() => {});

    return NextResponse.json({ success: true, staff });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to create employee.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();

  const auth = await requireRoleAccess(req, ['ADMIN'], 'role_permissions');
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();

    if (body.opsSettings && typeof body.opsSettings === 'object') {
      const current = await getOpsSettings();
      const next = {
        ...current,
        requireDeliveryPhotoProof: Boolean(body.opsSettings.requireDeliveryPhotoProof),
        defaultDeliveryIncentive: Math.max(0, Number(body.opsSettings.defaultDeliveryIncentive ?? 25) || 25),
      };
      await prisma.customPage.upsert({
        where: { slug: OPS_SETTINGS_SLUG },
        update: { content: JSON.stringify(next), updatedAt: new Date() },
        create: {
          slug: OPS_SETTINGS_SLUG,
          title: 'System Operational Settings',
          content: JSON.stringify(next),
          status: 'draft',
        },
      });
      return NextResponse.json({ success: true, opsSettings: next });
    }

    const entityType = String(body.entityType || 'STAFF').toUpperCase();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Employee id is required.' }, { status: 400 });
    }

    if (typeof body.newPassword === 'string' && body.newPassword.trim().length > 0 && body.newPassword.trim().length < 4) {
      return NextResponse.json({ error: 'New password must be at least 4 characters long.' }, { status: 400 });
    }
    const rawNewPassword =
      typeof body.newPassword === 'string' && body.newPassword.trim().length >= 4
        ? body.newPassword.trim()
        : null;
    const passwordUpdate = rawNewPassword ? await bcrypt.hash(rawNewPassword, 10) : undefined;

    if (entityType === 'RIDER') {
      const data: Record<string, unknown> = {};
      if (body.permissions && typeof body.permissions === 'object') {
        data.permissionsJson = JSON.stringify(body.permissions);
      }
      if (body.isBlocked !== undefined) data.isBlocked = Boolean(body.isBlocked);
      if (body.assignedVehicleId !== undefined) {
        data.assignedVehicleId = body.assignedVehicleId ? String(body.assignedVehicleId) : null;
      }
      if (body.vehicleType !== undefined) data.vehicleType = String(body.vehicleType);
      if (body.salaryModel !== undefined) data.salaryModel = String(body.salaryModel);
      if (body.monthlySalary !== undefined) data.monthlySalary = Math.max(0, Number(body.monthlySalary) || 0);
      if (body.commissionPerOrder !== undefined) {
        data.commissionPerOrder = Math.max(0, Number(body.commissionPerOrder) || 0);
      }
      if (passwordUpdate) data.password = passwordUpdate;

      const updated = await prisma.rider.update({ where: { id }, data });
      if (rawNewPassword) {
        await saveVaultEntries({ riderPasswords: { [updated.id]: rawNewPassword } }).catch(() => {});
      }
      await writeAuditLog({
        actorRole: 'ADMIN',
        actorId: auth.actor.actorId,
        actorName: auth.actor.actorName,
        action: 'UPDATE_RIDER_PERMISSIONS',
        entityType: 'RIDER',
        entityId: updated.riderCode || updated.id,
      });
      return NextResponse.json({ success: true, rider: updated });
    }

    const data: Record<string, unknown> = {};
    if (body.permissions && typeof body.permissions === 'object') {
      data.permissionsJson = JSON.stringify(body.permissions);
      data.canHandleOrders = Boolean(body.permissions.pack_orders || body.permissions.view_all_orders);
    }
    if (body.role !== undefined && ['COUNTER', 'TECHNICIAN', 'MANAGER'].includes(String(body.role).toUpperCase())) {
      data.role = String(body.role).toUpperCase();
    }
    if (body.isActive !== undefined) {
      data.isActive = Boolean(body.isActive);
      data.isBlocked = !Boolean(body.isActive);
    }
    if (body.isBlocked !== undefined) {
      data.isBlocked = Boolean(body.isBlocked);
      data.isActive = !Boolean(body.isBlocked);
    }
    if (body.salaryModel !== undefined) data.salaryModel = String(body.salaryModel);
    if (body.monthlySalary !== undefined) data.monthlySalary = Math.max(0, Number(body.monthlySalary) || 0);
    if (body.perDeliveryIncentive !== undefined) {
      data.perDeliveryIncentive = Math.max(0, Number(body.perDeliveryIncentive) || 0);
    }
    if (passwordUpdate) data.password = passwordUpdate;

    const updated = await prisma.staffUser.update({
      where: { id },
      data,
      select: {
        id: true,
        staffCode: true,
        name: true,
        role: true,
        isActive: true,
        isBlocked: true,
        permissionsJson: true,
        salaryModel: true,
        monthlySalary: true,
        perDeliveryIncentive: true,
      },
    });
    if (rawNewPassword) {
      await saveVaultEntries({ staffPasswords: { [updated.id]: rawNewPassword } }).catch(() => {});
    }

    await writeAuditLog({
      actorRole: 'ADMIN',
      actorId: auth.actor.actorId,
      actorName: auth.actor.actorName,
      action: 'UPDATE_STAFF_PERMISSIONS',
      entityType: 'STAFF',
      entityId: updated.staffCode,
      details: { role: updated.role, isActive: updated.isActive },
    });

    return NextResponse.json({ success: true, staff: updated });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Failed to update employee permissions.' }, { status: 500 });
  }
}
