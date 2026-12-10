import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authorizeOrderOwner } from '@/lib/customerAuth';
import { getClientIp, checkRateLimit, recordRateLimitFailure, rateLimitErrorResponse } from '@/lib/security';
import { computeOsrmRoute, resolveOrderCoordinates, SHOWROOM_HUBS } from '@/lib/fleetOps';

export const dynamic = 'force-dynamic';

function maskName(name: string): string {
  const parts = String(name || 'Customer').trim().split(/\s+/);
  return parts
    .map((p) => (p.length <= 2 ? p[0] + '*' : p.slice(0, 2) + '*'.repeat(Math.min(4, p.length - 2))))
    .join(' ');
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const ip = getClientIp(req);
  const preLimit = await checkRateLimit(`fleet-track:${ip}`, 40, 5 * 60 * 1000, false);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }
  await recordRateLimitFailure(`fleet-track:${ip}`, 5 * 60 * 1000, false);

  try {
    const { orderId } = await params;
    const cleanId = decodeURIComponent(orderId || '').trim();
    if (!cleanId) {
      return NextResponse.json({ error: 'Order ID required' }, { status: 400 });
    }

    const order = await prisma.order.findFirst({
      where: {
        OR: [
          { orderId: { equals: cleanId, mode: 'insensitive' } },
          { id: cleanId },
        ],
      },
      include: {
        rider: {
          select: {
            id: true,
            riderCode: true,
            name: true,
            vehicleType: true,
            vehicleNumber: true,
            currentLat: true,
            currentLng: true,
            lastLocationText: true,
            lastActiveAt: true,
            isOnline: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found. Please verify the Order ID.' }, { status: 404 });
    }

    const ownership = authorizeOrderOwner(req, order);
    if (!ownership.authorized) {
      return NextResponse.json(
        { error: 'Unauthorized to view live tracking for this order.' },
        { status: ownership.hasAnyCredentials ? 403 : 401 }
      );
    }

    const dest = await resolveOrderCoordinates(order.address);
    const hub = SHOWROOM_HUBS[0];
    const originLat = order.rider?.currentLat ?? hub.lat;
    const originLng = order.rider?.currentLng ?? hub.lng;

    const route = await computeOsrmRoute(originLat, originLng, dest.lat, dest.lng);

    const activities = await prisma.riderActivity
      .findMany({
        where: { orderId: order.orderId },
        orderBy: { createdAt: 'desc' },
        take: 15,
        select: {
          id: true,
          activityType: true,
          title: true,
          description: true,
          locationText: true,
          createdAt: true,
        },
      })
      .catch(() => []);

    let items: Array<{ name: string; quantity: number }> = [];
    try {
      const parsed = JSON.parse(order.itemsJson);
      if (Array.isArray(parsed)) {
        items = parsed.map((i: any) => ({
          name: String(i.name || 'Product'),
          quantity: Number(i.quantity) || 1,
        }));
      }
    } catch {
      // ignore
    }

    return NextResponse.json({
      success: true,
      tracking: {
        orderId: order.orderId,
        customerMaskedName: maskName(order.customerName),
        destinationArea: dest.matchedLocality,
        orderStatus: order.orderStatus,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        totalAmount: order.totalAmount,
        createdAt: order.createdAt,
        deliveredAt: order.deliveredAt,
        items,
        hub: {
          name: hub.name,
          lat: hub.lat,
          lng: hub.lng,
          address: hub.address,
        },
        destination: dest,
        rider: order.rider
          ? {
              firstName: order.rider.name.split(' ')[0],
              riderCode: order.rider.riderCode,
              vehicleType: order.rider.vehicleType,
              vehicleNumber: order.rider.vehicleNumber,
              lat: order.rider.currentLat ?? hub.lat,
              lng: order.rider.currentLng ?? hub.lng,
              lastLocationText: order.rider.lastLocationText,
              lastActiveAt: order.rider.lastActiveAt,
              isOnline: order.rider.isOnline,
            }
          : null,
        route,
        activities,
      },
    });
  } catch (error) {
    console.error('Error in public fleet tracking:', error);
    return NextResponse.json({ error: 'Tracking unavailable' }, { status: 500 });
  }
}
