import { NextRequest, NextResponse } from 'next/server';
import { verifyAndCheckAdminPassword } from '@/lib/adminAuth';
import {
  verifyStaffCredentials,
  createStaffSession,
  staffSessionCookie,
  hasManagerOrAdminSession,
} from '@/lib/staffAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  const session = hasManagerOrAdminSession(request);
  if (!session.authorized) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({
    authenticated: true,
    staffId: session.staffId || null,
    staffCode: session.staffCode || 'MANAGER',
    staffName: session.staffName || 'Main Manager',
    role: session.role || 'MANAGER',
    canHandleOrders: true,
    canHandleWarranty: true,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body?.password === 'string' ? body.password.trim() : '';
    const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
    const managerName = typeof body?.managerName === 'string' && body.managerName.trim()
      ? body.managerName.trim()
      : 'Main Manager';

    // 1. Staff Manager Account login (Code/Phone + Password)
    if (identifier && password) {
      const check = await verifyStaffCredentials(identifier, password);
      if (!check.ok || !check.staff) {
        return NextResponse.json({ error: check.error || 'Invalid Manager ID or Password' }, { status: 401 });
      }

      if (check.staff.role !== 'MANAGER') {
        return NextResponse.json(
          { error: 'Access denied: Sirf MANAGER role wale accounts hi Main Manager Command Center khol sakte hain.' },
          { status: 403 }
        );
      }

      const token = createStaffSession(check.staff.name, {
        staffId: check.staff.id,
        staffCode: check.staff.staffCode,
        role: 'MANAGER',
        canHandleOrders: true,
        canHandleWarranty: true,
      });

      const response = NextResponse.json({
        success: true,
        staffId: check.staff.id,
        staffCode: check.staff.staffCode,
        staffName: check.staff.name,
        role: 'MANAGER',
        canHandleOrders: true,
        canHandleWarranty: true,
        token,
      });
      response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
      return response;
    }

    // 2. Super Admin Master Passkey fallback
    const secretToVerify = pin || password;
    if (!secretToVerify) {
      return NextResponse.json({ error: 'Manager ID & Password ya Master Passkey dalein.' }, { status: 400 });
    }

    const adminCheck = await verifyAndCheckAdminPassword(secretToVerify);
    if (!adminCheck.isValid) {
      return NextResponse.json({ error: 'Incorrect Manager credentials.' }, { status: 401 });
    }

    const token = createStaffSession(managerName, {
      staffCode: 'ADMIN-MGR',
      role: 'MANAGER',
      canHandleOrders: true,
      canHandleWarranty: true,
    });

    const response = NextResponse.json({
      success: true,
      staffId: null,
      staffCode: 'ADMIN-MGR',
      staffName: managerName,
      role: 'MANAGER',
      canHandleOrders: true,
      canHandleWarranty: true,
      token,
    });
    response.cookies.set(staffSessionCookie.name, token, staffSessionCookie.options);
    return response;
  } catch (error: any) {
    console.error('Manager auth error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(staffSessionCookie.name, '', {
    ...staffSessionCookie.options,
    maxAge: 0,
  });
  return response;
}
