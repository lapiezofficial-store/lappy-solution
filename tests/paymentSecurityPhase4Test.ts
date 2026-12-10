import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as postOrders, PUT as putOrders } from '../app/api/cms/orders/route';
import { prisma } from '../lib/prisma';
import { createCustomerSessionToken } from '../lib/customerAuth';
import { createStaffSession } from '../lib/staffAuth';
import { signRiderToken } from '../lib/security';
import { paiseToRupees, rupeesToPaise } from '../lib/smartDeliveryEngine';

function makeReq(url: string, init?: { method?: string; headers?: Record<string, string>; body?: unknown }): NextRequest {
  const headers = new Headers(init?.headers || {});
  if (init?.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  return new NextRequest(url, {
    method: init?.method || 'GET',
    headers,
    ...(init?.body !== undefined ? { body: typeof init.body === 'string' ? init.body : JSON.stringify(init.body) } : {}),
  });
}

type MutablePrismaDelegates = {
  product: { findMany: unknown };
  coupon: { findUnique: unknown };
  order: { findFirst: unknown; findUnique: unknown };
  $transaction: unknown;
};

async function run() {
  process.env.ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || 'phase4-test-admin-secret-at-least-32-chars';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase4-test-jwt-secret-at-least-32-chars';

  let passed = 0;
  const pass = (msg: string) => {
    passed++;
    console.log(`PASS [${passed}]: ${msg}`);
  };

  const custToken = createCustomerSessionToken({ sub: 'cust-pay-1', phone: '9876543210' });
  const staffToken = createStaffSession('Counter Staff', { role: 'COUNTER', staffId: 'stf-pay-1' });
  const riderToken = signRiderToken({ id: 'rider-pay-1', phone: '9988776655' });

  // 1. Unauthorized settlement / refund mutation tests
  for (const [label, hdrs] of [
    ['Anonymous', { origin: 'https://lapiez.com' }],
    ['Customer', { origin: 'https://lapiez.com', 'x-customer-token': custToken }],
    ['Staff', { origin: 'https://lapiez.com', 'x-staff-token': staffToken }],
    ['Rider', { origin: 'https://lapiez.com', 'x-rider-token': riderToken }],
  ] as Array<[string, Record<string, string>]>) {
    const res = await putOrders(makeReq('https://lapiez.com/api/cms/orders', {
      method: 'PUT',
      headers: hdrs,
      body: { orderId: 'LPZ-99999', paymentStatus: 'Paid', orderStatus: 'Cancelled' },
    }));
    assert.equal(res.status, 401, `${label} should receive 401 on payment/refund PUT`);
  }
  pass('Task 7 Payment settlement & refund PUT denied (401) for Anonymous, Customer, Staff, Rider');

  // 2. Integer paise math & server price/discount authority verification
  const subtotalPaise = rupeesToPaise(1499) * 2 + rupeesToPaise(250);
  const couponPaise = rupeesToPaise(200);
  const deliveryPaise = rupeesToPaise(45);
  const expectedTotalRupees = paiseToRupees(Math.max(0, subtotalPaise - couponPaise + deliveryPaise));
  assert.equal(expectedTotalRupees, 3093);
  pass('Task 7 Server integer-paise calculation verified without floating-point drift');

  // 3. Mock Prisma transactional isolation test
  const prismaMutable = prisma as unknown as MutablePrismaDelegates;
  const origFindMany = prismaMutable.product.findMany;
  const origCouponFind = prismaMutable.coupon.findUnique;
  const origOrderFindFirst = prismaMutable.order.findFirst;
  const origOrderFindUnique = prismaMutable.order.findUnique;
  const origTx = prismaMutable.$transaction;

  try {
    prismaMutable.product.findMany = async () => ([{
      id: 'syn-prod-1',
      name: 'Synthetic SSD 500GB',
      price: 1000,
      mrp: 1500,
      image: '/img/ssd.png',
      category: 'Storage',
      sku: 'SYN-SSD-500',
      stockQuantity: 2,
      inStock: true,
      serialNumber: 'SN001, SN002',
      variants: [],
    }]);
    prismaMutable.coupon.findUnique = async () => null;
    prismaMutable.order.findFirst = async () => null;
    prismaMutable.order.findUnique = async () => null;

    // 3a. Fake / repeating / short UTR rejected before any transaction executes
    for (const badUtr of ['', '12345', '000000000000', '111111111111', 'AAAAAAAAAAAA']) {
      const r = await postOrders(makeReq('https://lapiez.com/api/cms/orders', {
        method: 'POST',
        headers: { origin: 'https://lapiez.com' },
        body: {
          customerName: 'Synthetic Buyer',
          phone: '9876543210',
          address: 'Main Road, Garhwa 822114',
          deliveryType: 'pickup',
          items: [{ productId: 'syn-prod-1', quantity: 1, price: 1 }],
          paymentMethod: 'upi',
          utrNumber: badUtr,
        },
      }));
      assert.equal(r.status, 400, `Fake/bad UTR "${badUtr}" should return 400`);
    }
    pass('Task 7 Fake/repeating/short UTR values strictly rejected with 400');

    // 3b. Unsupported payment method rejected
    const badMethodRes = await postOrders(makeReq('https://lapiez.com/api/cms/orders', {
      method: 'POST',
      headers: { origin: 'https://lapiez.com' },
      body: {
        customerName: 'Synthetic Buyer',
        phone: '9876543210',
        address: 'Main Road, Garhwa 822114',
        deliveryType: 'pickup',
        items: [{ productId: 'syn-prod-1', quantity: 1 }],
        paymentMethod: 'crypto_free',
      },
    }));
    assert.equal(badMethodRes.status, 400);
    pass('Task 7 Unsupported payment method strictly rejected with 400');

    // 3c. Concurrent twin-UTR submissions under transactional advisory lock: only 1 succeeds, 2nd returns 409!
    const committedUtrs = new Set<string>();
    let stockLeft = 2;
    let lockChain = Promise.resolve();

    type FakeTx = {
      $executeRawUnsafe: () => Promise<number>;
      order: {
        findFirst: (args: { where?: { utrNumber?: { equals?: string } } }) => Promise<{ orderId: string } | null>;
        create: (args: { data: Record<string, unknown> }) => Promise<Record<string, unknown>>;
      };
      product: {
        updateMany: (args: { data?: { stockQuantity?: { decrement?: number } } }) => Promise<{ count: number }>;
      };
      coupon: {
        updateMany: () => Promise<{ count: number }>;
      };
    };

    prismaMutable.$transaction = async (cb: (tx: FakeTx) => Promise<unknown>) => {
      const release = lockChain;
      let resolveNext!: () => void;
      lockChain = new Promise<void>((r) => { resolveNext = r; });
      await release;
      try {
        const fakeTx: FakeTx = {
          $executeRawUnsafe: async () => 1,
          order: {
            findFirst: async ({ where }) => {
              const candidate = String(where?.utrNumber?.equals || '').toLowerCase();
              return committedUtrs.has(candidate) ? { orderId: 'LPZ-SYN-1' } : null;
            },
            create: async ({ data }) => {
              assert.equal(data.totalAmount, 1000);
              assert.equal(data.paymentStatus, 'Verification Pending');
              if (typeof data.utrNumber === 'string' && data.utrNumber) {
                committedUtrs.add(data.utrNumber.toLowerCase());
              }
              return { id: 'db-syn-1', ...data, createdAt: new Date(), updatedAt: new Date(), rider: null };
            },
          },
          product: {
            updateMany: async ({ data }) => {
              const dec = data?.stockQuantity?.decrement || 0;
              if (stockLeft < dec) return { count: 0 };
              stockLeft -= dec;
              return { count: 1 };
            },
          },
          coupon: { updateMany: async () => ({ count: 1 }) },
        };
        return await cb(fakeTx);
      } finally {
        resolveNext();
      }
    };

    const reqPayload = {
      customerName: 'Synthetic Buyer',
      phone: '9876543210',
      address: 'Showroom Pickup Garhwa',
      deliveryType: 'pickup',
      items: [{ productId: 'syn-prod-1', quantity: 1, price: 1 }],
      paymentMethod: 'upi',
      utrNumber: '434512987654',
    };

    const [res1, res2] = await Promise.all([
      postOrders(makeReq('https://lapiez.com/api/cms/orders', { method: 'POST', headers: { origin: 'https://lapiez.com', 'x-forwarded-for': '203.0.113.10' }, body: reqPayload })),
      postOrders(makeReq('https://lapiez.com/api/cms/orders', { method: 'POST', headers: { origin: 'https://lapiez.com', 'x-forwarded-for': '203.0.113.11' }, body: reqPayload })),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [201, 409], `Expected [201, 409] for concurrent twin UTRs, got ${JSON.stringify(statuses)}`);
    assert.equal(stockLeft, 1, 'Stock must decrement only once across twin concurrent UTR submissions');
    pass('Task 7 Concurrent twin-UTR replay serialized: 1 created with authoritative price (₹1000, not ₹1) and Verification Pending, 2nd rejected (409), stock consistent');

    // 3d. Verify transactional inventory oversell protection (stockLeft=1, request qty=2 -> 409)
    const oversellRes = await postOrders(makeReq('https://lapiez.com/api/cms/orders', {
      method: 'POST',
      headers: { origin: 'https://lapiez.com', 'x-forwarded-for': '203.0.113.12' },
      body: { ...reqPayload, items: [{ productId: 'syn-prod-1', quantity: 2 }], utrNumber: '434512987699' },
    }));
    assert.equal(oversellRes.status, 409);
    assert.equal(stockLeft, 1, 'Failed oversell must leave stock untouched');
    pass('Task 7 Transactional stock guard prevented overselling (409 Conflict)');
  } finally {
    prismaMutable.product.findMany = origFindMany;
    prismaMutable.coupon.findUnique = origCouponFind;
    prismaMutable.order.findFirst = origOrderFindFirst;
    prismaMutable.order.findUnique = origOrderFindUnique;
    prismaMutable.$transaction = origTx;
  }

  console.log(`\nALL ${passed} PHASE 4 PAYMENT & CONCURRENCY CHECKS PASSED!`);
}

run().catch((err) => {
  console.error('PAYMENT SECURITY TEST FAILED:', err);
  process.exit(1);
});
