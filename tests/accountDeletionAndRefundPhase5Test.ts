import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST as postDeleteAccount } from '../app/api/customer/delete-account/route';
import { POST as postReturns, PATCH as patchReturns } from '../app/api/ops/returns/route';
import { PUT as putOrders } from '../app/api/cms/orders/route';
import { prisma } from '../lib/prisma';
import { createCustomerSessionToken } from '../lib/customerAuth';
import { createAdminSession } from '../lib/adminAuth';
import { createStaffSession } from '../lib/staffAuth';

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

type MutablePrisma = {
  customPage: { findUnique: unknown; upsert: unknown };
  auditLog: { create: unknown };
  order: { findFirst: unknown; findUnique: unknown };
  returnRequest: { findFirst: unknown; findUnique: unknown; create: unknown; update: unknown };
  product: { updateMany: unknown };
  $transaction: unknown;
};

async function run() {
  process.env.ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || 'phase5-test-admin-secret-at-least-32-chars';

  let passed = 0;
  const pass = (msg: string) => {
    passed++;
    console.log(`PASS [${passed}]: ${msg}`);
  };

  const prismaMutable = prisma as unknown as MutablePrisma;
  const origPageFind = prismaMutable.customPage.findUnique;
  const origPageUpsert = prismaMutable.customPage.upsert;
  const origAuditCreate = prismaMutable.auditLog.create;
  const origOrderFindFirst = prismaMutable.order.findFirst;
  const origReturnFindFirst = prismaMutable.returnRequest.findFirst;
  const origReturnFindUnique = prismaMutable.returnRequest.findUnique;
  const origTx = prismaMutable.$transaction;

  try {
    // --- A. Task 5: Account Deletion Synthetic Flow & GST Retention Verification ---
    const auditLogs: Array<Record<string, unknown>> = [];
    let savedQueuePayload = '';
    prismaMutable.customPage.findUnique = async () => null;
    prismaMutable.customPage.upsert = async ({ update }: { update: { content: string } }) => {
      savedQueuePayload = update.content;
      return { content: savedQueuePayload };
    };
    prismaMutable.auditLog.create = async ({ data }: { data: Record<string, unknown> }) => {
      auditLogs.push(data);
      return data;
    };

    const custToken = createCustomerSessionToken({ sub: 'syn-cust-del-1', email: 'syn@example.com', phone: '9876543210' });
    const delRes = await postDeleteAccount(
      makeReq('https://lapiez.com/api/customer/delete-account', {
        method: 'POST',
        headers: { origin: 'https://lapiez.com', 'x-customer-token': custToken, 'x-forwarded-for': '198.51.100.41' },
        body: { reason: 'Synthetic Play compliance deletion verification' },
      })
    );
    assert.equal(delRes.status, 200);
    const delJson = await delRes.json();
    assert.equal(delJson.success, true);
    assert.match(String(delJson.message), /18% GST/i);
    assert.ok(savedQueuePayload.includes('RECORDED_FOR_PROCESSING'));
    assert.ok(auditLogs.some((a) => a.action === 'CUSTOMER_ACCOUNT_DELETION_REQUESTED'));
    const setCookieHeader = delRes.headers.get('set-cookie') || '';
    assert.match(setCookieHeader, /ls_customer_session_v2=;/);
    assert.match(setCookieHeader, /Max-Age=0/);
    pass('Task 5 Verified customer account deletion flow records audit request, preserves GST retention notice, and clears cookie');

    // --- B. Task 9: Refund Authorization, Duplicate Return Prevention & Stock Reactivation Safety ---
    const staffToken = createStaffSession('Staff Counter', { role: 'COUNTER', staffId: 'stf-ret-1' });
    const adminToken = createAdminSession();

    // Staff denied return/refund creation and approval (403)
    const staffPostRet = await postReturns(
      makeReq('https://lapiez.com/api/ops/returns', {
        method: 'POST',
        headers: { origin: 'https://lapiez.com', 'x-staff-token': staffToken },
        body: { orderId: 'LPZ-50001', reason: 'Defective', returnType: 'RETURN' },
      })
    );
    assert.ok([401, 403].includes(staffPostRet.status));
    pass('Task 9 Non-manager Staff blocked from return/refund creation');

    // Duplicate non-rejected return request for same order blocked with 409
    prismaMutable.order.findFirst = async () => ({ id: 'o-50001', orderId: 'LPZ-50001', orderStatus: 'Delivered', totalAmount: 2500, itemsJson: '[]', customerName: 'Syn', phone: '9876543210' });
    prismaMutable.returnRequest.findFirst = async () => ({ returnNumber: 'RET-111111', status: 'REQUESTED' });
    const dupRetRes = await postReturns(
      makeReq('https://lapiez.com/api/ops/returns', {
        method: 'POST',
        headers: { origin: 'https://lapiez.com', 'x-admin-token': adminToken },
        body: { orderId: 'LPZ-50001', reason: 'Duplicate refund attempt', returnType: 'RETURN' },
      })
    );
    assert.equal(dupRetRes.status, 409);
    pass('Task 9 Duplicate active return/refund creation for same order rejected with 409');

    // Double-approval / re-settlement on already APPROVED return blocked with 409
    prismaMutable.returnRequest.findUnique = async () => ({ id: 'ret-1', returnNumber: 'RET-111111', orderId: 'LPZ-50001', status: 'APPROVED', refundAmount: 2500 });
    const doubleApproveRes = await patchReturns(
      makeReq('https://lapiez.com/api/ops/returns', {
        method: 'PATCH',
        headers: { origin: 'https://lapiez.com', 'x-admin-token': adminToken },
        body: { id: 'ret-1', action: 'approve' },
      })
    );
    assert.equal(doubleApproveRes.status, 409);
    pass('Task 9 Double-approval / re-settlement on finalized return rejected with 409');

    // Stock reactivation of a Cancelled/restored order aborts (409) when inventory is unavailable
    prismaMutable.$transaction = async (cb: (tx: unknown) => Promise<unknown>) => {
      const fakeTx = {
        order: {
          findUnique: async () => ({
            id: 'ord-50002',
            orderId: 'LPZ-50002',
            orderStatus: 'Cancelled',
            paymentStatus: 'Pending Payment',
            inventoryStatus: 'restored',
            itemsJson: JSON.stringify([{ productId: 'prod-1', quantity: 5 }]),
            address: 'Garhwa',
          }),
        },
        product: {
          updateMany: async () => ({ count: 0 }),
        },
      };
      return cb(fakeTx);
    };
    const reactivateFail = await putOrders(
      makeReq('https://lapiez.com/api/cms/orders', {
        method: 'PUT',
        headers: { origin: 'https://lapiez.com', 'x-admin-token': adminToken },
        body: { orderId: 'LPZ-50002', orderStatus: 'Confirmed' },
      })
    );
    assert.equal(reactivateFail.status, 409);
    pass('Task 9 Reactivating restored/cancelled order with insufficient stock aborts atomically (409)');
  } finally {
    prismaMutable.customPage.findUnique = origPageFind;
    prismaMutable.customPage.upsert = origPageUpsert;
    prismaMutable.auditLog.create = origAuditCreate;
    prismaMutable.order.findFirst = origOrderFindFirst;
    prismaMutable.returnRequest.findFirst = origReturnFindFirst;
    prismaMutable.returnRequest.findUnique = origReturnFindUnique;
    prismaMutable.$transaction = origTx;
  }

  console.log(`\nALL ${passed} PHASE 5 ACCOUNT DELETION & REFUND RECONCILIATION CHECKS PASSED!`);
}

run().catch((err) => {
  console.error('PHASE 5 CHECK FAILED:', err);
  process.exit(1);
});
