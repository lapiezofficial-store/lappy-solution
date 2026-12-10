const { spawn } = require('child_process');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const server = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', '3002', '-H', '127.0.0.1'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});

let logs = '';
server.stdout.on('data', (d) => (logs += d));
server.stderr.on('data', (d) => (logs += d));

async function run() {
  for (let i = 0; i < 60; i++) {
    if (logs.includes('Ready in')) break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const base = 'http://127.0.0.1:3002';

  for (const rt of ['/', '/checkout', '/admin', '/staff', '/manager', '/rider', '/rider/portal', '/warranty']) {
    const r = await fetch(base + rt);
    if (r.status !== 200) throw new Error('Route failed ' + rt + ' status=' + r.status);
    console.log('INT_ROUTE_200', rt);
  }

  const vRes = await fetch(base + '/api/delivery/vehicles');
  const vJson = await vRes.json();
  console.log('INT_VEHICLES', vRes.status, (vJson.vehicles || []).map((v) => v.code).join(','));
  if (!vJson.success || !Array.isArray(vJson.vehicles) || vJson.vehicles.length < 3) {
    throw new Error('Vehicles seed failed');
  }

  const cRes = await fetch(base + '/api/delivery/smart-config');
  const cJson = await cRes.json();
  console.log('INT_CONFIG', cRes.status, 'divisor=' + cJson.config?.volumetricDivisor, 'policy=' + cJson.config?.missingShippingPolicy);

  const stamp = Date.now();
  const pMissing = await prisma.product.create({
    data: {
      name: 'INT-TEST-MISSING-DIMS',
      slug: 'int-test-missing-' + stamp,
      category: 'Accessories',
      brand: 'TEST',
      price: 500,
      mrp: 600,
      specs: 'Test',
      description: 'Test',
      image: '/images/product-placeholder.svg',
      sku: 'INT-MISS-' + stamp,
    },
  });

  const pHeavyVar = await prisma.product.create({
    data: {
      name: 'INT-TEST-PRINTER-PRO',
      slug: 'int-test-printer-' + stamp,
      category: 'Printers',
      brand: 'TEST',
      price: 12000,
      mrp: 15000,
      specs: 'Test',
      description: 'Test',
      image: '/images/product-placeholder.svg',
      sku: 'INT-PRN-' + stamp,
      weightKg: 3.5,
      lengthCm: 35,
      widthCm: 30,
      heightCm: 20,
      variants: {
        create: [
          {
            name: 'Heavy Duplex Unit',
            price: 18500,
            weightKg: 38,
            lengthCm: 65,
            widthCm: 55,
            heightCm: 50,
          },
        ],
      },
    },
    include: { variants: true },
  });

  const pOversized = await prisma.product.create({
    data: {
      name: 'INT-TEST-RACK-OVERSIZED',
      slug: 'int-test-rack-' + stamp,
      category: 'Networking',
      brand: 'TEST',
      price: 38000,
      mrp: 42000,
      specs: 'Test',
      description: 'Test',
      image: '/images/product-placeholder.svg',
      sku: 'INT-RCK-' + stamp,
      weightKg: 110,
      lengthCm: 260,
      widthCm: 100,
      heightCm: 90,
      deliveryClass: 'oversized',
    },
  });

  const createdQuoteIds = [];
  try {
    // 1. Missing shipping info follows the active store policy.
    const qMiss = await fetch(base + '/api/delivery/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: pMissing.id, quantity: 1 }],
        customerLat: 24.172,
        customerLng: 83.812,
      }),
    });
    const missJson = await qMiss.json();
    console.log('INT_MISSING_DATA', qMiss.status, missJson.errorCode);
    if (missJson.quoteId) createdQuoteIds.push(missJson.quoteId);
    if (cJson.config?.missingShippingPolicy === 'admin_fallback') {
      if (!qMiss.ok || !missJson.selectedVehicle) {
        throw new Error('Expected a quote using the configured shipping defaults, got ' + qMiss.status);
      }
    } else if (qMiss.status !== 400 || missJson.errorCode !== 'MISSING_SHIPPING_DATA') {
      throw new Error('Expected 400 MISSING_SHIPPING_DATA, got ' + qMiss.status);
    }

    // 2. Base product selects Bike
    const qSmall = await fetch(base + '/api/delivery/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: pHeavyVar.id, quantity: 1 }],
        customerLat: 24.172,
        customerLng: 83.812,
      }),
    });
    const smallJson = await qSmall.json();
    if (smallJson.quoteId) createdQuoteIds.push(smallJson.quoteId);
    console.log('INT_SMALL_QUOTE', qSmall.status, smallJson.selectedVehicle?.code, 'feeRupees=' + smallJson.chargesRupees?.finalDeliveryCharge);
    if (!qSmall.ok || smallJson.selectedVehicle?.code !== 'bike') throw new Error('Expected bike');

    // 3. Variant override (38 kg + 65x55x50 cm) upgrades to Auto
    const qVar = await fetch(base + '/api/delivery/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: pHeavyVar.id, variantId: pHeavyVar.variants[0].id, quantity: 1 }],
        customerLat: 24.172,
        customerLng: 83.812,
      }),
    });
    const varJson = await qVar.json();
    if (varJson.quoteId) createdQuoteIds.push(varJson.quoteId);
    console.log('INT_VARIANT_HEAVY_QUOTE', qVar.status, varJson.selectedVehicle?.code, 'weight=' + varJson.metrics?.totalActualWeightKg, 'feeRupees=' + varJson.chargesRupees?.finalDeliveryCharge);
    if (!qVar.ok || varJson.selectedVehicle?.code !== 'auto') throw new Error('Expected auto upgrade for heavy variant');

    // 4. Oversized triggers manual quotation + customer request_manual
    const qOver = await fetch(base + '/api/delivery/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: [{ productId: pOversized.id, quantity: 1 }],
        customerLat: 24.172,
        customerLng: 83.812,
      }),
    });
    const overJson = await qOver.json();
    if (overJson.quoteId) createdQuoteIds.push(overJson.quoteId);
    console.log('INT_OVERSIZED_QUOTE', qOver.status, 'requiresManual=' + overJson.requiresManualQuotation);
    if (!qOver.ok || !overJson.requiresManualQuotation) throw new Error('Expected manual quotation');

    const reqMan = await fetch(base + '/api/delivery/quote', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quoteId: overJson.quoteId,
        action: 'request_manual',
        customerName: 'Test User',
        customerPhone: '9876543210',
      }),
    });
    const reqManJson = await reqMan.json();
    console.log('INT_MANUAL_REQUEST', reqMan.status, reqManJson.quote?.status);
    if (!reqMan.ok || reqManJson.quote?.status !== 'MANUAL_REQUESTED') throw new Error('Expected MANUAL_REQUESTED');
  } finally {
    if (createdQuoteIds.length > 0) {
      await prisma.deliveryQuote.deleteMany({ where: { id: { in: createdQuoteIds } } }).catch(() => {});
    }
    await prisma.product.deleteMany({ where: { id: { in: [pMissing.id, pHeavyVar.id, pOversized.id] } } }).catch(() => {});
    await prisma.$disconnect();
  }
}

run()
  .catch((e) => {
    console.error(e);
    console.error('LOGS:', logs);
    process.exitCode = 1;
  })
  .finally(() => {
    server.kill('SIGTERM');
    setTimeout(() => process.exit(), 300);
  });
