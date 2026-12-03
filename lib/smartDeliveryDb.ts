import { prisma } from './prisma';
import { calculateHaversineKm } from './deliveryCalculator';
import {
  calculateSmartDeliveryQuote,
  CartShippingItemInput,
  DEFAULT_DELIVERY_VEHICLES,
  DEFAULT_SMART_CONFIG,
  DeliveryVehicleInput,
  MissingShippingPolicy,
  rupeesToPaise,
  SmartDeliveryConfigInput,
  SmartDeliveryResult,
} from './smartDeliveryEngine';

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
  { keywords: ['ranchi'], lat: 23.3441, lng: 85.3096, label: 'Ranchi' },
  { keywords: ['822114'], lat: 24.1645, lng: 83.8095, label: 'Garhwa (822114)' },
  { keywords: ['822124'], lat: 24.1982, lng: 83.8548, label: 'Rehla (822124)' },
  { keywords: ['822121'], lat: 24.2815, lng: 83.5042, label: 'Nagar Untari (822121)' },
  { keywords: ['822101', '822102'], lat: 24.0419, lng: 84.0702, label: 'Medininagar' },
];

const SMART_CACHE_TTL_MS = 60 * 1000;
let cachedSmartConfig: { value: SmartDeliveryConfigInput; cachedAt: number } | null = null;
let cachedSmartVehicles: { value: DeliveryVehicleInput[]; cachedAt: number } | null = null;

export function invalidateSmartDeliveryCache() {
  cachedSmartConfig = null;
  cachedSmartVehicles = null;
}

function mapDbConfig(existing: any): SmartDeliveryConfigInput {
  return {
    enabled: existing.enabled,
    storeLat: existing.storeLat,
    storeLng: existing.storeLng,
    storeAddress: existing.storeAddress,
    volumetricDivisor: existing.volumetricDivisor,
    missingShippingPolicy: (existing.missingShippingPolicy === 'admin_fallback'
      ? 'admin_fallback'
      : 'block') as MissingShippingPolicy,
    fallbackWeightKg: existing.fallbackWeightKg ?? (existing.missingShippingPolicy === 'admin_fallback' ? DEFAULT_SMART_CONFIG.fallbackWeightKg : null),
    fallbackLengthCm: existing.fallbackLengthCm ?? (existing.missingShippingPolicy === 'admin_fallback' ? DEFAULT_SMART_CONFIG.fallbackLengthCm : null),
    fallbackWidthCm: existing.fallbackWidthCm ?? (existing.missingShippingPolicy === 'admin_fallback' ? DEFAULT_SMART_CONFIG.fallbackWidthCm : null),
    fallbackHeightCm: existing.fallbackHeightCm ?? (existing.missingShippingPolicy === 'admin_fallback' ? DEFAULT_SMART_CONFIG.fallbackHeightCm : null),
    packagingChargePaise: existing.packagingChargePaise,
    fragileHandlingChargePaise: existing.fragileHandlingChargePaise,
    specialHandlingChargePaise: existing.specialHandlingChargePaise,
    explicitSizeSurchargePaise: existing.explicitSizeSurchargePaise,
    enableFreeDelivery: existing.enableFreeDelivery,
    freeDeliveryAbovePaise: existing.freeDeliveryAbovePaise,
    freeDeliveryRequiresEligibleProduct: existing.freeDeliveryRequiresEligibleProduct,
    allowMultiTrip: existing.allowMultiTrip,
    quoteTtlMinutes: existing.quoteTtlMinutes,
  };
}

export async function getOrInitDeliveryConfig(): Promise<SmartDeliveryConfigInput> {
  if (cachedSmartConfig && Date.now() - cachedSmartConfig.cachedAt < SMART_CACHE_TTL_MS) {
    return cachedSmartConfig.value;
  }

  try {
    const existing = await prisma.deliveryConfig.findUnique({ where: { id: 'default' } });
    if (existing) {
      const mapped = mapDbConfig(existing);
      cachedSmartConfig = { value: mapped, cachedAt: Date.now() };
      return mapped;
    }

    const created = await prisma.deliveryConfig.create({
      data: {
        id: 'default',
        enabled: DEFAULT_SMART_CONFIG.enabled,
        storeLat: DEFAULT_SMART_CONFIG.storeLat,
        storeLng: DEFAULT_SMART_CONFIG.storeLng,
        storeAddress: DEFAULT_SMART_CONFIG.storeAddress,
        volumetricDivisor: DEFAULT_SMART_CONFIG.volumetricDivisor,
        missingShippingPolicy: DEFAULT_SMART_CONFIG.missingShippingPolicy,
        fallbackWeightKg: DEFAULT_SMART_CONFIG.fallbackWeightKg ?? null,
        fallbackLengthCm: DEFAULT_SMART_CONFIG.fallbackLengthCm ?? null,
        fallbackWidthCm: DEFAULT_SMART_CONFIG.fallbackWidthCm ?? null,
        fallbackHeightCm: DEFAULT_SMART_CONFIG.fallbackHeightCm ?? null,
        packagingChargePaise: DEFAULT_SMART_CONFIG.packagingChargePaise,
        fragileHandlingChargePaise: DEFAULT_SMART_CONFIG.fragileHandlingChargePaise,
        specialHandlingChargePaise: DEFAULT_SMART_CONFIG.specialHandlingChargePaise,
        explicitSizeSurchargePaise: DEFAULT_SMART_CONFIG.explicitSizeSurchargePaise,
        enableFreeDelivery: DEFAULT_SMART_CONFIG.enableFreeDelivery,
        freeDeliveryAbovePaise: DEFAULT_SMART_CONFIG.freeDeliveryAbovePaise,
        freeDeliveryRequiresEligibleProduct: DEFAULT_SMART_CONFIG.freeDeliveryRequiresEligibleProduct,
        allowMultiTrip: DEFAULT_SMART_CONFIG.allowMultiTrip,
        quoteTtlMinutes: DEFAULT_SMART_CONFIG.quoteTtlMinutes,
      },
    });

    const mapped = mapDbConfig(created);
    cachedSmartConfig = { value: mapped, cachedAt: Date.now() };
    return mapped;
  } catch (err) {
    console.warn('Delivery config DB fallback triggered:', err instanceof Error ? err.message : err);
    return cachedSmartConfig?.value || DEFAULT_SMART_CONFIG;
  }
}

export async function getOrSeedDeliveryVehicles(): Promise<DeliveryVehicleInput[]> {
  if (cachedSmartVehicles && Date.now() - cachedSmartVehicles.cachedAt < SMART_CACHE_TTL_MS) {
    return cachedSmartVehicles.value;
  }

  try {
    let vehicles = await prisma.deliveryVehicle.findMany({
      orderBy: [{ sortOrder: 'asc' }, { baseChargePaise: 'asc' }],
    });

    if (vehicles.length === 0) {
      for (const seed of DEFAULT_DELIVERY_VEHICLES) {
        await prisma.deliveryVehicle.upsert({
          where: { code: seed.code },
          update: {},
          create: seed,
        });
      }
      vehicles = await prisma.deliveryVehicle.findMany({
        orderBy: [{ sortOrder: 'asc' }, { baseChargePaise: 'asc' }],
      });
    }

    cachedSmartVehicles = { value: vehicles, cachedAt: Date.now() };
    return vehicles;
  } catch (err) {
    console.warn('Delivery vehicles DB fallback triggered:', err instanceof Error ? err.message : err);
    return (
      cachedSmartVehicles?.value ||
      DEFAULT_DELIVERY_VEHICLES.map((v, idx) => ({ ...v, id: `fallback-veh-${idx}-${v.code}` }))
    );
  }
}

export async function geocodeCustomerAddress(
  addressText: string,
  pincode?: string,
  city?: string
): Promise<{ lat: number; lng: number; matchedLabel: string } | null> {
  const combined = `${addressText} ${city || ''} ${pincode || ''}`.toLowerCase().trim();

  for (const loc of KNOWN_LOCALITIES) {
    if (loc.keywords.some((kw) => combined.includes(kw))) {
      return { lat: loc.lat, lng: loc.lng, matchedLabel: loc.label };
    }
  }

  const queryParts = [addressText, city || 'Garhwa', 'Jharkhand', pincode || '', 'India']
    .map((s) => (s || '').trim())
    .filter(Boolean);
  if (queryParts.length > 0) {
    try {
      const q = encodeURIComponent(queryParts.join(', '));
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`, {
        headers: { 'User-Agent': 'LapiezDeliveryEngine/2.0 (https://www.lapiez.com)' },
        signal: AbortSignal.timeout(4500),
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

export async function getRoadDistanceKm(
  storeLat: number,
  storeLng: number,
  custLat: number,
  custLng: number
): Promise<{ distanceKm: number; durationMin: number; source: 'ors' | 'osrm' | 'haversine' }> {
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

  const airKm = calculateHaversineKm(storeLat, storeLng, custLat, custLng);
  const roadKm = Math.round(airKm * 1.25 * 100) / 100;
  return {
    distanceKm: roadKm,
    durationMin: Math.max(8, Math.round(roadKm * 3.5)),
    source: 'haversine',
  };
}

export interface RequestedQuoteLine {
  productId: string;
  variantId?: string | null;
  quantity: number;
}

const lastKnownProductsCache = new Map<string, any>();

/**
 * Fetches authoritative product and variant shipping metadata strictly from DB
 * (never trusts client-submitted prices, dimensions, weights, or fees)
 * and evaluates the cart using the integer-paise SmartDeliveryEngine.
 */
export async function computeAuthoritativeCartDelivery(params: {
  items: RequestedQuoteLine[];
  roadDistanceKm: number;
  couponDiscountPaise?: number;
}): Promise<SmartDeliveryResult> {
  const [config, vehicles] = await Promise.all([
    getOrInitDeliveryConfig(),
    getOrSeedDeliveryVehicles(),
  ]);

  const requestedIds = Array.from(new Set(params.items.map((i) => String(i.productId))));
  let dbProducts: any[] = [];
  try {
    dbProducts = await prisma.product.findMany({
      where: {
        OR: [
          { id: { in: requestedIds } },
          { sku: { in: requestedIds } },
          { slug: { in: requestedIds } },
        ],
      },
      include: { variants: true },
    });
    for (const p of dbProducts) {
      if (p?.id) lastKnownProductsCache.set(p.id, p);
      if (p?.sku) lastKnownProductsCache.set(p.sku, p);
      if (p?.slug) lastKnownProductsCache.set(p.slug, p);
    }
  } catch (err) {
    console.warn('Product shipping lookup DB fallback triggered:', err instanceof Error ? err.message : err);
    const cachedList = requestedIds
      .map((id) => lastKnownProductsCache.get(id))
      .filter(Boolean);
    if (cachedList.length === requestedIds.length) {
      dbProducts = Array.from(new Set(cachedList));
    } else {
      throw err;
    }
  }

  const cartShippingItems: CartShippingItemInput[] = [];
  const missingProductLabels: string[] = [];

  for (const line of params.items) {
    const qty = Math.max(1, Math.floor(Number(line.quantity) || 1));
    const dbProduct = dbProducts.find(
      (p) => p.id === line.productId || p.sku === line.productId || p.slug === line.productId
    );
    if (!dbProduct) {
      missingProductLabels.push(`Unknown product (${line.productId})`);
      continue;
    }

    const dbVariant = line.variantId
      ? dbProduct.variants.find((v: any) => v.id === line.variantId || v.sku === line.variantId)
      : undefined;

    const unitPriceRupees = dbVariant?.price ?? dbProduct.price;

    cartShippingItems.push({
      productId: dbProduct.id,
      variantId: dbVariant?.id || null,
      name: dbProduct.name,
      variantName: dbVariant?.name || null,
      quantity: qty,
      unitPricePaise: rupeesToPaise(unitPriceRupees),
      weightKg: dbVariant?.weightKg ?? dbProduct.weightKg,
      lengthCm: dbVariant?.lengthCm ?? dbProduct.lengthCm,
      widthCm: dbVariant?.widthCm ?? dbProduct.widthCm,
      heightCm: dbVariant?.heightCm ?? dbProduct.heightCm,
      deliveryClass: dbVariant?.deliveryClass ?? dbProduct.deliveryClass,
      requiredVehicleId: dbVariant?.requiredVehicleId ?? dbProduct.requiredVehicleId,
      isFragile: dbVariant?.isFragile ?? dbProduct.isFragile,
      specialHandling: dbVariant?.specialHandling ?? dbProduct.specialHandling,
      additionalHandlingChargePaise:
        dbVariant?.additionalHandlingChargePaise ?? dbProduct.additionalHandlingChargePaise,
      deliveryPricingOverride:
        dbVariant?.deliveryPricingOverride ?? dbProduct.deliveryPricingOverride,
      fixedDeliveryChargePaise:
        dbVariant?.fixedDeliveryChargePaise ?? dbProduct.fixedDeliveryChargePaise,
      freeDeliveryEligible:
        dbVariant?.freeDeliveryEligible ?? dbProduct.freeDeliveryEligible,
      manualQuotationRequired:
        dbVariant?.manualQuotationRequired ?? dbProduct.manualQuotationRequired,
    });
  }

  if (missingProductLabels.length > 0) {
    return {
      success: false,
      errorCode: 'MISSING_SHIPPING_DATA',
      errorMessage: `Unrecognized products in cart: ${missingProductLabels.join(', ')}`,
      missingProducts: missingProductLabels,
      requiresManualQuotation: false,
      isFreeDelivery: false,
      roadDistanceKm: params.roadDistanceKm,
      selectedVehicle: null,
      evaluatedVehicles: [],
      metrics: {
        totalActualWeightKg: 0,
        totalVolumetricWeightKg: 0,
        totalCargoVolumeCm3: 0,
        chargeableWeightKg: 0,
        volumetricDivisor: config.volumetricDivisor,
      },
      chargesPaise: {
        subtotalPaise: 0,
        distanceChargePaise: 0,
        weightChargePaise: 0,
        handlingChargePaise: 0,
        packagingChargePaise: 0,
        sizeSurchargePaise: 0,
        overrideAdjustmentPaise: 0,
        discountPaise: 0,
        finalDeliveryChargePaise: 0,
        totalPayablePaise: 0,
      },
      breakdownLines: [],
      resolvedItems: [],
    };
  }

  return calculateSmartDeliveryQuote({
    items: cartShippingItems,
    roadDistanceKm: params.roadDistanceKm,
    vehicles,
    config,
  });
}
