import { NextRequest, NextResponse } from 'next/server';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { csrfForbiddenResponse, isSameOriginRequest } from '@/lib/security';
import { getOrSeedDeliveryVehicles, invalidateSmartDeliveryCache } from '@/lib/smartDeliveryDb';
import { rupeesToPaise } from '@/lib/smartDeliveryEngine';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const vehicles = await getOrSeedDeliveryVehicles();
    const { searchParams } = new URL(req.url);
    const activeOnly = searchParams.get('activeOnly') === 'true';

    return NextResponse.json({
      success: true,
      vehicles: activeOnly ? vehicles.filter((v) => v.isActive) : vehicles,
    });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(err, 'Failed to load vehicles') }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
  if (!isAuth) return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 401 });

  try {
    const body = await req.json();
    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ error: 'Vehicle name is required.' }, { status: 400 });
    }

    const baseCode = String(body.code || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || `veh_${Date.now()}`;

    const existing = await prisma.deliveryVehicle.findUnique({ where: { code: baseCode } });
    const finalCode = existing ? `${baseCode}_${Date.now().toString(36)}` : baseCode;

    const cargoLengthCm = Math.max(1, Number(body.cargoLengthCm) || 50);
    const cargoWidthCm = Math.max(1, Number(body.cargoWidthCm) || 40);
    const cargoHeightCm = Math.max(1, Number(body.cargoHeightCm) || 40);
    const computedVol = cargoLengthCm * cargoWidthCm * cargoHeightCm;
    const usableCargoVolumeCm3 = Math.max(1, Number(body.usableCargoVolumeCm3) || computedVol);

    const vehicle = await prisma.deliveryVehicle.create({
      data: {
        code: finalCode,
        name,
        vehicleCategory: String(body.vehicleCategory || 'custom'),
        isActive: body.isActive !== false,
        sortOrder: Number(body.sortOrder) || 10,
        maxPayloadWeightKg: Math.max(0.5, Number(body.maxPayloadWeightKg) || 25),
        cargoLengthCm,
        cargoWidthCm,
        cargoHeightCm,
        usableCargoVolumeCm3,
        baseChargePaise: body.baseChargePaise !== undefined
          ? Math.max(0, Math.round(Number(body.baseChargePaise)))
          : rupeesToPaise(body.baseChargeRupees ?? 20),
        includedDistanceKm: Math.max(0, Number(body.includedDistanceKm ?? 2)),
        additionalPerKmPaise: body.additionalPerKmPaise !== undefined
          ? Math.max(0, Math.round(Number(body.additionalPerKmPaise)))
          : rupeesToPaise(body.additionalPerKmRupees ?? 5),
        includedChargeableWeightKg: Math.max(0, Number(body.includedChargeableWeightKg ?? 5)),
        additionalWeightPerKgPaise: body.additionalWeightPerKgPaise !== undefined
          ? Math.max(0, Math.round(Number(body.additionalWeightPerKgPaise)))
          : rupeesToPaise(body.additionalWeightPerKgRupees ?? 2),
        vehicleHandlingChargePaise: body.vehicleHandlingChargePaise !== undefined
          ? Math.max(0, Math.round(Number(body.vehicleHandlingChargePaise)))
          : rupeesToPaise(body.vehicleHandlingChargeRupees ?? 0),
        roundTripEnabled: Boolean(body.roundTripEnabled),
        roundTripMultiplier: Math.max(1, Number(body.roundTripMultiplier) || 2),
        allowMultiTrip: body.allowMultiTrip !== false,
        capacityConfirmedByAdmin: Boolean(body.capacityConfirmedByAdmin),
        notes: typeof body.notes === 'string' ? body.notes.trim() : null,
      },
    });

    invalidateSmartDeliveryCache();
    return NextResponse.json({ success: true, vehicle });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(err, 'Failed to create vehicle') }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
  if (!isAuth) return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 401 });

  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'Vehicle id is required.' }, { status: 400 });
    }

    const updateData: Record<string, string | number | boolean | null> = {};
    if (body.name !== undefined) updateData.name = String(body.name).trim();
    if (body.vehicleCategory !== undefined) updateData.vehicleCategory = String(body.vehicleCategory);
    if (body.isActive !== undefined) updateData.isActive = Boolean(body.isActive);
    if (body.sortOrder !== undefined) updateData.sortOrder = Number(body.sortOrder) || 0;
    if (body.maxPayloadWeightKg !== undefined) updateData.maxPayloadWeightKg = Math.max(0.5, Number(body.maxPayloadWeightKg));
    if (body.cargoLengthCm !== undefined) updateData.cargoLengthCm = Math.max(1, Number(body.cargoLengthCm));
    if (body.cargoWidthCm !== undefined) updateData.cargoWidthCm = Math.max(1, Number(body.cargoWidthCm));
    if (body.cargoHeightCm !== undefined) updateData.cargoHeightCm = Math.max(1, Number(body.cargoHeightCm));
    if (body.usableCargoVolumeCm3 !== undefined) updateData.usableCargoVolumeCm3 = Math.max(1, Number(body.usableCargoVolumeCm3));

    if (body.baseChargePaise !== undefined) {
      updateData.baseChargePaise = Math.max(0, Math.round(Number(body.baseChargePaise)));
    } else if (body.baseChargeRupees !== undefined) {
      updateData.baseChargePaise = rupeesToPaise(body.baseChargeRupees);
    }

    if (body.includedDistanceKm !== undefined) updateData.includedDistanceKm = Math.max(0, Number(body.includedDistanceKm));

    if (body.additionalPerKmPaise !== undefined) {
      updateData.additionalPerKmPaise = Math.max(0, Math.round(Number(body.additionalPerKmPaise)));
    } else if (body.additionalPerKmRupees !== undefined) {
      updateData.additionalPerKmPaise = rupeesToPaise(body.additionalPerKmRupees);
    }

    if (body.includedChargeableWeightKg !== undefined) {
      updateData.includedChargeableWeightKg = Math.max(0, Number(body.includedChargeableWeightKg));
    }

    if (body.additionalWeightPerKgPaise !== undefined) {
      updateData.additionalWeightPerKgPaise = Math.max(0, Math.round(Number(body.additionalWeightPerKgPaise)));
    } else if (body.additionalWeightPerKgRupees !== undefined) {
      updateData.additionalWeightPerKgPaise = rupeesToPaise(body.additionalWeightPerKgRupees);
    }

    if (body.vehicleHandlingChargePaise !== undefined) {
      updateData.vehicleHandlingChargePaise = Math.max(0, Math.round(Number(body.vehicleHandlingChargePaise)));
    } else if (body.vehicleHandlingChargeRupees !== undefined) {
      updateData.vehicleHandlingChargePaise = rupeesToPaise(body.vehicleHandlingChargeRupees);
    }

    if (body.roundTripEnabled !== undefined) updateData.roundTripEnabled = Boolean(body.roundTripEnabled);
    if (body.roundTripMultiplier !== undefined) updateData.roundTripMultiplier = Math.max(1, Number(body.roundTripMultiplier) || 2);
    if (body.allowMultiTrip !== undefined) updateData.allowMultiTrip = Boolean(body.allowMultiTrip);
    if (body.capacityConfirmedByAdmin !== undefined) updateData.capacityConfirmedByAdmin = Boolean(body.capacityConfirmedByAdmin);
    if (body.notes !== undefined) updateData.notes = body.notes ? String(body.notes).trim() : null;

    const vehicle = await prisma.deliveryVehicle.update({
      where: { id },
      data: updateData,
    });

    invalidateSmartDeliveryCache();
    return NextResponse.json({ success: true, vehicle });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(err, 'Failed to update vehicle') }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginRequest(req)) return csrfForbiddenResponse();
  const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
  if (!isAuth) return NextResponse.json({ error: 'Unauthorized: Admin access required' }, { status: 401 });

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Vehicle ID required.' }, { status: 400 });

    await prisma.deliveryVehicle.delete({ where: { id } });
    invalidateSmartDeliveryCache();
    return NextResponse.json({ success: true, message: 'Vehicle deleted successfully.' });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(err, 'Failed to delete vehicle') }, { status: 500 });
  }
}
