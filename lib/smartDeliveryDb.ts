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

const KNOWN_LOCALITIES: Array<{ keywords: string[]; lat: number; lng: number; label: string; isPincode?: boolean }> = [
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
  { keywords: ['822114'], lat: 24.1645, lng: 83.8095, label: 'Garhwa (822114)', isPincode: true },
  { keywords: ['822124'], lat: 24.1982, lng: 83.8548, label: 'Rehla (822124)', isPincode: true },
  { keywords: ['822121'], lat: 24.2815, lng: 83.5042, label: 'Nagar Untari (822121)', isPincode: true },
  { keywords: ['822101', '822102'], lat: 24.0419, lng: 84.0702, label: 'Medininagar', isPincode: true },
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

export interface OsmAddressSuggestion {
  lat: number;
  lng: number;
  matchedLabel: string;
  streetAddress: string;
  city: string;
  pincode: string;
  source: 'osm-nominatim' | 'osm-photon' | 'locality-fallback';
}

function parseOsmAddressParts(addr: Record<string, any> | undefined, fallbackName = ''): {
  streetAddress: string;
  city: string;
  pincode: string;
} {
  if (!addr || typeof addr !== 'object') {
    return { streetAddress: fallbackName, city: 'Garhwa', pincode: '' };
  }
  const rawParts = [
    addr.house_number,
    addr.building || addr.amenity || addr.shop,
    addr.road || addr.pedestrian || addr.footway,
    addr.neighbourhood || addr.suburb || addr.residential || addr.quarter,
    addr.hamlet || addr.village || addr.town_district,
  ]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);
  const uniqueParts: string[] = [];
  for (const part of rawParts) {
    if (!uniqueParts.some((u) => u.toLowerCase() === part.toLowerCase())) {
      uniqueParts.push(part);
    }
  }
  const city = String(
    addr.city || addr.town || addr.village || addr.county || addr.state_district || 'Garhwa'
  ).trim();
  const rawPost = String(addr.postcode || '').replace(/\D/g, '');
  const pincode = rawPost.length === 6 ? rawPost : '';
  return {
    streetAddress: uniqueParts.slice(0, 3).join(', ') || fallbackName || city,
    city,
    pincode,
  };
}

async function queryNominatimSearch(query: string, limit = 4): Promise<OsmAddressSuggestion[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=in&limit=${limit}&q=${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'LapiezDeliveryEngine/2.0 (https://www.lapiez.com)',
        'Accept-Language': 'en',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const items = await res.json();
    if (!Array.isArray(items)) return [];
    return items
      .map((item: any): OsmAddressSuggestion | null => {
        const lat = Number(item?.lat);
        const lng = Number(item?.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const displayParts = String(item?.display_name || clean)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const parts = parseOsmAddressParts(item?.address, displayParts[0] || '');
        return {
          lat,
          lng,
          matchedLabel: displayParts.slice(0, 3).join(', '),
          streetAddress: parts.streetAddress,
          city: parts.city,
          pincode: parts.pincode,
          source: 'osm-nominatim',
        };
      })
      .filter((x): x is OsmAddressSuggestion => Boolean(x));
  } catch {
    return [];
  }
}

async function queryPhotonSearch(query: string, limit = 4): Promise<OsmAddressSuggestion[]> {
  const clean = query.trim();
  if (!clean) return [];
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}&lat=24.1611&lon=83.8055&limit=${limit}&lang=en`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const features = Array.isArray(data?.features) ? data.features : [];
    return features
      .map((feat: any): OsmAddressSuggestion | null => {
        const coords = feat?.geometry?.coordinates;
        const lng = Number(coords?.[0]);
        const lat = Number(coords?.[1]);
        const props = feat?.properties || {};
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        if (props.countrycode && String(props.countrycode).toUpperCase() !== 'IN') return null;
        const nameParts = [props.name, props.street, props.district || props.locality, props.city || props.county]
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter(Boolean);
        const streetParts = [props.name, props.street, props.district || props.locality]
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter(Boolean);
        const uniqueStreet = Array.from(new Set(streetParts));
        const rawPost = String(props.postcode || '').replace(/\D/g, '');
        return {
          lat,
          lng,
          matchedLabel: Array.from(new Set(nameParts)).slice(0, 3).join(', ') || clean,
          streetAddress: uniqueStreet.slice(0, 2).join(', ') || String(props.name || ''),
          city: String(props.city || props.county || props.state || 'Garhwa').trim(),
          pincode: rawPost.length === 6 ? rawPost : '',
          source: 'osm-photon',
        };
      })
      .filter((x: OsmAddressSuggestion | null): x is OsmAddressSuggestion => Boolean(x));
  } catch {
    return [];
  }
}

export async function searchOpenStreetAddresses(query: string): Promise<OsmAddressSuggestion[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const [nominatim, photon] = await Promise.all([
    queryNominatimSearch(`${clean}, India`, 4),
    queryPhotonSearch(`${clean}, India`, 4),
  ]);
  const combined = [...nominatim, ...photon];
  const deduped: OsmAddressSuggestion[] = [];
  for (const item of combined) {
    const duplicate = deduped.some(
      (existing) => Math.abs(existing.lat - item.lat) < 0.001 && Math.abs(existing.lng - item.lng) < 0.001
    );
    if (!duplicate) deduped.push(item);
  }
  return deduped.slice(0, 6);
}

export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<OsmAddressSuggestion | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'LapiezDeliveryEngine/2.0 (https://www.lapiez.com)',
        'Accept-Language': 'en',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      const displayParts = String(data?.display_name || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const parts = parseOsmAddressParts(data?.address, String(data?.name || displayParts[0] || ''));
      return {
        lat,
        lng,
        matchedLabel: displayParts.slice(0, 3).join(', ') || `${parts.streetAddress}, ${parts.city}`,
        streetAddress: parts.streetAddress,
        city: parts.city,
        pincode: parts.pincode,
        source: 'osm-nominatim',
      };
    }
  } catch {}

  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      const props = data?.features?.[0]?.properties;
      if (props) {
        const street = [props.name, props.street, props.district || props.locality]
          .filter(Boolean)
          .join(', ');
        const city = String(props.city || props.county || 'Garhwa').trim();
        const rawPost = String(props.postcode || '').replace(/\D/g, '');
        return {
          lat,
          lng,
          matchedLabel: [street, city].filter(Boolean).join(', '),
          streetAddress: street || city,
          city,
          pincode: rawPost.length === 6 ? rawPost : '',
          source: 'osm-photon',
        };
      }
    }
  } catch {}

  return null;
}

function stripAddressNoise(text: string): string {
  return text
    .replace(/\b(near|opp|opposite|behind|beside|front of|in front of|ward no\.?|house no\.?|h\.?\s*no\.?|flat|floor)\b/gi, ' ')
    .replace(/\b\d{1,3}[a-z]?\b/gi, ' ')
    .replace(/[,/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERIC_ADDR_TOKENS = new Set([
  'road', 'rd', 'street', 'st', 'lane', 'gali', 'colony', 'nagar', 'market',
  'chowk', 'more', 'near', 'opp', 'opposite', 'behind', 'ward', 'no', 'house',
  'garhwa', 'jharkhand', 'india', 'village', 'post', 'po', 'ps', 'block', 'dist',
]);

function hasDistinctiveTokenMatch(cleanAddr: string, candidate: OsmAddressSuggestion): boolean {
  const tokens = cleanAddr
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !GENERIC_ADDR_TOKENS.has(t));
  if (tokens.length === 0) return true;
  const haystack = `${candidate.matchedLabel} ${candidate.streetAddress} ${candidate.city}`.toLowerCase();
  return tokens.some((tok) => haystack.includes(tok));
}

export async function geocodeCustomerAddress(
  addressText: string,
  pincode?: string,
  city?: string
): Promise<{ lat: number; lng: number; matchedLabel: string; source?: string } | null> {
  const cleanAddr = (addressText || '').trim();
  const cleanCity = (city || '').trim();
  const cleanPin = (pincode || '').replace(/\D/g, '').slice(0, 6);
  const isJharkhandPin = /^(81|82|83)/.test(cleanPin) || cleanCity.toLowerCase().includes('garhwa');

  // 1. Always query real OpenStreetMap Nominatim first (with and without pincode, since Indian street nodes often omit postcodes)
  const primaryQuery = [cleanAddr, cleanCity, isJharkhandPin ? 'Jharkhand' : '', cleanPin, 'India']
    .filter(Boolean)
    .join(', ');
  const noPinQuery = [cleanAddr, cleanCity, isJharkhandPin ? 'Jharkhand' : '', 'India']
    .filter(Boolean)
    .join(', ');

  if (cleanAddr.length >= 2) {
    const [nomPrimary, nomNoPin] = await Promise.all([
      queryNominatimSearch(primaryQuery, 3),
      noPinQuery !== primaryQuery ? queryNominatimSearch(noPinQuery, 3) : Promise.resolve([]),
    ]);
    const osmExact = [...nomPrimary, ...nomNoPin].find((h) => hasDistinctiveTokenMatch(cleanAddr, h));
    if (osmExact) {
      return {
        lat: osmExact.lat,
        lng: osmExact.lng,
        matchedLabel: osmExact.matchedLabel,
        source: osmExact.source,
      };
    }

    // 2. Exact known town street/landmark check (e.g. Chiniya Road, GP Plaza, Main Market, Bus Stand)
    // before broad Photon village fuzzy-matching jumps to same-named rural blocks 25 km away
    const addrLower = cleanAddr.toLowerCase();
    for (const loc of KNOWN_LOCALITIES) {
      if (!loc.isPincode && loc.keywords.some((kw) => addrLower.includes(kw))) {
        return { lat: loc.lat, lng: loc.lng, matchedLabel: loc.label, source: 'locality-fallback' };
      }
    }

    // 3. Clean landmark/house noise and check Nominatim & Photon in parallel (requiring distinctive token match)
    const simplified = stripAddressNoise(cleanAddr);
    const secondaryQuery = [simplified || cleanAddr, cleanCity || 'Garhwa', isJharkhandPin ? 'Jharkhand' : '', 'India']
      .filter(Boolean)
      .join(', ');
    const [nom2, photonHits] = await Promise.all([
      secondaryQuery !== primaryQuery && secondaryQuery !== noPinQuery
        ? queryNominatimSearch(secondaryQuery, 3)
        : Promise.resolve([]),
      queryPhotonSearch([simplified || cleanAddr, cleanCity].filter(Boolean).join(', '), 5),
    ]);

    const distinctiveHit = [...nom2, ...photonHits].find((h) => hasDistinctiveTokenMatch(cleanAddr, h));
    if (distinctiveHit) {
      return {
        lat: distinctiveHit.lat,
        lng: distinctiveHit.lng,
        matchedLabel: distinctiveHit.matchedLabel,
        source: distinctiveHit.source,
      };
    }

    // 4. General OpenStreetMap / Photon match if no specific local keyword matched
    const generalHit = nomPrimary[0] || nomNoPin[0] || nom2[0] || photonHits[0];
    if (generalHit) {
      return {
        lat: generalHit.lat,
        lng: generalHit.lng,
        matchedLabel: generalHit.matchedLabel,
        source: generalHit.source,
      };
    }
  }

  // 5. City + Pincode lookup via OpenStreetMap before static pincode fallback
  if (cleanPin.length === 6 || cleanCity.length >= 2) {
    const areaQuery = [cleanCity, isJharkhandPin ? 'Jharkhand' : '', cleanPin, 'India']
      .filter(Boolean)
      .join(', ');
    const areaHits = await queryNominatimSearch(areaQuery, 2);
    if (areaHits.length > 0) {
      return {
        lat: areaHits[0].lat,
        lng: areaHits[0].lng,
        matchedLabel: areaHits[0].matchedLabel,
        source: areaHits[0].source,
      };
    }
  }

  // 6. Final resilient fallback if offline or OpenStreetMap rate-limited
  const combined = `${cleanAddr} ${cleanCity} ${cleanPin}`.toLowerCase().trim();
  for (const loc of KNOWN_LOCALITIES) {
    if (loc.keywords.some((kw) => combined.includes(kw))) {
      return { lat: loc.lat, lng: loc.lng, matchedLabel: loc.label, source: 'locality-fallback' };
    }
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
