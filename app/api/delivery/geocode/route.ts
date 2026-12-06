import { NextRequest, NextResponse } from 'next/server';
import {
  lookupIndianPincode,
  reverseGeocodeCoords,
  searchOpenStreetAddresses,
} from '@/lib/smartDeliveryDb';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/delivery/geocode
 * Free OpenStreetMap Nominatim + Photon + India Post geocoding API (zero paid keys needed).
 * - ?pincode=822114 -> resolves City / District / Post Office Areas / Coordinates
 * - ?q=...          -> searches Indian places/streets/villages/pincodes via OpenStreetMap
 * - ?lat=...&lng=   -> reverse geocodes GPS coordinates to structured address fields
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const pincode = searchParams.get('pincode')?.trim() || '';
    const query = searchParams.get('q')?.trim() || '';
    const latParam = searchParams.get('lat');
    const lngParam = searchParams.get('lng');

    if (pincode) {
      const pincodeInfo = await lookupIndianPincode(pincode);
      return NextResponse.json({ success: Boolean(pincodeInfo), pincodeInfo });
    }

    if (latParam !== null && lngParam !== null) {
      const lat = Number(latParam);
      const lng = Number(lngParam);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return NextResponse.json({ success: false, error: 'Invalid coordinates' }, { status: 400 });
      }
      const address = await reverseGeocodeCoords(lat, lng);
      return NextResponse.json({ success: true, address });
    }

    if (query.length < 2) {
      return NextResponse.json({ success: true, results: [] });
    }

    const results = await searchOpenStreetAddresses(query);
    return NextResponse.json({ success: true, results });
  } catch (err) {
    console.error('OpenStreetMap geocode API error:', err);
    return NextResponse.json(
      { success: false, results: [], error: 'Unable to reach OpenStreetMap location service right now.' },
      { status: 500 }
    );
  }
}
