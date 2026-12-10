import { prisma } from './prisma';
import { triggerPusherEvent } from './pusher';

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  '';

/**
 * Sends a zero-handshake HTTP broadcast over Supabase Realtime REST API so
 * Vercel serverless functions emit instant sub-second updates to all connected
 * Admin, Manager, Rider, and Customer clients on channel `lapiez_notifications`.
 */
export async function sendSupabaseRealtimeBroadcast(
  event: string,
  payload: Record<string, any>
): Promise<void> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    await fetch(`${SUPABASE_URL}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic: 'lapiez_notifications',
            event,
            payload,
          },
        ],
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch (err) {
    console.warn('Supabase REST broadcast notice:', err);
  }
}

export interface NotificationPayload {
  recipient: string; // 'ADMIN' | phone | customerId | email
  type: 'NEW_ORDER' | 'ORDER_STATUS' | 'PAYMENT_STATUS' | 'SYSTEM';
  title: string;
  message: string;
  orderId?: string;
  link?: string;
  metadata?: Record<string, any>;
}

/**
 * Strips legacy emojis and converts legacy Hinglish notification messages to crisp enterprise English.
 */
export function formatEnterpriseNotification(title: string, message: string): { title: string; message: string } {
  // 1. Strip emojis
  let cleanTitle = (title || '')
    .replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, '')
    .replace(/[💳📦✅🚚🎉✨🔒]/g, '')
    .trim();

  let cleanMsg = (message || '')
    .replace(/[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu, '')
    .replace(/[💳📦✅🚚🎉✨🔒]/g, '')
    .trim();

  // 2. Translate legacy Hinglish messages
  if (/payment verify ho gayi hai/i.test(cleanMsg) || /payment verified/i.test(cleanTitle)) {
    const orderMatch = cleanMsg.match(/#(LPZ-\S+|\d+)/i) || cleanTitle.match(/#(LPZ-\S+|\d+)/i);
    const orderTag = orderMatch ? `Order ${orderMatch[0]}` : 'your order';
    cleanTitle = orderMatch ? `Payment Verified ${orderMatch[0]}` : 'Payment Verified';
    cleanMsg = `Payment for ${orderTag} has been successfully verified. Official 18% GST Tax Invoice is available for download.`;
  } else if (/pack ho chuka hai/i.test(cleanMsg) || /order packed/i.test(cleanTitle)) {
    const orderMatch = cleanMsg.match(/#(LPZ-\S+|\d+)/i) || cleanTitle.match(/#(LPZ-\S+|\d+)/i);
    const orderTag = orderMatch ? `Order ${orderMatch[0]}` : 'Your order';
    cleanTitle = orderMatch ? `Order Packed ${orderMatch[0]}` : 'Order Packed';
    cleanMsg = `${orderTag} has been securely packed and is ready for dispatch or showroom counter pickup.`;
  } else if (/confirm ho gaya hai/i.test(cleanMsg) || /order confirmed/i.test(cleanTitle)) {
    const orderMatch = cleanMsg.match(/#(LPZ-\S+|\d+)/i) || cleanTitle.match(/#(LPZ-\S+|\d+)/i);
    const orderTag = orderMatch ? `Order ${orderMatch[0]}` : 'Your order';
    cleanTitle = orderMatch ? `Order Confirmed ${orderMatch[0]}` : 'Order Confirmed';
    cleanMsg = `${orderTag} has been confirmed by Lapiez Showroom. Item inspection and fulfillment is in progress.`;
  } else if (/dispatch ho gaya/i.test(cleanMsg) || /nikal chuka/i.test(cleanMsg) || /shipped/i.test(cleanTitle)) {
    const orderMatch = cleanMsg.match(/#(LPZ-\S+|\d+)/i) || cleanTitle.match(/#(LPZ-\S+|\d+)/i);
    const orderTag = orderMatch ? `Order ${orderMatch[0]}` : 'Your order';
    cleanTitle = orderMatch ? `Order Dispatched ${orderMatch[0]}` : 'Order Dispatched';
    cleanMsg = `${orderTag} has been dispatched from Garhwa showroom with our delivery partner.`;
  } else if (/deliver ho gaya/i.test(cleanMsg) || /delivered/i.test(cleanTitle)) {
    const orderMatch = cleanMsg.match(/#(LPZ-\S+|\d+)/i) || cleanTitle.match(/#(LPZ-\S+|\d+)/i);
    const orderTag = orderMatch ? `Order ${orderMatch[0]}` : 'Your order';
    cleanTitle = orderMatch ? `Order Delivered ${orderMatch[0]}` : 'Order Delivered';
    cleanMsg = `${orderTag} has been successfully delivered. Thank you for shopping with Lapiez.`;
  }

  return { title: cleanTitle, message: cleanMsg };
}

/**
 * Creates and broadcasts an order notification to the Admin.
 */
export async function notifyAdminOnNewOrder(order: {
  orderId: string;
  customerName: string;
  phone: string;
  totalAmount: number;
  paymentMethod: string;
  itemsJson?: string;
  address?: string;
}) {
  try {
    let itemCount = 1;
    try {
      if (order.itemsJson) {
        const parsed = JSON.parse(order.itemsJson);
        if (Array.isArray(parsed)) itemCount = parsed.length;
      }
    } catch {}

    const title = `New Order #${order.orderId}`;
    const message = `${order.customerName} (${order.phone}) placed an order for ₹${order.totalAmount.toLocaleString('en-IN')} (${itemCount} item${itemCount > 1 ? 's' : ''}).`;

    // 1. Persist notification in database
    const notification = await prisma.notification.create({
      data: {
        recipient: 'ADMIN',
        type: 'NEW_ORDER',
        title,
        message,
        orderId: order.orderId,
        link: '/admin',
        metadataJson: JSON.stringify({
          customerName: order.customerName,
          phone: order.phone,
          totalAmount: order.totalAmount,
          paymentMethod: order.paymentMethod,
          itemCount,
        }),
      },
    });

    const payload = {
      id: notification.id,
      orderId: order.orderId,
      customerName: order.customerName,
      phone: order.phone,
      totalAmount: order.totalAmount,
      paymentMethod: order.paymentMethod,
      title,
      message,
      createdAt: notification.createdAt,
    };

    // 2. Broadcast minimal wakeup signal over public topic; send full details only on authenticated private Pusher channels
    const publicHint = {
      id: notification.id,
      orderId: order.orderId,
      createdAt: notification.createdAt,
    };

    await Promise.allSettled([
      sendSupabaseRealtimeBroadcast('new_order', publicHint),
      sendSupabaseRealtimeBroadcast('order-created', publicHint),
      triggerPusherEvent('private-admin-channel', 'new-order', payload),
      triggerPusherEvent('private-ops-channel', 'new-order', payload),
    ]);

    return notification;
  } catch (error) {
    console.error('Error in notifyAdminOnNewOrder:', error);
    return null;
  }
}

/**
 * Broadcasts order lifecycle changes across Admin, Manager/Staff Ops, Rider, and Customer channels.
 */
export async function broadcastOrderLifecycleEvent(
  eventName: string,
  payload: Record<string, any>
) {
  const sanitizedPublicHint: Record<string, any> = {};
  for (const key of ['id', 'orderId', 'orderStatus', 'paymentStatus', 'action', 'type', 'approvedBy', 'riderId']) {
    if (payload[key] !== undefined) sanitizedPublicHint[key] = payload[key];
  }

  await Promise.allSettled([
    sendSupabaseRealtimeBroadcast(eventName, sanitizedPublicHint),
    triggerPusherEvent('private-admin-channel', eventName, payload),
    triggerPusherEvent('private-ops-channel', eventName, payload),
    triggerPusherEvent('private-riders-channel', eventName, sanitizedPublicHint),
  ]);
}

/**
 * Creates a unified Admin + Manager operational alert (Warranty, Leads, Support, Rider Approvals)
 * and broadcasts it via Supabase Realtime REST and Pusher across admin-channel & ops-channel.
 */
export async function notifyOpsAlert(params: {
  type?: 'NEW_ORDER' | 'ORDER_STATUS' | 'PAYMENT_STATUS' | 'SYSTEM';
  title: string;
  message: string;
  orderId?: string;
  link?: string;
  metadata?: Record<string, any>;
}) {
  try {
    const clean = formatEnterpriseNotification(params.title, params.message);
    const notification = await prisma.notification.create({
      data: {
        recipient: 'ADMIN',
        type: params.type || 'SYSTEM',
        title: clean.title,
        message: clean.message,
        orderId: params.orderId || null,
        link: params.link || '/admin',
        metadataJson: params.metadata ? JSON.stringify(params.metadata) : null,
      },
    });

    const payload = {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      orderId: notification.orderId,
      link: notification.link,
      metadata: params.metadata || {},
      createdAt: notification.createdAt,
    };

    const publicOpsHint = {
      id: notification.id,
      type: notification.type,
      orderId: notification.orderId,
      createdAt: notification.createdAt,
    };

    await Promise.allSettled([
      sendSupabaseRealtimeBroadcast('ops_alert', publicOpsHint),
      triggerPusherEvent('private-admin-channel', 'ops-alert', payload),
      triggerPusherEvent('private-ops-channel', 'ops-alert', payload),
    ]);

    return notification;
  } catch (err) {
    console.error('Error in notifyOpsAlert:', err);
    return null;
  }
}

/**
 * Creates and broadcasts an order status change notification to the Customer.
 */
export async function notifyCustomerOnOrderUpdate(order: {
  orderId: string;
  phone: string;
  customerName?: string;
  customerId?: string | null;
  customerEmail?: string | null;
  orderStatus: string;
  paymentStatus?: string;
  totalAmount?: number;
  riderName?: string;
}, updateType: 'STATUS' | 'PAYMENT' | 'RIDER' = 'STATUS') {
  try {
    const cleanPhone = (order.phone || '').replace(/\D/g, '').slice(-10);
    if (!cleanPhone && !order.customerId && !order.customerEmail) {
      return null;
    }

    let title = '';
    let message = '';

    if (updateType === 'PAYMENT') {
      if (order.paymentStatus === 'Paid') {
        title = `Payment Verified - Order #${order.orderId}`;
        message = `Payment for order #${order.orderId} has been verified. Official 18% GST invoice is available.`;
      } else if (order.paymentStatus === 'Rejected') {
        title = `Payment Verification Failed - Order #${order.orderId}`;
        message = `Payment for order #${order.orderId} could not be verified. Please submit correct UTR reference or contact showroom.`;
      } else {
        title = `Payment Status Updated - Order #${order.orderId}`;
        message = `Payment status for order #${order.orderId} is now ${order.paymentStatus}.`;
      }
    } else if (updateType === 'RIDER') {
      title = `Delivery Rider Assigned - Order #${order.orderId}`;
      message = order.riderName
        ? `Rider ${order.riderName} has been assigned to deliver order #${order.orderId}.`
        : `A delivery rider has been assigned for order #${order.orderId}.`;
    } else {
      // Order status updates
      switch (order.orderStatus) {
        case 'Confirmed':
          title = `Order Confirmed - #${order.orderId}`;
          message = `Your order #${order.orderId} has been confirmed by Lapiez Showroom. Packaging started.`;
          break;
        case 'Packed':
          title = `Order Packed - #${order.orderId}`;
          message = `Order #${order.orderId} is packed and ready for dispatch / showroom pickup.`;
          break;
        case 'Ready':
          title = `Ready for Pickup - #${order.orderId}`;
          message = `Order #${order.orderId} is ready for collection at the Lapiez Showroom counter.`;
          break;
        case 'Shipped':
        case 'Out For Delivery':
          title = `Out for Delivery - #${order.orderId}`;
          message = `Order #${order.orderId} is out for delivery and will arrive shortly.`;
          break;
        case 'Delivered':
          title = `Order Delivered - #${order.orderId}`;
          message = `Order #${order.orderId} has been successfully delivered. Thank you for shopping with Lapiez Garhwa!`;
          break;
        case 'Cancelled':
          title = `Order Cancelled - #${order.orderId}`;
          message = `Order #${order.orderId} has been cancelled. Please contact showroom for details.`;
          break;
        default:
          title = `Order Update - #${order.orderId}`;
          message = `Order #${order.orderId} status updated to ${order.orderStatus}.`;
      }
    }

    const recipient = cleanPhone || order.customerId || order.customerEmail || 'CUSTOMER';

    // 1. Persist notification in database
    const notification = await prisma.notification.create({
      data: {
        recipient,
        type: updateType === 'PAYMENT' ? 'PAYMENT_STATUS' : 'ORDER_STATUS',
        title,
        message,
        orderId: order.orderId,
        link: `/account?tab=orders`,
        metadataJson: JSON.stringify({
          orderStatus: order.orderStatus,
          paymentStatus: order.paymentStatus,
          totalAmount: order.totalAmount,
          customerName: order.customerName,
          phone: cleanPhone,
        }),
      },
    });

    const payload = {
      id: notification.id,
      orderId: order.orderId,
      recipient,
      phone: cleanPhone,
      customerId: order.customerId,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      title,
      message,
      createdAt: notification.createdAt,
    };

    const publicCustomerHint = {
      orderId: order.orderId,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      createdAt: notification.createdAt,
    };

    // 2. Broadcast minimal wakeup hint publicly + full details on authenticated customer private channel
    await Promise.allSettled([
      sendSupabaseRealtimeBroadcast('customer_order_update', publicCustomerHint),
      triggerPusherEvent(`private-customer-order-${order.orderId}`, 'order-update', payload),
    ]);

    return notification;
  } catch (error) {
    console.error('Error in notifyCustomerOnOrderUpdate:', error);
    return null;
  }
}

