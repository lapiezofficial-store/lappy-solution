import fs from 'fs';
import path from 'path';
import {
  DeliverySlab,
  DeliverySettings,
  DeliveryPricingModel,
  BasePerKmConfig,
  DeliveryFeeCalculationResult,
  DEFAULT_BASE_PER_KM_CONFIG,
  DEFAULT_DELIVERY_SETTINGS,
  computeDeliveryFeeFromSettings,
  calculateHaversineKm,
} from './deliveryCalculator';

export type {
  DeliverySlab,
  DeliverySettings,
  DeliveryPricingModel,
  BasePerKmConfig,
  DeliveryFeeCalculationResult,
};
export { DEFAULT_BASE_PER_KM_CONFIG, DEFAULT_DELIVERY_SETTINGS, calculateHaversineKm };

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

const DATA_DIR = path.join(process.cwd(), 'data');
const RATES_FILE = path.join(DATA_DIR, 'delivery_rates.json');
const TMP_RATES_FILE = path.join('/tmp', 'delivery_rates.json');
const LOCATIONS_FILE = path.join(DATA_DIR, 'customer_locations.json');
const TMP_LOCATIONS_FILE = path.join('/tmp', 'customer_locations.json');

// In-memory caches
let cachedSettings: DeliverySettings | null = null;
let cachedLocations: CustomerLocationRecord[] | null = null;

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (e) {}
}

export function getDeliverySettings(): DeliverySettings {
  if (cachedSettings) return cachedSettings;

  // 1. Try reading from /tmp first (active Lambda instance)
  try {
    if (fs.existsSync(TMP_RATES_FILE)) {
      const data = fs.readFileSync(TMP_RATES_FILE, 'utf-8');
      const parsed = JSON.parse(data);
      if (parsed && Array.isArray(parsed.slabs) && parsed.slabs.length > 0) {
        cachedSettings = {
          ...DEFAULT_DELIVERY_SETTINGS,
          ...parsed,
          slabs: parsed.slabs,
        };
        return cachedSettings!;
      }
    }
  } catch (e) {}

  // 2. Try reading from project data file
  ensureDataDir();
  try {
    if (fs.existsSync(RATES_FILE)) {
      const data = fs.readFileSync(RATES_FILE, 'utf-8');
      const parsed = JSON.parse(data);
      if (parsed && Array.isArray(parsed.slabs) && parsed.slabs.length > 0) {
        cachedSettings = {
          ...DEFAULT_DELIVERY_SETTINGS,
          ...parsed,
          slabs: parsed.slabs,
        };
        return cachedSettings!;
      }
    }
  } catch (e) {}

  cachedSettings = { ...DEFAULT_DELIVERY_SETTINGS };
  try {
    fs.writeFileSync(RATES_FILE, JSON.stringify(cachedSettings, null, 2), 'utf-8');
  } catch (e) {}
  try {
    fs.writeFileSync(TMP_RATES_FILE, JSON.stringify(cachedSettings, null, 2), 'utf-8');
  } catch (e) {}

  return cachedSettings;
}

export function saveDeliverySettings(newSettings: Partial<DeliverySettings>): DeliverySettings {
  const current = getDeliverySettings();
  const merged: DeliverySettings = {
    ...DEFAULT_DELIVERY_SETTINGS,
    ...current,
    ...newSettings,
    basePerKmConfig: {
      ...DEFAULT_BASE_PER_KM_CONFIG,
      ...(current.basePerKmConfig || {}),
      ...(newSettings.basePerKmConfig || {}),
    },
    storeCoordinates: {
      ...DEFAULT_DELIVERY_SETTINGS.storeCoordinates,
      ...(current.storeCoordinates || {}),
      ...(newSettings.storeCoordinates || {}),
    },
    slabs: newSettings.slabs || current.slabs,
  };

  cachedSettings = merged;
  ensureDataDir();
  try {
    fs.writeFileSync(RATES_FILE, JSON.stringify(merged, null, 2), 'utf-8');
  } catch (e) {}
  try {
    fs.writeFileSync(TMP_RATES_FILE, JSON.stringify(merged, null, 2), 'utf-8');
  } catch (e) {}

  return merged;
}

export function calculateDeliveryFee(
  distanceKm: number,
  subtotal: number = 0
): DeliveryFeeCalculationResult {
  const settings = getDeliverySettings();
  return computeDeliveryFeeFromSettings(distanceKm, subtotal, settings);
}

export function recordCustomerLocation(location: {
  area: string;
  city?: string;
  pincode?: string;
  landmark?: string;
  distanceKm: number;
  distanceSlab?: string;
  deliveryFee?: number;
  ip?: string;
  userAgent?: string;
}): CustomerLocationRecord {
  ensureDataDir();
  if (!cachedLocations) {
    try {
      if (fs.existsSync(LOCATIONS_FILE)) {
        const raw = fs.readFileSync(LOCATIONS_FILE, 'utf-8');
        cachedLocations = JSON.parse(raw);
      }
    } catch {
      cachedLocations = [];
    }
  }
  if (!Array.isArray(cachedLocations)) {
    cachedLocations = [];
  }

  const { fee, slab } = calculateDeliveryFee(location.distanceKm);

  const record: CustomerLocationRecord = {
    id: `loc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    area: location.area || 'Garhwa Town',
    city: location.city || 'Garhwa',
    pincode: location.pincode || '822114',
    landmark: location.landmark,
    distanceKm: Math.round(location.distanceKm * 10) / 10,
    distanceSlab: location.distanceSlab || slab.name,
    deliveryFee: location.deliveryFee !== undefined ? location.deliveryFee : fee,
    ip: location.ip,
    userAgent: location.userAgent,
    timestamp: new Date().toISOString(),
  };

  // Keep last 100 locations
  cachedLocations = [record, ...cachedLocations.slice(0, 99)];

  try {
    fs.writeFileSync(LOCATIONS_FILE, JSON.stringify(cachedLocations, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error writing customer locations file:', e);
  }

  return record;
}

export function getRecentCustomerLocations(limit: number = 30): CustomerLocationRecord[] {
  if (cachedLocations) {
    return cachedLocations.slice(0, limit);
  }

  ensureDataDir();
  try {
    if (fs.existsSync(LOCATIONS_FILE)) {
      const raw = fs.readFileSync(LOCATIONS_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedLocations = parsed;
        return cachedLocations.slice(0, limit);
      }
    }
  } catch (e) {
    console.error('Error reading customer locations file:', e);
  }

  cachedLocations = [];
  return [];
}

