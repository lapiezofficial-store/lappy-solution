import { NextRequest, NextResponse } from 'next/server';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import {
  computeDeliveryFeeFromSettings,
  DEFAULT_DELIVERY_SETTINGS,
  DeliverySettings,
} from '@/lib/deliveryCalculator';
import { saveDeliverySettings, getDeliverySettings } from '@/lib/deliveryService';
import { geocodeCustomerAddress, getRoadDistanceKm } from '@/lib/smartDeliveryDb';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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
      const geo = await geocodeCustomerAddress(
        String(body.addressText || ''),
        typeof body.pincode === 'string' ? body.pincode : undefined,
        typeof body.city === 'string' ? body.city : undefined
      );
      if (!geo) {
        return NextResponse.json(
          {
            success: false,
            error: 'Could not locate address coordinates on OpenStreetMap. Please use the GPS Pin button or enter a valid area/pincode.',
          },
          { status: 400 }
        );
      }
      custLat = geo.lat;
      custLng = geo.lng;
      resolvedLabel = geo.matchedLabel;
    }

    const road = await getRoadDistanceKm(storeLat, storeLng, custLat, custLng);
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
