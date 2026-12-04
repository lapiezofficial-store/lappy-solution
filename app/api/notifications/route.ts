import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { writeAuditLog } from '@/lib/rbac';
import { broadcastOrderLifecycleEvent } from '@/lib/notificationService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const recipientParam = searchParams.get('recipient')?.trim();
    const phoneParam = searchParams.get('phone')?.trim();
    const customerIdParam = searchParams.get('customerId')?.trim();

    const opsSession = hasManagerOrAdminSession(request);

    // Shared Admin & Manager operational notification inbox
    if (recipientParam === 'ADMIN' || recipientParam === 'MANAGER' || recipientParam === 'OPS') {
      if (!opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized: Admin or Manager access required' }, { status: 401 });
      }

      const notifications = await prisma.notification.findMany({
        where: { recipient: { in: ['ADMIN', 'MANAGER'] } },
        orderBy: { createdAt: 'desc' },
        take: 60,
      });

      const unreadCount = await prisma.notification.count({
        where: { recipient: { in: ['ADMIN', 'MANAGER'] }, read: false },
      });

      return NextResponse.json({ notifications, unreadCount });
    }

    // Customer notifications query
    const targetRecipients: string[] = [];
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

    if (targetRecipients.length === 0) {
      return NextResponse.json({ notifications: [], unreadCount: 0 });
    }

    const notifications = await prisma.notification.findMany({
      where: {
        recipient: { in: targetRecipients },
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
  try {
    const body = await request.json().catch(() => ({}));
    const { id, markAllRead, recipient, action } = body;
    const opsSession = hasManagerOrAdminSession(request);
    const isOpsRecipient = !recipient || recipient === 'ADMIN' || recipient === 'MANAGER' || recipient === 'OPS';

    if (action === 'clear_all') {
      if (isOpsRecipient && !opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      await prisma.notification.deleteMany({
        where: isOpsRecipient ? { recipient: { in: ['ADMIN', 'MANAGER'] } } : { recipient },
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
      const existing = await prisma.notification.findUnique({ where: { id }, select: { recipient: true } });
      if (!existing) {
        return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
      }
      if ((existing.recipient === 'ADMIN' || existing.recipient === 'MANAGER') && !opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const updated = await prisma.notification.update({
        where: { id },
        data: { read: true },
      });
      if (existing.recipient === 'ADMIN' || existing.recipient === 'MANAGER') {
        await broadcastOrderLifecycleEvent('notifications-updated', { action: 'read', id }).catch(() => {});
      }
      return NextResponse.json({ success: true, notification: updated });
    }

    if (markAllRead && recipient) {
      if (isOpsRecipient && !opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      await prisma.notification.updateMany({
        where: isOpsRecipient ? { recipient: { in: ['ADMIN', 'MANAGER'] }, read: false } : { recipient, read: false },
        data: { read: true },
      });
      if (isOpsRecipient) {
        await broadcastOrderLifecycleEvent('notifications-updated', { action: 'mark_all_read' }).catch(() => {});
      }
      return NextResponse.json({ success: true, message: 'All marked as read' });
    }

    return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
  } catch (error) {
    console.error('Error updating notifications:', error);
    return NextResponse.json({ error: 'Failed to update notifications' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const recipient = searchParams.get('recipient');
    const opsSession = hasManagerOrAdminSession(request);

    if (id) {
      const existing = await prisma.notification.findUnique({ where: { id }, select: { recipient: true } });
      if (!existing) {
        return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
      }
      if ((existing.recipient === 'ADMIN' || existing.recipient === 'MANAGER') && !opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      await prisma.notification.delete({
        where: { id },
      });
      if (existing.recipient === 'ADMIN' || existing.recipient === 'MANAGER') {
        await broadcastOrderLifecycleEvent('notifications-updated', { action: 'deleted', id }).catch(() => {});
      }
      return NextResponse.json({ success: true, message: 'Notification deleted' });
    }

    if (recipient) {
      const isOpsRecipient = recipient === 'ADMIN' || recipient === 'MANAGER' || recipient === 'OPS';
      if (isOpsRecipient && !opsSession.authorized) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      await prisma.notification.deleteMany({
        where: isOpsRecipient ? { recipient: { in: ['ADMIN', 'MANAGER'] } } : { recipient },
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
