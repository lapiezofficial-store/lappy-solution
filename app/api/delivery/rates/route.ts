import { NextRequest, NextResponse } from 'next/server';
import { getDeliverySettings, sanitizeDeliverySettings, saveDeliverySettings } from '@/lib/deliveryService';
import { hasAdminSession } from '@/lib/adminAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import { invalidateInitCache } from '@/app/api/cms/init/route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    // 1. Try reading persistent settings from database
    try {
      const dbRecord = await prisma.customPage.findUnique({
        where: { slug: '_system_delivery_rates' },
      });
      if (dbRecord?.content) {
        const parsed = JSON.parse(dbRecord.content);
        if (parsed && Array.isArray(parsed.slabs) && parsed.slabs.length > 0) {
          const cleanSettings = sanitizeDeliverySettings(parsed);
          saveDeliverySettings(cleanSettings); // Sync clean memory cache
          return NextResponse.json({ success: true, settings: cleanSettings }, {
            headers: {
              'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
            },
          });
        }
      }
    } catch (dbErr) {
      // Database read fallback to local cache
    }

    const settings = getDeliverySettings();
    return NextResponse.json({ success: true, settings }, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(error, 'Failed to load delivery rates') }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  try {
    if (!hasAdminSession(req)) {
      return NextResponse.json({ success: false, error: 'Unauthorized: Admin login required' }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    if (body && typeof body === 'object' && 'adminKey' in body) {
      delete body.adminKey;
    }
    if (body && Array.isArray(body.slabs)) {
      body.slabs = body.slabs.map((s: any) => ({
        ...s,
        minKm: Number(s.minKm || 0),
        maxKm: Number(s.maxKm || 0),
        price: Number(s.price || 0),
      }));
    }
    if (body && body.pricingModel !== undefined) {
      body.pricingModel =
        body.pricingModel === 'slabs'
          ? 'slabs'
          : body.pricingModel === 'fixed'
          ? 'fixed'
          : 'base_per_km';
    }
    if (body && body.basePerKmConfig && typeof body.basePerKmConfig === 'object') {
      body.basePerKmConfig = {
        baseKm: Math.max(0, Number(body.basePerKmConfig.baseKm ?? 2) || 0),
        baseCharge: Math.max(0, Number(body.basePerKmConfig.baseCharge ?? 20) || 0),
        perKmRate: Math.max(0, Number(body.basePerKmConfig.perKmRate ?? 8) || 0),
        maxRadiusKm: Math.max(1, Number(body.basePerKmConfig.maxRadiusKm ?? 12) || 12),
        highOrderMinAmount: Math.max(0, Number(body.basePerKmConfig.highOrderMinAmount ?? 500) || 0),
        highOrderDiscount: Math.max(0, Number(body.basePerKmConfig.highOrderDiscount ?? 15) || 0),
      };
    }
    if (body && body.storeCoordinates && typeof body.storeCoordinates === 'object') {
      const lat = Number(body.storeCoordinates.lat);
      const lng = Number(body.storeCoordinates.lng);
      body.storeCoordinates = {
        lat: Number.isFinite(lat) ? lat : 24.1611,
        lng: Number.isFinite(lng) ? lng : 83.8055,
        address: String(body.storeCoordinates.address || 'Chiniya Road, Garhwa, Jharkhand - 822114'),
      };
    }
    if (body && body.freeDeliveryAbove !== undefined) {
      body.freeDeliveryAbove = Number(body.freeDeliveryAbove || 0);
    }
    if (body && body.enableFreeDelivery !== undefined) {
      body.enableFreeDelivery = Boolean(body.enableFreeDelivery);
    }
    const updated = saveDeliverySettings(body);

    // Save permanently to Supabase PostgreSQL database
    try {
      await prisma.customPage.upsert({
        where: { slug: '_system_delivery_rates' },
        update: {
          content: JSON.stringify(updated),
          updatedAt: new Date(),
        },
        create: {
          slug: '_system_delivery_rates',
          title: 'System Delivery Rates',
          content: JSON.stringify(updated),
          status: 'draft',
        },
      });
    } catch (dbErr) {
      console.warn('Could not persist delivery rates to DB:', dbErr);
    }

    try {
      invalidateInitCache();
    } catch (e) { }

    return NextResponse.json({
      success: true,
      message: 'Delivery rate scale updated successfully',
      settings: updated,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: sanitizeDbErrorMessage(error, 'Failed to update delivery rates') }, { status: 500 });
  }
}

