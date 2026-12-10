import assert from 'assert';
import {
  resolvePermissions,
  evaluateVehicleSuitability,
  normalizeRole,
  PERMISSION_KEYS,
} from '../lib/rbac';
import { DEFAULT_DELIVERY_VEHICLES } from '../lib/smartDeliveryEngine';

// 1. Role normalization
assert.strictEqual(normalizeRole('SUPER_ADMIN'), 'ADMIN');
assert.strictEqual(normalizeRole('MANAGER'), 'MANAGER');
assert.strictEqual(normalizeRole('COUNTER'), 'STAFF');
assert.strictEqual(normalizeRole('TECHNICIAN'), 'STAFF');
assert.strictEqual(normalizeRole('RIDER'), 'RIDER');
console.log('PASS: 1. Role normalization works correctly');

// 2. Privilege escalation guard: Manager & Staff cannot self-grant Admin-only permissions
const escalatedManager = resolvePermissions(
  'MANAGER',
  JSON.stringify({
    payment_settings: true,
    role_permissions: true,
    system_settings: true,
    assign_riders: true,
  })
);
assert.strictEqual(escalatedManager.payment_settings, false);
assert.strictEqual(escalatedManager.role_permissions, false);
assert.strictEqual(escalatedManager.system_settings, false);
assert.strictEqual(escalatedManager.assign_riders, true);

const escalatedStaff = resolvePermissions(
  'STAFF',
  JSON.stringify({
    payment_settings: true,
    role_permissions: true,
    system_settings: true,
    add_products: true,
  })
);
assert.strictEqual(escalatedStaff.payment_settings, false);
assert.strictEqual(escalatedStaff.role_permissions, false);
assert.strictEqual(escalatedStaff.system_settings, false);
assert.strictEqual(escalatedStaff.add_products, false);
assert.strictEqual(escalatedStaff.approve_refunds, false);
assert.strictEqual(escalatedStaff.pack_orders, false);
console.log('PASS: 2. Privilege escalation guards prevent non-Admins from holding system/payment permissions');

// 3. Admin holds every permission
const adminPerms = resolvePermissions('ADMIN', '{}');
for (const key of PERMISSION_KEYS) {
  assert.strictEqual(adminPerms[key], true, `Admin missing ${key}`);
}
console.log('PASS: 3. Admin role grants full permission coverage');

// 4. Smart vehicle capacity validation (Section 7 scenario: 45 kg order -> Bike ineligible, Auto/Truck eligible)
const bike = DEFAULT_DELIVERY_VEHICLES.find((v) => v.vehicleCategory === 'bike')!;
const auto = DEFAULT_DELIVERY_VEHICLES.find((v) => v.vehicleCategory === 'auto')!;
const truck = DEFAULT_DELIVERY_VEHICLES.find((v) => v.vehicleCategory === 'mini_truck')!;

const heavyOrderCargo = {
  totalActualWeightKg: 45,
  totalCargoVolumeCm3: 65000,
  maxDimensions: { lengthCm: 60, widthCm: 40, heightCm: 35 },
};

const bikeEval = evaluateVehicleSuitability(bike, heavyOrderCargo);
const autoEval = evaluateVehicleSuitability(auto, heavyOrderCargo);
const truckEval = evaluateVehicleSuitability(truck, heavyOrderCargo);

assert.strictEqual(bikeEval.suitable, false);
assert.ok(String(bikeEval.reason).includes('Insufficient capacity'));
assert.strictEqual(autoEval.suitable, true);
assert.strictEqual(truckEval.suitable, true);
console.log('PASS: 4. Heavy 45 kg order automatically marks Bike ineligible and approves Auto & Mini Truck');

console.log('\nSUMMARY: 4 RBAC & operational verification suites passed.');
