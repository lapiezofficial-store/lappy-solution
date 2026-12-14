import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { getVerifiedCustomerSession, normalizePhone10 } from '@/lib/customerAuth';
import { writeAuditLog } from '@/lib/rbac';
import { broadcastOrderLifecycleEvent } from '@/lib/notificationService';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function isAdminOnlyNotificationRecord(rec: {
  recipient?: string | null;
  link?: string | null;
  title?: string | null;
  metadataJson?: string | null;
}): boolean {
  if (rec.recipient === 'ADMIN_ONLY') return true;
  if (rec.link && rec.link.toLowerCase().includes('tab=security')) return true;
  if (rec.metadataJson && rec.metadataJson.includes('"adminOnly":true')) return true;
  const titleLower = String(rec.title || '').toLowerCase();
  if (
    titleLower.includes('new device') ||
    titleLower.includes('device login') ||
    titleLower.includes('device approval')
  ) {
    return true;
  }
  return false;
}

function buildOpsNotificationWhere(isAdminSession: boolean) {
  if (isAdminSession) {
    return { recipient: { in: ['ADMIN', 'ADMIN_ONLY', 'MANAGER'] } };
  }
  return {
    recipient: { in: ['ADMIN', 'MANAGER'] },
    NOT: {
      OR: [
        { link: { contains: 'tab=security' } },
        { title: { contains: 'New Device', mode: 'insensitive' as const } },
        { title: { contains: 'Device Login', mode: 'insensitive' as const } },
        { title: { contains: 'Device Approval', mode: 'insensitive' as const } },
        { metadataJson: { contains: '"adminOnly":true' } },
      ],
    },
  };
}

function getOwnedCustomerRecipients(request: NextRequest): string[] {
  const cust = getVerifiedCustomerSession(request);
  if (!cust) return [];
  const recipients = new Set<string>();
  if (cust.phone) {
    const p = normalizePhone10(cust.phone);
    if (p) recipients.add(p);
  }
  if (cust.sub) recipients.add(cust.sub.trim());
  if (cust.email) recipients.add(cust.email.trim().toLowerCase());
  for (const oid of cust.orderIds || []) {
    if (oid) recipients.add(oid.trim());
  }
  for (const cid of cust.claimIds || []) {
    if (cid) recipients.add(cid.trim());
  }
  return [...recipients];
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const recipientParam = searchParams.get('recipient')?.trim();
    const phoneParam = searchParams.get('phone')?.trim();
    const customerIdParam = searchParams.get('customerId')?.trim();

    const opsSession = hasManagerOrAdminSession(request);
    const isAdminSession = String(opsSession.role || '').toUpperCase() === 'ADMIN';

    // Shared Admin & Manager operational notification inbox (Device/Security alerts isolated to ADMIN only)
    if (recipientParam === 'ADMIN' || recipientParam === 'MANAGER' || recipientParam === 'OPS') {
      if (!opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized: Admin or Manager access required' }, { status: 401 });
      }

      const opsWhere = buildOpsNotificationWhere(isAdminSession);
      const notifications = await prisma.notification.findMany({
        where: opsWhere,
        orderBy: { createdAt: 'desc' },
        take: 60,
      });

      const unreadCount = await prisma.notification.count({
        where: { ...opsWhere, read: false },
      });

      return NextResponse.json({ notifications, unreadCount });
    }

    // Customer notifications query (verified customer session or ops admin/manager only)
    const custSession = getVerifiedCustomerSession(request);
    if (!opsSession.authorized && !custSession) {
      return NextResponse.json(
        { error: 'Authentication required to access notifications.' },
        { status: 401 }
      );
    }

    let targetRecipients: string[] = [];
    if (opsSession.authorized) {
      if (recipientParam && recipientParam !== 'ADMIN' && recipientParam !== 'MANAGER' && recipientParam !== 'OPS') {
        targetRecipients.push(recipientParam);
      }
      if (phoneParam) {
        const cleanPhone = phoneParam.replace(/\D/g, '').slice(-10);
        if (cleanPhone) targetRecipients.push(cleanPhone);
      }
      if (customerIdParam) {
        targetRecipients.push(customerIdParam);
      }
    } else if (custSession) {
      const ownedSet = new Set(getOwnedCustomerRecipients(request));
      const verifiedOrderIds = custSession.orderIds || [];
      if (verifiedOrderIds.length > 0) {
        const orderPhoneRows = await prisma.order.findMany({
          where: { orderId: { in: verifiedOrderIds } },
          select: { phone: true, customerId: true },
        });
        for (const r of orderPhoneRows) {
          const p = normalizePhone10(r.phone);
          if (p) ownedSet.add(p);
          if (r.customerId) ownedSet.add(r.customerId);
        }
      }
      targetRecipients = [...ownedSet];
    }

    if (targetRecipients.length === 0) {
      return NextResponse.json({ notifications: [], unreadCount: 0 });
    }

    const notifications = await prisma.notification.findMany({
      where: {
        recipient: { in: targetRecipients },
      },
      select: {
        id: true,
        recipient: true,
        type: true,
        title: true,
        message: true,
        orderId: true,
        link: true,
        read: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    const unreadCount = await prisma.notification.count({
      where: {
        recipient: { in: targetRecipients },
        read: false,
      },
    });

    return NextResponse.json({ notifications, unreadCount });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    return NextResponse.json({ error: 'Failed to fetch notifications' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  try {
    const body = await request.json().catch(() => ({}));
    const { id, markAllRead, recipient, action } = body;
    const opsSession = hasManagerOrAdminSession(request);
    const isAdminSession = String(opsSession.role || '').toUpperCase() === 'ADMIN';
    const isOpsRecipient = !recipient || recipient === 'ADMIN' || recipient === 'MANAGER' || recipient === 'OPS';

    if (action === 'clear_all') {
      if (!opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      await prisma.notification.deleteMany({
        where: isOpsRecipient ? buildOpsNotificationWhere(isAdminSession) : { recipient },
      });
      if (opsSession.authorized) {
        await Promise.allSettled([
          writeAuditLog({
            actorRole: opsSession.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
            actorId: opsSession.staffId || 'ADMIN',
            actorName: opsSession.staffName || 'Admin',
            action: 'CLEAR_NOTIFICATIONS',
            entityType: 'NOTIFICATION',
            entityId: 'GLOBAL_OPS_INBOX',
          }),
          broadcastOrderLifecycleEvent('notifications-updated', { action: 'cleared' }),
        ]);
      }
      return NextResponse.json({ success: true, message: 'All notifications cleared' });
    }

    if (id) {
      const existing = await prisma.notification.findUnique({
        where: { id },
        select: { recipient: true, orderId: true, link: true, title: true, metadataJson: true },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
      }
      if (existing.recipient === 'ADMIN' || existing.recipient === 'ADMIN_ONLY' || existing.recipient === 'MANAGER') {
        if (!opsSession.authorized) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (isAdminOnlyNotificationRecord(existing) && !isAdminSession) {
          return NextResponse.json({ error: 'Forbidden: Owner Admin only notification' }, { status: 403 });
        }
      } else if (!opsSession.authorized) {
        const custSession = getVerifiedCustomerSession(request);
        if (!custSession) {
          return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
        }
        const owned = new Set(getOwnedCustomerRecipients(request));
        const ownsByRecipient = owned.has(existing.recipient);
        const ownsByOrder = Boolean(
          existing.orderId && custSession.orderIds?.includes(existing.orderId)
        );
        if (!ownsByRecipient && !ownsByOrder) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
      }
      const updated = await prisma.notification.update({
        where: { id },
        data: { read: true },
      });
      if (existing.recipient === 'ADMIN' || existing.recipient === 'ADMIN_ONLY' || existing.recipient === 'MANAGER') {
        await broadcastOrderLifecycleEvent('notifications-updated', { action: 'read', id }).catch(() => {});
      }
      return NextResponse.json({ success: true, notification: updated });
    }

    if (markAllRead) {
      if (isOpsRecipient) {
        if (!opsSession.authorized) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        await prisma.notification.updateMany({
          where: { ...buildOpsNotificationWhere(isAdminSession), read: false },
          data: { read: true },
        });
        await broadcastOrderLifecycleEvent('notifications-updated', { action: 'mark_all_read' }).catch(() => {});
        return NextResponse.json({ success: true, message: 'All marked as read' });
      }

      if (opsSession.authorized) {
        await prisma.notification.updateMany({
          where: { recipient, read: false },
          data: { read: true },
        });
        return NextResponse.json({ success: true, message: 'All marked as read' });
      }

      const custSession = getVerifiedCustomerSession(request);
      if (!custSession) {
        return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
      }
      const ownedSet = new Set(getOwnedCustomerRecipients(request));
      if (custSession.orderIds?.length) {
        const linkedOrders = await prisma.order.findMany({
          where: { orderId: { in: custSession.orderIds } },
          select: { phone: true, customerId: true },
        });
        for (const o of linkedOrders) {
          const p = normalizePhone10(o.phone);
          if (p) ownedSet.add(p);
          if (o.customerId) ownedSet.add(o.customerId);
        }
      }
      const ownedList = [...ownedSet];
      if (ownedList.length === 0) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      await prisma.notification.updateMany({
        where: { recipient: { in: ownedList }, read: false },
        data: { read: true },
      });
      return NextResponse.json({ success: true, message: 'All marked as read' });
    }

    return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
  } catch (error) {
    console.error('Error updating notifications:', error);
    return NextResponse.json({ error: 'Failed to update notifications' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  const opsSession = hasManagerOrAdminSession(request);
  if (!opsSession.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const isAdminSession = String(opsSession.role || '').toUpperCase() === 'ADMIN';
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const recipient = searchParams.get('recipient');

    if (id) {
      const existing = await prisma.notification.findUnique({
        where: { id },
        select: { recipient: true, link: true, title: true, metadataJson: true },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
      }
      if (isAdminOnlyNotificationRecord(existing) && !isAdminSession) {
        return NextResponse.json({ error: 'Forbidden: Owner Admin only notification' }, { status: 403 });
      }
      await prisma.notification.delete({
        where: { id },
      });
      if (existing.recipient === 'ADMIN' || existing.recipient === 'ADMIN_ONLY' || existing.recipient === 'MANAGER') {
        await broadcastOrderLifecycleEvent('notifications-updated', { action: 'deleted', id }).catch(() => {});
      }
      return NextResponse.json({ success: true, message: 'Notification deleted' });
    }

    if (recipient) {
      const isOpsRecipient = recipient === 'ADMIN' || recipient === 'MANAGER' || recipient === 'OPS';
      await prisma.notification.deleteMany({
        where: isOpsRecipient ? buildOpsNotificationWhere(isAdminSession) : { recipient },
      });
      if (isOpsRecipient) {
        await Promise.allSettled([
          writeAuditLog({
            actorRole: opsSession.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
            actorId: opsSession.staffId || 'ADMIN',
            actorName: opsSession.staffName || 'Admin',
            action: 'CLEAR_NOTIFICATIONS',
            entityType: 'NOTIFICATION',
            entityId: 'GLOBAL_OPS_INBOX',
          }),
          broadcastOrderLifecycleEvent('notifications-updated', { action: 'cleared' }),
        ]);
      }
      return NextResponse.json({ success: true, message: 'Notifications cleared' });
    }

    return NextResponse.json({ error: 'Missing id or recipient' }, { status: 400 });
  } catch (error) {
    console.error('Error deleting notification:', error);
    return NextResponse.json({ error: 'Failed to delete notification' }, { status: 500 });
  }
}
