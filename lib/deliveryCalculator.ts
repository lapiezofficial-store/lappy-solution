export type DeliveryPricingModel = 'base_per_km' | 'slabs';

export interface DeliverySlab {
  id: string;
  name: string;
  minKm: number;
  maxKm: number;
  price: number;
  estimatedTime: string;
  description?: string;
  popularAreas?: string[];
}

export interface BasePerKmConfig {
  baseKm: number;
  baseCharge: number;
  perKmRate: number;
  maxRadiusKm: number;
  highOrderMinAmount: number;
  highOrderDiscount: number;
}

export interface DeliverySettings {
  enabled: boolean;
  pricingModel?: DeliveryPricingModel;
  basePerKmConfig?: BasePerKmConfig;
  enableFreeDelivery?: boolean;
  freeDeliveryAbove: number; // 0 to disable
  storeCoordinates: {
    lat: number;
    lng: number;
    address: string;
  };
  slabs: DeliverySlab[];
}

export interface DeliveryFeeCalculationResult {
  available: boolean;
  fee: number;
  isFree: boolean;
  pricingModel: DeliveryPricingModel;
  distanceKm: number;
  breakdown: string;
  message?: string;
  slab: DeliverySlab;
}

export interface CustomerLocationRecord {
  id: string;
  area: string;
  city: string;
  pincode: string;
  landmark?: string;
  distanceKm: number;
  distanceSlab: string;
  deliveryFee: number;
  ip?: string;
  userAgent?: string;
  timestamp: string;
}

export const DEFAULT_BASE_PER_KM_CONFIG: BasePerKmConfig = {
  baseKm: 2,
  baseCharge: 20,
  perKmRate: 8,
  maxRadiusKm: 12,
  highOrderMinAmount: 500,
  highOrderDiscount: 15,
};

export const DEFAULT_DELIVERY_SETTINGS: DeliverySettings = {
  enabled: true,
  pricingModel: 'base_per_km',
  basePerKmConfig: { ...DEFAULT_BASE_PER_KM_CONFIG },
  enableFreeDelivery: false,
  freeDeliveryAbove: 0,
  storeCoordinates: {
    lat: 24.1611,
    lng: 83.8055,
    address: 'Chiniya Road, Garhwa, Jharkhand - 822114',
  },
  slabs: [
    {
      id: 'slab-1',
      name: 'Garhwa Town Core',
      minKm: 0,
      maxKm: 2,
      price: 15,
      estimatedTime: '30 - 45 mins',
      description: 'Chiniya Rd, Main Market, Tandwa, Sahijana, Bus Stand',
      popularAreas: ['Main Market', 'Chiniya Road', 'Tandwa', 'Sahijana', 'Dipauwa', 'Bus Stand', 'Kachahri Road'],
    },
    {
      id: 'slab-2',
      name: 'Garhwa Mid Radius',
      minKm: 2,
      maxKm: 5,
      price: 30,
      estimatedTime: '45 - 90 mins',
      description: 'Garhwa Station, Ranka More, Pipra, Kalyanpur',
      popularAreas: ['Garhwa Road', 'Ranka More', 'Pipra', 'Kalyanpur', 'Bishunpur'],
    },
    {
      id: 'slab-3',
      name: 'Outer Town & Villages',
      minKm: 5,
      maxKm: 8,
      price: 50,
      estimatedTime: '2 - 3 hours',
      description: 'Meral, Koradih, Pachkediya, Surrounding Blocks',
      popularAreas: ['Meral', 'Koradih', 'Pachkediya', 'Chiniya Rural'],
    },
    {
      id: 'slab-4',
      name: 'Extended Block Zone',
      minKm: 8,
      maxKm: 12,
      price: 80,
      estimatedTime: 'Same-Day Evening',
      description: 'Extended Local Delivery Zone (Up to 12 km)',
      popularAreas: ['Majhiaon', 'Rehla', 'Ranka'],
    },
  ],
};

/** Haversine straight-line distance in km between two WGS84 points. */
export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Pure delivery fee engine supporting both:
 *  - Model A: Base Fare + Per Km Rate (+ optional high-order discount & max radius limit)
 *  - Model B: Distance Slabs (range-based tiers + max radius limit)
 */
export function computeDeliveryFeeFromSettings(
  distanceKmRaw: number,
  subtotalRaw: number = 0,
  rawSettings?: Partial<DeliverySettings> | null
): DeliveryFeeCalculationResult {
  const settings: DeliverySettings = {
    ...DEFAULT_DELIVERY_SETTINGS,
    ...(rawSettings || {}),
    basePerKmConfig: {
      ...DEFAULT_BASE_PER_KM_CONFIG,
      ...(rawSettings?.basePerKmConfig || {}),
    },
    slabs:
      Array.isArray(rawSettings?.slabs) && rawSettings.slabs.length > 0
        ? rawSettings.slabs
        : DEFAULT_DELIVERY_SETTINGS.slabs,
  };

  const distanceKm = Math.max(0, Math.round((Number(distanceKmRaw) || 0) * 100) / 100);
  const subtotal = Math.max(0, Number(subtotalRaw) || 0);
  const pricingModel: DeliveryPricingModel =
    settings.pricingModel === 'slabs' ? 'slabs' : 'base_per_km';
  const cfg = settings.basePerKmConfig || DEFAULT_BASE_PER_KM_CONFIG;

  const sortedSlabs = [...settings.slabs].sort(
    (a, b) => (Number(a.minKm) || 0) - (Number(b.minKm) || 0)
  );
  const fallbackSlab = sortedSlabs[sortedSlabs.length - 1] || DEFAULT_DELIVERY_SETTINGS.slabs[0];
  const matchedSlab =
    sortedSlabs.find((s) => distanceKm >= (Number(s.minKm) || 0) && distanceKm < (Number(s.maxKm) || 0)) ||
    (distanceKm <= (Number(fallbackSlab?.maxKm) || 0) ? fallbackSlab : null) ||
    fallbackSlab;

  const slabMaxKm = sortedSlabs.reduce((max, s) => Math.max(max, Number(s.maxKm) || 0), 0);
  const maxRadiusKm =
    cfg.maxRadiusKm > 0
      ? Number(cfg.maxRadiusKm)
      : pricingModel === 'slabs' && slabMaxKm > 0
      ? slabMaxKm
      : 12;

  // 1. Out-of-zone check
  if (maxRadiusKm > 0 && distanceKm > maxRadiusKm) {
    return {
      available: false,
      fee: 0,
      isFree: false,
      pricingModel,
      distanceKm,
      breakdown: `Distance ${distanceKm} km exceeds max delivery zone (${maxRadiusKm} km)`,
      message: `Is area mein home delivery available nahi hai (Distance: ${distanceKm} km, Max Limit: ${maxRadiusKm} km). Aap Showroom Pickup select kar sakte hain.`,
      slab: {
        id: 'out-of-zone',
        name: `Out of Delivery Zone (>${maxRadiusKm} km)`,
        minKm: maxRadiusKm,
        maxKm: 999,
        price: 0,
        estimatedTime: 'Showroom Pickup Only',
      },
    };
  }

  // 2. Global High-Value Free Delivery Override (if enabled by Admin)
  if (settings.enableFreeDelivery && settings.freeDeliveryAbove > 0 && subtotal >= settings.freeDeliveryAbove) {
    return {
      available: true,
      fee: 0,
      isFree: true,
      pricingModel,
      distanceKm,
      breakdown: `Free delivery on order above ₹${settings.freeDeliveryAbove.toLocaleString('en-IN')}`,
      slab: matchedSlab,
    };
  }

  // 3. Model A: Base Fare + Per Km Rate
  if (pricingModel === 'base_per_km') {
    const baseKm = Math.max(0, Number(cfg.baseKm) || 0);
    const baseCharge = Math.max(0, Number(cfg.baseCharge) || 0);
    const perKmRate = Math.max(0, Number(cfg.perKmRate) || 0);

    let fee = baseCharge;
    const parts: string[] = [`Base (0–${baseKm} km): ₹${baseCharge}`];

    if (distanceKm > baseKm) {
      const extraKm = Math.max(0, distanceKm - baseKm);
      const extraFee = Math.ceil(extraKm * perKmRate);
      fee = baseCharge + extraFee;
      parts.push(`Extra (${extraKm.toFixed(1)} km × ₹${perKmRate}): ₹${extraFee}`);
    }

    if (cfg.highOrderMinAmount > 0 && subtotal >= cfg.highOrderMinAmount && cfg.highOrderDiscount > 0) {
      const discountApplied = Math.min(fee, cfg.highOrderDiscount);
      fee = Math.max(0, fee - cfg.highOrderDiscount);
      if (discountApplied > 0) {
        parts.push(`Order ≥ ₹${cfg.highOrderMinAmount} Discount: -₹${discountApplied}`);
      }
    }

    return {
      available: true,
      fee,
      isFree: fee === 0,
      pricingModel,
      distanceKm,
      breakdown: parts.join(' • '),
      slab: {
        id: 'base-per-km',
        name: `${distanceKm.toFixed(1)} km Road Distance`,
        minKm: 0,
        maxKm: maxRadiusKm,
        price: fee,
        estimatedTime: distanceKm <= 3 ? '30 - 60 mins' : distanceKm <= 8 ? '1 - 3 hours' : 'Same-Day',
      },
    };
  }

  // 4. Model B: Distance Slabs
  const slabFee = Math.max(0, Number(matchedSlab?.price) || 0);
  let finalSlabFee = slabFee;
  const slabParts = [`${matchedSlab?.name || 'Distance Slab'} (${matchedSlab?.minKm ?? 0}–${matchedSlab?.maxKm ?? maxRadiusKm} km): ₹${slabFee}`];

  if (cfg.highOrderMinAmount > 0 && subtotal >= cfg.highOrderMinAmount && cfg.highOrderDiscount > 0 && slabFee > 0) {
    const disc = Math.min(slabFee, cfg.highOrderDiscount);
    finalSlabFee = Math.max(0, slabFee - disc);
    if (disc > 0) slabParts.push(`Order ≥ ₹${cfg.highOrderMinAmount} Discount: -₹${disc}`);
  }

  return {
    available: true,
    fee: finalSlabFee,
    isFree: finalSlabFee === 0,
    pricingModel,
    distanceKm,
    breakdown: slabParts.join(' • '),
    slab: matchedSlab,
  };
}
