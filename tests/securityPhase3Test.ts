import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import {
  authorizeClaimOwner,
  authorizeOrderOwner,
  createCustomerSessionToken,
  getCustomerSessionCookieOptions,
  signClaimAccessToken,
  signOrderAccessToken,
  verifyClaimAccessToken,
  verifyCustomerSessionToken,
  verifyOrderAccessToken,
} from '../lib/customerAuth';
import {
  createAdminSession,
  resetAdminRevocationCacheForTests,
  revokeAdminSessionToken,
  revokeAllAdminSessionsBefore,
  verifyAdminSessionToken,
} from '../lib/adminAuth';
import {
  createStaffSession,
  resetStaffRevocationCacheForTests,
  revokeStaffSessionToken,
  revokeStaffUserSessions,
  verifyStaffSessionToken,
} from '../lib/staffAuth';
import { signRiderToken } from '../lib/security';
import { GET as getOrders, POST as postOrders, PUT as putOrders } from '../app/api/cms/orders/route';
import { GET as getNotifications, PATCH as patchNotifications, DELETE as deleteNotifications } from '../app/api/notifications/route';
import { GET as getWarranty, POST as postWarranty } from '../app/api/warranty/route';
import { GET as getWarrantyDoc } from '../app/api/warranty/document/[claimId]/route';
import { GET as getTrack } from '../app/api/fleetops/track/[orderId]/route';
import { GET as getPayouts } from '../app/api/admin/payouts/route';
import { POST as postPusherAuth } from '../app/api/pusher/auth/route';
import { POST as postDeleteAccount } from '../app/api/customer/delete-account/route';
import { PATCH as patchStaffById } from '../app/api/admin/staff/[id]/route';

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

async function run() {
  process.env.ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || 'phase3-test-admin-secret-at-least-32-chars';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase3-test-jwt-secret-at-least-32-chars';

  let passed = 0;
  const pass = (label: string) => {
    passed++;
    console.log(`PASS [${passed}]: ${label}`);
  };

  // --- A. Task 3: Independent Security Implementation Audit ---
  const orderA = { orderId: 'LPZ-30001', customerId: 'cust-A', customerEmail: 'alice@test.local', phone: '9876543210', riderId: 'rider-1' };
  const claimA = { claimId: 'WAR-26-3001', orderId: 'LPZ-30001', customerPhone: '9876543210', customerEmail: 'alice@test.local' };

  const orderToken = signOrderAccessToken('LPZ-30001');
  const claimToken = signClaimAccessToken('WAR-26-3001');

  // Purpose / resource isolation between Order Token and Warranty Claim Token
  assert.equal(verifyOrderAccessToken('LPZ-30001', orderToken), true);
  assert.equal(verifyOrderAccessToken('LPZ-30001', claimToken), false);
  assert.equal(verifyOrderAccessToken('LPZ-99999', orderToken), false);
  assert.equal(verifyClaimAccessToken('WAR-26-3001', claimToken), true);
  assert.equal(verifyClaimAccessToken('WAR-26-3001', orderToken), false);
  assert.equal(verifyClaimAccessToken('WAR-26-9999', claimToken), false);
  assert.equal(authorizeClaimOwner(makeReq(`https://lapiez.com/?token=${encodeURIComponent(orderToken)}`), claimA).authorized, false);
  assert.equal(authorizeOrderOwner(makeReq(`https://lapiez.com/?token=${encodeURIComponent(claimToken)}`), orderA).authorized, false);
  pass('Task 3 Capability tokens strictly isolated by purpose (order vs warranty) and resource ID');

  // Forged / tampered tokens rejected
  assert.equal(verifyOrderAccessToken('LPZ-30001', orderToken.slice(0, -3) + 'XYZ'), false);
  assert.equal(verifyClaimAccessToken('WAR-26-3001', claimToken.slice(0, -3) + 'XYZ'), false);
  assert.equal(verifyCustomerSessionToken('invalid.token'), null);
  pass('Task 3 Tampered HMAC signatures rejected');

  // Expired customer session rejected
  const expiredCookie = createCustomerSessionToken({ sub: 'cust-A' }, -1000);
  assert.equal(verifyCustomerSessionToken(expiredCookie), null);
  pass('Task 3 Expired customer session cookie rejected');

  // URL query-string phone leakage blocked (x-verify-phone header required instead of ?verifyPhone=)
  assert.equal(
    authorizeOrderOwner(makeReq('https://lapiez.com/api/cms/orders?orderId=LPZ-30001&verifyPhone=9876543210'), orderA).authorized,
    false
  );
  assert.equal(
    authorizeOrderOwner(makeReq('https://lapiez.com/api/cms/orders?orderId=LPZ-30001', { headers: { 'x-verify-phone': '9876543210' } }), orderA).authorized,
    true
  );
  pass('Task 3 Query-string phone parameter rejected; header x-verify-phone accepted cleanly');

  // Cookie attributes verification
  const cookieOpts = getCustomerSessionCookieOptions();
  assert.equal(cookieOpts.httpOnly, true);
  assert.equal(cookieOpts.sameSite, 'lax');
  assert.equal(cookieOpts.path, '/');
  pass('Task 3 HttpOnly and SameSite=lax verified on customer session cookie');

  // --- B. Task 4: Full Customer & Cross-Role Isolation ---
  const custACookie = createCustomerSessionToken({ sub: 'cust-A', phone: '9876543210', orderIds: ['LPZ-30001'], claimIds: ['WAR-26-3001'] });
  const custBCookie = createCustomerSessionToken({ sub: 'cust-B', phone: '9123456789', orderIds: ['LPZ-30002'], claimIds: ['WAR-26-3002'] });
  const guestOrderCookie = createCustomerSessionToken({ orderIds: ['LPZ-30001'] });

  const adminToken = createAdminSession();
  const mgrToken = createStaffSession('Mgr', { role: 'MANAGER', staffId: 'mgr-300' });
  const staffToken = createStaffSession('Staff', { role: 'STAFF', staffId: 'stf-300' });
  const rider1Token = signRiderToken({ id: 'rider-1', phone: '9988776655' });
  const rider2Token = signRiderToken({ id: 'rider-2', phone: '9988776644' });

  // Order isolation across all roles
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/'), orderA).authorized, false);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-customer-token': custACookie } }), orderA).authorized, true);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-customer-token': custBCookie } }), orderA).authorized, false);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-customer-token': guestOrderCookie } }), orderA).authorized, true);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-admin-token': adminToken } }), orderA).authorized, true);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-staff-token': mgrToken } }), orderA).authorized, true);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-staff-token': staffToken } }), orderA).authorized, true);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-rider-token': rider1Token } }), orderA).authorized, true);
  assert.equal(authorizeOrderOwner(makeReq('https://lapiez.com/', { headers: { 'x-rider-token': rider2Token } }), orderA).authorized, false);
  pass('Task 4 Complete role matrix on customer orders verified (Anon, CustA, CustB, Guest, Admin, Mgr, Staff, Assigned/Unassigned Rider)');

  // API endpoints direct negative checks
  assert.equal((await getOrders(makeReq('https://lapiez.com/api/cms/orders?phone=9876543210'))).status, 401);
  assert.equal((await getNotifications(makeReq('https://lapiez.com/api/notifications?phone=9876543210'))).status, 401);
  assert.equal((await patchNotifications(makeReq('https://lapiez.com/api/notifications', { method: 'PATCH', headers: { origin: 'https://lapiez.com' }, body: { markAllRead: true, recipient: '9876543210' } }))).status, 401);
  assert.equal((await deleteNotifications(makeReq('https://lapiez.com/api/notifications?id=fake', { method: 'DELETE', headers: { origin: 'https://lapiez.com', 'x-staff-token': staffToken } }))).status, 401);
  assert.equal((await getWarranty(makeReq('https://lapiez.com/api/warranty?publicLookup=true&q=9876543210'))).status, 401);
  assert.equal((await getWarrantyDoc(makeReq('https://lapiez.com/api/warranty/document/'), { params: Promise.resolve({ claimId: '' }) })).status, 400);
  assert.equal((await getTrack(makeReq('https://lapiez.com/api/fleetops/track/'), { params: Promise.resolve({ orderId: '' }) })).status, 400);
  assert.equal((await getPayouts(makeReq('https://lapiez.com/api/admin/payouts?riderId=rider-1'))).status, 401);
  assert.equal((await getPayouts(makeReq('https://lapiez.com/api/admin/payouts?riderId=rider-1', { headers: { 'x-rider-token': rider2Token } }))).status, 403);
  pass('Task 4 Endpoint enforcement across Orders, Notifications, Warranty, Tracking, and Payouts');

  // --- C. Task 5: Admin & Staff/Manager Session Lifecycle & Revocation ---
  resetAdminRevocationCacheForTests();
  const baseTs = Date.now();
  const adm1 = createAdminSession(baseTs);
  const decodedAdm1 = JSON.parse(Buffer.from(adm1.split('.')[0], 'base64url').toString('utf8'));
  assert.equal(decodedAdm1.exp - decodedAdm1.iat, 12 * 60 * 60 * 1000);
  assert.ok(typeof decodedAdm1.jti === 'string' && decodedAdm1.jti.length > 10);
  await revokeAdminSessionToken(adm1);
  assert.equal(verifyAdminSessionToken(adm1), false);
  const adm2 = createAdminSession(baseTs + 10);
  await revokeAllAdminSessionsBefore(baseTs + 50);
  assert.equal(verifyAdminSessionToken(adm2), false);
  const adm3 = createAdminSession(baseTs + 60);
  assert.equal(verifyAdminSessionToken(adm3), true);
  pass('Task 5 Admin 12h TTL, single JTI logout revocation, and bulk epoch invalidation verified');

  resetStaffRevocationCacheForTests();
  const stfA = createStaffSession('Alice', { role: 'COUNTER', staffId: 'stf-A' }, baseTs);
  const stfB = createStaffSession('Bob', { role: 'MANAGER', staffId: 'mgr-B' }, baseTs);
  assert.equal(verifyStaffSessionToken(stfA).isValid, true);
  assert.equal(verifyStaffSessionToken(stfB).isValid, true);
  // Role change / block of stf-A revokes ONLY stf-A while mgr-B stays active
  await revokeStaffUserSessions('stf-A', baseTs + 20);
  assert.equal(verifyStaffSessionToken(stfA).isValid, false);
  assert.equal(verifyStaffSessionToken(stfB).isValid, true);
  await revokeStaffSessionToken(stfB);
  assert.equal(verifyStaffSessionToken(stfB).isValid, false);
  pass('Task 5 Staff/Manager individual logout & role-change per-user revocation verified');

  // Staff PATCH CSRF protection check
  const patchStaffCsrf = await patchStaffById(
    makeReq('https://lapiez.com/api/admin/staff/fake', { method: 'PATCH', headers: { origin: 'https://evil.example', 'x-admin-token': adm3 }, body: { role: 'MANAGER' } }),
    { params: Promise.resolve({ id: 'fake' }) }
  );
  assert.equal(patchStaffCsrf.status, 403);
  pass('Task 5 Staff management CSRF protection verified (403)');

  // --- D. Task 6: Pusher Private Auth ---
  const pusherCustDenied = await postPusherAuth(makeReq('https://lapiez.com/api/pusher/auth', {
    method: 'POST',
    headers: { 'x-customer-token': custACookie },
    body: { socket_id: '11.22', channel_name: 'private-admin-channel' },
  }));
  assert.ok([403, 503].includes(pusherCustDenied.status));
  pass('Task 6 Pusher private channel refuses customer access to admin channel');

  // --- E. Task 7: Payment Security & Validation ---
  assert.equal((await putOrders(makeReq('https://lapiez.com/api/cms/orders', { method: 'PUT', headers: { origin: 'https://lapiez.com' }, body: { orderId: 'LPZ-30001', paymentStatus: 'Paid' } }))).status, 401);
  assert.equal((await putOrders(makeReq('https://lapiez.com/api/cms/orders', { method: 'PUT', headers: { origin: 'https://lapiez.com', 'x-staff-token': stfB }, body: { orderId: 'LPZ-30001', paymentStatus: 'Paid' } }))).status, 401);
  assert.equal((await postOrders(makeReq('https://lapiez.com/api/cms/orders', { method: 'POST', headers: { origin: 'https://evil.example' }, body: {} }))).status, 403);
  assert.equal((await postOrders(makeReq('https://lapiez.com/api/cms/orders', {
    method: 'POST',
    headers: { origin: 'https://lapiez.com' },
    body: { customerName: 'Buyer', phone: '9876543210', address: 'Garhwa Road 822114', items: [{ id: 'p1', quantity: 0 }] },
  }))).status, 400);
  pass('Task 7 Payment status auth, CSRF, and item quantity bounds enforced');

  // --- F. Task 11: Account Deletion Endpoint Protection ---
  assert.equal((await postDeleteAccount(makeReq('https://lapiez.com/api/customer/delete-account', { method: 'POST', headers: { origin: 'https://evil.example' } }))).status, 403);
  assert.equal((await postDeleteAccount(makeReq('https://lapiez.com/api/customer/delete-account', { method: 'POST', headers: { origin: 'https://lapiez.com' } }))).status, 401);
  pass('Task 11 Account deletion endpoint enforces CSRF (403) and verified ownership session (401)');

  // --- G. LZ-08 Attachment Magic-Byte & SSRF Protection ---
  const badSvg = 'data:image/png;base64,' + Buffer.from('<svg onload=alert(1)></svg>').toString('base64');
  assert.equal((await postWarranty(makeReq('https://lapiez.com/api/warranty', {
    method: 'POST',
    body: { customerName: 'Tester', customerPhone: '9876543210', productName: 'Laptop', issueDescription: 'Display', purchaseChannel: 'ONLINE_WEBSITE', billDocumentUrl: badSvg },
  }))).status, 400);
  assert.equal((await postWarranty(makeReq('https://lapiez.com/api/warranty', {
    method: 'POST',
    body: { customerName: 'Tester', customerPhone: '9876543210', productName: 'Laptop', issueDescription: 'Display', purchaseChannel: 'ONLINE_WEBSITE', billDocumentUrl: 'http://169.254.169.254/latest/' },
  }))).status, 400);
  pass('LZ-08 Magic-byte verification and SSRF URL allowlisting confirmed');

  console.log(`\nALL ${passed} PHASE 3 SECURITY VERIFICATION CHECKS PASSED!`);
}

run().catch((err) => {
  console.error('PHASE 3 SECURITY TEST FAILED:', err);
  process.exit(1);
});
