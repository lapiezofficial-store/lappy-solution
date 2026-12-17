import { after, NextResponse } from 'next/server';
import { createHash, randomBytes } from 'node:crypto';
import { prisma, sanitizeDbErrorMessage } from '@/lib/prisma';
import { hasManagerOrAdminSession, hasStaffOrAdminSession } from '@/lib/staffAuth';
import { resolveAuthenticatedActor, writeAuditLog } from '@/lib/rbac';
import {
  authorizeOrderOwner,
  getVerifiedCustomerSession,
  mergeAndSetCustomerSessionCookie,
  normalizePhone10,
  signCheckoutUpiToken,
  signOrderAccessToken,
  verifyCheckoutUpiToken,
} from '@/lib/customerAuth';
import { INITIAL_COUPONS, Coupon, calculateCouponDiscount } from '@/data/coupons';
import { broadcastOrderLifecycleEvent, notifyAdminOnNewOrder, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import { calculateDeliveryFee, saveDeliverySettings } from '@/lib/deliveryService';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import {
  computeAuthoritativeCartDelivery,
  geocodeCustomerAddress,
  getOrInitDeliveryConfig,
  getRoadDistanceKm,
} from '@/lib/smartDeliveryDb';
import { paiseToRupees, rupeesToPaise } from '@/lib/smartDeliveryEngine';
import { generateQrDataUrl, OFFICIAL_UPI_ID, resolveUpiMerchant } from '@/lib/upiPayment';
import type { CheckoutUpiPayment } from '@/lib/upiPayment';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const orderIpRateLimitStore = new Map<string, RateLimitRecord>();
const MAX_ORDERS_PER_IP = 15;
const IP_WINDOW_MS = 15 * 60 * 1000;
const MAX_ORDERS_PER_PHONE_DB = 8;
const PHONE_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

function checkIpRateLimit(ip: string): { isBlocked: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (orderIpRateLimitStore.size > 1000) {
    for (const [key, record] of orderIpRateLimitStore.entries()) {
      if (record.resetAt <= now) orderIpRateLimitStore.delete(key);
    }
  }

  const record = orderIpRateLimitStore.get(ip);
  if (!record || record.resetAt <= now) {
    return { isBlocked: false, retryAfterSeconds: 0 };
  }

  if (record.count >= MAX_ORDERS_PER_IP) {
    const retryAfterSeconds = Math.ceil((record.resetAt - now) / 1000);
    return { isBlocked: true, retryAfterSeconds };
  }

  return { isBlocked: false, retryAfterSeconds: 0 };
}

function recordOrderIpAttempt(ip: string) {
  const now = Date.now();
  const record = orderIpRateLimitStore.get(ip);
  if (!record || record.resetAt <= now) {
    orderIpRateLimitStore.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
  } else {
    record.count += 1;
  }
}

const toClientOrder = (order: { itemsJson: string; address?: string } & Record<string, unknown>) => {
  let items: unknown[] = [];
  try {
    const parsed = JSON.parse(order.itemsJson);
    items = Array.isArray(parsed) ? parsed : [];
  } catch {}
  const rest = Object.fromEntries(Object.entries(order).filter(([key]) => key !== 'itemsJson'));

  let pickupHandedBy = '';
  if (typeof order.address === 'string' && (order.address.includes('Handed Over By:') || order.address.includes('Sold By:'))) {
    const match = order.address.match(/(?:Handed Over By|Sold By):\s*([^•\n]+)/i);
    if (match) pickupHandedBy = match[1].trim();
  }

  let approvedBy = '';
  if (typeof order.address === 'string' && order.address.includes('Approved By:')) {
    const match = order.address.match(/Approved By:\s*([^•\n]+)/i);
    if (match) approvedBy = match[1].trim();
  }
  if (approvedBy === 'Jay Prakash Chaubey' || approvedBy === 'Jay Prakash') {
    approvedBy = 'Lapiez';
  }

  const itemsSum = items.reduce((sum: number, it: any) => {
    const p = Number(it?.price || 0);
    const q = Number(it?.quantity || 1);
    return sum + (Number.isFinite(p) && Number.isFinite(q) ? p * q : 0);
  }, 0);
  const rawSubtotal = Number(order.subtotalAmount || 0) || itemsSum;
  const rawDiscount = Number(order.couponDiscount || 0);
  const rawTotal = Number(order.totalAmount || 0);
  let deliveryBreakdown: any = null;
  if (typeof order.deliveryBreakdownJson === 'string' && order.deliveryBreakdownJson.trim()) {
    try {
      deliveryBreakdown = JSON.parse(order.deliveryBreakdownJson);
    } catch {}
  }
  const storedDelivery = typeof order.deliveryFee === 'number' && order.deliveryFee > 0
    ? order.deliveryFee
    : Number(deliveryBreakdown?.finalDeliveryChargePaise || 0) > 0
      ? Math.round(Number(deliveryBreakdown.finalDeliveryChargePaise) / 100)
      : null;
  const deliveryFee = storedDelivery ?? (rawSubtotal > 0 ? Math.max(0, Math.round(rawTotal - Math.max(0, rawSubtotal - rawDiscount))) : 0);

  return { ...rest, subtotalAmount: rawSubtotal, items, pickupHandedBy, approvedBy, deliveryFee, deliveryBreakdown };
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orderId = searchParams.get('orderId');
  const customerPhone = searchParams.get('phone');
  const customerId = searchParams.get('customerId');

  // Single order lookup (e.g. order confirmation, public tracking)
  if (orderId) {
    const cleanId = orderId.trim();
    try {
      const order = await prisma.order.findUnique({
        where: { orderId: cleanId },
        include: {
          rider: {
            select: {
              id: true,
              riderCode: true,
              name: true,
              phone: true,
              vehicleType: true,
              vehicleNumber: true,
              isOnline: true,
              currentLat: true,
              currentLng: true,
              lastLocationText: true,
            },
          },
        },
      });
      if (!order) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      }
      const ownership = authorizeOrderOwner(request, order);
      if (!ownership.authorized) {
        return NextResponse.json(
          { error: 'Unauthorized to access this order.' },
          { status: ownership.hasAnyCredentials ? 403 : 401 }
        );
      }
      const res = NextResponse.json({ order: toClientOrder(order) });
      if (ownership.actor === 'TOKEN' || ownership.actor === 'POSSESSION') {
        mergeAndSetCustomerSessionCookie(res, request, { addOrderId: order.orderId });
      }
      return res;
    } catch (error) {
      console.error('Error fetching order by ID:', error);
      return NextResponse.json({ error: 'Failed to fetch order' }, { status: 500 });
    }
  }

  // Customer order lookup by phone or customerId (verified server session or staff/admin only)
  if (customerPhone || customerId) {
    try {
      const staffSession = hasStaffOrAdminSession(request);
      const custSession = getVerifiedCustomerSession(request);

      if (!staffSession.authorized && !custSession) {
        return NextResponse.json(
          { error: 'Authentication required to view customer orders.' },
          { status: 401 }
        );
      }

      const orFilters: any[] = [];
      if (staffSession.authorized) {
        const cleanPhone = normalizePhone10(customerPhone);
        if (cleanPhone) orFilters.push({ phone: { contains: cleanPhone } });
        if (customerId) orFilters.push({ customerId });
      } else if (custSession) {
        if (Array.isArray(custSession.orderIds) && custSession.orderIds.length > 0) {
          orFilters.push({ orderId: { in: custSession.orderIds } });
        }
        if (custSession.sub) {
          orFilters.push({ customerId: custSession.sub });
        }
        if (custSession.phone) {
          orFilters.push({ phone: { contains: normalizePhone10(custSession.phone) } });
        }
        if (custSession.email) {
          orFilters.push({ customerEmail: { equals: custSession.email, mode: 'insensitive' } });
        }
      }

      if (orFilters.length === 0) {
        return NextResponse.json({ orders: [] });
      }

      const orders = await prisma.order.findMany({
        where: { OR: orFilters },
        orderBy: { createdAt: 'desc' },
        include: {
          rider: {
            select: {
              id: true,
              riderCode: true,
              name: true,
              phone: true,
              vehicleType: true,
              vehicleNumber: true,
              isOnline: true,
              currentLat: true,
              currentLng: true,
              lastLocationText: true,
            },
          },
        },
      });
      return NextResponse.json({ orders: orders.map(toClientOrder) });
    } catch (error) {
      console.error('Error fetching customer orders:', error);
      return NextResponse.json({ error: 'Failed to fetch customer orders' }, { status: 500 });
    }
  }

  // Bulk order list requires manager or admin session
  if (!hasManagerOrAdminSession(request).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const orders = await prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        rider: {
          select: {
            id: true,
            riderCode: true,
            name: true,
            phone: true,
            vehicleType: true,
            vehicleNumber: true,
            isOnline: true,
            currentLat: true,
            currentLng: true,
            lastLocationText: true,
          },
        },
      },
    });
    return NextResponse.json({ orders: orders.map(toClientOrder) });
  } catch (error) {
    console.error('Error fetching orders:', error);
    return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
  }
}

function checkoutOrderResponse(request: Request, order: Parameters<typeof toClientOrder>[0] & { orderId: string }, status: number) {
  const response = NextResponse.json({
    success: true,
    order: toClientOrder(order),
    orderAccessToken: signOrderAccessToken(order.orderId),
  }, { status });
  mergeAndSetCustomerSessionCookie(response, request, { addOrderId: order.orderId });
  return response;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const prepareUpi = body.action === 'prepare_upi';
    // 1. IP-level rate limiting
    const clientIp = `${prepareUpi ? 'upi:' : ''}${getClientIp(request)}`;
    const ipLimit = checkIpRateLimit(clientIp);
    if (ipLimit.isBlocked) {
      return NextResponse.json(
        { error: `Too many order attempts from your network. Please try again in ${ipLimit.retryAfterSeconds} seconds.` },
        {
          status: 429,
          headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) },
        }
      );
    }

    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const rawPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const phone = rawPhone.replace(/\D/g, '').slice(-10); // Standardize 10-digit Indian phone
    const address = typeof body.address === 'string' ? body.address.trim() : '';
    const requestedItems = Array.isArray(body.items) ? body.items : [];

    if (!customerName || customerName.length < 2 || customerName.length > 100) {
      return NextResponse.json({ error: 'Please enter a valid customer name (2-100 characters).' }, { status: 400 });
    }

    if (!phone || !/^[6-9]\d{9}$/.test(phone)) {
      return NextResponse.json({ error: 'Please enter a valid 10-digit Indian mobile number.' }, { status: 400 });
    }

    if (!address || address.length < 5) {
      return NextResponse.json({ error: 'Please enter a valid delivery or showroom pickup address.' }, { status: 400 });
    }
    const safeInputAddress = address.slice(0, 295);
    const rawMethod = String(body.paymentMethod || '').toLowerCase();
    const isUpi = rawMethod.includes('upi');
    const submittedUpi = body.upiPayment;
    const rawOrderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    const upiOrderId = /^LPZ-[A-F0-9]{20}$/.test(rawOrderId);
    const utrNumber = typeof body.utrNumber === 'string' ? body.utrNumber.trim() : null;

    if (requestedItems.length === 0 || requestedItems.length > 25) {
      return NextResponse.json({ error: 'Order must contain between 1 and 25 items.' }, { status: 400 });
    }

    // 3. Item, variant, and quantity validation (never trusting client prices/weights/dimensions)
    const lineRequests: Array<{ productId: string; variantId: string | null; quantity: number }> = [];
    const quantities = new Map<string, number>();
    for (const item of requestedItems) {
      const id = typeof item?.productId === 'string' ? item.productId : item?.id;
      const variantId = typeof item?.variantId === 'string' && item.variantId.trim() ? item.variantId.trim() : null;
      const quantity = Number(item?.quantity);
      if (typeof id !== 'string' || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        return NextResponse.json({ error: 'Invalid order item quantity. Maximum 10 units per item.' }, { status: 400 });
      }
      lineRequests.push({ productId: id, variantId, quantity });
      quantities.set(id, (quantities.get(id) ?? 0) + quantity);
    }

    const paymentFingerprint = (reference: string, amountPaise: number) => createHash('sha256').update(JSON.stringify([
      reference, amountPaise, rawMethod, customerName, phone, safeInputAddress, body.deliveryType,
      body.deliveryQuoteId, body.couponCode, body.customerLat, body.customerLng, body.distanceKm,
      body.pincode, body.city, lineRequests,
    ])).digest('hex');

    if (prepareUpi && !isUpi) {
      return NextResponse.json({ error: 'Choose UPI to generate a payment request.' }, { status: 400 });
    }

    const hasUpiPayment = Boolean(submittedUpi || upiOrderId);
    if (!prepareUpi && hasUpiPayment) {
      if (!isUpi || !upiOrderId || !Number.isSafeInteger(submittedUpi?.amountPaise) || submittedUpi.amountPaise <= 0 ||
          typeof submittedUpi.token !== 'string' || submittedUpi.token.length > 300 ||
          !verifyCheckoutUpiToken(paymentFingerprint(rawOrderId, submittedUpi.amountPaise), submittedUpi.token)) {
        return NextResponse.json({ error: 'This payment request is invalid or has expired. If you already paid, contact the store with your UPI reference.' }, { status: 400 });
      }

      const completedOrder = await prisma.order.findUnique({ where: { orderId: rawOrderId } });
      if (completedOrder) {
        if (completedOrder.phone !== phone || !utrNumber || completedOrder.utrNumber?.toUpperCase() !== utrNumber.toUpperCase()) {
          return NextResponse.json({ error: 'This payment request was already submitted.' }, { status: 409 });
        }
        return checkoutOrderResponse(request, completedOrder, 200);
      }
    }

    const recentOrdersByPhone = await prisma.order.count({
      where: { phone: { contains: phone }, createdAt: { gte: new Date(Date.now() - PHONE_WINDOW_MS) } },
    });
    if (recentOrdersByPhone >= MAX_ORDERS_PER_PHONE_DB) {
      return NextResponse.json(
        { error: 'Too many orders placed with this phone number. Please wait 15 minutes before placing a new order.' },
        { status: 429, headers: { 'Retry-After': '900' } },
      );
    }

    const products = await prisma.product.findMany({
      where: { id: { in: [...quantities.keys()] }, status: 'active', inStock: true },
      include: { variants: true },
    });

    if (products.length !== quantities.size) {
      return NextResponse.json({ error: 'One or more selected products are unavailable or discontinued.' }, { status: 409 });
    }

    for (const product of products) {
      const requestedQty = quantities.get(product.id) ?? 0;
      if (product.stockQuantity < requestedQty) {
        return NextResponse.json({ error: `Insufficient stock for "${product.name}". Available: ${product.stockQuantity}` }, { status: 409 });
      }
    }

    // Recalculate trusted gross subtotal strictly from database product/variant prices in integer paise
    const serialAllocations = new Map<string, { assigned: string[]; remaining: string[] }>();
    for (const product of products) {
      const requestedQty = quantities.get(product.id) ?? 0;
      const rawSerials = (product.serialNumber || '')
        .split(/[\n,;]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const assigned = rawSerials.slice(0, requestedQty);
      const remaining = rawSerials.slice(requestedQty);
      serialAllocations.set(product.id, { assigned, remaining });
    }

    const items = lineRequests.map((reqLine) => {
      const product = products.find((p) => p.id === reqLine.productId)!;
      const variant = reqLine.variantId
        ? product.variants.find((v) => v.id === reqLine.variantId)
        : undefined;
      const effectivePrice = variant?.price ?? product.price;
      const allocation = serialAllocations.get(product.id);
      const assigned = allocation?.assigned || [];
      const assignedStr = assigned.join(', ');

      return {
        id: product.id,
        productId: product.id,
        variantId: variant?.id || null,
        variantName: variant?.name || null,
        name: variant?.name ? `${product.name} (${variant.name})` : product.name,
        price: effectivePrice,
        quantity: reqLine.quantity,
        image: product.image,
        category: product.category,
        sku: variant?.sku || product.sku,
        serialNumber: assignedStr || undefined,
        serialNumbers: assigned.length > 0 ? assigned : undefined,
      };
    });
    const subtotalPaise = items.reduce((total, item) => total + rupeesToPaise(item.price) * item.quantity, 0);
    const subtotalAmount = paiseToRupees(subtotalPaise);

    // Validate coupon if provided
    let finalCouponCode: string | null = null;
    let finalCouponDiscount = 0;
    let couponUsageLimit: number | null = null;
    const requestedCoupon = typeof body.couponCode === 'string' ? body.couponCode.trim().toUpperCase() : null;

    if (requestedCoupon) {
      // Check in database first
      const dbCoupon = await prisma.coupon.findUnique({
        where: { code: requestedCoupon },
      }).catch(() => null);

      if (dbCoupon) {
        const couponObj: Coupon = {
          id: dbCoupon.id,
          code: dbCoupon.code,
          title: dbCoupon.title,
          discountType: dbCoupon.discountType === 'fixed' ? 'fixed' : 'percentage',
          discountValue: dbCoupon.discountValue,
          minOrder: dbCoupon.minOrder,
          maxDiscount: dbCoupon.maxDiscount ?? undefined,
          audience: (dbCoupon.audience === 'premium' ? 'premium' : dbCoupon.audience === 'normal' ? 'normal' : 'all'),
          description: dbCoupon.description || '',
          isActive: dbCoupon.isActive,
          validUntil: dbCoupon.validUntil || undefined,
          usageLimit: dbCoupon.usageLimit ?? undefined,
          timesUsed: dbCoupon.timesUsed,
        };
        const validation = calculateCouponDiscount(couponObj, subtotalAmount);
        if (validation.isValid) {
          finalCouponCode = dbCoupon.code;
          finalCouponDiscount = validation.discountAmount;
          couponUsageLimit = dbCoupon.usageLimit ?? null;
        }
      } else {
        // Fallback to static initial coupons
        const staticCoupon = INITIAL_COUPONS.find((c) => c.code === requestedCoupon);
        if (staticCoupon) {
          const validation = calculateCouponDiscount(staticCoupon, subtotalAmount);
          if (validation.isValid) {
            finalCouponCode = staticCoupon.code;
            finalCouponDiscount = validation.discountAmount;
          }
        }
      }
    }

    const isCod = rawMethod.includes('cod') || rawMethod.includes('cash') || rawMethod.includes('pickup') || rawMethod.includes('counter');
    const isNetbanking = rawMethod.includes('netbanking') || rawMethod.includes('bank');

    if (!isUpi && !isCod && !isNetbanking) {
      return NextResponse.json({ error: 'Unsupported payment method. Please select UPI QR or Cash on Counter/Delivery.' }, { status: 400 });
    }

    const pickupHandedBy = typeof body.pickupHandedBy === 'string' ? body.pickupHandedBy.trim() : '';
    let finalAddress = safeInputAddress;
    if (pickupHandedBy && !finalAddress.includes('Handed Over By:')) {
      finalAddress = `${finalAddress} • Handed Over By: ${pickupHandedBy}`.slice(0, 350);
    }

    const isPickup =
      body.deliveryType === 'pickup' ||
      rawMethod.includes('pickup') ||
      rawMethod.includes('counter') ||
      finalAddress.toLowerCase().includes('pickup');

    // Authoritative Smart Product-Based Delivery Validation & Integer Paise Total
    let deliveryFeePaise = 0;
    let verifiedQuoteId: string | null = null;
    let deliverySnapshot: Record<string, any> | null = null;

    if (!isPickup) {
      const requestedQuoteId = typeof body.deliveryQuoteId === 'string' && body.deliveryQuoteId.trim()
        ? body.deliveryQuoteId.trim()
        : null;

      if (requestedQuoteId) {
        const quote = await prisma.deliveryQuote.findUnique({ where: { id: requestedQuoteId } });
        if (!quote) {
          return NextResponse.json({ error: 'Delivery quote expired or invalid. Please refresh delivery quote.' }, { status: 400 });
        }
        if (quote.status === 'USED') {
          return NextResponse.json({ error: 'This delivery quote has already been used for an order.' }, { status: 409 });
        }
        if (quote.requiresManualQuotation) {
          if (quote.status !== 'CONFIRMED') {
            return NextResponse.json(
              { error: 'Manual delivery quotation requires customer confirmation of the admin-quoted delivery amount before order placement.' },
              { status: 400 }
            );
          }
        } else if ((prepareUpi || !hasUpiPayment) && new Date(quote.expiresAt).getTime() < Date.now()) {
          return NextResponse.json(
            { error: 'Delivery quote has expired. Please recalculate delivery charges before paying.' },
            { status: 409 }
          );
        }

        // Verify quoted cart items & quantities match exactly so tampered carts cannot reuse an old quote
        let quotedItems: Array<{ productId: string; variantId?: string | null; quantity: number }> = [];
        try {
          quotedItems = JSON.parse(quote.itemsSnapshotJson);
        } catch {}
        const reqSig = lineRequests
          .map((l) => `${l.productId}:${l.variantId || ''}:${l.quantity}`)
          .sort()
          .join('|');
        const quoteSig = quotedItems
          .map((q) => `${q.productId}:${q.variantId || ''}:${q.quantity}`)
          .sort()
          .join('|');

        if (reqSig !== quoteSig) {
          return NextResponse.json(
            { error: 'Cart items or quantities changed since your delivery quote. Please recalculate delivery.' },
            { status: 409 }
          );
        }

        verifiedQuoteId = quote.id;
        deliveryFeePaise = quote.finalDeliveryChargePaise;
        deliverySnapshot = {
          quoteId: quote.id,
          quoteNumber: quote.quoteNumber,
          selectedVehicleName: quote.selectedVehicleName,
          tripCount: quote.tripCount,
          roadDistanceKm: quote.roadDistanceKm,
          distanceSource: quote.distanceSource,
          totalActualWeightKg: quote.totalActualWeightKg,
          totalVolumetricWeightKg: quote.totalVolumetricWeightKg,
          chargeableWeightKg: quote.chargeableWeightKg,
          distanceChargePaise: quote.distanceChargePaise,
          weightChargePaise: quote.weightChargePaise,
          handlingChargePaise: quote.handlingChargePaise,
          packagingChargePaise: quote.packagingChargePaise,
          sizeSurchargePaise: quote.sizeSurchargePaise,
          finalDeliveryChargePaise: quote.finalDeliveryChargePaise,
          manualQuoted: quote.requiresManualQuotation,
        };
      } else {
        // Compute fresh authoritative quote on backend if client did not submit a deliveryQuoteId
        const config = await getOrInitDeliveryConfig();
        let custLat = Number(body.customerLat ?? body.lat);
        let custLng = Number(body.customerLng ?? body.lng);
        let roadKm = Number(body.distanceKm);
        let distanceSource = 'ors';

        if (!(Number.isFinite(custLat) && Number.isFinite(custLng) && Math.abs(custLat) > 0 && Math.abs(custLng) > 0)) {
          const geo = await geocodeCustomerAddress(finalAddress, body.pincode, body.city);
          if (geo) {
            custLat = geo.lat;
            custLng = geo.lng;
          }
        }
        if (Number.isFinite(custLat) && Number.isFinite(custLng) && Math.abs(custLat) > 0 && Math.abs(custLng) > 0) {
          const road = await getRoadDistanceKm(config.storeLat, config.storeLng, custLat, custLng);
          roadKm = road.distanceKm;
          distanceSource = road.source;
        } else if (!Number.isFinite(roadKm) || roadKm < 0) {
          roadKm = 2;
        }

        const smart = await computeAuthoritativeCartDelivery({
          items: lineRequests,
          roadDistanceKm: roadKm,
        });
        if (!smart.success) {
          return NextResponse.json(
            { error: smart.errorMessage || 'Unable to compute shipping charges.' },
            { status: 400 }
          );
        }
        if (smart.requiresManualQuotation) {
          return NextResponse.json(
            { error: smart.manualQuotationReason || 'This order requires a manual delivery quotation before checkout.' },
            { status: 400 }
          );
        }

        deliveryFeePaise = smart.chargesPaise.finalDeliveryChargePaise;
        deliverySnapshot = {
          selectedVehicleName: smart.selectedVehicle?.name || null,
          tripCount: smart.selectedVehicle?.tripCount || 1,
          roadDistanceKm: smart.roadDistanceKm,
          distanceSource,
          totalActualWeightKg: smart.metrics.totalActualWeightKg,
          totalVolumetricWeightKg: smart.metrics.totalVolumetricWeightKg,
          chargeableWeightKg: smart.metrics.chargeableWeightKg,
          breakdownLines: smart.breakdownLines,
          finalDeliveryChargePaise: smart.chargesPaise.finalDeliveryChargePaise,
        };
      }
    }

    const couponDiscountPaise = rupeesToPaise(finalCouponDiscount);
    const totalPayablePaise = Math.max(0, subtotalPaise - couponDiscountPaise + deliveryFeePaise);
    const deliveryFee = paiseToRupees(deliveryFeePaise);
    const totalAmount = paiseToRupees(totalPayablePaise);

    if (prepareUpi) {
      if (totalPayablePaise <= 0) {
        return NextResponse.json({ error: 'Choose a cash payment option for a zero-total order.' }, { status: 400 });
      }
      const orderId = `LPZ-${randomBytes(10).toString('hex').toUpperCase()}`;
      const { upiId, upiUri } = resolveUpiMerchant(OFFICIAL_UPI_ID, null, totalAmount, `Lapiez Order ${orderId}`, orderId);
      const payment: CheckoutUpiPayment = {
        orderId,
        amount: totalAmount,
        upiId,
        upiUri,
        qrCode: await generateQrDataUrl(upiUri, 350),
        expiresAt: Date.now() + 10 * 60 * 1000,
        token: signCheckoutUpiToken(paymentFingerprint(orderId, totalPayablePaise)),
      };
      recordOrderIpAttempt(clientIp);
      return NextResponse.json({ payment }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (hasUpiPayment && totalPayablePaise !== submittedUpi.amountPaise) {
      return NextResponse.json({ error: 'The order total changed. If you already paid, contact the store with your UPI reference before paying again.' }, { status: 409 });
    }

    if (isUpi && (!utrNumber || !/^[A-Za-z0-9-]{6,40}$/.test(utrNumber) || /^(.)\1+$/.test(utrNumber))) {
      return NextResponse.json({ error: 'Please enter a valid UPI transaction reference (UTR / Reference number).' }, { status: 400 });
    }

    // Generate or validate canonical unique order ID on server (prevents P2002 collision on retries/drafts)
    let orderId = /^(LPZ|LS)-[A-Za-z0-9-]{4,40}$/.test(rawOrderId)
      ? rawOrderId
      : `LPZ-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const existingOrderWithId = !hasUpiPayment && await prisma.order.findUnique({ where: { orderId }, select: { id: true } });
    if (existingOrderWithId) {
      orderId = `LPZ-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const resolvedPaymentMethod = isUpi
      ? (isPickup ? 'Store Pickup (Online UPI QR)' : 'UPI QR (GPay / PhonePe / Paytm)')
      : (isPickup ? 'Store Pickup (Cash at Counter)' : (isCod ? 'Cash on Delivery (COD)' : 'NetBanking'));

    const order = await prisma.$transaction(async (tx) => {
      // Transactional advisory lock & UTR reuse re-check prevents concurrent duplicate-UTR orders
      if (isUpi && utrNumber) {
        await tx.$executeRawUnsafe(
          `SELECT pg_advisory_xact_lock(hashtext($1))`,
          `utr:${utrNumber.toLowerCase()}`
        );
        const dupUtr = await tx.order.findFirst({
          where: {
            utrNumber: { equals: utrNumber, mode: 'insensitive' },
          },
        });
        if (dupUtr) {
          if (hasUpiPayment && dupUtr.orderId === orderId && dupUtr.phone === phone) {
            return { order: dupUtr, created: false };
          }
          throw new Error('DUPLICATE_UTR');
        }
      }

      if (verifiedQuoteId && hasUpiPayment) {
        const quoteUsage = await tx.deliveryQuote.updateMany({
          where: { id: verifiedQuoteId, status: { not: 'USED' }, finalDeliveryChargePaise: deliveryFeePaise },
          data: { status: 'USED' },
        });
        if (quoteUsage.count !== 1) throw new Error('DELIVERY_QUOTE_CHANGED');
      }

      // Atomic inventory deduction with concurrency check and serial pool reduction
      for (const product of products) {
        const quantity = quantities.get(product.id) ?? 0;
        const willBeOutOfStock = product.stockQuantity === quantity;
        const allocation = serialAllocations.get(product.id);
        const shouldUpdateSerials = (product.serialNumber || '').trim().length > 0;
        const remainingSerialsStr = allocation ? allocation.remaining.join(', ') : '';

        const updated = await tx.product.updateMany({
          where: { id: product.id, stockQuantity: { gte: quantity }, inStock: true },
          data: { 
            stockQuantity: { decrement: quantity },
            ...(willBeOutOfStock ? { inStock: false } : {}),
            ...(shouldUpdateSerials ? { serialNumber: remainingSerialsStr } : {}),
          },
        });
        if (updated.count !== 1) {
          throw new Error(`STOCK_UNAVAILABLE:${product.name}`);
        }
      }

      // Atomic coupon usage increment with usageLimit check
      if (finalCouponCode) {
        if (couponUsageLimit !== null) {
          const couponRes = await tx.coupon.updateMany({
            where: { code: finalCouponCode, timesUsed: { lt: couponUsageLimit } },
            data: { timesUsed: { increment: 1 } },
          });
          if (couponRes.count !== 1) {
            throw new Error('COUPON_LIMIT_REACHED');
          }
        } else {
          await tx.coupon.updateMany({
            where: { code: finalCouponCode },
            data: { timesUsed: { increment: 1 } },
          });
        }
      }

      const createdOrder = await tx.order.create({
        data: {
          orderId,
          customerId: typeof body.customerId === 'string' ? body.customerId.trim() : null,
          customerEmail: typeof body.customerEmail === 'string' && body.customerEmail.includes('@')
            ? body.customerEmail.trim()
            : (typeof body.email === 'string' && body.email.includes('@') ? body.email.trim() : null),
          customerName,
          phone,
          email: typeof body.email === 'string' && body.email.includes('@') ? body.email.trim() : null,
          address: finalAddress,
          itemsJson: JSON.stringify(items),
          subtotalAmount,
          couponCode: finalCouponCode,
          couponDiscount: finalCouponDiscount,
          deliveryQuoteId: verifiedQuoteId,
          deliveryFee,
          deliveryBreakdownJson: deliverySnapshot ? JSON.stringify(deliverySnapshot) : null,
          totalAmount,
          paymentMethod: resolvedPaymentMethod,
          paymentStatus: isUpi ? 'Verification Pending' : (isCod ? 'Pending Payment' : 'Verification Pending'),
          utrNumber: isUpi ? utrNumber : null,
          orderStatus: 'Confirmed',
          inventoryStatus: 'allocated',
          date: new Date().toISOString().slice(0, 10),
        },
      });
      return { order: createdOrder, created: true };
    }, { maxWait: 8000, timeout: 15000 });

    if (!order.created) return checkoutOrderResponse(request, order.order, 200);

    if (verifiedQuoteId && !hasUpiPayment) {
      await prisma.deliveryQuote.update({
        where: { id: verifiedQuoteId },
        data: { status: 'USED' },
      }).catch(() => null);
    }

    // Record successful order attempt in IP rate limiter
    recordOrderIpAttempt(clientIp);

    // Send Realtime notifications to Admin, Manager, Staff & Customer (bounded so webhook latency never blocks checkout)
    try {
      await Promise.race([
        Promise.allSettled([
          notifyAdminOnNewOrder(order.order),
          notifyCustomerOnOrderUpdate(order.order, 'STATUS'),
        ]),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch (notifErr) {
      console.warn('Order notification dispatch warning:', notifErr);
    }

    return checkoutOrderResponse(request, order.order, 201);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'DUPLICATE_UTR') {
      return NextResponse.json({
        error: 'This UPI reference has already been submitted. Contact the store if you need help locating the payment.'
      }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'DELIVERY_QUOTE_CHANGED') {
      return NextResponse.json({ error: 'The delivery quote is no longer available. If you already paid, contact the store with your UPI reference.' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'COUPON_LIMIT_REACHED') {
      return NextResponse.json({ error: 'This coupon has reached its maximum usage limit.' }, { status: 409 });
    }
    if (error instanceof Error && error.message.startsWith('STOCK_UNAVAILABLE:')) {
      const prodName = error.message.split('STOCK_UNAVAILABLE:')[1];
      return NextResponse.json({ error: `Stock changed for "${prodName}". Please try again.` }, { status: 409 });
    }
    const prismaCode = (error as { code?: string } | null)?.code;
    if (prismaCode === 'P2002') {
      return NextResponse.json({ error: 'Duplicate order reference detected. Please tap Confirm Order once more.' }, { status: 409 });
    }
    console.error('Error creating order:', error);
    return NextResponse.json(
      { error: sanitizeDbErrorMessage(error, 'Unable to place this order. Please try again.') },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  if (!isSameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }
  if (!hasManagerOrAdminSession(request).authorized) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const actor = await resolveAuthenticatedActor(request);
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { orderId, paymentStatus, orderStatus, items: newItems, itemsJson: newItemsJson } = body;
    const paymentStatuses = new Set(['Pending Payment', 'Verification Pending', 'Paid', 'Rejected']);
    const orderStatuses = new Set([
      'Pending',
      'Confirmed',
      'Assigned to Staff',
      'Picking',
      'Packing',
      'Packed',
      'Ready',
      'Ready for Pickup',
      'Rider Assigned',
      'Picked Up',
      'Out For Delivery',
      'Out for Delivery',
      'Shipped',
      'Delivered',
      'Customer Unavailable',
      'Delivery Failed',
      'Returned to Store',
      'Cancelled',
    ]);

    const hasStatusUpdate = paymentStatuses.has(paymentStatus) || orderStatuses.has(orderStatus);
    const hasItemsUpdate = typeof newItemsJson === 'string' || Array.isArray(newItems);
    const hasStaffUpdate = typeof body.pickupHandedBy === 'string' || typeof body.staffName === 'string' || typeof body.approvedBy === 'string';

    if (typeof orderId !== 'string' || (!hasStatusUpdate && !hasItemsUpdate && !hasStaffUpdate)) {
      return NextResponse.json({ error: 'Invalid order update parameters.' }, { status: 400 });
    }

    const updatedItemsJson = typeof newItemsJson === 'string'
      ? newItemsJson
      : (Array.isArray(newItems) ? JSON.stringify(newItems) : undefined);

    const updatedOrder = await prisma.$transaction(async (tx) => {
      const currentOrder = await tx.order.findUnique({
        where: { orderId },
      });

      if (!currentOrder) {
        throw new Error('ORDER_NOT_FOUND');
      }

      const nextOrderStatus = orderStatuses.has(orderStatus) ? orderStatus : currentOrder.orderStatus;
      const nextPaymentStatus = paymentStatuses.has(paymentStatus) ? paymentStatus : currentOrder.paymentStatus;
      const willBeCancelledOrRejected = nextOrderStatus === 'Cancelled' || nextPaymentStatus === 'Rejected';
      const isCurrentlyActive = currentOrder.inventoryStatus === 'allocated' && currentOrder.orderStatus !== 'Cancelled' && currentOrder.paymentStatus !== 'Rejected';

      let newInventoryStatus = currentOrder.inventoryStatus;

      // Restore stock exactly once when transitioning from active -> Cancelled or Rejected
      if (isCurrentlyActive && willBeCancelledOrRejected) {
        let items: Array<{ id?: string; productId?: string; quantity?: number }> = [];
        try {
          const parsed = JSON.parse(currentOrder.itemsJson);
          if (Array.isArray(parsed)) items = parsed;
        } catch {
          console.error(`Failed to parse itemsJson for order ${orderId}`);
        }

        for (const item of items) {
          const prodId = item.productId || item.id;
          const qty = Number(item.quantity) || 1;
          const itemSn = (item as any).serialNumber;
          if (typeof prodId === 'string' && qty > 0) {
            const prod = await tx.product.findUnique({
              where: { id: prodId },
              select: { serialNumber: true },
            });
            let restoredSn = prod?.serialNumber || '';
            if (itemSn && typeof itemSn === 'string' && itemSn.trim()) {
              const currentList = restoredSn.split(/[\n,;]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
              const toAdd = itemSn.split(/[\n,;]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
              const combined = Array.from(new Set([...currentList, ...toAdd]));
              restoredSn = combined.join(', ');
            }

            await tx.product.updateMany({
              where: { id: prodId },
              data: {
                stockQuantity: { increment: qty },
                inStock: true,
                ...(itemSn ? { serialNumber: restoredSn } : {}),
              },
            });
          }
        }
        newInventoryStatus = 'restored';
      } else if (currentOrder.inventoryStatus === 'restored' && !willBeCancelledOrRejected) {
        // Re-activating a previously cancelled order: re-decrement stock if available
        let items: Array<{ id?: string; productId?: string; quantity?: number }> = [];
        try {
          const parsed = JSON.parse(currentOrder.itemsJson);
          if (Array.isArray(parsed)) items = parsed;
        } catch {}

        for (const item of items) {
          const prodId = item.productId || item.id;
          const qty = Number(item.quantity) || 1;
          if (typeof prodId === 'string' && qty > 0) {
            const reloc = await tx.product.updateMany({
              where: { id: prodId, stockQuantity: { gte: qty } },
              data: {
                stockQuantity: { decrement: qty },
              },
            });
            if (reloc.count !== 1) {
              throw new Error(`STOCK_UNAVAILABLE:${prodId}`);
            }
          }
        }
        newInventoryStatus = 'allocated';
      }

      let updatedAddress = currentOrder.address;
      const staffName = typeof body.pickupHandedBy === 'string'
        ? body.pickupHandedBy.trim()
        : (typeof body.staffName === 'string' ? body.staffName.trim() : '');

      if (staffName) {
        if (updatedAddress.includes('Handed Over By:')) {
          updatedAddress = updatedAddress.replace(/Handed Over By:\s*([^•\n]+)/i, `Handed Over By: ${staffName}`);
        } else if (updatedAddress.includes('Sold By:')) {
          updatedAddress = updatedAddress.replace(/Sold By:\s*([^•\n]+)/i, `Sold By: ${staffName}`);
        } else {
          updatedAddress = `${updatedAddress} • Handed Over By: ${staffName}`;
        }
      }

      const approverName = typeof body.approvedBy === 'string' ? body.approvedBy.trim() : '';
      if (approverName) {
        if (updatedAddress.includes('Approved By:')) {
          updatedAddress = updatedAddress.replace(/Approved By:\s*([^•\n]+)/i, `Approved By: ${approverName}`);
        } else {
          updatedAddress = `${updatedAddress} • Approved By: ${approverName}`;
        }
      }

      return tx.order.update({
        where: { orderId },
        data: {
          ...(paymentStatuses.has(paymentStatus) ? { paymentStatus } : {}),
          ...(orderStatuses.has(orderStatus) ? { orderStatus } : {}),
          ...(orderStatus === 'Delivered' && !currentOrder.deliveredAt ? { deliveredAt: new Date() } : {}),
          ...(staffName || approverName ? { address: updatedAddress } : {}),
          ...(updatedItemsJson ? { itemsJson: updatedItemsJson } : {}),
          inventoryStatus: newInventoryStatus,
        },
      });
    });

    after(async () => {
      await Promise.allSettled([
        ...(orderStatuses.has(orderStatus) ? [notifyCustomerOnOrderUpdate(updatedOrder, 'STATUS')] : []),
        ...(paymentStatuses.has(paymentStatus) ? [notifyCustomerOnOrderUpdate(updatedOrder, 'PAYMENT')] : []),
        ...(actor
          ? [
              writeAuditLog({
                actorRole: actor.role,
                actorId: actor.actorId,
                actorName: actor.actorName,
                action: 'UPDATE_ORDER',
                entityType: 'ORDER',
                entityId: updatedOrder.orderId,
                details: {
                  orderStatus: updatedOrder.orderStatus,
                  paymentStatus: updatedOrder.paymentStatus,
                  itemsUpdated: hasItemsUpdate,
                },
              }),
            ]
          : []),
        broadcastOrderLifecycleEvent('order-updated', {
          orderId: updatedOrder.orderId,
          orderStatus: updatedOrder.orderStatus,
          paymentStatus: updatedOrder.paymentStatus,
          approvedBy: toClientOrder(updatedOrder).approvedBy || undefined,
        }),
      ]);
    });

    return NextResponse.json({ success: true, order: toClientOrder(updatedOrder) });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'ORDER_NOT_FOUND') {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }
    if (error instanceof Error && error.message.startsWith('STOCK_UNAVAILABLE:')) {
      return NextResponse.json({ error: 'Insufficient stock to reactivate cancelled order.' }, { status: 409 });
    }
    console.error('Error updating order:', error);
    return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
  }
}
