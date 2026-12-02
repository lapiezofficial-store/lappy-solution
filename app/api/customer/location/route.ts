import { NextRequest, NextResponse } from 'next/server';
import { recordCustomerLocation, getRecentCustomerLocations, calculateDeliveryFee } from '@/lib/deliveryService';
import { triggerPusherEvent } from '@/lib/pusher';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { getClientIp, checkRateLimit, recordRateLimitFailure, rateLimitErrorResponse } from '@/lib/security';

export async function GET(req: NextRequest) {
  try {
    if (!hasManagerOrAdminSession(req).authorized) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const limit = Math.min(Math.max(1, parseInt(searchParams.get('limit') || '30', 10) || 30), 100);
    const locations = getRecentCustomerLocations(limit);

    return NextResponse.json({ success: true, locations });
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to load locations' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const preLimit = await checkRateLimit(`cust-loc:${ip}`, 30, 5 * 60 * 1000, false);
  if (preLimit.isBlocked) {
    return rateLimitErrorResponse(preLimit.retryAfterSeconds);
  }
  await recordRateLimitFailure(`cust-loc:${ip}`, 5 * 60 * 1000, false);

  try {
    const body = await req.json().catch(() => ({}));
    const userAgent = req.headers.get('user-agent') || 'Browser';

    const distanceKm =
      typeof body.distanceKm === 'number' && Number.isFinite(body.distanceKm)
        ? Math.max(0, Math.min(200, body.distanceKm))
        : 3;
    const subtotal =
      typeof body.subtotal === 'number' && Number.isFinite(body.subtotal)
        ? Math.max(0, body.subtotal)
        : 0;
    const calc = calculateDeliveryFee(distanceKm, subtotal);
    const { fee, slab, available, message, breakdown } = calc;

    const saved = recordCustomerLocation({
      area: typeof body.area === 'string' ? body.area.slice(0, 120) : 'Garhwa Town',
      city: typeof body.city === 'string' ? body.city.slice(0, 80) : 'Garhwa',
      pincode: typeof body.pincode === 'string' ? body.pincode.slice(0, 12) : '822114',
      landmark: typeof body.landmark === 'string' ? body.landmark.slice(0, 160) : undefined,
      distanceKm,
      distanceSlab: slab.name,
      deliveryFee: fee,
      ip,
      userAgent: userAgent.substring(0, 120),
    });

    try {
      await triggerPusherEvent('admin-channel', 'customer-location', {
        id: saved.id,
        area: saved.area,
        city: saved.city,
        pincode: saved.pincode,
        distanceKm: saved.distanceKm,
        distanceSlab: saved.distanceSlab,
        deliveryFee: saved.deliveryFee,
        timestamp: saved.timestamp,
        ip,
      });
    } catch {}

    return NextResponse.json({
      success: true,
      available,
      message,
      breakdown,
      location: saved,
      fee,
      slab,
    });
  } catch {
    return NextResponse.json({ success: false, error: 'Failed to save location' }, { status: 500 });
  }
}
