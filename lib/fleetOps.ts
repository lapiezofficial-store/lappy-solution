import { prisma } from '@/lib/prisma';

export interface FleetVehicle {
  id: string;
  plateNumber: string;
  modelName: string;
  vehicleType: 'BIKE' | 'SCOOTY' | 'VAN' | 'TRUCK' | 'EV';
  assignedRiderId?: string | null;
  status: 'ACTIVE' | 'MAINTENANCE' | 'IDLE';
  hubName: string;
  fuelOrBatteryPct?: number;
  notes?: string;
  updatedAt: string;
}

export interface FleetServiceZone {
  id: string;
  name: string;
  hubName: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  color: string;
  slaMinutes: number;
  active: boolean;
}

export interface FleetDispatchEvent {
  id: string;
  orderId: string;
  riderId?: string;
  riderName?: string;
  action: string;
  note: string;
  createdAt: string;
}

export interface FleetOpsState {
  vehicles: FleetVehicle[];
  zones: FleetServiceZone[];
  events: FleetDispatchEvent[];
}

export const SHOWROOM_HUBS = [
  { id: 'LAPIEZ_GARHWA', name: 'Lapiez Garhwa Flagship', city: 'Garhwa', lat: 24.1611, lng: 83.8055, address: 'Opp. G P Plaza, Chiniya Road, Garhwa' },
  { id: 'LAPIEZ_RANCHI', name: 'Lapiez Ranchi Hub', city: 'Ranchi', lat: 23.3441, lng: 85.3096, address: 'Main Road, Ranchi, Jharkhand' },
  { id: 'LAPIEZ_DELHI', name: 'Lapiez Delhi Dispatch', city: 'Delhi', lat: 28.6139, lng: 77.2090, address: 'Nehru Place Tech Hub, New Delhi' },
] as const;

const SYSTEM_FLEETOPS_SLUG = '_system_fleetops_state';

function defaultFleetOpsState(): FleetOpsState {
  return {
    vehicles: [
      {
        id: 'veh-1',
        plateNumber: 'JH-14-LP-101',
        modelName: 'Honda Shine 125 Fleet',
        vehicleType: 'BIKE',
        assignedRiderId: null,
        status: 'ACTIVE',
        hubName: 'Lapiez Garhwa Flagship',
        fuelOrBatteryPct: 90,
        notes: 'Primary town express unit',
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'veh-2',
        plateNumber: 'JH-14-EV-204',
        modelName: 'Ola S1 Pro Cargo',
        vehicleType: 'EV',
        assignedRiderId: null,
        status: 'ACTIVE',
        hubName: 'Lapiez Garhwa Flagship',
        fuelOrBatteryPct: 85,
        notes: 'Zero-emission town delivery unit',
        updatedAt: new Date().toISOString(),
      },
    ],
    zones: [
      {
        id: 'zone-garhwa-core',
        name: 'Garhwa Town Core',
        hubName: 'Lapiez Garhwa Flagship',
        centerLat: 24.1611,
        centerLng: 83.8055,
        radiusKm: 6,
        color: '#1A56DB',
        slaMinutes: 45,
        active: true,
      },
      {
        id: 'zone-palamu-belt',
        name: 'Palamu & Block HQs',
        hubName: 'Lapiez Garhwa Flagship',
        centerLat: 24.1611,
        centerLng: 83.8055,
        radiusKm: 35,
        color: '#10B981',
        slaMinutes: 180,
        active: true,
      },
      {
        id: 'zone-ranchi',
        name: 'Ranchi Metro Zone',
        hubName: 'Lapiez Ranchi Hub',
        centerLat: 23.3441,
        centerLng: 85.3096,
        radiusKm: 18,
        color: '#6366F1',
        slaMinutes: 90,
        active: true,
      },
    ],
    events: [],
  };
}

export async function getFleetOpsState(): Promise<FleetOpsState> {
  try {
    const row = await prisma.customPage.findUnique({ where: { slug: SYSTEM_FLEETOPS_SLUG } });
    if (row?.content) {
      const parsed = JSON.parse(row.content);
      return {
        vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : defaultFleetOpsState().vehicles,
        zones: Array.isArray(parsed.zones) ? parsed.zones : defaultFleetOpsState().zones,
        events: Array.isArray(parsed.events) ? parsed.events : [],
      };
    }
  } catch {
    // Fall back to defaults
  }
  const initial = defaultFleetOpsState();
  await saveFleetOpsState(initial).catch(() => {});
  return initial;
}

export async function saveFleetOpsState(state: FleetOpsState): Promise<void> {
  const trimmed: FleetOpsState = {
    vehicles: state.vehicles.slice(0, 100),
    zones: state.zones.slice(0, 50),
    events: state.events.slice(0, 100),
  };
  await prisma.customPage.upsert({
    where: { slug: SYSTEM_FLEETOPS_SLUG },
    update: {
      title: 'System FleetOps Configuration',
      content: JSON.stringify(trimmed),
      status: 'draft',
    },
    create: {
      slug: SYSTEM_FLEETOPS_SLUG,
      title: 'System FleetOps Configuration',
      content: JSON.stringify(trimmed),
      status: 'draft',
    },
  });
}

export async function appendFleetEvent(event: Omit<FleetDispatchEvent, 'id' | 'createdAt'>): Promise<void> {
  const state = await getFleetOpsState();
  const next: FleetDispatchEvent = {
    id: `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    ...event,
  };
  await saveFleetOpsState({
    ...state,
    events: [next, ...state.events].slice(0, 100),
  });
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Resolves known regional hubs/localities instantly before optionally calling OpenStreetMap Nominatim.
 */
export async function resolveOrderCoordinates(address: string): Promise<{ lat: number; lng: number; matchedLocality: string }> {
  const clean = (address || '').toLowerCase();
  const knownLocalities: Array<{ match: string[]; lat: number; lng: number; label: string }> = [
    { match: ['ranchi', '834'], lat: 23.3441, lng: 85.3096, label: 'Ranchi' },
    { match: ['delhi', '110', 'nehru place'], lat: 28.6139, lng: 77.2090, label: 'Delhi NCR' },
    { match: ['daltonganj', 'medininagar', 'palamu', '822101'], lat: 24.0394, lng: 84.0706, label: 'Medininagar' },
    { match: ['nagar untari', 'banshidhar', '822121', '822128'], lat: 24.2878, lng: 83.5042, label: 'Nagar Untari' },
    { match: ['majhiaon'], lat: 24.3247, lng: 83.8168, label: 'Majhiaon' },
    { match: ['meral', '822133'], lat: 24.1753, lng: 83.6939, label: 'Meral' },
    { match: ['ranka', '822125'], lat: 23.9806, lng: 83.7997, label: 'Ranka' },
    { match: ['rehla', 'bishrampur', '822124'], lat: 24.1856, lng: 83.9511, label: 'Rehla' },
    { match: ['sahijana'], lat: 24.1578, lng: 83.8152, label: 'Sahijana, Garhwa' },
    { match: ['chiniya', 'g p plaza', 'garhwa', '822114'], lat: 24.1611, lng: 83.8055, label: 'Garhwa Town' },
  ];

  for (const loc of knownLocalities) {
    if (loc.match.some((k) => clean.includes(k))) {
      // Deterministic micro-offset from text hash so multiple orders in town don't stack on top of each other
      let hash = 0;
      for (let i = 0; i < clean.length; i++) hash = (hash * 31 + clean.charCodeAt(i)) % 1000;
      const offsetLat = ((hash % 21) - 10) * 0.0008;
      const offsetLng = (((hash >> 3) % 21) - 10) * 0.0008;
      return {
        lat: Number((loc.lat + offsetLat).toFixed(5)),
        lng: Number((loc.lng + offsetLng).toFixed(5)),
        matchedLocality: loc.label,
      };
    }
  }

  return { lat: 24.1645, lng: 83.8082, matchedLocality: 'Garhwa Area' };
}

/**
 * Fetches OSRM driving route + ETA between two coordinates with deterministic fallback.
 */
export async function computeOsrmRoute(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): Promise<{
  distanceKm: number;
  durationMin: number;
  geometry: Array<[number, number]>;
  source: 'osrm' | 'haversine';
}> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json();
      const route = data?.routes?.[0];
      if (route && Array.isArray(route.geometry?.coordinates)) {
        const geometry: Array<[number, number]> = route.geometry.coordinates.map(
          ([lng, lat]: [number, number]) => [lat, lng]
        );
        return {
          distanceKm: Math.max(0.2, Math.round((Number(route.distance) / 1000) * 10) / 10),
          durationMin: Math.max(3, Math.round(Number(route.duration) / 60)),
          geometry,
          source: 'osrm',
        };
      }
    }
  } catch {
    // Graceful haversine fallback
  }

  const dist = Math.max(0.5, haversineKm(fromLat, fromLng, toLat, toLng));
  const durationMin = Math.max(5, Math.round((dist / 28) * 60));
  return {
    distanceKm: dist,
    durationMin,
    geometry: [
      [fromLat, fromLng],
      [toLat, toLng],
    ],
    source: 'haversine',
  };
}
