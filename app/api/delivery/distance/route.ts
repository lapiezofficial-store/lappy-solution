import { NextRequest, NextResponse } from 'next/server';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import {
  calculateHaversineKm,
  computeDeliveryFeeFromSettings,
  DEFAULT_DELIVERY_SETTINGS,
  DeliverySettings,
} from '@/lib/deliveryCalculator';
import { saveDeliverySettings, getDeliverySettings } from '@/lib/deliveryService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Fast known Garhwa & nearby locality centroids for zero-latency offline fallback
const KNOWN_LOCALITIES: Array<{ keywords: string[]; lat: number; lng: number; label: string }> = [
  { keywords: ['chiniya road', 'gp plaza', 'g p plaza', 'bishunpur', 'main market', 'sahijana', 'tandwa', 'bus stand', 'kachahri'], lat: 24.1618, lng: 83.8065, label: 'Garhwa Town Core' },
  { keywords: ['dipauwa', 'unari', 'sonpurwa', 'tildag'], lat: 24.1725, lng: 83.8172, label: 'Garhwa North / Dipauwa' },
  { keywords: ['garhwa road', 'station', 'rehla'], lat: 24.1982, lng: 83.8548, label: 'Garhwa Road / Rehla' },
  { keywords: ['meral'], lat: 24.1696, lng: 83.6948, label: 'Meral' },
  { keywords: ['ranka'], lat: 23.9978, lng: 83.7768, label: 'Ranka' },
  { keywords: ['majhiaon', 'manjhiaon'], lat: 24.3075, lng: 83.8214, label: 'Majhiaon' },
  { keywords: ['nagar untari', 'banshidhar'], lat: 24.2815, lng: 83.5042, label: 'Nagar Untari' },
  { keywords: ['ramna'], lat: 24.2421, lng: 83.6311, label: 'Ramna' },
  { keywords: ['bhawanathpur', 'bhawnathpur'], lat: 24.3821, lng: 83.5625, label: 'Bhawanathpur' },
  { keywords: ['daltonganj', 'medininagar', 'palamu'], lat: 24.0419, lng: 84.0702, label: 'Medininagar (Daltonganj)' },
  { keywords: ['822114'], lat: 24.1645, lng: 83.8095, label: 'Garhwa (822114)' },
  { keywords: ['822124'], lat: 24.1982, lng: 83.8548, label: 'Rehla (822124)' },
  { keywords: ['822121'], lat: 24.2815, lng: 83.5042, label: 'Nagar Untari (822121)' },
  { keywords: ['822101', '822102'], lat: 24.0419, lng: 84.0702, label: 'Medininagar' },
];

let cachedDeliveryRates: { value: DeliverySettings; cachedAt: number } | null = null;
const RATES_CACHE_TTL_MS = 60 * 1000;

async function getActiveDeliverySettings(): Promise<DeliverySettings> {
  if (cachedDeliveryRates && Date.now() - cachedDeliveryRates.cachedAt < RATES_CACHE_TTL_MS) {
    return cachedDeliveryRates.value;
  }
  try {
    const dbRecord = await prisma.customPage.findUnique({
      where: { slug: '_system_delivery_rates' },
    });
    if (dbRecord?.content) {
      const parsed = JSON.parse(dbRecord.content);
      if (parsed && Array.isArray(parsed.slabs) && parsed.slabs.length > 0) {
        const saved = saveDeliverySettings(parsed);
        cachedDeliveryRates = { value: saved, cachedAt: Date.now() };
        return saved;
      }
    }
  } catch {}
  return cachedDeliveryRates?.value || getDeliverySettings() || DEFAULT_DELIVERY_SETTINGS;
}

async function geocodeAddress(
  addressText: string,
  pincode?: string,
  city?: string
): Promise<{ lat: number; lng: number; matchedLabel: string } | null> {
  const combined = `${addressText} ${city || ''} ${pincode || ''}`.toLowerCase().trim();

  // 1. Exact local fast lookup
  for (const loc of KNOWN_LOCALITIES) {
    if (loc.keywords.some((kw) => combined.includes(kw))) {
      return { lat: loc.lat, lng: loc.lng, matchedLabel: loc.label };
    }
  }

  // 2. OpenStreetMap Nominatim free geocoding lookup
  const queryParts = [addressText, city || 'Garhwa', 'Jharkhand', pincode || '', 'India']
    .map((s) => (s || '').trim())
    .filter(Boolean);
  if (queryParts.length > 0) {
    try {
      const q = encodeURIComponent(queryParts.join(', '));
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`, {
        headers: { 'User-Agent': 'LapiezDeliveryEngine/1.0 (https://www.lapiez.com)' },
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const items = await res.json();
        if (Array.isArray(items) && items.length > 0) {
          const lat = Number(items[0].lat);
          const lng = Number(items[0].lon);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            return {
              lat,
              lng,
              matchedLabel: String(items[0].display_name || addressText).split(',').slice(0, 2).join(', '),
            };
          }
        }
      }
    } catch {}
  }

  return null;
}

async function computeRoadDistanceKm(
  storeLat: number,
  storeLng: number,
  custLat: number,
  custLng: number
): Promise<{ distanceKm: number; durationMin: number; source: 'ors' | 'osrm' | 'haversine' }> {
  // 1. Optional OpenRouteService Production API Key (if configured in environment)
  const orsKey = process.env.OPENROUTESERVICE_API_KEY?.trim();
  if (orsKey) {
    try {
      const orsRes = await fetch(
        `https://api.openrouteservice.org/v2/directions/driving-car?api_key=${encodeURIComponent(orsKey)}&start=${storeLng},${storeLat}&end=${custLng},${custLat}`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (orsRes.ok) {
        const orsData = await orsRes.json();
        const summary = orsData?.features?.[0]?.properties?.summary;
        if (summary && typeof summary.distance === 'number') {
          return {
            distanceKm: Math.round((summary.distance / 1000) * 100) / 100,
            durationMin: Math.max(5, Math.round((summary.duration || 600) / 60)),
            source: 'ors',
          };
        }
      }
    } catch {}
  }

  // 2. OSRM Driving Distance Matrix API
  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${storeLng},${storeLat};${custLng},${custLat}?overview=false`;
    const osrmRes = await fetch(osrmUrl, {
      signal: AbortSignal.timeout(4500),
      headers: { Accept: 'application/json' },
    });
    if (osrmRes.ok) {
      const osrmData = await osrmRes.json();
      const route = osrmData?.routes?.[0];
      if (osrmData?.code === 'Ok' && route && typeof route.distance === 'number') {
        return {
          distanceKm: Math.round((route.distance / 1000) * 100) / 100,
          durationMin: Math.max(5, Math.round((route.duration || 600) / 60)),
          source: 'osrm',
        };
      }
    }
  } catch {}

  // 3. Resilient Road-Adjusted Haversine Fallback (1.25x urban road curvature factor)
  const airKm = calculateHaversineKm(storeLat, storeLng, custLat, custLng);
  const roadKm = Math.round(airKm * 1.25 * 100) / 100;
  return {
    distanceKm: roadKm,
    durationMin: Math.max(8, Math.round(roadKm * 3.5)),
    source: 'haversine',
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const settings = await getActiveDeliverySettings();

    const storeLat = Number(settings.storeCoordinates?.lat) || DEFAULT_DELIVERY_SETTINGS.storeCoordinates.lat;
    const storeLng = Number(settings.storeCoordinates?.lng) || DEFAULT_DELIVERY_SETTINGS.storeCoordinates.lng;
    const subtotal = Math.max(0, Number(body.subtotal) || 0);

    let custLat = Number(body.customerLat ?? body.lat);
    let custLng = Number(body.customerLng ?? body.lng);
    let resolvedLabel = typeof body.addressText === 'string' ? body.addressText.trim() : '';

    const hasExplicitCoords =
      Number.isFinite(custLat) &&
      Number.isFinite(custLng) &&
      Math.abs(custLat) > 0 &&
      Math.abs(custLng) > 0;

    if (!hasExplicitCoords) {
      const geo = await geocodeAddress(
        String(body.addressText || ''),
        typeof body.pincode === 'string' ? body.pincode : undefined,
        typeof body.city === 'string' ? body.city : undefined
      );
      if (!geo) {
        return NextResponse.json(
          {
            success: false,
            error: 'Could not locate address coordinates. Please use the GPS Pin button or enter a valid area/pincode.',
          },
          { status: 400 }
        );
      }
      custLat = geo.lat;
      custLng = geo.lng;
      resolvedLabel = geo.matchedLabel;
    }

    const road = await computeRoadDistanceKm(storeLat, storeLng, custLat, custLng);
    const calc = computeDeliveryFeeFromSettings(road.distanceKm, subtotal, settings);

    return NextResponse.json({
      success: true,
      available: calc.available,
      distanceKm: road.distanceKm,
      durationMin: road.durationMin,
      fee: calc.fee,
      isFree: calc.isFree,
      pricingModel: calc.pricingModel,
      breakdown: calc.breakdown,
      message: calc.message || null,
      slab: calc.slab,
      source: road.source,
      resolvedLabel,
      storeCoords: { lat: storeLat, lng: storeLng },
      customerCoords: { lat: custLat, lng: custLng },
    });
  } catch (error: any) {
    console.error('Delivery distance API error:', error);
    return NextResponse.json(
      { success: false, error: sanitizeDbErrorMessage(error, 'Unable to calculate delivery distance right now. Please try again.') },
      { status: 500 }
    );
  }
}
