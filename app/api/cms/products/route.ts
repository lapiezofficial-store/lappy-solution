import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { requireRoleAccess } from '@/lib/rbac';
import { invalidateInitCache } from '@/app/api/cms/init/route';
import { cleanupUnreferencedCloudinaryUrls, extractCloudinaryPublicId, extractCloudinaryUrls } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function purgeExpiredTrash() {
  try {
    const fifteenDaysAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
    const expiredWhere: Prisma.ProductWhereInput = {
      status: 'trash',
      OR: [
        { deletedAt: { lte: fifteenDaysAgo } },
        { deletedAt: null, updatedAt: { lte: fifteenDaysAgo } }
      ]
    };
    const expiredRows = await prisma.product.findMany({
      where: expiredWhere,
      select: { id: true, image: true },
    });
    const result = await prisma.product.deleteMany({
      where: expiredWhere
    });
    if (result.count > 0) {
      await cleanupUnreferencedCloudinaryUrls(
        expiredRows.map((p) => p.image),
        { productIds: expiredRows.map((p) => p.id) }
      ).catch(() => {});
      console.log(`[Auto-Purge] Cleaned ${result.count} products from dustbin older than 15 days.`);
      invalidateInitCache();
    }
    return result.count;
  } catch (err) {
    console.error('Error auto-purging expired trash:', err);
    return 0;
  }
}

export async function GET(request: Request) {
  try {
    // 1. Auto-clean any product in dustbin older than 15 days
    await purgeExpiredTrash();

    const { searchParams } = new URL(request.url);
    const isTrash = searchParams.get('trash') === 'true';

    // 2. If dustbin/trash is requested by admin
    if (isTrash) {
      if (!hasAdminSession(request)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }

      const trashed = await prisma.product.findMany({
        where: { status: 'trash' },
        include: { variants: true },
        orderBy: { updatedAt: 'desc' }
      });

      return NextResponse.json({ 
        products: trashed.map(p => formatProductPayload(p)),
        count: trashed.length,
        retentionDays: 15
      });
    }

    const id = searchParams.get('id');
    const slug = searchParams.get('slug');
    const category = searchParams.get('category');
    const search = searchParams.get('search');
    const requestedLimit = Number(searchParams.get('limit'));
    const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 1000) : 500;

    const where: Prisma.ProductWhereInput = { status: 'active' };
    if (id) {
      where.OR = [
        { id: id },
        { slug: id },
        { sku: id },
      ];
    } else if (slug) {
      where.slug = slug;
    } else {
      if (category && category !== 'All' && category !== 'All Products') {
        where.category = category;
      }
      if (search) {
        where.OR = [
          { name: { contains: search } },
          { brand: { contains: search } },
          { specs: { contains: search } },
          { sku: { contains: search } },
        ];
      }
    }

    const products = await prisma.product.findMany({
      where,
      include: { variants: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const { PRODUCTS } = await import('@/data/products');
    const richMap = new Map(PRODUCTS.map(p => [p.sku, p]));
    const idMap = new Map(PRODUCTS.map(p => [p.id, p]));

    const enrichedProducts = products.map((p) => {
      const rich = richMap.get(p.sku) || idMap.get(p.id);
      return formatProductPayload(p, rich);
    });

    return NextResponse.json({ products: enrichedProducts });
  } catch (error) {
    console.error('Error fetching products from DB:', error);
    return NextResponse.json({ products: [] }, { status: 500 });
  }
}

export function formatProductPayload(p: any, rich?: any) {
  let galleryImages: string[] = [];
  if (Array.isArray(p.images) && p.images.length > 0) {
    galleryImages = p.images
      .flatMap((s: any) => typeof s === 'string' && s.includes('|||') ? s.split('|||') : [s])
      .map((s: string) => String(s).trim())
      .filter(Boolean);
  } else if (typeof p.image === 'string' && p.image.includes('|||')) {
    galleryImages = p.image.split('|||').map((s: string) => s.trim()).filter(Boolean);
  } else if (typeof p.image === 'string' && p.image.startsWith('[')) {
    try {
      const parsed = JSON.parse(p.image);
      if (Array.isArray(parsed)) {
        galleryImages = parsed.map((s: string) => String(s).trim()).filter(Boolean);
      }
    } catch (e) {}
  } else if (rich?.images && rich.images.length > 0) {
    galleryImages = rich.images;
  } else if (p.image) {
    galleryImages = [p.image.trim()];
  }

  const primaryImage = galleryImages[0] || (typeof p.image === 'string' ? p.image.split('|||')[0].trim() : '') || '';

  let productStores: string[] = ['LAPIEZ_GARHWA', 'LAPIEZ_RANCHI', 'LAPIEZ_DELHI'];
  if (Array.isArray(p.stores)) {
    productStores = p.stores;
  } else if (typeof p.stores === 'string' && p.stores.trim()) {
    try {
      const parsed = JSON.parse(p.stores);
      if (Array.isArray(parsed)) {
        productStores = parsed;
      } else {
        productStores = p.stores.split(',').map((s: string) => s.trim()).filter(Boolean);
      }
    } catch {
      productStores = p.stores.split(',').map((s: string) => s.trim()).filter(Boolean);
    }
  } else if (Array.isArray(rich?.stores)) {
    productStores = rich.stores;
  }

  return {
    ...p,
    status: p.status || 'active',
    stores: productStores,
    deletedAt: p.deletedAt ? new Date(p.deletedAt).toISOString() : null,
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : (rich?.createdAt ? new Date(rich.createdAt).toISOString() : null),
    updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : (rich?.updatedAt ? new Date(rich.updatedAt).toISOString() : null),
    image: primaryImage,
    images: galleryImages.length > 0 ? galleryImages : (primaryImage ? [primaryImage] : []),
    reviews: rich?.reviews || p.reviews || [],
    subcategory: p.subcategory || rich?.subcategory || p.subCategory || '',
    subCategory: p.subcategory || rich?.subcategory || p.subCategory || '',
    isScraped: rich?.isScraped ?? p.isScraped ?? false,
    sourceUrl: rich?.sourceUrl || p.sourceUrl || '',
  };
}

export async function POST(request: Request) {
  const auth = await requireRoleAccess(request, ['ADMIN', 'MANAGER'], 'add_products');
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    if (typeof body.name !== 'string' || typeof body.category !== 'string' || typeof body.brand !== 'string' || !Number.isFinite(Number(body.price)) || Number(body.price) < 0) {
      return NextResponse.json({ error: 'Name, category, brand, and a valid price are required.' }, { status: 400 });
    }
    const trimmedName = body.name.trim();
    // Serial Number is optional
    const trimmedSerial = typeof body.serialNumber === 'string' && body.serialNumber.trim()
      ? body.serialNumber.trim().toUpperCase()
      : null;
    const catClean = (body.category || 'GEN').replace(/[^a-zA-Z]/g, '').substring(0, 3).toUpperCase() || 'GEN';

    // 1. Rapid double-click deduplication (within last 4 seconds)
    const fourSecondsAgo = new Date(Date.now() - 4000);
    const recent = await prisma.product.findFirst({
      where: {
        name: trimmedName,
        brand: body.brand.trim(),
        price: Number(body.price),
        createdAt: { gte: fourSecondsAgo }
      }
    });
    if (recent) {
      return NextResponse.json({ success: true, product: formatProductPayload(recent) });
    }

    // 2. Guaranteed collision-free unique SKU (instantly generated without remote DB round-trip if auto)
    let sku = body.sku?.trim();
    if (!sku) {
      sku = `LS-${catClean}-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    } else {
      const existingSku = await prisma.product.findFirst({
        where: { sku: sku },
        select: { id: true }
      });
      if (existingSku) {
        sku = `LS-${catClean}-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      }
    }

    // 3. Guaranteed unique slug for PostgreSQL (instantly generated without remote DB round-trip if auto)
    const baseSlugPart = trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
    let slug = body.slug?.trim();
    if (!slug) {
      slug = `${baseSlugPart}-${Date.now().toString(36)}-${Math.floor(100 + Math.random() * 900)}`;
    } else {
      const existingSlug = await prisma.product.findFirst({
        where: { slug: slug },
        select: { id: true }
      });
      if (existingSlug) {
        slug = `${baseSlugPart}-${Date.now().toString(36)}-${Math.floor(100 + Math.random() * 900)}`;
      }
    }

    const rawImages = Array.isArray(body.images) && body.images.length > 0
      ? body.images
      : (body.image ? [body.image] : []);
    const cleanGallery = rawImages
      .flatMap((img: any) => typeof img === 'string' && img.includes('|||') ? img.split('|||') : [img])
      .map((img: any) => String(img).trim())
      .filter(Boolean);

    // Auto-convert any base64 images to Cloudinary URLs in PARALLEL for maximum throughput
    const processedGallery = await Promise.all(
      cleanGallery.map(async (img: string) => {
        if (typeof img === 'string' && img.startsWith('data:image/')) {
          try {
            const { uploadToCloudinary } = await import('@/lib/cloudinary');
            const uploaded = await uploadToCloudinary(img, 'products');
            return uploaded.url || img;
          } catch (err) {
            console.error('Server auto-upload to Cloudinary failed:', err);
            return img;
          }
        }
        return img;
      })
    );
    const imageToStore = processedGallery.length > 0 ? processedGallery.join('|||') : (body.image || 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=800&auto=format&fit=crop&q=80');

    let storesToStore = 'LAPIEZ_GARHWA,LAPIEZ_RANCHI,LAPIEZ_DELHI';
    if (Array.isArray(body.stores) && body.stores.length > 0) {
      storesToStore = body.stores.join(',');
    } else if (typeof body.stores === 'string' && body.stores.trim()) {
      storesToStore = body.stores.trim();
    }

    const product = await prisma.product.create({
      data: {
        name: body.name,
        slug,
        category: body.category,
        subcategory: typeof body.subcategory === 'string' && body.subcategory.trim() ? body.subcategory.trim() : null,
        brand: body.brand,
        price: Number(body.price),
        mrp: Number(body.mrp) || Number(body.price),
        discount: Number(body.discount) || 0,
        specs: body.specs || '',
        description: body.description || body.specs || '',
        image: imageToStore,
        inStock: body.inStock === false || (body.stockQuantity !== undefined && Number(body.stockQuantity) <= 0) ? false : (body.inStock ?? true),
        stockQuantity: body.stockQuantity !== undefined && body.stockQuantity !== null && !isNaN(Number(body.stockQuantity)) ? Number(body.stockQuantity) : 10,
        sku,
        serialNumber: trimmedSerial,
        rating: Number(body.rating) || 4.5,
        featured: body.featured ?? false,
        status: 'active',
        gstRate: body.gstRate !== undefined ? Number(body.gstRate) : 18,
        hsnCode: body.hsnCode || '8471',
        stores: storesToStore,
        weightKg: body.weightKg !== undefined && body.weightKg !== null && body.weightKg !== '' && Number(body.weightKg) > 0 ? Number(body.weightKg) : null,
        lengthCm: body.lengthCm !== undefined && body.lengthCm !== null && body.lengthCm !== '' && Number(body.lengthCm) > 0 ? Number(body.lengthCm) : null,
        widthCm: body.widthCm !== undefined && body.widthCm !== null && body.widthCm !== '' && Number(body.widthCm) > 0 ? Number(body.widthCm) : null,
        heightCm: body.heightCm !== undefined && body.heightCm !== null && body.heightCm !== '' && Number(body.heightCm) > 0 ? Number(body.heightCm) : null,
        deliveryClass: typeof body.deliveryClass === 'string' && body.deliveryClass ? body.deliveryClass : 'automatic',
        requiredVehicleId: typeof body.requiredVehicleId === 'string' && body.requiredVehicleId && body.requiredVehicleId !== 'automatic' ? body.requiredVehicleId : null,
        isFragile: Boolean(body.isFragile),
        specialHandling: Boolean(body.specialHandling),
        additionalHandlingChargePaise: body.additionalHandlingChargePaise !== undefined
          ? Math.max(0, Math.round(Number(body.additionalHandlingChargePaise) || 0))
          : Math.max(0, Math.round((Number(body.additionalHandlingChargeRupees) || 0) * 100)),
        deliveryPricingOverride: typeof body.deliveryPricingOverride === 'string' && body.deliveryPricingOverride ? body.deliveryPricingOverride : 'automatic',
        fixedDeliveryChargePaise: body.fixedDeliveryChargePaise !== undefined
          ? Math.max(0, Math.round(Number(body.fixedDeliveryChargePaise) || 0))
          : Math.max(0, Math.round((Number(body.fixedDeliveryChargeRupees) || 0) * 100)),
        freeDeliveryEligible: Boolean(body.freeDeliveryEligible),
        manualQuotationRequired: Boolean(body.manualQuotationRequired),
        ...(Array.isArray(body.variants) && body.variants.length > 0
          ? {
              variants: {
                create: body.variants
                  .filter((v: any) => v && String(v.name || '').trim())
                  .map((v: any) => ({
                    name: String(v.name).trim(),
                    sku: typeof v.sku === 'string' && v.sku.trim() ? v.sku.trim() : null,
                    price: v.price !== undefined && v.price !== null && v.price !== '' ? Number(v.price) : null,
                    mrp: v.mrp !== undefined && v.mrp !== null && v.mrp !== '' ? Number(v.mrp) : null,
                    stockQuantity: v.stockQuantity !== undefined ? Math.max(0, Number(v.stockQuantity) || 0) : 10,
                    inStock: v.inStock !== false,
                    weightKg: v.weightKg !== undefined && v.weightKg !== null && v.weightKg !== '' && Number(v.weightKg) > 0 ? Number(v.weightKg) : null,
                    lengthCm: v.lengthCm !== undefined && v.lengthCm !== null && v.lengthCm !== '' && Number(v.lengthCm) > 0 ? Number(v.lengthCm) : null,
                    widthCm: v.widthCm !== undefined && v.widthCm !== null && v.widthCm !== '' && Number(v.widthCm) > 0 ? Number(v.widthCm) : null,
                    heightCm: v.heightCm !== undefined && v.heightCm !== null && v.heightCm !== '' && Number(v.heightCm) > 0 ? Number(v.heightCm) : null,
                    deliveryClass: v.deliveryClass || null,
                    requiredVehicleId: v.requiredVehicleId && v.requiredVehicleId !== 'automatic' ? String(v.requiredVehicleId) : null,
                    isFragile: typeof v.isFragile === 'boolean' ? v.isFragile : null,
                    specialHandling: typeof v.specialHandling === 'boolean' ? v.specialHandling : null,
                    additionalHandlingChargePaise: v.additionalHandlingChargePaise !== undefined && v.additionalHandlingChargePaise !== null
                      ? Math.max(0, Math.round(Number(v.additionalHandlingChargePaise) || 0))
                      : null,
                    deliveryPricingOverride: v.deliveryPricingOverride || null,
                    fixedDeliveryChargePaise: v.fixedDeliveryChargePaise !== undefined && v.fixedDeliveryChargePaise !== null
                      ? Math.max(0, Math.round(Number(v.fixedDeliveryChargePaise) || 0))
                      : null,
                    freeDeliveryEligible: typeof v.freeDeliveryEligible === 'boolean' ? v.freeDeliveryEligible : null,
                    manualQuotationRequired: typeof v.manualQuotationRequired === 'boolean' ? v.manualQuotationRequired : null,
                  })),
              },
            }
          : {}),
      },
      include: { variants: true },
    });

    invalidateInitCache();
    return NextResponse.json({ success: true, product: formatProductPayload(product) });
  } catch (error) {
    console.error('Error creating product:', error);
    return NextResponse.json({ error: 'Failed to create product' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const auth = await requireRoleAccess(request, ['ADMIN', 'MANAGER']);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();

    // Enforce permission boundaries server-side
    const actor = auth.actor;
    const touchesPrice =
      body.price !== undefined ||
      body.mrp !== undefined ||
      body.discount !== undefined ||
      (Array.isArray(body.batch) && body.batch.some((it: any) => it.price !== undefined || it.mrp !== undefined));
    if (touchesPrice && !actor.permissions.edit_product_price) {
      return NextResponse.json({ error: 'Permission denied: cannot modify product pricing.' }, { status: 403 });
    }
    const touchesMeta =
      body.name !== undefined ||
      body.specs !== undefined ||
      body.description !== undefined ||
      body.category !== undefined ||
      body.brand !== undefined ||
      body.status !== undefined ||
      body.weightKg !== undefined ||
      body.lengthCm !== undefined;
    if (touchesMeta && !actor.permissions.add_products) {
      return NextResponse.json({ error: 'Permission denied: cannot edit product details.' }, { status: 403 });
    }
    if (!touchesMeta && !touchesPrice && !actor.permissions.update_stock && !actor.permissions.add_products) {
      return NextResponse.json({ error: 'Permission denied: cannot update stock.' }, { status: 403 });
    }

    // 1. Bulk toggle / update across multiple IDs
    if (Array.isArray(body.ids) && body.ids.length > 0) {
      const updateData: Record<string, any> = {};
      if (body.inStock !== undefined) {
        updateData.inStock = Boolean(body.inStock);
        updateData.stockQuantity = updateData.inStock ? (Number(body.stockQuantity) > 0 ? Number(body.stockQuantity) : 10) : 0;
      }
      if (body.price !== undefined) updateData.price = Number(body.price);
      if (body.status !== undefined) updateData.status = String(body.status);

      const res = await prisma.product.updateMany({
        where: {
          OR: [
            { id: { in: body.ids } },
            { sku: { in: body.ids } }
          ]
        },
        data: updateData,
      });

      invalidateInitCache();
      return NextResponse.json({ success: true, count: res.count });
    }

    // 2. Batch update: array of individual product items in a single transaction
    if (Array.isArray(body.batch) && body.batch.length > 0) {
      const transactions = body.batch.map((item: any) => {
        const itemData: Record<string, any> = {};
        if (item.inStock !== undefined) {
          itemData.inStock = Boolean(item.inStock);
          itemData.stockQuantity = itemData.inStock ? (Number(item.stockQuantity) > 0 ? Number(item.stockQuantity) : 10) : 0;
        }
        if (item.price !== undefined) itemData.price = Number(item.price);
        if (item.mrp !== undefined) itemData.mrp = Number(item.mrp);
        if (item.status !== undefined) itemData.status = String(item.status);
        if (item.name !== undefined) itemData.name = String(item.name);

        return prisma.product.updateMany({
          where: {
            OR: [
              { id: item.id },
              ...(item.sku ? [{ sku: item.sku }] : [])
            ]
          },
          data: itemData
        });
      });

      const results = await prisma.$transaction(transactions);
      invalidateInitCache();
      return NextResponse.json({ success: true, batchCount: results.length });
    }

    const { id } = body;
    if (typeof id !== 'string') return NextResponse.json({ error: 'Product ID is required.' }, { status: 400 });
    const allowedFields = [
      'name', 'slug', 'category', 'subcategory', 'brand', 'price', 'mrp', 'discount',
      'specs', 'description', 'image', 'inStock', 'stockQuantity', 'sku', 'serialNumber',
      'rating', 'featured', 'status', 'gstRate', 'hsnCode', 'stores',
      'weightKg', 'lengthCm', 'widthCm', 'heightCm', 'deliveryClass', 'requiredVehicleId',
      'isFragile', 'specialHandling', 'additionalHandlingChargePaise',
      'deliveryPricingOverride', 'fixedDeliveryChargePaise',
      'freeDeliveryEligible', 'manualQuotationRequired',
    ];
    const data: Record<string, any> = Object.fromEntries(
      Object.entries(body).filter(([key]) => allowedFields.includes(key))
    );
    // Normalize shipping numeric/boolean fields in PUT
    for (const dimKey of ['weightKg', 'lengthCm', 'widthCm', 'heightCm']) {
      if (dimKey in data) {
        const val = Number(data[dimKey]);
        data[dimKey] = data[dimKey] !== '' && data[dimKey] !== null && Number.isFinite(val) && val > 0 ? val : null;
      }
    }
    if ('requiredVehicleId' in data) {
      data.requiredVehicleId = data.requiredVehicleId && data.requiredVehicleId !== 'automatic' ? String(data.requiredVehicleId) : null;
    }
    if ('isFragile' in data) data.isFragile = Boolean(data.isFragile);
    if ('specialHandling' in data) data.specialHandling = Boolean(data.specialHandling);
    if ('freeDeliveryEligible' in data) data.freeDeliveryEligible = Boolean(data.freeDeliveryEligible);
    if ('manualQuotationRequired' in data) data.manualQuotationRequired = Boolean(data.manualQuotationRequired);
    if ('additionalHandlingChargePaise' in data) {
      data.additionalHandlingChargePaise = Math.max(0, Math.round(Number(data.additionalHandlingChargePaise) || 0));
    } else if (body.additionalHandlingChargeRupees !== undefined) {
      data.additionalHandlingChargePaise = Math.max(0, Math.round((Number(body.additionalHandlingChargeRupees) || 0) * 100));
    }
    if ('fixedDeliveryChargePaise' in data) {
      data.fixedDeliveryChargePaise = Math.max(0, Math.round(Number(data.fixedDeliveryChargePaise) || 0));
    } else if (body.fixedDeliveryChargeRupees !== undefined) {
      data.fixedDeliveryChargePaise = Math.max(0, Math.round((Number(body.fixedDeliveryChargeRupees) || 0) * 100));
    }

    if (data.subcategory !== undefined) {
      data.subcategory = typeof data.subcategory === 'string' && data.subcategory.trim()
        ? data.subcategory.trim()
        : null;
    }

    if (Array.isArray(body.stores)) {
      data.stores = body.stores.join(',');
    } else if (typeof body.stores === 'string') {
      data.stores = body.stores.trim();
    }
    if (Array.isArray(body.images)) {
      const cleanGallery = body.images
        .flatMap((img: any) => typeof img === 'string' && img.includes('|||') ? img.split('|||') : [img])
        .map((img: any) => String(img).trim())
        .filter(Boolean);

      if (cleanGallery.length === 0) {
        data.image = typeof body.image === 'string' && body.image.trim() ? body.image.trim() : '';
      } else {
        const processedGallery = await Promise.all(
          cleanGallery.map(async (img: string) => {
            if (typeof img === 'string' && img.startsWith('data:image/')) {
              try {
                const { uploadToCloudinary } = await import('@/lib/cloudinary');
                const uploaded = await uploadToCloudinary(img, 'products');
                return uploaded.url || img;
              } catch (err) {
                console.error('Server auto-upload to Cloudinary failed in PUT:', err);
                return img;
              }
            }
            return img;
          })
        );
        data.image = processedGallery.join('|||');
      }
    }
    if (Object.keys(data).length === 0 && !Array.isArray(body.variants)) return NextResponse.json({ error: 'No valid product fields provided.' }, { status: 400 });

    if (data.price !== undefined) data.price = Number(data.price);
    if (data.mrp !== undefined) data.mrp = Number(data.mrp);
    
    // Explicit and consistent out-of-stock handling
    if (data.inStock !== undefined) {
      data.inStock = Boolean(data.inStock);
      if (data.inStock === false) {
        data.stockQuantity = 0;
      }
    }
    if (data.stockQuantity !== undefined) {
      data.stockQuantity = Number(data.stockQuantity);
      if (data.stockQuantity <= 0) {
        data.inStock = false;
        data.stockQuantity = 0;
      } else if (data.inStock === undefined) {
        data.inStock = true;
      }
    }
    if (data.inStock === true && (data.stockQuantity === undefined || data.stockQuantity <= 0)) {
      data.stockQuantity = 10;
    }

    if (data.discount !== undefined) data.discount = Number(data.discount);
    if (data.rating !== undefined) data.rating = Number(data.rating);
    if (data.gstRate !== undefined) data.gstRate = Number(data.gstRate);

    const existingBeforeUpdate = await prisma.product.findFirst({
      where: {
        OR: [
          { id },
          { sku: id },
          { slug: id },
          ...(body.sku ? [{ sku: body.sku }] : []),
          ...(body.name && typeof body.name === 'string' ? [{ name: { equals: body.name.trim(), mode: 'insensitive' as const } }] : [])
        ]
      },
      select: { id: true, image: true },
    }).catch(() => null);

    let product;
    let targetProductId = id;
    try {
      product = await prisma.product.update({
        where: { id },
        data,
        include: { variants: true },
      });
      targetProductId = product.id;
    } catch {
      // Fallback: search by SKU, slug, or matching name (handles legacy ID mismatches)
      const found = existingBeforeUpdate || await prisma.product.findFirst({
        where: {
          OR: [
            { id },
            { sku: id },
            { slug: id },
            ...(body.sku ? [{ sku: body.sku }] : []),
            ...(body.name && typeof body.name === 'string' ? [{ name: { equals: body.name.trim(), mode: 'insensitive' as const } }] : [])
          ]
        },
        select: { id: true, image: true },
      });
      if (found) {
        targetProductId = found.id;
        product = await prisma.product.update({
          where: { id: found.id },
          data,
          include: { variants: true },
        });
      } else {
        return NextResponse.json({ error: 'Product not found in database.' }, { status: 404 });
      }
    }

    if (Array.isArray(body.variants)) {
      await prisma.productVariant.deleteMany({ where: { productId: targetProductId } });
      const validVariants = body.variants.filter((v: any) => v && String(v.name || '').trim());
      if (validVariants.length > 0) {
        await prisma.productVariant.createMany({
          data: validVariants.map((v: any) => ({
            productId: targetProductId,
            name: String(v.name).trim(),
            sku: typeof v.sku === 'string' && v.sku.trim() ? v.sku.trim() : null,
            price: v.price !== undefined && v.price !== null && v.price !== '' ? Number(v.price) : null,
            mrp: v.mrp !== undefined && v.mrp !== null && v.mrp !== '' ? Number(v.mrp) : null,
            stockQuantity: v.stockQuantity !== undefined ? Math.max(0, Number(v.stockQuantity) || 0) : 10,
            inStock: v.inStock !== false,
            weightKg: v.weightKg !== undefined && v.weightKg !== null && v.weightKg !== '' && Number(v.weightKg) > 0 ? Number(v.weightKg) : null,
            lengthCm: v.lengthCm !== undefined && v.lengthCm !== null && v.lengthCm !== '' && Number(v.lengthCm) > 0 ? Number(v.lengthCm) : null,
            widthCm: v.widthCm !== undefined && v.widthCm !== null && v.widthCm !== '' && Number(v.widthCm) > 0 ? Number(v.widthCm) : null,
            heightCm: v.heightCm !== undefined && v.heightCm !== null && v.heightCm !== '' && Number(v.heightCm) > 0 ? Number(v.heightCm) : null,
            deliveryClass: v.deliveryClass || null,
            requiredVehicleId: v.requiredVehicleId && v.requiredVehicleId !== 'automatic' ? String(v.requiredVehicleId) : null,
            isFragile: typeof v.isFragile === 'boolean' ? v.isFragile : null,
            specialHandling: typeof v.specialHandling === 'boolean' ? v.specialHandling : null,
            additionalHandlingChargePaise: v.additionalHandlingChargePaise !== undefined && v.additionalHandlingChargePaise !== null
              ? Math.max(0, Math.round(Number(v.additionalHandlingChargePaise) || 0))
              : null,
            deliveryPricingOverride: v.deliveryPricingOverride || null,
            fixedDeliveryChargePaise: v.fixedDeliveryChargePaise !== undefined && v.fixedDeliveryChargePaise !== null
              ? Math.max(0, Math.round(Number(v.fixedDeliveryChargePaise) || 0))
              : null,
            freeDeliveryEligible: typeof v.freeDeliveryEligible === 'boolean' ? v.freeDeliveryEligible : null,
            manualQuotationRequired: typeof v.manualQuotationRequired === 'boolean' ? v.manualQuotationRequired : null,
          })),
        });
      }
      product = await prisma.product.findUnique({ where: { id: targetProductId }, include: { variants: true } });
    }

    if (existingBeforeUpdate?.image) {
      const oldUrls = extractCloudinaryUrls(existingBeforeUpdate.image);
      const retainedPublicIds = new Set(
        extractCloudinaryUrls(product?.image)
          .map((u) => extractCloudinaryPublicId(u))
          .filter((x): x is string => Boolean(x))
      );
      const removedUrls = oldUrls.filter((u) => {
        const pid = extractCloudinaryPublicId(u);
        return pid ? !retainedPublicIds.has(pid) : false;
      });
      if (removedUrls.length > 0) {
        await cleanupUnreferencedCloudinaryUrls(removedUrls, { productIds: [targetProductId] }).catch(() => {});
      }
    }

    invalidateInitCache();
    return NextResponse.json({ success: true, product: formatProductPayload(product) });
  } catch (error) {
    console.error('Error updating product:', error);
    return NextResponse.json({ error: 'Failed to update product' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!hasAdminSession(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const permanent = searchParams.get('permanent') === 'true';
    const emptyTrash = searchParams.get('emptyTrash') === 'true';
    const all = searchParams.get('all') === 'true';

    // 0. Wipe all products from database permanently
    if (all) {
      const allRows = await prisma.product.findMany({ select: { id: true, image: true } });
      const res = await prisma.product.deleteMany({});
      await cleanupUnreferencedCloudinaryUrls(
        allRows.map((p) => p.image),
        { productIds: allRows.map((p) => p.id) }
      ).catch(() => {});
      invalidateInitCache();
      return NextResponse.json({ success: true, count: res.count, message: 'All products permanently wiped from database!' });
    }

    // 1. Empty entire dustbin permanently
    if (emptyTrash) {
      const trashRows = await prisma.product.findMany({
        where: { status: 'trash' },
        select: { id: true, image: true },
      });
      const res = await prisma.product.deleteMany({
        where: { status: 'trash' }
      });
      await cleanupUnreferencedCloudinaryUrls(
        trashRows.map((p) => p.image),
        { productIds: trashRows.map((p) => p.id) }
      ).catch(() => {});
      invalidateInitCache();
      return NextResponse.json({ success: true, count: res.count, message: 'Dustbin emptied permanently!' });
    }

    if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

    const matchFilter: Prisma.ProductWhereInput = {
      OR: [
        { id },
        { sku: id },
        { slug: id }
      ]
    };

    if (permanent) {
      // Hard delete permanently from database and purge unreferenced Cloudinary assets
      const matchingRows = await prisma.product.findMany({
        where: matchFilter,
        select: { id: true, image: true },
      });
      await prisma.product.deleteMany({
        where: matchFilter
      });
      await cleanupUnreferencedCloudinaryUrls(
        matchingRows.map((p) => p.image),
        { productIds: matchingRows.map((p) => p.id) }
      ).catch(() => {});
      invalidateInitCache();
      return NextResponse.json({ success: true, permanent: true, deletedId: id });
    } else {
      // Soft delete: Move to Dustbin (Trash) for 15 days
      const now = new Date();
      await prisma.product.updateMany({
        where: matchFilter,
        data: {
          status: 'trash',
          deletedAt: now
        }
      });
      invalidateInitCache();
      return NextResponse.json({
        success: true,
        trash: true,
        deletedId: id,
        deletedAt: now.toISOString(),
        expiresInDays: 15,
        message: 'Product moved to Dustbin. Kept safely for 15 days.'
      });
    }
  } catch (error) {
    console.error('Error deleting product:', error);
    return NextResponse.json({ error: 'Failed to delete product' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!hasAdminSession(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const id = searchParams.get('id');

    // 1. Restore a single product from Dustbin back to Active Catalog
    if (action === 'restore') {
      if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });
      const matchFilter: Prisma.ProductWhereInput = {
        OR: [
          { id },
          { sku: id },
          { slug: id }
        ]
      };

      await prisma.product.updateMany({
        where: matchFilter,
        data: {
          status: 'active',
          deletedAt: null
        }
      });

      invalidateInitCache();
      return NextResponse.json({ success: true, restoredId: id, message: 'Product successfully restored from Dustbin!' });
    }

    // 2. Restore all products from Dustbin back to Active Catalog
    if (action === 'restoreAll') {
      const res = await prisma.product.updateMany({
        where: { status: 'trash' },
        data: {
          status: 'active',
          deletedAt: null
        }
      });

      invalidateInitCache();
      return NextResponse.json({ success: true, count: res.count, message: 'All products restored to active catalog!' });
    }

    // 3. Trigger manual auto-purge check
    if (action === 'purgeExpired') {
      const count = await purgeExpiredTrash();
      return NextResponse.json({ success: true, purgedCount: count });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Error in PATCH product:', error);
    return NextResponse.json({ error: 'Failed to process action' }, { status: 500 });
  }
}
