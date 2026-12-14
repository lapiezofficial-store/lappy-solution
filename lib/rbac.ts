import { NextResponse } from 'next/server';
import { prisma } from './prisma';
import { verifyAdminSessionActive } from './adminAuth';
import { hasStaffOrAdminSession, syncStaffRevocationState } from './staffAuth';
import { requireRiderSession } from './security';

export type AppRole = 'ADMIN' | 'MANAGER' | 'STAFF' | 'RIDER';

export const PERMISSION_KEYS = [
  'view_all_orders',
  'add_products',
  'edit_product_price',
  'update_stock',
  'confirm_orders',
  'pack_orders',
  'assign_riders',
  'update_delivery',
  'change_delivery_rates',
  'collect_cod',
  'approve_refunds',
  'view_sales_reports',
  'manage_staff',
  'manage_riders',
  'manage_salaries',
  'payment_settings',
  'role_permissions',
  'system_settings',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type PermissionMap = Record<PermissionKey, boolean>;

export const PERMISSION_LABELS: Record<PermissionKey, string> = {
  view_all_orders: 'View All Orders',
  add_products: 'Add / Edit Products',
  edit_product_price: 'Edit Product Price',
  update_stock: 'Update Stock',
  confirm_orders: 'Confirm Orders',
  pack_orders: 'Pack Orders',
  assign_riders: 'Assign Riders',
  update_delivery: 'Update Delivery Status',
  change_delivery_rates: 'Change Delivery Rates',
  collect_cod: 'Collect COD',
  approve_refunds: 'Approve Returns / Refunds',
  view_sales_reports: 'View Sales Reports',
  manage_staff: 'Manage Staff',
  manage_riders: 'Manage Riders',
  manage_salaries: 'Manage Salaries',
  payment_settings: 'Payment Settings',
  role_permissions: 'Role Permissions',
  system_settings: 'System Settings',
};

const ALL_TRUE: PermissionMap = PERMISSION_KEYS.reduce(
  (acc, k) => ({ ...acc, [k]: true }),
  {} as PermissionMap
);

const ALL_FALSE: PermissionMap = PERMISSION_KEYS.reduce(
  (acc, k) => ({ ...acc, [k]: false }),
  {} as PermissionMap
);

export const ROLE_DEFAULT_PERMISSIONS: Record<AppRole, PermissionMap> = {
  ADMIN: { ...ALL_TRUE },
  MANAGER: {
    ...ALL_FALSE,
    view_all_orders: true,
    add_products: false,
    edit_product_price: false,
    update_stock: false,
    confirm_orders: true,
    pack_orders: true,
    assign_riders: true,
    update_delivery: true,
    change_delivery_rates: false,
    collect_cod: false,
    approve_refunds: true,
    view_sales_reports: true,
    manage_staff: false,
    manage_riders: true,
    manage_salaries: false,
    payment_settings: false,
    role_permissions: false,
    system_settings: false,
  },
  STAFF: {
    ...ALL_FALSE,
  },
  RIDER: {
    ...ALL_FALSE,
    update_delivery: true,
    collect_cod: true,
  },
};

export interface AuthenticatedActor {
  role: AppRole;
  rawRole: string;
  actorId: string;
  actorCode: string;
  actorName: string;
  permissions: PermissionMap;
  assignedStore: string;
}

export function normalizeRole(rawRole?: string | null): AppRole {
  const upper = String(rawRole || '').trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'SUPER_ADMIN') return 'ADMIN';
  if (upper === 'MANAGER') return 'MANAGER';
  if (upper === 'RIDER') return 'RIDER';
  return 'STAFF';
}

export function resolvePermissions(
  role: AppRole,
  permissionsJson?: string | null,
  legacy?: { canHandleOrders?: boolean; canHandleWarranty?: boolean }
): PermissionMap {
  const base = { ...ROLE_DEFAULT_PERMISSIONS[role] };
  if (role === 'ADMIN') return base;
  if (role === 'STAFF') return { ...ALL_FALSE };

  if (legacy && role === 'MANAGER' && legacy.canHandleOrders === false) {
    base.pack_orders = false;
  }

  if (permissionsJson) {
    try {
      const parsed = JSON.parse(permissionsJson);
      if (parsed && typeof parsed === 'object') {
        for (const key of PERMISSION_KEYS) {
          if (typeof parsed[key] === 'boolean') {
            base[key] = parsed[key];
          }
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  // Hard security guard: never allow non-admin roles to grant themselves Admin-only system powers
  base.payment_settings = false;
  base.role_permissions = false;
  base.system_settings = false;
  if (role === 'MANAGER') {
    base.add_products = false;
    base.update_stock = false;
    base.manage_staff = false;
  }

  return base;
}

export async function resolveAuthenticatedActor(req: Request): Promise<AuthenticatedActor | null> {
  const prefersRider =
    Boolean(req.headers.get('x-rider-token')) ||
    req.url.includes('portal=rider');

  const resolveRiderActor = async (): Promise<AuthenticatedActor | null> => {
    const riderSess = requireRiderSession(req);
    if (riderSess.authorized && riderSess.riderId) {
      const dbRider = await prisma.rider.findUnique({
        where: { id: riderSess.riderId },
        select: {
          id: true,
          riderCode: true,
          name: true,
          isBlocked: true,
          approvalStatus: true,
          permissionsJson: true,
          assignedStore: true,
        },
      });
      if (!dbRider || dbRider.isBlocked || dbRider.approvalStatus !== 'APPROVED') {
        return null;
      }
      return {
        role: 'RIDER',
        rawRole: 'RIDER',
        actorId: dbRider.id,
        actorCode: dbRider.riderCode || 'RIDER',
        actorName: dbRider.name,
        permissions: resolvePermissions('RIDER', dbRider.permissionsJson),
        assignedStore: dbRider.assignedStore || 'LAPIEZ_GARHWA',
      };
    }
    return null;
  };

  if (prefersRider) {
    const riderActor = await resolveRiderActor();
    if (riderActor) return riderActor;
    return null;
  }

  await Promise.all([syncStaffRevocationState()]);

  // 1. Admin session
  if (await verifyAdminSessionActive(req)) {
    return {
      role: 'ADMIN',
      rawRole: 'ADMIN',
      actorId: 'ADMIN',
      actorCode: 'ADMIN',
      actorName: 'Admin',
      permissions: { ...ALL_TRUE },
      assignedStore: 'LAPIEZ_GARHWA',
    };
  }

  // 2. Staff / Manager session
  const staffSess = hasStaffOrAdminSession(req);
  if (staffSess.authorized) {
    if (staffSess.staffId) {
      const dbUser = await prisma.staffUser.findUnique({
        where: { id: staffSess.staffId },
        select: {
          id: true,
          staffCode: true,
          name: true,
          role: true,
          isBlocked: true,
          isActive: true,
          canHandleOrders: true,
          canHandleWarranty: true,
          permissionsJson: true,
          assignedStore: true,
        },
      });
      if (!dbUser || dbUser.isBlocked || !dbUser.isActive) {
        return null;
      }
      const role = normalizeRole(dbUser.role);
      return {
        role,
        rawRole: dbUser.role,
        actorId: dbUser.id,
        actorCode: dbUser.staffCode,
        actorName: dbUser.name,
        permissions: resolvePermissions(role, dbUser.permissionsJson, {
          canHandleOrders: dbUser.canHandleOrders,
          canHandleWarranty: dbUser.canHandleWarranty,
        }),
        assignedStore: dbUser.assignedStore || 'LAPIEZ_GARHWA',
      };
    }

    const fallbackRole = normalizeRole(staffSess.role);
    return {
      role: fallbackRole,
      rawRole: staffSess.role || fallbackRole,
      actorId: fallbackRole === 'MANAGER' ? 'MANAGER_PIN' : 'STAFF_PIN',
      actorCode: staffSess.staffCode || fallbackRole,
      actorName: staffSess.staffName || (fallbackRole === 'MANAGER' ? 'Manager' : 'Staff'),
      permissions: resolvePermissions(fallbackRole, null, {
        canHandleOrders: staffSess.canHandleOrders,
        canHandleWarranty: staffSess.canHandleWarranty,
      }),
      assignedStore: 'LAPIEZ_GARHWA',
    };
  }

  // 3. Rider session
  return resolveRiderActor();
}

export async function requireRoleAccess(
  req: Request,
  allowedRoles: AppRole[],
  requiredPermission?: PermissionKey
): Promise<{ ok: true; actor: AuthenticatedActor } | { ok: false; response: NextResponse }> {
  const actor = await resolveAuthenticatedActor(req);
  if (!actor) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }),
    };
  }

  if (!allowedRoles.includes(actor.role)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Access denied for your role.' }, { status: 403 }),
    };
  }

  if (requiredPermission && !actor.permissions[requiredPermission]) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: `Permission required: ${PERMISSION_LABELS[requiredPermission]}` },
        { status: 403 }
      ),
    };
  }

  return { ok: true, actor };
}

export async function writeAuditLog(params: {
  actorRole: string;
  actorId?: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorRole: params.actorRole,
        actorId: params.actorId || null,
        actorName: params.actorName,
        action: params.action,
        entityType: params.entityType,
        entityId: String(params.entityId),
        detailsJson: params.details ? JSON.stringify(params.details) : null,
      },
    });
  } catch (err) {
    console.warn('Audit log write failed:', err);
  }
}

export function normalizeVehicleCategory(vehicleTypeOrCode?: string | null): string {
  const v = String(vehicleTypeOrCode || '').trim().toLowerCase();
  if (v.includes('truck') || v.includes('van') || v.includes('tempo')) return 'mini_truck';
  if (v.includes('auto') || v.includes('rickshaw') || v.includes('ev_3')) return 'auto';
  return 'bike';
}

export async function getOrderCargoMetrics(order: {
  itemsJson: string;
  deliveryBreakdownJson?: string | null;
  packedWeightKg?: number | null;
  packedLengthCm?: number | null;
  packedWidthCm?: number | null;
  packedHeightCm?: number | null;
}) {
  let items: Array<{
    id?: string;
    productId?: string;
    name?: string;
    quantity?: number;
    price?: number;
  }> = [];
  try {
    const parsed = JSON.parse(order.itemsJson);
    if (Array.isArray(parsed)) items = parsed;
  } catch {}

  let breakdown: { roadDistanceKm?: number; selectedVehicleName?: string; totalActualWeightKg?: number; totalCargoVolumeCm3?: number } | null = null;
  if (order.deliveryBreakdownJson) {
    try {
      breakdown = JSON.parse(order.deliveryBreakdownJson);
    } catch {}
  }

  const productIds = items
    .map((it) => it.productId || it.id)
    .filter((x): x is string => Boolean(x));

  const products = productIds.length
    ? await prisma.product.findMany({
        where: { id: { in: productIds } },
        select: {
          id: true,
          name: true,
          sku: true,
          weightKg: true,
          lengthCm: true,
          widthCm: true,
          heightCm: true,
          isFragile: true,
          specialHandling: true,
          requiredVehicleId: true,
        },
      })
    : [];
  const productMap = new Map(products.map((p) => [p.id, p]));

  let calcActualWeightKg = 0;
  let calcVolumeCm3 = 0;
  let maxLen = 0;
  let maxWid = 0;
  let maxHei = 0;
  let hasFragile = false;

  const enrichedItems = items.map((it) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const p = productMap.get(it.productId || it.id || '');
    const weightKg = Number(p?.weightKg || 0.5);
    const lengthCm = Number(p?.lengthCm || 20);
    const widthCm = Number(p?.widthCm || 15);
    const heightCm = Number(p?.heightCm || 10);
    if (p?.isFragile || p?.specialHandling) hasFragile = true;

    calcActualWeightKg += weightKg * qty;
    calcVolumeCm3 += lengthCm * widthCm * heightCm * qty;
    maxLen = Math.max(maxLen, lengthCm);
    maxWid = Math.max(maxWid, widthCm);
    maxHei = Math.max(maxHei, heightCm);

    return {
      productId: it.productId || it.id || '',
      name: it.name || p?.name || 'Item',
      sku: p?.sku || '',
      quantity: qty,
      price: Number(it.price || 0),
      weightKg,
      lengthCm,
      widthCm,
      heightCm,
      isFragile: Boolean(p?.isFragile),
    };
  });

  const totalActualWeightKg =
    Number(order.packedWeightKg) > 0
      ? Number(order.packedWeightKg)
      : Number(breakdown?.totalActualWeightKg) > 0
      ? Number(breakdown?.totalActualWeightKg)
      : Math.round(calcActualWeightKg * 100) / 100;

  const totalCargoVolumeCm3 =
    order.packedLengthCm && order.packedWidthCm && order.packedHeightCm
      ? order.packedLengthCm * order.packedWidthCm * order.packedHeightCm
      : Number(breakdown?.totalCargoVolumeCm3) > 0
      ? Number(breakdown?.totalCargoVolumeCm3)
      : Math.round(calcVolumeCm3);

  const roadDistanceKm = Number(breakdown?.roadDistanceKm || 0);
  const requiredVehicleName = String(breakdown?.selectedVehicleName || '').trim();

  return {
    items: enrichedItems,
    totalActualWeightKg,
    totalCargoVolumeCm3,
    maxDimensions: {
      lengthCm: Number(order.packedLengthCm || maxLen),
      widthCm: Number(order.packedWidthCm || maxWid),
      heightCm: Number(order.packedHeightCm || maxHei),
    },
    roadDistanceKm,
    requiredVehicleName,
    hasFragile,
  };
}

export function evaluateVehicleSuitability(
  vehicle: {
    name: string;
    vehicleCategory: string;
    maxPayloadWeightKg: number;
    cargoLengthCm: number;
    cargoWidthCm: number;
    cargoHeightCm: number;
    usableCargoVolumeCm3: number;
  },
  cargo: {
    totalActualWeightKg: number;
    totalCargoVolumeCm3: number;
    maxDimensions: { lengthCm: number; widthCm: number; heightCm: number };
  }
): { suitable: boolean; reason?: string } {
  if (cargo.totalActualWeightKg > vehicle.maxPayloadWeightKg) {
    return {
      suitable: false,
      reason: `Insufficient capacity (max ${vehicle.maxPayloadWeightKg} kg)`,
    };
  }
  const vSorted = [vehicle.cargoLengthCm, vehicle.cargoWidthCm, vehicle.cargoHeightCm].sort((a, b) => b - a);
  const iSorted = [cargo.maxDimensions.lengthCm, cargo.maxDimensions.widthCm, cargo.maxDimensions.heightCm].sort(
    (a, b) => b - a
  );
  if (iSorted[0] > vSorted[0] || iSorted[1] > vSorted[1] || iSorted[2] > vSorted[2]) {
    return {
      suitable: false,
      reason: `Package exceeds ${vehicle.name} dimensions`,
    };
  }
  if (cargo.totalCargoVolumeCm3 > vehicle.usableCargoVolumeCm3) {
    return {
      suitable: false,
      reason: `Insufficient cargo volume`,
    };
  }
  return { suitable: true };
}
