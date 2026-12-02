import { NextRequest, NextResponse } from 'next/server';
import { getDeliverySettings, saveDeliverySettings } from '@/lib/deliveryService';
import { hasAdminSession } from '@/lib/adminAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { prisma } from '@/lib/prisma';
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
          saveDeliverySettings(parsed); // Sync memory cache
          return NextResponse.json({ success: true, settings: parsed }, {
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
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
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
    if (body && Array.isArray(body.slabs)) {
      body.slabs = body.slabs.map((s: any) => ({
        ...s,
        minKm: Number(s.minKm || 0),
        maxKm: Number(s.maxKm || 0),
        price: Number(s.price || 0),
      }));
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
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

