import { NextRequest, NextResponse } from 'next/server';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { getOrInitDeliveryConfig, invalidateSmartDeliveryCache } from '@/lib/smartDeliveryDb';
import { rupeesToPaise } from '@/lib/smartDeliveryEngine';
import { saveDeliverySettings } from '@/lib/deliveryService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const config = await getOrInitDeliveryConfig();
    const orsConfigured = Boolean(process.env.OPENROUTESERVICE_API_KEY?.trim());
    return NextResponse.json({
      success: true,
      config,
      orsConfigured,
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(err, 'Failed to load config') }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
  if (!isAuth) return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 401 });

  try {
    const body = await req.json();
    const current = await getOrInitDeliveryConfig();

    const data = {
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : current.enabled,
      storeLat: Number.isFinite(Number(body.storeLat)) ? Number(body.storeLat) : current.storeLat,
      storeLng: Number.isFinite(Number(body.storeLng)) ? Number(body.storeLng) : current.storeLng,
      storeAddress: typeof body.storeAddress === 'string' && body.storeAddress.trim()
        ? body.storeAddress.trim()
        : current.storeAddress,
      volumetricDivisor: Math.max(100, Math.round(Number(body.volumetricDivisor ?? current.volumetricDivisor))),
      missingShippingPolicy: body.missingShippingPolicy === 'admin_fallback' ? 'admin_fallback' : 'block',
      fallbackWeightKg: body.fallbackWeightKg !== undefined ? (Number(body.fallbackWeightKg) > 0 ? Number(body.fallbackWeightKg) : null) : current.fallbackWeightKg ?? null,
      fallbackLengthCm: body.fallbackLengthCm !== undefined ? (Number(body.fallbackLengthCm) > 0 ? Number(body.fallbackLengthCm) : null) : current.fallbackLengthCm ?? null,
      fallbackWidthCm: body.fallbackWidthCm !== undefined ? (Number(body.fallbackWidthCm) > 0 ? Number(body.fallbackWidthCm) : null) : current.fallbackWidthCm ?? null,
      fallbackHeightCm: body.fallbackHeightCm !== undefined ? (Number(body.fallbackHeightCm) > 0 ? Number(body.fallbackHeightCm) : null) : current.fallbackHeightCm ?? null,
      packagingChargePaise: body.packagingChargePaise !== undefined
        ? Math.max(0, Math.round(Number(body.packagingChargePaise)))
        : body.packagingChargeRupees !== undefined
          ? rupeesToPaise(body.packagingChargeRupees)
          : current.packagingChargePaise,
      fragileHandlingChargePaise: body.fragileHandlingChargePaise !== undefined
        ? Math.max(0, Math.round(Number(body.fragileHandlingChargePaise)))
        : body.fragileHandlingChargeRupees !== undefined
          ? rupeesToPaise(body.fragileHandlingChargeRupees)
          : current.fragileHandlingChargePaise,
      specialHandlingChargePaise: body.specialHandlingChargePaise !== undefined
        ? Math.max(0, Math.round(Number(body.specialHandlingChargePaise)))
        : body.specialHandlingChargeRupees !== undefined
          ? rupeesToPaise(body.specialHandlingChargeRupees)
          : current.specialHandlingChargePaise,
      explicitSizeSurchargePaise: body.explicitSizeSurchargePaise !== undefined
        ? Math.max(0, Math.round(Number(body.explicitSizeSurchargePaise)))
        : body.explicitSizeSurchargeRupees !== undefined
          ? rupeesToPaise(body.explicitSizeSurchargeRupees)
          : current.explicitSizeSurchargePaise,
      enableFreeDelivery: body.enableFreeDelivery !== undefined
        ? Boolean(body.enableFreeDelivery)
        : current.enableFreeDelivery,
      freeDeliveryAbovePaise: body.freeDeliveryAbovePaise !== undefined
        ? Math.max(0, Math.round(Number(body.freeDeliveryAbovePaise)))
        : body.freeDeliveryAboveRupees !== undefined
          ? rupeesToPaise(body.freeDeliveryAboveRupees)
          : current.freeDeliveryAbovePaise,
      freeDeliveryRequiresEligibleProduct: body.freeDeliveryRequiresEligibleProduct !== undefined
        ? Boolean(body.freeDeliveryRequiresEligibleProduct)
        : current.freeDeliveryRequiresEligibleProduct,
      allowMultiTrip: body.allowMultiTrip !== undefined ? Boolean(body.allowMultiTrip) : current.allowMultiTrip,
      quoteTtlMinutes: Math.max(5, Math.min(180, Math.round(Number(body.quoteTtlMinutes ?? current.quoteTtlMinutes)))),
    };

    const updated = await prisma.deliveryConfig.upsert({
      where: { id: 'default' },
      update: data,
      create: { id: 'default', ...data },
    });
    invalidateSmartDeliveryCache();

    // Keep legacy storeCoordinates synced for existing StoreContext consumers
    saveDeliverySettings({
      storeCoordinates: {
        lat: updated.storeLat,
        lng: updated.storeLng,
        address: updated.storeAddress,
      },
      enableFreeDelivery: updated.enableFreeDelivery,
      freeDeliveryAbove: Math.round(updated.freeDeliveryAbovePaise / 100),
    });

    return NextResponse.json({
      success: true,
      config: updated,
      orsConfigured: Boolean(process.env.OPENROUTESERVICE_API_KEY?.trim()),
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Failed to save smart config' }, { status: 500 });
  }
}
