import { NextRequest, NextResponse } from 'next/server';
import { computeOsrmRoute } from '@/lib/fleetOps';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const fromLat = Number(searchParams.get('fromLat'));
    const fromLng = Number(searchParams.get('fromLng'));
    const toLat = Number(searchParams.get('toLat'));
    const toLng = Number(searchParams.get('toLng'));

    if (![fromLat, fromLng, toLat, toLng].every((v) => Number.isFinite(v))) {
      return NextResponse.json({ error: 'Valid coordinates required' }, { status: 400 });
    }

    const route = await computeOsrmRoute(fromLat, fromLng, toLat, toLng);
    return NextResponse.json({ success: true, ...route });
  } catch {
    return NextResponse.json({ error: 'Failed to calculate route' }, { status: 500 });
  }
}
