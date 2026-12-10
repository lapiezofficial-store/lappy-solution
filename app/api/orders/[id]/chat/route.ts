import type { Prisma } from '@prisma/client';
import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authorizeOrderOwner } from '@/lib/customerAuth';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { requireRiderSession, isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';

type ChatRole = 'ADMIN' | 'RIDER' | 'CUSTOMER';
type RouteContext = { params: Promise<{ id: string }> };

function findOrder(id: string) {
  return prisma.order.findFirst({
    where: { OR: [{ id }, { orderId: id }] },
    select: {
      id: true,
      orderId: true,
      customerId: true,
      customerEmail: true,
      phone: true,
      riderId: true,
      customerName: true,
      rider: { select: { name: true } },
    },
  });
}

function getChatRole(
  req: Request,
  role: unknown,
  order: {
    orderId: string;
    customerId: string | null;
    customerEmail: string | null;
    phone: string | null;
    riderId: string | null;
  }
): ChatRole | null {
  if (role === 'ADMIN') return hasManagerOrAdminSession(req).authorized ? role : null;
  if (role === 'RIDER') {
    const session = requireRiderSession(req);
    return session.authorized && session.riderId === order.riderId ? role : null;
  }
  if (role === 'CUSTOMER') {
    const ownership = authorizeOrderOwner(req, order);
    return ownership.authorized ? 'CUSTOMER' : null;
  }
  return null;
}

function chatFilter(
  order: { id: string; orderId: string; riderId: string | null },
  role: ChatRole,
): Prisma.OrderChatMessageWhereInput {
  return {
    orderId: { in: [order.id, order.orderId] },
    ...(role === 'CUSTOMER'
      ? { senderType: { in: ['CUSTOMER', 'RIDER'] } }
      : role === 'RIDER'
        ? { OR: [{ senderType: { not: 'ADMIN' } }, { senderType: 'ADMIN', riderId: order.riderId }] }
        : {}),
  };
}

export async function GET(req: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const order = await findOrder(id.trim());
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });

    const role = getChatRole(req, new URL(req.url).searchParams.get('viewer') || 'CUSTOMER', order);
    if (!role) return NextResponse.json({ error: 'Chat access denied.' }, { status: 403 });

    const messages = await prisma.orderChatMessage.findMany({
      where: chatFilter(order, role),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });

    return NextResponse.json({ success: true, messages: messages.reverse() });
  } catch (error) {
    console.error('Fetch order chat error:', error);
    return NextResponse.json({ error: 'Failed to load chat messages.' }, { status: 500 });
  }
}

export async function POST(req: Request, { params }: RouteContext) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) return NextResponse.json({ error: 'Message cannot be empty.' }, { status: 400 });

    const order = await findOrder(id.trim());
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });

    const senderType = getChatRole(req, body.senderType, order);
    if (!senderType) return NextResponse.json({ error: 'Chat access denied.' }, { status: 403 });
    if (!order.riderId) {
      return NextResponse.json({ error: 'Assign a rider to this order before sending a message.' }, { status: 409 });
    }

    const senderName = senderType === 'RIDER' ? order.rider?.name || 'Delivery Partner'
      : senderType === 'ADMIN' ? 'Lapiez Showroom'
      : order.customerName;
    const riderId = order.riderId;
    const chatMessage = await prisma.orderChatMessage.create({
      data: { orderId: order.orderId, riderId, senderType, senderName, message },
    });

    if (senderType === 'RIDER') {
      after(async () => {
        try {
          await prisma.riderActivity.create({
            data: {
              riderId,
              orderId: order.orderId,
              activityType: 'CHAT_MESSAGE',
              title: 'Sent message to customer',
              description: 'Order chat message sent',
            },
          });
        } catch (error) {
          console.warn('Could not record rider chat activity:', error);
        }
      });
    }

    return NextResponse.json({ success: true, message: chatMessage });
  } catch (error) {
    console.error('Send order chat error:', error);
    return NextResponse.json({ error: 'Failed to send message. Please try again.' }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: RouteContext) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  try {
    const { id } = await params;
    const body = await req.json().catch(() => null);
    const order = await findOrder(id.trim());
    if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 });

    const role = getChatRole(req, body?.viewerType, order);
    if (!role) return NextResponse.json({ error: 'Chat access denied.' }, { status: 403 });

    const result = await prisma.orderChatMessage.updateMany({
      where: {
        AND: [
          chatFilter(order, role),
          { isRead: false, senderType: { in: role === 'RIDER' ? ['ADMIN', 'CUSTOMER'] : ['RIDER'] } },
        ],
      },
      data: { isRead: true },
    });
    return NextResponse.json({ success: true, count: result.count });
  } catch (error) {
    console.error('Mark chat read error:', error);
    return NextResponse.json({ error: 'Failed to mark chat as read.' }, { status: 500 });
  }
}
