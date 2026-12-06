import { NextRequest, NextResponse } from 'next/server';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import {
  computeAuthoritativeCartDelivery,
  geocodeCustomerAddress,
  getOrInitDeliveryConfig,
  getOrSeedDeliveryVehicles,
  getRoadDistanceKm,
  RequestedQuoteLine,
  reverseGeocodeCoords,
} from '@/lib/smartDeliveryDb';
import {
  calculateSmartDeliveryQuote,
  paiseToRupees,
  rupeesToPaise,
} from '@/lib/smartDeliveryEngine';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/delivery/quote
 * - With ?id=QUOTE_ID or ?quoteNumber=LPZ-Q-...: returns public quote status for checkout polling/confirmation
 * - With admin/manager session and no id: lists recent quotes & manual quotation requests
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    const quoteNumber = searchParams.get('quoteNumber')?.trim();

    if (id || quoteNumber) {
      const quote = await prisma.deliveryQuote.findFirst({
        where: id ? { id } : { quoteNumber: quoteNumber! },
      });
      if (!quote) {
        return NextResponse.json({ success: false, error: 'Delivery quote not found' }, { status: 404 });
      }
      return NextResponse.json({ success: true, quote });
    }

    const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
    if (!isAuth) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const status = searchParams.get('status')?.trim();
    const quotes = await prisma.deliveryQuote.findMany({
      where: status && status !== 'ALL' ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 80,
    });

    return NextResponse.json({ success: true, quotes });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeDbErrorMessage(err, 'Unable to load delivery quote. Please try again.') },
      { status: 500 }
    );
  }
}

/**
 * POST /api/delivery/quote
 * Computes and stores an immutable DeliveryQuote snapshot on the backend from DB products/variants.
 * Also supports `simulate: true` (admin-only ad-hoc weight/dimensions/distance simulator without persisting quote).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));

    // 1. Admin Delivery Simulator mode (direct parameter test)
    if (body.simulate === true) {
      const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
      if (!isAuth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

      const [config, vehicles] = await Promise.all([
        getOrInitDeliveryConfig(),
        getOrSeedDeliveryVehicles(),
      ]);

      const simResult = calculateSmartDeliveryQuote({
        roadDistanceKm: Math.max(0, Number(body.distanceKm) || 0),
        vehicles,
        config,
        items: [
          {
            productId: 'sim-item',
            name: String(body.productName || 'Simulated Product'),
            quantity: Math.max(1, Math.floor(Number(body.quantity) || 1)),
            unitPricePaise: rupeesToPaise(
              Math.max(0, Number(body.cartValueRupees ?? body.subtotalRupees ?? 0)) /
                Math.max(1, Math.floor(Number(body.quantity) || 1))
            ),
            weightKg: Number(body.weightKg) || 0,
            lengthCm: Number(body.lengthCm) || 0,
            widthCm: Number(body.widthCm) || 0,
            heightCm: Number(body.heightCm) || 0,
            deliveryClass: body.deliveryClass || 'automatic',
            requiredVehicleId: body.requiredVehicleId || null,
            isFragile: Boolean(body.isFragile),
            specialHandling: Boolean(body.specialHandling),
            additionalHandlingChargePaise: rupeesToPaise(body.handlingChargeRupees || 0),
            deliveryPricingOverride: body.deliveryPricingOverride || 'automatic',
            fixedDeliveryChargePaise: rupeesToPaise(body.fixedDeliveryChargeRupees || 0),
            freeDeliveryEligible: Boolean(body.freeDeliveryEligible),
            manualQuotationRequired: Boolean(body.manualQuotationRequired),
          },
        ],
      });

      return NextResponse.json({
        success: simResult.success,
        errorCode: simResult.errorCode,
        errorMessage: simResult.errorMessage,
        simulation: simResult,
      });
    }

    // 2. Real Customer Checkout Quote Calculation
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items: RequestedQuoteLine[] = rawItems
      .map((i: Record<string, unknown>) => ({
        productId: String(i.productId || i.id || '').trim(),
        variantId: i.variantId ? String(i.variantId).trim() : null,
        quantity: Math.max(1, Math.floor(Number(i.quantity) || 1)),
      }))
      .filter((i: RequestedQuoteLine) => i.productId.length > 0);

    if (items.length === 0) {
      return NextResponse.json({ success: false, error: 'At least one cart item is required.' }, { status: 400 });
    }

    const config = await getOrInitDeliveryConfig();
    let custLat = Number(body.customerLat ?? body.lat);
    let custLng = Number(body.customerLng ?? body.lng);
    let resolvedLabel = typeof body.addressText === 'string' ? body.addressText.trim() : '';

    const hasExplicitCoords =
      Number.isFinite(custLat) &&
      Number.isFinite(custLng) &&
      Math.abs(custLat) > 0 &&
      Math.abs(custLng) > 0;

    let resolvedAddress: { streetAddress: string; city: string; pincode: string; matchedLabel: string } | null = null;
    let geocodeSource = hasExplicitCoords ? 'gps' : 'openstreetmap';

    if (hasExplicitCoords) {
      const rev = await reverseGeocodeCoords(custLat, custLng);
      if (rev) {
        resolvedAddress = {
          streetAddress: rev.streetAddress,
          city: rev.city,
          pincode: rev.pincode,
          matchedLabel: rev.matchedLabel,
        };
        if (!resolvedLabel || body.preferResolvedLabel) {
          resolvedLabel = rev.matchedLabel;
        }
        geocodeSource = rev.source;
      }
    } else {
      const geo = await geocodeCustomerAddress(
        String(body.addressText || ''),
        typeof body.pincode === 'string' ? body.pincode : undefined,
        typeof body.city === 'string' ? body.city : undefined
      );
      if (!geo) {
        return NextResponse.json(
          {
            success: false,
            error: 'Could not locate address coordinates on OpenStreetMap. Please tap "Pin Live GPS" or enter a nearby street/village name.',
          },
          { status: 400 }
        );
      }
      custLat = geo.lat;
      custLng = geo.lng;
      resolvedLabel = geo.matchedLabel || resolvedLabel;
      geocodeSource = geo.source || 'openstreetmap';
    }

    const road = await getRoadDistanceKm(config.storeLat, config.storeLng, custLat, custLng);
    const result = await computeAuthoritativeCartDelivery({
      items,
      roadDistanceKm: road.distanceKm,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          errorCode: result.errorCode,
          error: result.errorMessage || 'Failed to compute delivery quote.',
          missingProducts: result.missingProducts || [],
        },
        { status: 400 }
      );
    }

    const ttlMin = Math.max(5, config.quoteTtlMinutes || 20);
    const expiresAt = new Date(Date.now() + ttlMin * 60 * 1000);
    const quoteNumber = `LPZ-Q-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    let persistedQuoteId: string | null = null;
    let persistedQuoteNumber = quoteNumber;
    let persistedStatus = result.requiresManualQuotation && body.requestManualQuotation
      ? 'MANUAL_REQUESTED'
      : 'CALCULATED';
    let persistedExpiresAt = expiresAt.toISOString();

    try {
      const quote = await prisma.deliveryQuote.create({
        data: {
          quoteNumber,
          status: persistedStatus,
          customerName: typeof body.customerName === 'string' ? body.customerName.trim() : null,
          customerPhone: typeof body.customerPhone === 'string' ? body.customerPhone.trim() : null,
          customerEmail: typeof body.customerEmail === 'string' ? body.customerEmail.trim() : null,
          deliveryAddress: resolvedLabel || `${body.city || 'Garhwa'} ${body.pincode || ''}`.trim(),
          customerLat: custLat,
          customerLng: custLng,
          itemsSnapshotJson: JSON.stringify(result.resolvedItems),
          pricingRulesJson: JSON.stringify({
            volumetricDivisor: result.metrics.volumetricDivisor,
            config,
            breakdownLines: result.breakdownLines,
            evaluatedVehicles: result.evaluatedVehicles,
          }),
          selectedVehicleId: result.selectedVehicle?.id || null,
          selectedVehicleName: result.selectedVehicle?.name || null,
          tripCount: result.selectedVehicle?.tripCount || 1,
          roadDistanceKm: road.distanceKm,
          durationMin: road.durationMin,
          distanceSource: road.source,
          totalActualWeightKg: result.metrics.totalActualWeightKg,
          totalVolumetricWeightKg: result.metrics.totalVolumetricWeightKg,
          totalCargoVolumeCm3: result.metrics.totalCargoVolumeCm3,
          chargeableWeightKg: result.metrics.chargeableWeightKg,
          subtotalPaise: result.chargesPaise.subtotalPaise,
          distanceChargePaise: result.chargesPaise.distanceChargePaise,
          weightChargePaise: result.chargesPaise.weightChargePaise,
          handlingChargePaise: result.chargesPaise.handlingChargePaise,
          packagingChargePaise: result.chargesPaise.packagingChargePaise,
          sizeSurchargePaise: result.chargesPaise.sizeSurchargePaise,
          overrideAdjustmentPaise: result.chargesPaise.overrideAdjustmentPaise,
          discountPaise: result.chargesPaise.discountPaise,
          finalDeliveryChargePaise: result.chargesPaise.finalDeliveryChargePaise,
          totalPayablePaise: result.chargesPaise.totalPayablePaise,
          requiresManualQuotation: result.requiresManualQuotation,
          manualReason: result.manualQuotationReason || null,
          expiresAt,
        },
      });
      persistedQuoteId = quote.id;
      persistedQuoteNumber = quote.quoteNumber;
      persistedStatus = quote.status;
      persistedExpiresAt = quote.expiresAt.toISOString();
    } catch (persistErr) {
      console.warn('Transient DB warning persisting delivery quote (returning computed quote):', persistErr instanceof Error ? persistErr.message : persistErr);
    }

    return NextResponse.json({
      success: true,
      quoteId: persistedQuoteId,
      quoteNumber: persistedQuoteNumber,
      status: persistedStatus,
      expiresAt: persistedExpiresAt,
      roadDistanceKm: road.distanceKm,
      durationMin: road.durationMin,
      distanceSource: road.source,
      geocodeSource,
      customerCoords: { lat: custLat, lng: custLng },
      resolvedLabel,
      resolvedAddress,
      requiresManualQuotation: result.requiresManualQuotation,
      manualQuotationReason: result.manualQuotationReason || null,
      isFreeDelivery: result.isFreeDelivery,
      selectedVehicle: result.selectedVehicle,
      metrics: result.metrics,
      chargesPaise: result.chargesPaise,
      chargesRupees: {
        subtotal: paiseToRupees(result.chargesPaise.subtotalPaise),
        distanceCharge: paiseToRupees(result.chargesPaise.distanceChargePaise),
        weightCharge: paiseToRupees(result.chargesPaise.weightChargePaise),
        handlingCharge: paiseToRupees(result.chargesPaise.handlingChargePaise),
        packagingCharge: paiseToRupees(result.chargesPaise.packagingChargePaise),
        sizeSurcharge: paiseToRupees(result.chargesPaise.sizeSurchargePaise),
        overrideAdjustment: paiseToRupees(result.chargesPaise.overrideAdjustmentPaise),
        finalDeliveryCharge: paiseToRupees(result.chargesPaise.finalDeliveryChargePaise),
        totalPayable: paiseToRupees(result.chargesPaise.totalPayablePaise),
      },
      breakdownLines: result.breakdownLines,
    });
  } catch (err: unknown) {
    console.error('Delivery quote error:', err);
    return NextResponse.json(
      { success: false, error: sanitizeDbErrorMessage(err, 'Delivery calculation is temporarily busy. Please try again.') },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/delivery/quote
 * - action: 'request_manual' -> customer submits a manual quote request
 * - action: 'admin_quote'    -> admin sets manualQuotedChargePaise / status='MANUAL_QUOTED'
 * - action: 'confirm_manual' -> customer confirms final manual delivery charge before payment
 */
export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const id = String(body.quoteId || body.id || '').trim();
    const action = String(body.action || '').trim();

    if (!id) {
      return NextResponse.json({ error: 'quoteId is required.' }, { status: 400 });
    }

    const quote = await prisma.deliveryQuote.findUnique({ where: { id } });
    if (!quote) {
      return NextResponse.json({ error: 'Delivery quote not found.' }, { status: 404 });
    }

    if (action === 'request_manual') {
      const updated = await prisma.deliveryQuote.update({
        where: { id },
        data: {
          status: 'MANUAL_REQUESTED',
          customerName: typeof body.customerName === 'string' && body.customerName.trim() ? body.customerName.trim() : quote.customerName,
          customerPhone: typeof body.customerPhone === 'string' && body.customerPhone.trim() ? body.customerPhone.trim() : quote.customerPhone,
          customerEmail: typeof body.customerEmail === 'string' && body.customerEmail.trim() ? body.customerEmail.trim() : quote.customerEmail,
          deliveryAddress: typeof body.deliveryAddress === 'string' && body.deliveryAddress.trim() ? body.deliveryAddress.trim() : quote.deliveryAddress,
          manualReason: typeof body.manualReason === 'string' && body.manualReason.trim() ? body.manualReason.trim() : quote.manualReason,
        },
      });
      return NextResponse.json({ success: true, quote: updated });
    }

    if (action === 'admin_quote') {
      const isAuth = hasAdminSession(req) || hasManagerOrAdminSession(req).authorized;
      if (!isAuth) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

      const quotedPaise = body.manualQuotedChargePaise !== undefined
        ? Math.max(0, Math.round(Number(body.manualQuotedChargePaise)))
        : rupeesToPaise(body.manualQuotedChargeRupees || 0);

      const extendExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const updated = await prisma.deliveryQuote.update({
        where: { id },
        data: {
          status: 'MANUAL_QUOTED',
          manualQuotedChargePaise: quotedPaise,
          finalDeliveryChargePaise: quotedPaise,
          totalPayablePaise: quote.subtotalPaise + quotedPaise,
          adminNotes: typeof body.adminNotes === 'string' ? body.adminNotes.trim() : quote.adminNotes,
          selectedVehicleName: typeof body.selectedVehicleName === 'string' && body.selectedVehicleName.trim()
            ? body.selectedVehicleName.trim()
            : quote.selectedVehicleName || 'Custom Assigned Vehicle',
          expiresAt: extendExpiresAt,
        },
      });
      return NextResponse.json({ success: true, quote: updated });
    }

    if (action === 'confirm_manual') {
      if (quote.status !== 'MANUAL_QUOTED' && quote.status !== 'CONFIRMED') {
        return NextResponse.json(
          { error: 'Manual quotation has not yet been approved by the showroom admin.' },
          { status: 400 }
        );
      }
      const updated = await prisma.deliveryQuote.update({
        where: { id },
        data: {
          status: 'CONFIRMED',
          customerConfirmedAt: new Date(),
        },
      });
      return NextResponse.json({ success: true, quote: updated });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeDbErrorMessage(err, 'Unable to update delivery quote right now. Please try again.') },
      { status: 500 }
    );
  }
}
