import assert from 'node:assert/strict';
import {
  calculateSmartDeliveryQuote,
  DEFAULT_DELIVERY_VEHICLES,
  DEFAULT_SMART_CONFIG,
  DeliveryVehicleInput,
} from '../lib/smartDeliveryEngine';

const VEHICLES: DeliveryVehicleInput[] = DEFAULT_DELIVERY_VEHICLES.map((v, i) => ({
  ...v,
  id: `veh-${v.code}-${i}`,
}));

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err: any) {
    console.error(`FAIL: ${name}\n`, err?.message || err);
    process.exitCode = 1;
  }
}

test('1. Small product selects Bike / Scooter with integer paise formula', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 6,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-mouse',
        name: 'Wireless Mouse',
        quantity: 1,
        unitPricePaise: 59900,
        weightKg: 0.4,
        lengthCm: 15,
        widthCm: 10,
        heightCm: 8,
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.selectedVehicle?.code, 'bike');
  // Base 2000 (2km) + (6-2)*500 = 4000 paise (INR 40)
  assert.equal(res.chargesPaise.distanceChargePaise, 4000);
  assert.equal(res.chargesPaise.weightChargePaise, 0);
  assert.equal(res.chargesPaise.finalDeliveryChargePaise, 4000);
  assert.equal(res.chargesPaise.totalPayablePaise, 63900);
});

test('2. Volumetric weight exceeds actual weight -> chargeable weight uses volumetric, payload safety uses actual', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 2,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-box',
        name: 'Lightweight Padded Box',
        quantity: 1,
        unitPricePaise: 150000,
        weightKg: 2, // within Bike 25 kg limit
        lengthCm: 40,
        widthCm: 35,
        heightCm: 30, // (40*35*30)/5000 = 8.4 kg volumetric
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.selectedVehicle?.code, 'bike');
  assert.equal(res.metrics.totalActualWeightKg, 2);
  assert.equal(res.metrics.totalVolumetricWeightKg, 8.4);
  assert.equal(res.metrics.chargeableWeightKg, 8.4);
  // Bike included chargeable weight = 5 kg -> 3.4 kg extra * 200 paise/kg = 680 paise
  assert.equal(res.chargesPaise.weightChargePaise, 680);
});

test('3. Heavy product upgrades vehicle & never rejects long distance (55 km)', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 55,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-ups',
        name: 'Heavy Online UPS + Battery',
        quantity: 1,
        unitPricePaise: 1200000,
        weightKg: 35, // > Bike 25 kg
        lengthCm: 45,
        widthCm: 35,
        heightCm: 35,
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.requiresManualQuotation, false);
  assert.equal(res.selectedVehicle?.code, 'auto');
  // Auto: Base 6000 (2km) + 53 * 1000 = 59000; 35 kg > 20 kg -> 15 * 150 = 2250 -> 61250 paise
  assert.equal(res.chargesPaise.distanceChargePaise, 59000);
  assert.equal(res.chargesPaise.weightChargePaise, 2250);
  assert.equal(res.chargesPaise.finalDeliveryChargePaise, 61250);
});

test('4. Oversized lightweight package upgrades by physical cargo dimensions to Mini Truck', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 4,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-screen',
        name: 'Large Projection Screen Frame',
        quantity: 1,
        unitPricePaise: 850000,
        weightKg: 10,
        lengthCm: 180,
        widthCm: 25,
        heightCm: 20,
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.selectedVehicle?.code, 'mini_truck');
});

test('5. Mixed cart shares single distance trip & avoids charging distance per product', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 5,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-laptop',
        name: 'Business Laptop',
        quantity: 1,
        unitPricePaise: 4500000,
        weightKg: 2.5,
        lengthCm: 40,
        widthCm: 30,
        heightCm: 10,
      },
      {
        productId: 'p-ssd',
        name: 'NVMe SSD',
        quantity: 2,
        unitPricePaise: 350000,
        weightKg: 0.2,
        lengthCm: 15,
        widthCm: 10,
        heightCm: 4,
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.selectedVehicle?.code, 'bike');
  assert.equal(res.selectedVehicle?.tripCount, 1);
  // Single distance charge: 2000 + 3 * 500 = 3500 paise (NOT 3x distance charges!)
  assert.equal(res.chargesPaise.distanceChargePaise, 3500);
});

test('6. Multiple quantities that break 3D packing on Bike upgrade smoothly to Auto', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 3,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-printer',
        name: 'Laser Printer Box',
        quantity: 3,
        unitPricePaise: 1100000,
        weightKg: 7, // total 21 kg (< Bike 25 kg), BUT 3 x (40x36x30 = 43200 cm3) = 129600 > Bike 65000 cm3
        lengthCm: 40,
        widthCm: 36,
        heightCm: 30,
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.selectedVehicle?.code, 'auto');
});

test('7. Missing shipping info is strictly rejected under block policy, and honored under explicit admin fallback', () => {
  const blocked = calculateSmartDeliveryQuote({
    roadDistanceKm: 3,
    vehicles: VEHICLES,
    config: { ...DEFAULT_SMART_CONFIG, missingShippingPolicy: 'block' },
    items: [
      {
        productId: 'p-missing',
        name: 'Unconfigured Cable',
        quantity: 1,
        unitPricePaise: 19900,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
      },
    ],
  });
  assert.equal(blocked.success, false);
  assert.equal(blocked.errorCode, 'MISSING_SHIPPING_DATA');

  const fallback = calculateSmartDeliveryQuote({
    roadDistanceKm: 2,
    vehicles: VEHICLES,
    config: {
      ...DEFAULT_SMART_CONFIG,
      missingShippingPolicy: 'admin_fallback',
      fallbackWeightKg: 1,
      fallbackLengthCm: 20,
      fallbackWidthCm: 15,
      fallbackHeightCm: 10,
    },
    items: [
      {
        productId: 'p-missing',
        name: 'Unconfigured Cable',
        quantity: 1,
        unitPricePaise: 19900,
        weightKg: null,
        lengthCm: null,
        widthCm: null,
        heightCm: null,
      },
    ],
  });
  assert.equal(fallback.success, true);
  assert.equal(fallback.resolvedItems[0].usedFallbackShippingData, true);
  assert.equal(fallback.chargesPaise.finalDeliveryChargePaise, 2000);
});

test('8. Oversized cargo beyond all vehicle capacities triggers manual quotation gracefully', () => {
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 10,
    vehicles: VEHICLES,
    items: [
      {
        productId: 'p-rack',
        name: '42U Server Rack Cabinet',
        quantity: 1,
        unitPricePaise: 4500000,
        weightKg: 120,
        lengthCm: 260, // > Mini Truck 215 cm hold
        widthCm: 100,
        heightCm: 80,
      },
    ],
  });
  assert.equal(res.success, true);
  assert.equal(res.requiresManualQuotation, true);
  assert.equal(res.selectedVehicle, null);
});

test('9. Round-trip pricing, fragile handling no-double-charge, and manual_quotation flag', () => {
  const bikeRoundTrip = VEHICLES.map((v) =>
    v.code === 'bike' ? { ...v, roundTripEnabled: true, roundTripMultiplier: 2 } : v
  );
  const res = calculateSmartDeliveryQuote({
    roadDistanceKm: 4, // round trip = 8 km -> base 2000 + 6*500 = 5000 paise
    vehicles: bikeRoundTrip,
    config: { ...DEFAULT_SMART_CONFIG, fragileHandlingChargePaise: 3000 },
    items: [
      {
        productId: 'p-glass',
        name: 'Tempered Monitor',
        quantity: 1,
        unitPricePaise: 999000,
        weightKg: 4,
        lengthCm: 35,
        widthCm: 25,
        heightCm: 15,
        isFragile: true,
        additionalHandlingChargePaise: 4500, // explicit overrides store fragile default to prevent double charging
      },
    ],
  });
  assert.equal(res.selectedVehicle?.code, 'bike');
  assert.equal(res.selectedVehicle?.roundTripApplied, true);
  assert.equal(res.chargesPaise.distanceChargePaise, 5000);
  assert.equal(res.chargesPaise.handlingChargePaise, 4500); // NOT 4500 + 3000!
});

console.log(`\nSUMMARY: ${passed} unit test suites completed.`);
