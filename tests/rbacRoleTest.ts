import assert from 'node:assert/strict';
import {
  resolvePermissions,
  evaluateVehicleSuitability,
  normalizeRole,
} from '../lib/rbac';
import { createStaffSession } from '../lib/staffAuth';
import { signRiderToken } from '../lib/security';

console.log('Running RBAC & Vehicle Suitability unit tests...');

// 1. Role normalization
assert.equal(normalizeRole('SUPER_ADMIN'), 'ADMIN');
assert.equal(normalizeRole('MANAGER'), 'MANAGER');
assert.equal(normalizeRole('COUNTER'), 'STAFF');
assert.equal(normalizeRole('TECHNICIAN'), 'STAFF');
assert.equal(normalizeRole('RIDER'), 'RIDER');
console.log('PASS: 1. Role normalization');

// 2. Hard escalation guard: Staff gets ZERO management/CRUD permissions, Manager gets ops only
const staffEscalated = resolvePermissions(
  'STAFF',
  JSON.stringify({
    payment_settings: true,
    role_permissions: true,
    system_settings: true,
    add_products: true,
    pack_orders: true,
    view_all_orders: true,
    update_stock: true,
  })
);
assert.equal(staffEscalated.payment_settings, false);
assert.equal(staffEscalated.role_permissions, false);
assert.equal(staffEscalated.system_settings, false);
assert.equal(staffEscalated.add_products, false);
assert.equal(staffEscalated.pack_orders, false);
assert.equal(staffEscalated.view_all_orders, false);
assert.equal(staffEscalated.update_stock, false);
assert.equal(staffEscalated.assign_riders, false);

const mgrEscalated = resolvePermissions(
  'MANAGER',
  JSON.stringify({ role_permissions: true, system_settings: true, approve_refunds: false })
);
assert.equal(mgrEscalated.role_permissions, false);
assert.equal(mgrEscalated.system_settings, false);
assert.equal(mgrEscalated.approve_refunds, false);
assert.equal(mgrEscalated.assign_riders, true);
assert.equal(mgrEscalated.add_products, true);
assert.equal(mgrEscalated.pack_orders, true);
console.log('PASS: 2. Strict Staff lockdown & Manager operational permissions verified');

// 3. Vehicle suitability validation blocks undersized vehicle, never rejects by distance
const bike = {
  name: 'Bike / Scooter',
  vehicleCategory: 'bike',
  maxPayloadWeightKg: 15,
  cargoLengthCm: 45,
  cargoWidthCm: 35,
  cargoHeightCm: 35,
  usableCargoVolumeCm3: 55125,
};
const miniTruck = {
  name: 'Mini Truck',
  vehicleCategory: 'mini_truck',
  maxPayloadWeightKg: 500,
  cargoLengthCm: 200,
  cargoWidthCm: 140,
  cargoHeightCm: 120,
  usableCargoVolumeCm3: 3360000,
};

const heavyCargo = {
  totalActualWeightKg: 45,
  totalCargoVolumeCm3: 90000,
  maxDimensions: { lengthCm: 60, widthCm: 40, heightCm: 35 },
};
const bikeEval = evaluateVehicleSuitability(bike, heavyCargo);
assert.equal(bikeEval.suitable, false);
assert.ok((bikeEval.reason || '').toLowerCase().includes('insufficient'));

const truckEval = evaluateVehicleSuitability(miniTruck, heavyCargo);
assert.equal(truckEval.suitable, true);
console.log('PASS: 3. Vehicle payload and dimension validation');

// 4. Token creation sanity (Staff/Manager & Rider)
const staffTok = createStaffSession('Test Counter Staff', {
  staffId: 'stf_test_1',
  staffCode: 'LAP-STF-999',
  role: 'COUNTER',
});
assert.ok(staffTok.includes('.'));
const riderTok = signRiderToken({ id: 'rid_test_1', phone: '9999999999' });
assert.ok(riderTok.split('.').length === 3);
console.log('PASS: 4. Signed Staff & Rider token generation');

console.log('\nSUMMARY: All RBAC & Capacity unit tests passed.');
