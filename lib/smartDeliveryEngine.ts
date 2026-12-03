/**
 * Smart Product-Based Self-Delivery Pricing & Packing Engine
 *
 * All monetary amounts are strictly calculated in integer PAISE (1 INR = 100 paise)
 * to eliminate floating-point rounding discrepancies.
 */

export type DeliveryClass = 'automatic' | 'small' | 'medium' | 'heavy' | 'oversized';
export type DeliveryPricingOverride =
  | 'automatic'
  | 'fixed_additional'
  | 'free_delivery'
  | 'manual_quotation';
export type MissingShippingPolicy = 'block' | 'admin_fallback';

export interface SmartDeliveryConfigInput {
  enabled: boolean;
  storeLat: number;
  storeLng: number;
  storeAddress: string;
  volumetricDivisor: number; // initial 5000
  missingShippingPolicy: MissingShippingPolicy;
  fallbackWeightKg?: number | null;
  fallbackLengthCm?: number | null;
  fallbackWidthCm?: number | null;
  fallbackHeightCm?: number | null;
  packagingChargePaise: number;
  fragileHandlingChargePaise: number;
  specialHandlingChargePaise: number;
  explicitSizeSurchargePaise: number;
  enableFreeDelivery: boolean;
  freeDeliveryAbovePaise: number;
  freeDeliveryRequiresEligibleProduct: boolean;
  allowMultiTrip: boolean;
  quoteTtlMinutes: number;
}

export interface DeliveryVehicleInput {
  id: string;
  code: string;
  name: string;
  vehicleCategory: string;
  isActive: boolean;
  sortOrder: number;
  maxPayloadWeightKg: number;
  cargoLengthCm: number;
  cargoWidthCm: number;
  cargoHeightCm: number;
  usableCargoVolumeCm3: number;
  baseChargePaise: number;
  includedDistanceKm: number;
  additionalPerKmPaise: number;
  includedChargeableWeightKg: number;
  additionalWeightPerKgPaise: number;
  vehicleHandlingChargePaise: number;
  roundTripEnabled: boolean;
  roundTripMultiplier: number;
  allowMultiTrip: boolean;
  capacityConfirmedByAdmin: boolean;
}

export interface CartShippingItemInput {
  productId: string;
  variantId?: string | null;
  name: string;
  variantName?: string | null;
  quantity: number;
  unitPricePaise: number;
  weightKg?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  deliveryClass?: DeliveryClass | string | null;
  requiredVehicleId?: string | null;
  isFragile?: boolean;
  specialHandling?: boolean;
  additionalHandlingChargePaise?: number;
  deliveryPricingOverride?: DeliveryPricingOverride | string | null;
  fixedDeliveryChargePaise?: number;
  freeDeliveryEligible?: boolean;
  manualQuotationRequired?: boolean;
}

export interface ResolvedShippingItem {
  productId: string;
  variantId?: string | null;
  name: string;
  variantName?: string | null;
  quantity: number;
  unitPricePaise: number;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  unitVolumeCm3: number;
  unitVolumetricWeightKg: number;
  totalActualWeightKg: number;
  totalVolumetricWeightKg: number;
  totalVolumeCm3: number;
  deliveryClass: DeliveryClass;
  requiredVehicleId: string | null;
  isFragile: boolean;
  specialHandling: boolean;
  additionalHandlingChargePaise: number;
  deliveryPricingOverride: DeliveryPricingOverride;
  fixedDeliveryChargePaise: number;
  freeDeliveryEligible: boolean;
  manualQuotationRequired: boolean;
  usedFallbackShippingData: boolean;
}

export interface BreakdownLine {
  key: string;
  label: string;
  amountPaise: number;
  note?: string;
}

export interface SmartDeliveryResult {
  success: boolean;
  errorCode?: 'MISSING_SHIPPING_DATA' | 'NO_ACTIVE_VEHICLES' | 'EMPTY_CART';
  errorMessage?: string;
  missingProducts?: string[];
  requiresManualQuotation: boolean;
  manualQuotationReason?: string;
  isFreeDelivery: boolean;
  roadDistanceKm: number;
  selectedVehicle: {
    id: string;
    code: string;
    name: string;
    tripCount: number;
    maxPayloadWeightKg: number;
    roundTripApplied: boolean;
  } | null;
  evaluatedVehicles: Array<{
    id: string;
    code: string;
    name: string;
    fits: boolean;
    tripCount: number;
    reason?: string;
    estimatedChargePaise?: number;
  }>;
  metrics: {
    totalActualWeightKg: number;
    totalVolumetricWeightKg: number;
    totalCargoVolumeCm3: number;
    chargeableWeightKg: number;
    volumetricDivisor: number;
  };
  chargesPaise: {
    subtotalPaise: number;
    distanceChargePaise: number;
    weightChargePaise: number;
    handlingChargePaise: number;
    packagingChargePaise: number;
    sizeSurchargePaise: number;
    overrideAdjustmentPaise: number;
    discountPaise: number;
    finalDeliveryChargePaise: number;
    totalPayablePaise: number;
  };
  breakdownLines: BreakdownLine[];
  resolvedItems: ResolvedShippingItem[];
}

export const DEFAULT_SMART_CONFIG: SmartDeliveryConfigInput = {
  enabled: true,
  storeLat: 24.1611,
  storeLng: 83.8055,
  storeAddress: 'Chiniya Road, Garhwa, Jharkhand - 822114',
  volumetricDivisor: 5000,
  missingShippingPolicy: 'admin_fallback',
  fallbackWeightKg: 1.5,
  fallbackLengthCm: 35,
  fallbackWidthCm: 25,
  fallbackHeightCm: 10,
  packagingChargePaise: 0,
  fragileHandlingChargePaise: 0,
  specialHandlingChargePaise: 0,
  explicitSizeSurchargePaise: 0,
  enableFreeDelivery: false,
  freeDeliveryAbovePaise: 0,
  freeDeliveryRequiresEligibleProduct: false,
  allowMultiTrip: true,
  quoteTtlMinutes: 20,
};

/** Default editable seed vehicles (admin can edit, toggle, or delete any of these). */
export const DEFAULT_DELIVERY_VEHICLES: Array<Omit<DeliveryVehicleInput, 'id'>> = [
  {
    code: 'bike',
    name: 'Bike / Scooter',
    vehicleCategory: 'bike',
    isActive: true,
    sortOrder: 1,
    maxPayloadWeightKg: 25,
    cargoLengthCm: 48,
    cargoWidthCm: 38,
    cargoHeightCm: 38,
    usableCargoVolumeCm3: 65000,
    baseChargePaise: 2000, // INR 20
    includedDistanceKm: 2,
    additionalPerKmPaise: 500, // INR 5/km
    includedChargeableWeightKg: 5,
    additionalWeightPerKgPaise: 200, // INR 2/kg
    vehicleHandlingChargePaise: 0,
    roundTripEnabled: false,
    roundTripMultiplier: 1.0,
    allowMultiTrip: true,
    capacityConfirmedByAdmin: false,
  },
  {
    code: 'auto',
    name: 'Auto / E-Rickshaw',
    vehicleCategory: 'auto',
    isActive: true,
    sortOrder: 2,
    maxPayloadWeightKg: 180,
    cargoLengthCm: 125,
    cargoWidthCm: 95,
    cargoHeightCm: 90,
    usableCargoVolumeCm3: 950000,
    baseChargePaise: 6000, // INR 60
    includedDistanceKm: 2,
    additionalPerKmPaise: 1000, // INR 10/km
    includedChargeableWeightKg: 20,
    additionalWeightPerKgPaise: 150, // INR 1.50/kg
    vehicleHandlingChargePaise: 0,
    roundTripEnabled: false,
    roundTripMultiplier: 1.0,
    allowMultiTrip: true,
    capacityConfirmedByAdmin: false,
  },
  {
    code: 'mini_truck',
    name: 'Mini Truck',
    vehicleCategory: 'mini_truck',
    isActive: true,
    sortOrder: 3,
    maxPayloadWeightKg: 750,
    cargoLengthCm: 215,
    cargoWidthCm: 145,
    cargoHeightCm: 135,
    usableCargoVolumeCm3: 3800000,
    baseChargePaise: 15000, // INR 150
    includedDistanceKm: 2,
    additionalPerKmPaise: 1800, // INR 18/km
    includedChargeableWeightKg: 50,
    additionalWeightPerKgPaise: 100, // INR 1/kg
    vehicleHandlingChargePaise: 0,
    roundTripEnabled: false,
    roundTripMultiplier: 1.0,
    allowMultiTrip: true,
    capacityConfirmedByAdmin: false,
  },
];

export function rupeesToPaise(rupees: number | string | null | undefined): number {
  const n = Number(rupees);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

interface UnitBox {
  itemIndex: number;
  weightKg: number;
  l: number;
  w: number;
  h: number;
  volCm3: number;
  volumetricKg: number;
}

function getBoxOrientations(l: number, w: number, h: number): Array<[number, number, number]> {
  const perms: Array<[number, number, number]> = [
    [l, w, h],
    [l, h, w],
    [w, l, h],
    [w, h, l],
    [h, l, w],
    [h, w, l],
  ];
  const seen = new Set<string>();
  return perms.filter(([a, b, c]) => {
    const key = `${a}:${b}:${c}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function singleBoxFitsCargo(
  box: UnitBox,
  cargoL: number,
  cargoW: number,
  cargoH: number
): boolean {
  return getBoxOrientations(box.l, box.w, box.h).some(
    ([a, b, c]) => a <= cargoL + 1e-6 && b <= cargoW + 1e-6 && c <= cargoH + 1e-6
  );
}

/**
 * Deterministic 3D Shelf/Layer packing validator.
 * Rejects impossible stacks even if sum(volumes) <= usableCargoVolumeCm3.
 */
export function canPackBoxesIntoVehicle(
  boxes: UnitBox[],
  vehicle: DeliveryVehicleInput
): { fits: boolean; reason?: string } {
  const cL = vehicle.cargoLengthCm;
  const cW = vehicle.cargoWidthCm;
  const cH = vehicle.cargoHeightCm;

  const totalActualWeight = boxes.reduce((s, b) => s + b.weightKg, 0);
  if (totalActualWeight > vehicle.maxPayloadWeightKg + 1e-6) {
    return {
      fits: false,
      reason: `Actual payload ${round2(totalActualWeight)} kg exceeds max payload ${vehicle.maxPayloadWeightKg} kg`,
    };
  }

  const totalVol = boxes.reduce((s, b) => s + b.volCm3, 0);
  if (totalVol > vehicle.usableCargoVolumeCm3 + 1e-6) {
    return {
      fits: false,
      reason: `Cargo volume ${Math.round(totalVol)} cm³ exceeds usable ${Math.round(vehicle.usableCargoVolumeCm3)} cm³`,
    };
  }

  for (const box of boxes) {
    if (!singleBoxFitsCargo(box, cL, cW, cH)) {
      return {
        fits: false,
        reason: `Package (${box.l}×${box.w}×${box.h} cm) exceeds cargo hold (${cL}×${cW}×${cH} cm)`,
      };
    }
  }

  // Sort boxes largest-first by longest edge then volume for stable shelf packing
  const sorted = [...boxes].sort((a, b) => {
    const maxA = Math.max(a.l, a.w, a.h);
    const maxB = Math.max(b.l, b.w, b.h);
    if (maxB !== maxA) return maxB - maxA;
    return b.volCm3 - a.volCm3;
  });

  // Track layers along H, rows inside each layer along W, cursor along L
  let usedZ = 0;
  let layerHeight = 0;
  let usedY = 0;
  let rowWidth = 0;
  let usedX = 0;

  for (const box of sorted) {
    const orientations = getBoxOrientations(box.l, box.w, box.h).filter(
      ([ol, ow, oh]) => ol <= cL + 1e-6 && ow <= cW + 1e-6 && oh <= cH + 1e-6
    );
    // Prefer lowest height & smallest depth to minimize vertical/row waste
    orientations.sort((o1, o2) => {
      if (o1[2] !== o2[2]) return o1[2] - o2[2];
      return o1[1] - o2[1];
    });

    let placed = false;

    // 1. Try current row in current layer
    for (const [ol, ow, oh] of orientations) {
      const nextLayerH = Math.max(layerHeight, oh);
      const nextRowW = Math.max(rowWidth, ow);
      if (usedX + ol <= cL + 1e-6 && usedY + nextRowW <= cW + 1e-6 && usedZ + nextLayerH <= cH + 1e-6) {
        usedX += ol;
        rowWidth = nextRowW;
        layerHeight = nextLayerH;
        placed = true;
        break;
      }
    }
    if (placed) continue;

    // 2. Try starting a new row in current layer
    const nextRowStartY = usedY + rowWidth;
    for (const [ol, ow, oh] of orientations) {
      const nextLayerH = Math.max(layerHeight, oh);
      if (ol <= cL + 1e-6 && nextRowStartY + ow <= cW + 1e-6 && usedZ + nextLayerH <= cH + 1e-6) {
        usedY = nextRowStartY;
        usedX = ol;
        rowWidth = ow;
        layerHeight = nextLayerH;
        placed = true;
        break;
      }
    }
    if (placed) continue;

    // 3. Try starting a new layer along Z
    const nextLayerStartZ = usedZ + layerHeight;
    for (const [ol, ow, oh] of orientations) {
      if (ol <= cL + 1e-6 && ow <= cW + 1e-6 && nextLayerStartZ + oh <= cH + 1e-6) {
        usedZ = nextLayerStartZ;
        usedY = 0;
        usedX = ol;
        rowWidth = ow;
        layerHeight = oh;
        placed = true;
        break;
      }
    }
    if (!placed) {
      return {
        fits: false,
        reason: `3D cargo arrangement exceeds vehicle hold dimensions (${cL}×${cW}×${cH} cm)`,
      };
    }
  }

  return { fits: true };
}

function calculateRequiredTrips(
  boxes: UnitBox[],
  vehicle: DeliveryVehicleInput,
  globalAllowMultiTrip: boolean
): { fits: boolean; tripCount: number; reason?: string } {
  const single = canPackBoxesIntoVehicle(boxes, vehicle);
  if (single.fits) {
    return { fits: true, tripCount: 1 };
  }

  // First confirm EVERY individual box can at least fit in an empty vehicle
  for (const b of boxes) {
    if (b.weightKg > vehicle.maxPayloadWeightKg + 1e-6) {
      return {
        fits: false,
        tripCount: 0,
        reason: `Single item (${round2(b.weightKg)} kg) exceeds vehicle max payload (${vehicle.maxPayloadWeightKg} kg)`,
      };
    }
    if (b.volCm3 > vehicle.usableCargoVolumeCm3 + 1e-6) {
      return {
        fits: false,
        tripCount: 0,
        reason: `Single item volume exceeds vehicle cargo volume`,
      };
    }
    if (!singleBoxFitsCargo(b, vehicle.cargoLengthCm, vehicle.cargoWidthCm, vehicle.cargoHeightCm)) {
      return {
        fits: false,
        tripCount: 0,
        reason: `Single item dimensions (${b.l}×${b.w}×${b.h} cm) exceed cargo hold (${vehicle.cargoLengthCm}×${vehicle.cargoWidthCm}×${vehicle.cargoHeightCm} cm)`,
      };
    }
  }

  if (!globalAllowMultiTrip || !vehicle.allowMultiTrip) {
    return { fits: false, tripCount: 0, reason: single.reason };
  }

  // Greedy First-Fit-Decreasing partition into valid trips (cap at 12 trips for safety)
  const sorted = [...boxes].sort((a, b) => b.volCm3 - a.volCm3);
  const tripBuckets: UnitBox[][] = [];

  for (const box of sorted) {
    let added = false;
    for (const bucket of tripBuckets) {
      const candidate = [...bucket, box];
      if (canPackBoxesIntoVehicle(candidate, vehicle).fits) {
        bucket.push(box);
        added = true;
        break;
      }
    }
    if (!added) {
      if (tripBuckets.length >= 12) {
        return {
          fits: false,
          tripCount: 0,
          reason: 'Order exceeds practical multi-trip limit (12+ trips); requires manual quotation',
        };
      }
      tripBuckets.push([box]);
    }
  }

  return { fits: true, tripCount: tripBuckets.length };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeClass(val?: string | null): DeliveryClass {
  const c = String(val || 'automatic').toLowerCase().trim();
  if (c === 'small' || c === 'medium' || c === 'heavy' || c === 'oversized') return c;
  return 'automatic';
}

function normalizeOverride(val?: string | null): DeliveryPricingOverride {
  const o = String(val || 'automatic').toLowerCase().trim();
  if (o === 'fixed_additional' || o === 'free_delivery' || o === 'manual_quotation') return o;
  return 'automatic';
}

export function calculateSmartDeliveryQuote(params: {
  items: CartShippingItemInput[];
  roadDistanceKm: number;
  vehicles: DeliveryVehicleInput[];
  config?: Partial<SmartDeliveryConfigInput>;
}): SmartDeliveryResult {
  const cfg: SmartDeliveryConfigInput = { ...DEFAULT_SMART_CONFIG, ...(params.config || {}) };
  const divisor = Math.max(100, Math.round(Number(cfg.volumetricDivisor) || 5000));
  const roadDistanceKm = Math.max(0, round2(Number(params.roadDistanceKm) || 0));

  if (!params.items || params.items.length === 0) {
    return {
      success: false,
      errorCode: 'EMPTY_CART',
      errorMessage: 'Cart is empty.',
      requiresManualQuotation: false,
      isFreeDelivery: false,
      roadDistanceKm,
      selectedVehicle: null,
      evaluatedVehicles: [],
      metrics: {
        totalActualWeightKg: 0,
        totalVolumetricWeightKg: 0,
        totalCargoVolumeCm3: 0,
        chargeableWeightKg: 0,
        volumetricDivisor: divisor,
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

  // 1. Resolve & validate shipping attributes (NEVER silently assume 0 kg / 0 cm)
  const missingProducts: string[] = [];
  const resolvedItems: ResolvedShippingItem[] = [];

  const hasValidFallback =
    cfg.missingShippingPolicy === 'admin_fallback' &&
    Number(cfg.fallbackWeightKg) > 0 &&
    Number(cfg.fallbackLengthCm) > 0 &&
    Number(cfg.fallbackWidthCm) > 0 &&
    Number(cfg.fallbackHeightCm) > 0;

  for (const raw of params.items) {
    const qty = Math.max(1, Math.floor(Number(raw.quantity) || 1));
    const unitPricePaise = Math.max(0, Math.round(Number(raw.unitPricePaise) || 0));

    let weightKg = Number(raw.weightKg);
    let lengthCm = Number(raw.lengthCm);
    let widthCm = Number(raw.widthCm);
    let heightCm = Number(raw.heightCm);
    let usedFallback = false;

    const validDirect =
      Number.isFinite(weightKg) &&
      weightKg > 0 &&
      Number.isFinite(lengthCm) &&
      lengthCm > 0 &&
      Number.isFinite(widthCm) &&
      widthCm > 0 &&
      Number.isFinite(heightCm) &&
      heightCm > 0;

    if (!validDirect) {
      if (hasValidFallback) {
        weightKg = weightKg > 0 ? weightKg : Number(cfg.fallbackWeightKg);
        lengthCm = lengthCm > 0 ? lengthCm : Number(cfg.fallbackLengthCm);
        widthCm = widthCm > 0 ? widthCm : Number(cfg.fallbackWidthCm);
        heightCm = heightCm > 0 ? heightCm : Number(cfg.fallbackHeightCm);
        usedFallback = true;
      } else {
        missingProducts.push(raw.variantName ? `${raw.name} (${raw.variantName})` : raw.name);
        continue;
      }
    }

    const unitVolumeCm3 = round2(lengthCm * widthCm * heightCm);
    const unitVolumetricWeightKg = round2(unitVolumeCm3 / divisor);
    const override = normalizeOverride(raw.deliveryPricingOverride);
    const deliveryClass = normalizeClass(raw.deliveryClass);
    const reqVeh =
      raw.requiredVehicleId && raw.requiredVehicleId !== 'automatic'
        ? String(raw.requiredVehicleId).trim()
        : null;

    resolvedItems.push({
      productId: raw.productId,
      variantId: raw.variantId || null,
      name: raw.name,
      variantName: raw.variantName || null,
      quantity: qty,
      unitPricePaise,
      weightKg: round2(weightKg),
      lengthCm: round2(lengthCm),
      widthCm: round2(widthCm),
      heightCm: round2(heightCm),
      unitVolumeCm3,
      unitVolumetricWeightKg,
      totalActualWeightKg: round2(weightKg * qty),
      totalVolumetricWeightKg: round2(unitVolumetricWeightKg * qty),
      totalVolumeCm3: round2(unitVolumeCm3 * qty),
      deliveryClass,
      requiredVehicleId: reqVeh,
      isFragile: Boolean(raw.isFragile),
      specialHandling: Boolean(raw.specialHandling),
      additionalHandlingChargePaise: Math.max(0, Math.round(Number(raw.additionalHandlingChargePaise) || 0)),
      deliveryPricingOverride: override,
      fixedDeliveryChargePaise: Math.max(0, Math.round(Number(raw.fixedDeliveryChargePaise) || 0)),
      freeDeliveryEligible: Boolean(raw.freeDeliveryEligible) || override === 'free_delivery',
      manualQuotationRequired: Boolean(raw.manualQuotationRequired) || override === 'manual_quotation',
      usedFallbackShippingData: usedFallback,
    });
  }

  if (missingProducts.length > 0) {
    return {
      success: false,
      errorCode: 'MISSING_SHIPPING_DATA',
      errorMessage: `Missing weight/dimensions for: ${missingProducts.join(', ')}. Configure product shipping attributes or enable an explicit Admin Fallback.`,
      missingProducts,
      requiresManualQuotation: false,
      isFreeDelivery: false,
      roadDistanceKm,
      selectedVehicle: null,
      evaluatedVehicles: [],
      metrics: {
        totalActualWeightKg: 0,
        totalVolumetricWeightKg: 0,
        totalCargoVolumeCm3: 0,
        chargeableWeightKg: 0,
        volumetricDivisor: divisor,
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

  // 2. Cart totals & shipping metrics
  const subtotalPaise = resolvedItems.reduce((s, it) => s + it.unitPricePaise * it.quantity, 0);
  const totalActualWeightKg = round2(resolvedItems.reduce((s, it) => s + it.totalActualWeightKg, 0));
  const totalCargoVolumeCm3 = round2(resolvedItems.reduce((s, it) => s + it.totalVolumeCm3, 0));
  const totalVolumetricWeightKg = round2(resolvedItems.reduce((s, it) => s + it.totalVolumetricWeightKg, 0));
  const chargeableWeightKg = Math.max(totalActualWeightKg, totalVolumetricWeightKg);

  // Determine cart-level free-delivery eligibility & non-overlapping product overrides
  const allFreeItems = resolvedItems.every((it) => it.deliveryPricingOverride === 'free_delivery');
  const anyFreeEligibleItem = resolvedItems.some((it) => it.freeDeliveryEligible);
  const thresholdFreeMet =
    cfg.enableFreeDelivery &&
    cfg.freeDeliveryAbovePaise > 0 &&
    subtotalPaise >= cfg.freeDeliveryAbovePaise &&
    (!cfg.freeDeliveryRequiresEligibleProduct || anyFreeEligibleItem);
  const isFullCartFreeDelivery = allFreeItems || thresholdFreeMet;

  // Weight chargeable pool excludes items with free_delivery override when only partial items are free
  const billableChargeableWeightKg = isFullCartFreeDelivery
    ? 0
    : round2(
        Math.max(
          resolvedItems
            .filter((it) => it.deliveryPricingOverride !== 'free_delivery')
            .reduce((s, it) => s + it.totalActualWeightKg, 0),
          resolvedItems
            .filter((it) => it.deliveryPricingOverride !== 'free_delivery')
            .reduce((s, it) => s + it.totalVolumetricWeightKg, 0)
        )
      );

  // Build unit boxes for 3D packing
  const unitBoxes: UnitBox[] = [];
  resolvedItems.forEach((it, itemIndex) => {
    for (let q = 0; q < it.quantity; q++) {
      unitBoxes.push({
        itemIndex,
        weightKg: it.weightKg,
        l: it.lengthCm,
        w: it.widthCm,
        h: it.heightCm,
        volCm3: it.unitVolumeCm3,
        volumetricKg: it.unitVolumetricWeightKg,
      });
    }
  });

  // 3. Check product-level manual quotation triggers
  const manualReasonItems = resolvedItems.filter((it) => it.manualQuotationRequired);
  const requiredVehicles = Array.from(
    new Set(resolvedItems.map((it) => it.requiredVehicleId).filter(Boolean) as string[])
  );

  const activeVehicles = [...params.vehicles]
    .filter((v) => v.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.baseChargePaise - b.baseChargePaise);

  if (activeVehicles.length === 0) {
    return {
      success: false,
      errorCode: 'NO_ACTIVE_VEHICLES',
      errorMessage: 'No active delivery vehicles are configured.',
      requiresManualQuotation: true,
      manualQuotationReason: 'No active delivery vehicles configured.',
      isFreeDelivery: false,
      roadDistanceKm,
      selectedVehicle: null,
      evaluatedVehicles: [],
      metrics: {
        totalActualWeightKg,
        totalVolumetricWeightKg,
        totalCargoVolumeCm3,
        chargeableWeightKg,
        volumetricDivisor: divisor,
      },
      chargesPaise: {
        subtotalPaise,
        distanceChargePaise: 0,
        weightChargePaise: 0,
        handlingChargePaise: 0,
        packagingChargePaise: 0,
        sizeSurchargePaise: 0,
        overrideAdjustmentPaise: 0,
        discountPaise: 0,
        finalDeliveryChargePaise: 0,
        totalPayablePaise: subtotalPaise,
      },
      breakdownLines: [],
      resolvedItems,
    };
  }

  // Calculate non-vehicle surcharge components once cleanly (preventing double charges)
  let productHandlingPaise = 0;
  let fixedOverrideAdditionalPaise = 0;
  let hasFragileWithoutExplicitHandling = false;
  let hasSpecialWithoutExplicitHandling = false;
  let hasOversizedOrHeavy = false;

  for (const it of resolvedItems) {
    if (it.deliveryClass === 'oversized' || it.deliveryClass === 'heavy') {
      hasOversizedOrHeavy = true;
    }

    // Free delivery items never add per-item delivery surcharges
    if (isFullCartFreeDelivery || it.deliveryPricingOverride === 'free_delivery') {
      continue;
    }

    if (it.additionalHandlingChargePaise > 0) {
      productHandlingPaise += it.additionalHandlingChargePaise * it.quantity;
    } else {
      if (it.isFragile) hasFragileWithoutExplicitHandling = true;
      if (it.specialHandling) hasSpecialWithoutExplicitHandling = true;
    }

    if (it.deliveryPricingOverride === 'fixed_additional' && it.fixedDeliveryChargePaise > 0) {
      fixedOverrideAdditionalPaise += it.fixedDeliveryChargePaise * it.quantity;
    }
  }

  const storeFragilePaise = hasFragileWithoutExplicitHandling ? Math.max(0, cfg.fragileHandlingChargePaise) : 0;
  const storeSpecialPaise = hasSpecialWithoutExplicitHandling ? Math.max(0, cfg.specialHandlingChargePaise) : 0;
  const packagingChargePaise = isFullCartFreeDelivery ? 0 : Math.max(0, cfg.packagingChargePaise);
  // Size surcharge ONLY when explicitly configured (> 0) for heavy/oversized items and never double-charged when automatic volumetric weight covers normal items
  const sizeSurchargePaise =
    !isFullCartFreeDelivery && hasOversizedOrHeavy && cfg.explicitSizeSurchargePaise > 0
      ? cfg.explicitSizeSurchargePaise
      : 0;

  // Conflicting required vehicles cannot share one single-vehicle trip
  let manualTriggerReason: string | null = null;
  if (manualReasonItems.length > 0) {
    manualTriggerReason = `Manual delivery quotation required for: ${manualReasonItems.map((i) => i.name).join(', ')}.`;
  } else if (requiredVehicles.length > 1) {
    manualTriggerReason = `Cart items require conflicting dedicated vehicles (${requiredVehicles.join(' & ')}). Request a custom quotation.`;
  }

  // Candidate vehicles respecting explicit single requiredVehicleId if present
  const candidateVehicles =
    requiredVehicles.length === 1
      ? activeVehicles.filter(
          (v) =>
            v.id === requiredVehicles[0] ||
            v.code.toLowerCase() === requiredVehicles[0].toLowerCase()
        )
      : activeVehicles;

  if (!manualTriggerReason && requiredVehicles.length === 1 && candidateVehicles.length === 0) {
    manualTriggerReason = `Required vehicle "${requiredVehicles[0]}" is inactive or unavailable.`;
  }

  const evaluatedVehicles: SmartDeliveryResult['evaluatedVehicles'] = [];
  interface WinningPlan {
    vehicle: DeliveryVehicleInput;
    tripCount: number;
    distanceChargePaise: number;
    weightChargePaise: number;
    handlingChargePaise: number;
    packagingChargePaise: number;
    sizeSurchargePaise: number;
    overrideAdjustmentPaise: number;
    finalDeliveryChargePaise: number;
    roundTripApplied: boolean;
  }
  let bestPlan: WinningPlan | null = null;

  for (const veh of activeVehicles) {
    if (requiredVehicles.length === 1 && !candidateVehicles.some((c) => c.id === veh.id)) {
      evaluatedVehicles.push({
        id: veh.id,
        code: veh.code,
        name: veh.name,
        fits: false,
        tripCount: 0,
        reason: `Skipped due to product required vehicle override (${requiredVehicles[0]})`,
      });
      continue;
    }

    const packCheck = calculateRequiredTrips(unitBoxes, veh, cfg.allowMultiTrip);
    if (!packCheck.fits) {
      evaluatedVehicles.push({
        id: veh.id,
        code: veh.code,
        name: veh.name,
        fits: false,
        tripCount: 0,
        reason: packCheck.reason,
      });
      continue;
    }

    const tripCount = packCheck.tripCount;
    const roundTripApplied = Boolean(veh.roundTripEnabled);
    const effectiveKm = roundTripApplied
      ? roadDistanceKm * Math.max(1, Number(veh.roundTripMultiplier) || 2)
      : roadDistanceKm;

    const extraKm = Math.max(0, effectiveKm - Math.max(0, veh.includedDistanceKm));
    const singleTripDistanceChargePaise =
      veh.baseChargePaise + Math.round(extraKm * veh.additionalPerKmPaise);

    const distanceChargePaise = isFullCartFreeDelivery ? 0 : singleTripDistanceChargePaise * tripCount;

    const includedWeightTotalKg = Math.max(0, veh.includedChargeableWeightKg) * tripCount;
    const extraWeightKg = Math.max(0, billableChargeableWeightKg - includedWeightTotalKg);
    const weightChargePaise = isFullCartFreeDelivery
      ? 0
      : Math.round(extraWeightKg * veh.additionalWeightPerKgPaise);

    const vehicleHandlingPaise = isFullCartFreeDelivery
      ? 0
      : Math.max(0, veh.vehicleHandlingChargePaise) * tripCount;

    const handlingChargePaise = isFullCartFreeDelivery
      ? 0
      : productHandlingPaise + storeFragilePaise + storeSpecialPaise + vehicleHandlingPaise;

    const finalDeliveryChargePaise = isFullCartFreeDelivery
      ? 0
      : Math.max(
          0,
          distanceChargePaise +
            weightChargePaise +
            handlingChargePaise +
            packagingChargePaise +
            sizeSurchargePaise +
            fixedOverrideAdditionalPaise
        );

    evaluatedVehicles.push({
      id: veh.id,
      code: veh.code,
      name: veh.name,
      fits: true,
      tripCount,
      estimatedChargePaise: finalDeliveryChargePaise,
    });

    if (!bestPlan || finalDeliveryChargePaise < bestPlan.finalDeliveryChargePaise) {
      bestPlan = {
        vehicle: veh,
        tripCount,
        distanceChargePaise,
        weightChargePaise,
        handlingChargePaise,
        packagingChargePaise,
        sizeSurchargePaise,
        overrideAdjustmentPaise: fixedOverrideAdditionalPaise,
        finalDeliveryChargePaise,
        roundTripApplied,
      };
    }
  }

  if (manualTriggerReason || !bestPlan) {
    return {
      success: true,
      requiresManualQuotation: true,
      manualQuotationReason:
        manualTriggerReason ||
        'Order weight or dimensions exceed configured vehicle capacity. Request a manual delivery quotation.',
      isFreeDelivery: false,
      roadDistanceKm,
      selectedVehicle: null,
      evaluatedVehicles,
      metrics: {
        totalActualWeightKg,
        totalVolumetricWeightKg,
        totalCargoVolumeCm3,
        chargeableWeightKg,
        volumetricDivisor: divisor,
      },
      chargesPaise: {
        subtotalPaise,
        distanceChargePaise: 0,
        weightChargePaise: 0,
        handlingChargePaise: 0,
        packagingChargePaise: 0,
        sizeSurchargePaise: 0,
        overrideAdjustmentPaise: 0,
        discountPaise: 0,
        finalDeliveryChargePaise: 0,
        totalPayablePaise: subtotalPaise,
      },
      breakdownLines: [],
      resolvedItems,
    };
  }

  const breakdownLines: BreakdownLine[] = [
    {
      key: 'distance',
      label: `${bestPlan.vehicle.name} Distance Charge (${roadDistanceKm} km${bestPlan.roundTripApplied ? ` × ${bestPlan.vehicle.roundTripMultiplier || 2} round-trip` : ''}${bestPlan.tripCount > 1 ? `, ${bestPlan.tripCount} trips` : ''})`,
      amountPaise: bestPlan.distanceChargePaise,
    },
  ];
  if (bestPlan.weightChargePaise > 0) {
    breakdownLines.push({
      key: 'weight',
      label: `Chargeable Weight Surcharge (${round2(chargeableWeightKg)} kg vs ${bestPlan.vehicle.includedChargeableWeightKg * bestPlan.tripCount} kg incl.)`,
      amountPaise: bestPlan.weightChargePaise,
    });
  }
  if (bestPlan.handlingChargePaise > 0) {
    breakdownLines.push({
      key: 'handling',
      label: 'Special / Fragile / Vehicle Handling',
      amountPaise: bestPlan.handlingChargePaise,
    });
  }
  if (bestPlan.packagingChargePaise > 0) {
    breakdownLines.push({
      key: 'packaging',
      label: 'Packaging Charge',
      amountPaise: bestPlan.packagingChargePaise,
    });
  }
  if (bestPlan.sizeSurchargePaise > 0) {
    breakdownLines.push({
      key: 'size',
      label: 'Heavy / Oversized Handling Surcharge',
      amountPaise: bestPlan.sizeSurchargePaise,
    });
  }
  if (bestPlan.overrideAdjustmentPaise > 0) {
    breakdownLines.push({
      key: 'override',
      label: 'Product Fixed Delivery Surcharge',
      amountPaise: bestPlan.overrideAdjustmentPaise,
    });
  }

  return {
    success: true,
    requiresManualQuotation: false,
    isFreeDelivery: isFullCartFreeDelivery,
    roadDistanceKm,
    selectedVehicle: {
      id: bestPlan.vehicle.id,
      code: bestPlan.vehicle.code,
      name: bestPlan.vehicle.name,
      tripCount: bestPlan.tripCount,
      maxPayloadWeightKg: bestPlan.vehicle.maxPayloadWeightKg,
      roundTripApplied: bestPlan.roundTripApplied,
    },
    evaluatedVehicles,
    metrics: {
      totalActualWeightKg,
      totalVolumetricWeightKg,
      totalCargoVolumeCm3,
      chargeableWeightKg,
      volumetricDivisor: divisor,
    },
    chargesPaise: {
      subtotalPaise,
      distanceChargePaise: bestPlan.distanceChargePaise,
      weightChargePaise: bestPlan.weightChargePaise,
      handlingChargePaise: bestPlan.handlingChargePaise,
      packagingChargePaise: bestPlan.packagingChargePaise,
      sizeSurchargePaise: bestPlan.sizeSurchargePaise,
      overrideAdjustmentPaise: bestPlan.overrideAdjustmentPaise,
      discountPaise: 0,
      finalDeliveryChargePaise: bestPlan.finalDeliveryChargePaise,
      totalPayablePaise: subtotalPaise + bestPlan.finalDeliveryChargePaise,
    },
    breakdownLines,
    resolvedItems,
  };
}
