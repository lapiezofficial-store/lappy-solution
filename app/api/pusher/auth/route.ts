import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { pusherServer } from '@/lib/pusher';
import { hasManagerOrAdminSession, hasStaffOrAdminSession } from '@/lib/staffAuth';
import { requireRiderSession } from '@/lib/security';
import { authorizeOrderOwner, getVerifiedCustomerSession } from '@/lib/customerAuth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!pusherServer) {
    return NextResponse.json({ error: 'Realtime channel server is not configured.' }, { status: 503 });
  }

  let socketId = '';
  let channelName = '';

  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const body = await request.json().catch(() => null);
    socketId = typeof body?.socket_id === 'string' ? body.socket_id.trim() : '';
    channelName = typeof body?.channel_name === 'string' ? body.channel_name.trim() : '';
  } else {
    const formData = await request.formData().catch(() => null);
    if (formData) {
      socketId = String(formData.get('socket_id') || '').trim();
      channelName = String(formData.get('channel_name') || '').trim();
    }
  }

  if (!socketId || !channelName || !channelName.startsWith('private-')) {
    return NextResponse.json({ error: 'Invalid Pusher channel authentication request.' }, { status: 400 });
  }

  let authorized = false;

  if (channelName === 'private-admin-channel') {
    authorized = hasManagerOrAdminSession(request).authorized;
  } else if (channelName === 'private-ops-channel') {
    authorized = hasManagerOrAdminSession(request).authorized;
  } else if (channelName === 'private-riders-channel') {
    authorized = requireRiderSession(request).authorized || hasStaffOrAdminSession(request).authorized;
  } else if (channelName.startsWith('private-customer-order-')) {
    const orderId = channelName.slice('private-customer-order-'.length).trim();
    if (orderId) {
      const order = await prisma.order.findFirst({
        where: { OR: [{ orderId }, { id: orderId }] },
        select: { orderId: true, customerId: true, customerEmail: true, phone: true, riderId: true },
      });
      if (order) {
        authorized = authorizeOrderOwner(request, order).authorized;
      }
    }
  } else if (channelName.startsWith('private-customer-')) {
    const target = channelName.slice('private-customer-'.length).trim();
    const staff = hasStaffOrAdminSession(request);
    const cust = getVerifiedCustomerSession(request);
    if (staff.authorized) {
      authorized = true;
    } else if (cust && target) {
      authorized = Boolean(
        (cust.sub && cust.sub === target) ||
        (cust.orderIds && cust.orderIds.includes(target))
      );
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: 'Forbidden channel subscription.' }, { status: 403 });
  }

  const authResponse = pusherServer.authorizeChannel(socketId, channelName);
  return NextResponse.json(authResponse);
}
