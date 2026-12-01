import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { LAPIEZ_STORES, StoreLocation } from '@/data/storeData';
import { invalidateInitCache } from '@/app/api/cms/init/route';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const STORES_SLUG = '_system_stores_config';

export async function getStoredLocations(): Promise<StoreLocation[]> {
  try {
    const record = await prisma.customPage.findUnique({
      where: { slug: STORES_SLUG },
    });
    if (record?.content) {
      const parsed = JSON.parse(record.content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('[CMS Stores] Error loading stores:', err);
  }
  return LAPIEZ_STORES;
}

async function saveStoredLocations(stores: StoreLocation[]): Promise<StoreLocation[]> {
  await prisma.customPage.upsert({
    where: { slug: STORES_SLUG },
    update: {
      title: 'System Store Locations Config',
      content: JSON.stringify(stores),
      status: 'published',
    },
    create: {
      slug: STORES_SLUG,
      title: 'System Store Locations Config',
      content: JSON.stringify(stores),
      metaTitle: 'System Configuration',
      metaDesc: 'Lapiez Branch & Store Locations',
      status: 'published',
    },
  });
  invalidateInitCache();
  return stores;
}

function buildStoreCode(rawCode?: string, cityOrName?: string): string {
  const base = (rawCode || cityOrName || 'STORE')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  if (!base) return `LAPIEZ_STORE_${Date.now().toString(36).toUpperCase()}`;
  return base.startsWith('LAPIEZ_') ? base : `LAPIEZ_${base}`;
}

export async function GET() {
  const stores = await getStoredLocations();
  return NextResponse.json({ stores });
}

export async function POST(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const stores = await getStoredLocations();

    const city = String(body.city || '').trim();
    const name = String(body.name || '').trim() || (city ? `Lapiez ${city}` : '');
    if (!name || !city) {
      return NextResponse.json({ error: 'Store Name and City are required.' }, { status: 400 });
    }

    const baseId = city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store';
    const uniqueId = stores.some(s => s.id === baseId)
      ? `${baseId}-${Date.now().toString(36).slice(-4)}`
      : baseId;

    let code = buildStoreCode(body.code, city);
    if (stores.some(s => s.code === code)) {
      code = `${code}_${Date.now().toString(36).slice(-3).toUpperCase()}`;
    }

    const isPrimary = Boolean(body.isPrimary);
    const updatedList = isPrimary
      ? stores.map(s => ({ ...s, isPrimary: false }))
      : [...stores];

    const newStore: StoreLocation = {
      id: uniqueId,
      code,
      name,
      city,
      state: String(body.state || '').trim() || 'India',
      address: String(body.address || '').trim() || `${city} Branch`,
      pincode: String(body.pincode || '').trim() || '',
      phone: String(body.phone || '').trim() || '+91 9471152304',
      whatsapp: String(body.whatsapp || '').trim() || '919471152304',
      timings: String(body.timings || '').trim() || 'Mon - Sat: 10:00 AM - 8:30 PM',
      mapsUrl: String(body.mapsUrl || '').trim() || '',
      badge: String(body.badge || '').trim() || 'Authorized Store & Fulfillment Center',
      isPrimary,
      isActive: body.isActive !== false,
    };

    updatedList.push(newStore);
    await saveStoredLocations(updatedList);

    return NextResponse.json({ success: true, store: newStore, stores: updatedList });
  } catch (error: any) {
    console.error('[CMS Stores] Error adding store:', error);
    return NextResponse.json({ error: error?.message || 'Failed to add store' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();

    if (body.resetToDefaults) {
      await saveStoredLocations(LAPIEZ_STORES);
      return NextResponse.json({ success: true, stores: LAPIEZ_STORES });
    }

    if (Array.isArray(body.stores)) {
      await saveStoredLocations(body.stores);
      return NextResponse.json({ success: true, stores: body.stores });
    }

    const stores = await getStoredLocations();
    const targetId = body.id || body.store?.id;
    const patch = body.store || body;

    if (!targetId) {
      return NextResponse.json({ error: 'Store id is required.' }, { status: 400 });
    }

    const index = stores.findIndex(s => s.id === targetId || s.code === targetId);
    if (index === -1) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    const willBePrimary = patch.isPrimary === true;
    const updatedStores = stores.map((s, idx) => {
      if (idx === index) {
        return {
          ...s,
          name: patch.name !== undefined ? String(patch.name).trim() : s.name,
          code: patch.code !== undefined && String(patch.code).trim() ? buildStoreCode(patch.code, s.city) : s.code,
          city: patch.city !== undefined ? String(patch.city).trim() : s.city,
          state: patch.state !== undefined ? String(patch.state).trim() : s.state,
          address: patch.address !== undefined ? String(patch.address).trim() : s.address,
          pincode: patch.pincode !== undefined ? String(patch.pincode).trim() : s.pincode,
          phone: patch.phone !== undefined ? String(patch.phone).trim() : s.phone,
          whatsapp: patch.whatsapp !== undefined ? String(patch.whatsapp).trim() : s.whatsapp,
          timings: patch.timings !== undefined ? String(patch.timings).trim() : s.timings,
          mapsUrl: patch.mapsUrl !== undefined ? String(patch.mapsUrl).trim() : s.mapsUrl,
          badge: patch.badge !== undefined ? String(patch.badge).trim() : s.badge,
          isPrimary: patch.isPrimary !== undefined ? Boolean(patch.isPrimary) : s.isPrimary,
          isActive: patch.isActive !== undefined ? Boolean(patch.isActive) : s.isActive,
        };
      }
      return willBePrimary ? { ...s, isPrimary: false } : s;
    });

    await saveStoredLocations(updatedStores);
    return NextResponse.json({ success: true, stores: updatedStores });
  } catch (error: any) {
    console.error('[CMS Stores] Error updating store:', error);
    return NextResponse.json({ error: error?.message || 'Failed to update store' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Missing store id' }, { status: 400 });
    }

    const stores = await getStoredLocations();
    if (stores.length <= 1) {
      return NextResponse.json({ error: 'At least one store location must remain active.' }, { status: 400 });
    }

    const remaining = stores.filter(s => s.id !== id && s.code !== id);
    if (remaining.length === stores.length) {
      return NextResponse.json({ error: 'Store not found.' }, { status: 404 });
    }

    if (!remaining.some(s => s.isPrimary) && remaining.length > 0) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }

    await saveStoredLocations(remaining);
    return NextResponse.json({ success: true, stores: remaining });
  } catch (error: any) {
    console.error('[CMS Stores] Error deleting store:', error);
    return NextResponse.json({ error: error?.message || 'Failed to delete store' }, { status: 500 });
  }
}
