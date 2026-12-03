/* eslint-disable @typescript-eslint/no-require-imports */
const { spawn } = require('child_process');
const assert = require('assert');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const PORT = 3098;
const BASE = `http://127.0.0.1:${PORT}`;

function getStaffSecret() {
  return process.env.ADMIN_SESSION_SECRET || 'lappy-solution-super-secure-secret-key-32chars-min-2026';
}

function getRiderSecret() {
  return (
    process.env.RIDER_JWT_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    'lapiez-super-secure-rider-jwt-secret-key-2026'
  );
}

function signStaffToken(details) {
  const payload = Buffer.from(
    JSON.stringify({
      role: details.role,
      name: details.name,
      staffId: details.staffId,
      staffCode: details.staffCode,
      canHandleOrders: true,
      canHandleWarranty: true,
      exp: Date.now() + 3600_000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getStaffSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not start in time');
}

async function run() {
  const server = spawn(process.execPath, ['./node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
    cwd: process.cwd(),
    stdio: 'ignore',
    env: { ...process.env },
  });

  const testIds = {
    staffId: null,
    managerId: null,
    riderAId: null,
    riderBId: null,
    orderId: null,
  };

  try {
    await waitForServer();

    // 1. Public & portal routes render 200
    for (const route of ['/', '/manager', '/staff', '/rider', '/admin', '/portal-access']) {
      const r = await fetch(`${BASE}${route}`);
      assert.strictEqual(r.status, 200, `Route ${route} returned ${r.status}`);
      console.log(`ROUTE_200 ${route}`);
    }

    // 2. Seed isolated test Staff, Manager, Riders, and Order
    const hash = await bcrypt.hash('Test@1234', 10);
    const suffix = Date.now().toString().slice(-6);
    const mgr = await prisma.staffUser.create({
      data: {
        staffCode: `TEST-MGR-${suffix}`,
        name: 'Test Manager',
        phone: `9010${suffix}`,
        password: hash,
        role: 'MANAGER',
        isActive: true,
      },
    });
    const stf = await prisma.staffUser.create({
      data: {
        staffCode: `TEST-STF-${suffix}`,
        name: 'Test Staff',
        phone: `9020${suffix}`,
        password: hash,
        role: 'COUNTER',
        isActive: true,
      },
    });
    const rA = await prisma.rider.create({
      data: {
        riderCode: `TEST-RDA-${suffix}`,
        name: 'Test Rider A',
        phone: `9030${suffix}`,
        password: hash,
        vehicleType: 'BIKE',
        approvalStatus: 'APPROVED',
      },
    });
    const rB = await prisma.rider.create({
      data: {
        riderCode: `TEST-RDB-${suffix}`,
        name: 'Test Rider B',
        phone: `9040${suffix}`,
        password: hash,
        vehicleType: 'AUTO',
        approvalStatus: 'APPROVED',
      },
    });
    const ord = await prisma.order.create({
      data: {
        orderId: `TEST-ORD-${suffix}`,
        customerName: 'RBAC Smoke Customer',
        phone: '9999999999',
        address: 'Garhwa Main Road',
        itemsJson: JSON.stringify([{ name: 'USB Mouse', quantity: 1, price: 250 }]),
        subtotalAmount: 250,
        totalAmount: 250,
        paymentMethod: 'COD',
        orderStatus: 'Rider Assigned',
        riderId: rA.id,
        date: new Date().toISOString().slice(0, 10),
      },
    });

    testIds.managerId = mgr.id;
    testIds.staffId = stf.id;
    testIds.riderAId = rA.id;
    testIds.riderBId = rB.id;
    testIds.orderId = ord.id;

    const mgrToken = signStaffToken({ role: 'MANAGER', name: mgr.name, staffId: mgr.id, staffCode: mgr.staffCode });
    const stfToken = signStaffToken({ role: 'COUNTER', name: stf.name, staffId: stf.id, staffCode: stf.staffCode });
    const rBToken = jwt.sign({ id: rB.id, phone: rB.phone, role: 'RIDER' }, getRiderSecret(), { expiresIn: '1h' });

    const req = async (path, method = 'GET', token, body) => {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          Origin: BASE,
          Referer: `${BASE}/`,
          'X-Requested-With': 'XMLHttpRequest',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return res;
    };

    // 3. Unauthenticated blocked (401)
    for (const ep of ['/api/ops/overview', '/api/ops/permissions', '/api/ops/deliveries', '/api/ops/cod']) {
      const r = await req(ep, 'GET');
      assert.strictEqual(r.status, 401, `Unauth ${ep} expected 401 got ${r.status}`);
    }
    console.log('RBAC_PASS: Unauthenticated endpoints return 401');

    // 4. Staff blocked from Manager/Admin endpoints + price edit
    assert.strictEqual((await req('/api/ops/permissions', 'GET', stfToken)).status, 403);
    assert.strictEqual((await req('/api/ops/expenses', 'GET', stfToken)).status, 403);
    assert.strictEqual((await req('/api/ops/deliveries', 'GET', stfToken)).status, 403);
    assert.strictEqual((await req('/api/ops/reports', 'GET', stfToken)).status, 403);
    assert.strictEqual(
      (await req('/api/cms/products', 'PUT', stfToken, { id: 'nonexistent', price: 99 })).status,
      403
    );
    assert.strictEqual((await req('/api/ops/overview', 'GET', stfToken)).status, 200);
    console.log('RBAC_PASS: Staff boundary enforcement verified (403 on restricted, 200 on allowed)');

    // 5. Manager allowed operations, blocked from Admin permissions
    assert.strictEqual((await req('/api/ops/overview', 'GET', mgrToken)).status, 200);
    assert.strictEqual((await req('/api/ops/deliveries', 'GET', mgrToken)).status, 200);
    assert.strictEqual((await req('/api/ops/reports?period=daily', 'GET', mgrToken)).status, 200);
    assert.strictEqual((await req('/api/ops/permissions', 'GET', mgrToken)).status, 403);
    console.log('RBAC_PASS: Manager allowed ops (200) and blocked from Admin permissions (403)');

    // 6. Rider isolation: cannot view Manager endpoints or mutate another rider's order
    assert.strictEqual((await req('/api/ops/deliveries', 'GET', rBToken)).status, 403);
    assert.strictEqual((await req('/api/ops/tasks', 'GET', rBToken)).status, 403);
    assert.strictEqual((await req('/api/ops/overview', 'GET', rBToken)).status, 200);
    assert.strictEqual(
      (
        await req('/api/rider/status', 'POST', rBToken, {
          orderId: ord.orderId,
          status: 'Delivered',
        })
      ).status,
      403
    );
    console.log('RBAC_PASS: Rider record ownership and boundary enforcement verified (403 on other rider order)');

    console.log('ALL HTTP ROLE BOUNDARY CHECKS PASSED');
  } finally {
    if (testIds.orderId) await prisma.order.delete({ where: { id: testIds.orderId } }).catch(() => {});
    if (testIds.riderAId) await prisma.rider.delete({ where: { id: testIds.riderAId } }).catch(() => {});
    if (testIds.riderBId) await prisma.rider.delete({ where: { id: testIds.riderBId } }).catch(() => {});
    if (testIds.staffId) await prisma.staffUser.delete({ where: { id: testIds.staffId } }).catch(() => {});
    if (testIds.managerId) await prisma.staffUser.delete({ where: { id: testIds.managerId } }).catch(() => {});
    await prisma.$disconnect();
    server.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
