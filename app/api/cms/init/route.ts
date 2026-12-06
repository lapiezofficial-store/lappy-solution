import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { CATEGORIES } from '@/data/categories';
import { PRODUCTS } from '@/data/products';
import { INITIAL_COUPONS } from '@/data/coupons';
import { INITIAL_BANNERS, decodeBannerConfig } from '@/data/banners';
import { getDeliverySettings } from '@/lib/deliveryService';
import { LAPIEZ_STORES } from '@/data/storeData';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Server-side in-memory cache for ultra-low latency & database relief
interface CachedInitData {
  payload: any;
  cachedAt: number;
  etag: string;
}

let inMemoryCache: CachedInitData | null = null;
let lastKnownGoodProducts: any[] | null = null;
let inFlightInitPromise: Promise<NextResponse> | null = null;
const CACHE_TTL_MS = 15 * 1000; // 15s warm cache; invalidated immediately on Admin mutations

export function invalidateInitCache() {
  inMemoryCache = null;
}

// Format product payload with rich data
function formatProduct(p: any, rich?: any) {
  const images = (p.image && typeof p.image === 'string' && p.image.includes('|||'))
    ? p.image.split('|||').map((s: string) => s.trim()).filter(Boolean)
    : (rich?.images && rich.images.length > 0)
    ? rich.images
    : (p.image ? [p.image] : (rich?.image ? [rich.image] : []));

  const isOutOfStock = p.inStock === false || (p.stockQuantity !== undefined && p.stockQuantity !== null && Number(p.stockQuantity) <= 0);
  const resolvedSubcat = p.subcategory || rich?.subcategory || p.subCategory || rich?.subCategory || '';

  return {
    id: p.id,
    numericId: p.numericId ?? rich?.numericId,
    name: p.name,
    slug: p.slug,
    category: p.category,
    subcategory: resolvedSubcat,
    subCategory: resolvedSubcat,
    brand: p.brand,
    price: Number(p.price),
    mrp: Number(p.mrp) || Number(p.price),
    discount: Number(p.discount) || (p.mrp && p.price ? Math.max(0, Math.round(((p.mrp - p.price) / p.mrp) * 100)) : 0),
    specs: p.specs,
    description: p.description || p.specs,
    image: images[0] || p.image || rich?.image || '',
    images,
    inStock: !isOutOfStock,
    stockQuantity: isOutOfStock ? 0 : (p.stockQuantity !== undefined && p.stockQuantity !== null && !isNaN(Number(p.stockQuantity)) ? Number(p.stockQuantity) : 10),
    sku: p.sku,
    rating: Number(p.rating) || 4.5,
    reviewsCount: p.reviewsCount || rich?.reviewsCount || 12,
    featured: Boolean(p.featured),
    status: p.status || 'active',
    gstRate: p.gstRate !== undefined ? Number(p.gstRate) : 18,
    hsnCode: p.hsnCode || '8471',
    serialNumber: p.serialNumber || rich?.serialNumber || null,
    weightKg: p.weightKg ?? null,
    lengthCm: p.lengthCm ?? null,
    widthCm: p.widthCm ?? null,
    heightCm: p.heightCm ?? null,
    deliveryClass: p.deliveryClass || 'automatic',
    requiredVehicleId: p.requiredVehicleId || null,
    isFragile: Boolean(p.isFragile),
    specialHandling: Boolean(p.specialHandling),
    additionalHandlingChargePaise: Number(p.additionalHandlingChargePaise || 0),
    deliveryPricingOverride: p.deliveryPricingOverride || 'automatic',
    fixedDeliveryChargePaise: Number(p.fixedDeliveryChargePaise || 0),
    freeDeliveryEligible: Boolean(p.freeDeliveryEligible),
    manualQuotationRequired: Boolean(p.manualQuotationRequired),
    variants: Array.isArray(p.variants) ? p.variants : [],
    stores: Array.isArray(p.stores) 
      ? p.stores 
      : (typeof p.stores === 'string' && p.stores.trim() 
          ? p.stores.split(',').map((s: string) => s.trim()).filter(Boolean) 
          : (Array.isArray(rich?.stores) ? rich.stores : ['LAPIEZ_GARHWA', 'LAPIEZ_RANCHI', 'LAPIEZ_DELHI'])),
    createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : (rich?.createdAt ? new Date(rich.createdAt).toISOString() : null),
    updatedAt: p.updatedAt ? new Date(p.updatedAt).toISOString() : (rich?.updatedAt ? new Date(rich.updatedAt).toISOString() : null),
  };
}

export async function GET(request: Request) {
  const now = Date.now();
  const ifNoneMatch = request.headers.get('if-none-match');

  // 1. Check if client explicitly requests fresh data or is from admin / tab sync
  const url = new URL(request.url);
  const isFreshRequested = url.searchParams.get('fresh') === 'true' || 
    request.headers.get('cache-control')?.includes('no-cache') ||
    Boolean(request.headers.get('x-admin-token')) ||
    Boolean(request.headers.get('cookie')?.includes('ls_admin_session'));

  // Serve from in-memory cache if warm and fresh data is not requested
  if (!isFreshRequested && inMemoryCache && (now - inMemoryCache.cachedAt) < CACHE_TTL_MS) {
    if (ifNoneMatch && ifNoneMatch === inMemoryCache.etag) {
      return new NextResponse(null, { status: 304 });
    }
    return NextResponse.json(inMemoryCache.payload, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'ETag': inMemoryCache.etag,
        'X-Cache': 'HIT-MEMORY',
      },
    });
  }

  try {
    // 2. Single-pass parallel batch fetch across all public CMS collections
    let [
      siteSettings,
      paymentSettings,
      themeSettings,
      banners,
      homepageSections,
      dbCategories,
      dbProducts,
      customPages,
      blogPosts,
      dbCoupons,
      deliveryRatesRecord,
      storesRecord,
    ] = await Promise.all([
      prisma.siteSettings.findUnique({ where: { id: 'default' } }).catch(() => null),
      prisma.paymentSettings.findUnique({ where: { id: 'default' } }).catch(() => null),
      prisma.themeSettings.findUnique({ where: { id: 'default' } }).catch(() => null),
      prisma.banner.findMany({ where: { status: 'active' }, orderBy: { position: 'asc' } }).catch(() => []),
      prisma.homepageSection.findMany({ orderBy: { position: 'asc' } }).catch(() => []),
      prisma.category.findMany({ orderBy: { position: 'asc' } }).catch(() => []),
      prisma.product.findMany({ where: { status: 'active' }, include: { variants: true }, orderBy: { createdAt: 'desc' }, take: 1000 }).catch((err) => {
        console.error('[Init] Error fetching products from DB:', err);
        return { __error: (err as any)?.message || String(err) } as any;
      }),
      prisma.customPage.findMany({ where: { status: 'published' }, orderBy: { updatedAt: 'desc' } }).catch(() => []),
      prisma.blogPost.findMany({ where: { status: 'published' }, orderBy: { createdAt: 'desc' } }).catch(() => []),
      prisma.coupon.findMany({ where: { isActive: true }, orderBy: { createdAt: 'desc' } }).catch(() => []),
      prisma.customPage.findUnique({ where: { slug: '_system_delivery_rates' } }).catch(() => null),
      prisma.customPage.findUnique({ where: { slug: '_system_stores_config' } }).catch(() => null),
    ]);

    // Format sanitized Site Settings (Explicit allowlist - strictly no passwords)
    const { BRAND_ASSETS, normalizeBrandLogo } = await import('@/data/storeData');
    const cleanSiteSettings = siteSettings ? {
      id: siteSettings.id,
      siteName: siteSettings.siteName || 'Lapiez',
      tagline: siteSettings.tagline || '',
      logo: normalizeBrandLogo(siteSettings.logo, BRAND_ASSETS.LOGO_URL),
      favicon: normalizeBrandLogo(siteSettings.favicon, BRAND_ASSETS.FAVICON_URL),
      phone: siteSettings.phone || '',
      whatsapp: siteSettings.whatsapp || '',
      email: siteSettings.email || '',
      address: siteSettings.address || '',
      timings: siteSettings.timings || '',
      announcementText: siteSettings.announcementText || '',
      maintenanceMode: Boolean(siteSettings.maintenanceMode),
      facebookUrl: siteSettings.facebookUrl || '',
      instagramUrl: siteSettings.instagramUrl || '',
      youtubeUrl: siteSettings.youtubeUrl || '',
      twitterUrl: siteSettings.twitterUrl || '',
      googleMapsUrl: siteSettings.twitterUrl || 'https://www.google.com/maps/place/LAPPY+SOLUTION/@24.1624844,83.7994142,14.58z/data=!4m19!1m12!4m11!1m3!2m2!1d85.0827707!2d25.6822957!1m6!1m2!1s0x398c0f004ce430c7:0xe58fa9332947c20e!2sLAPPY+SOLUTION,+Chiniya+Rd,+Bishunpur,+Garhwa,+Jharkhand+822114!2m2!1d83.8030729!2d24.1581205!3m5!1s0x398c0f004ce430c7:0xe58fa9332947c20e!8m2!3d24.1581205!4d83.8030729!16s%2Fg%2F11vj3g_7j2?entry=ttu&g_ep=EgoyMDI2MTAxMy4wIKXMDSoASAFQAw%3D%3D',
      updatedAt: siteSettings.updatedAt,
    } : null;

    // Format sanitized Payment Settings
    const cleanPaymentSettings = paymentSettings ? {
      id: paymentSettings.id,
      upiId: paymentSettings.upiId && paymentSettings.upiId !== 'lappy.solution@ybl' ? paymentSettings.upiId : 'lappy.solution@ibl',
      upiName: paymentSettings.upiName && paymentSettings.upiName !== 'LAPIEZ GARHWA' ? paymentSettings.upiName : 'LAPPY SOLUTIONS',
      codEnabled: Boolean(paymentSettings.codEnabled),
      gstRate: paymentSettings.gstRate ?? 18,
      gstin: paymentSettings.gstin || '',
      bankAccountsJson: paymentSettings.bankAccountsJson || '[]',
      updatedAt: paymentSettings.updatedAt,
    } : null;

    // Format Category Tree
    let categoriesTree = CATEGORIES;
    if (dbCategories && dbCategories.length > 0) {
      const mainCategories = dbCategories.filter((c) => !c.parentId);
      const subCategories = dbCategories.filter((c) => Boolean(c.parentId));
      categoriesTree = mainCategories.map((main) => ({
        ...main,
        subcategories: subCategories
          .filter((sub) => sub.parentId === main.id)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
      })) as any;
    }

    // Format Products with Rich Metadata and resilient failure handling
    const richSkuMap = new Map(PRODUCTS.map((p) => [p.sku, p]));
    const richIdMap = new Map(PRODUCTS.map((p) => [p.id, p]));

    let formattedProducts: any[] = [];
    let productsQueryFailed = false;
    let productsErrorMessage: string | null = null;

    if (dbProducts && (dbProducts as any).__error) {
      // Transient pooler hiccup retry once before falling back
      const retryProds = await prisma.product
        .findMany({ where: { status: 'active' }, include: { variants: true }, orderBy: { createdAt: 'desc' }, take: 1000 })
        .catch(() => null);
      if (Array.isArray(retryProds) && retryProds.length > 0) {
        dbProducts = retryProds;
      } else {
        productsQueryFailed = true;
        productsErrorMessage = (dbProducts as any).__error;
        dbProducts = null;
      }
    }

    if (dbProducts === null) {
      // Query failed due to database connectivity/pool issue
      productsQueryFailed = true;
      if (lastKnownGoodProducts && lastKnownGoodProducts.length > 0) {
        formattedProducts = lastKnownGoodProducts;
      } else {
        formattedProducts = [];
      }
    } else if (Array.isArray(dbProducts)) {
      if (dbProducts.length > 0) {
        formattedProducts = dbProducts.map((p) => formatProduct(p, richSkuMap.get(p.sku) || richIdMap.get(p.id)));
        lastKnownGoodProducts = formattedProducts;
      } else {
        // If DB returns 0 rows during active session, retain last known good products
        formattedProducts = lastKnownGoodProducts || [];
      }
    }

    // Format Coupons
    const coupons = (dbCoupons && dbCoupons.length > 0)
      ? dbCoupons.map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title,
          discountType: c.discountType,
          discountValue: c.discountValue,
          minOrder: c.minOrder,
          maxDiscount: c.maxDiscount ?? undefined,
          audience: c.audience,
          description: c.description || '',
          isActive: c.isActive,
          validUntil: c.validUntil || undefined,
          timesUsed: c.timesUsed,
        }))
      : INITIAL_COUPONS;

    const effectiveBanners = (banners && banners.length > 0)
      ? banners.map((b) => {
          const cfg = decodeBannerConfig(b.bgGradient);
          return {
            ...b,
            targetDevice: cfg.targetDevice,
            bannerType: cfg.bannerType,
          };
        })
      : INITIAL_BANNERS;

    let resolvedDeliverySettings = null;
    if (deliveryRatesRecord?.content) {
      try {
        const parsed = JSON.parse(deliveryRatesRecord.content);
        if (parsed && Array.isArray(parsed.slabs) && parsed.slabs.length > 0) {
          resolvedDeliverySettings = parsed;
        }
      } catch (e) { }
    }
    if (!resolvedDeliverySettings) {
      resolvedDeliverySettings = getDeliverySettings();
    }

    let resolvedStores = LAPIEZ_STORES;
    if (storesRecord?.content) {
      try {
        const parsedStores = JSON.parse(storesRecord.content);
        if (Array.isArray(parsedStores) && parsedStores.length > 0) {
          resolvedStores = parsedStores;
        }
      } catch (e) { }
    }

    const payload = {
      siteSettings: cleanSiteSettings,
      paymentSettings: cleanPaymentSettings,
      themeSettings: themeSettings || null,
      deliverySettings: resolvedDeliverySettings,
      stores: resolvedStores,
      banners: effectiveBanners,
      homepageSections: homepageSections || [],
      categories: categoriesTree,
      products: formattedProducts,
      productsQueryFailed,
      productsErrorMessage,
      customPages: customPages || [],
      blogPosts: blogPosts || [],
      coupons,
      timestamp: now,
    };

    const etag = `W/"init-${now.toString(36)}-${formattedProducts.length}"`;

    // Cache in memory for subsequent requests
    inMemoryCache = {
      payload,
      cachedAt: now,
      etag,
    };

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': isFreshRequested
          ? 'no-store, no-cache, must-revalidate, proxy-revalidate'
          : 'public, max-age=5, stale-while-revalidate=30',
        'ETag': etag,
        'X-Cache': 'MISS-DATABASE',
      },
    });
  } catch (error) {
    console.error('Error in unified /api/cms/init endpoint:', error);
    // Complete resilient fallback to prevent any customer-facing 500 error
    return NextResponse.json(
      {
        siteSettings: null,
        paymentSettings: null,
        themeSettings: null,
        deliverySettings: getDeliverySettings(),
        stores: LAPIEZ_STORES,
        banners: INITIAL_BANNERS,
        homepageSections: [],
        categories: CATEGORIES,
        products: lastKnownGoodProducts || [],
        productsQueryFailed: true,
        customPages: [],
        blogPosts: [],
        coupons: INITIAL_COUPONS,
        timestamp: now,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  }
}
