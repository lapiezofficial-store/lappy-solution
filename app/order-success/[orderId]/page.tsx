'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  CheckCircle2, Printer, ArrowRight, ArrowLeft,
  MapPin, Phone, ShieldCheck, Store, Clock, Package, Navigation, Check,
  FileText, ExternalLink, Download, QrCode, Building2, Bike, MessageSquare
} from 'lucide-react';
import { WhatsAppIcon } from '../../../components/WhatsAppIcon';
import { useStore } from '../../../context/StoreContext';
import { STORE_INFO, getCleanWhatsAppNumber } from '../../../data/storeData';
import { getHsnCodeForCategory, convertAmountToWords } from '../../../lib/invoiceUtils';
import { resolveUpiMerchant, generateQrSvgDataUrl } from '../../../lib/upiPayment';
import { supabase } from '../../../lib/supabase';
import OrderChatModal from '../../../components/OrderChatModal';
import { isOrderDispatched } from '../../../lib/orderStatus';

export default function OrderSuccessPage() {
  const params = useParams();
  const router = useRouter();
  const orderId = (params?.orderId as string) || '';

  const { orders, siteSettings, paymentSettings, products, showToast } = useStore();
  const [localOrder, setLocalOrder] = useState<any>(null);
  const [serverOrder, setServerOrder] = useState<any>(null);
  const [loadingOrder, setLoadingOrder] = useState<boolean>(true);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const orderFetchInFlight = React.useRef(false);

  const syncLocalOrderCache = React.useCallback((fresh: any) => {
    if (!fresh?.orderId || typeof window === 'undefined') return;
    try {
      const lastRaw = localStorage.getItem('ls_last_order');
      if (lastRaw) {
        const parsed = JSON.parse(lastRaw);
        if (parsed?.orderId === fresh.orderId) {
          localStorage.setItem('ls_last_order', JSON.stringify(fresh));
        }
      }
      const listRaw = localStorage.getItem('ls_orders');
      if (listRaw) {
        const list = JSON.parse(listRaw);
        if (Array.isArray(list)) {
          const updated = list.map((o: any) => (o.orderId === fresh.orderId ? fresh : o));
          localStorage.setItem('ls_orders', JSON.stringify(updated));
        }
      }
    } catch {}
  }, []);

  const fetchLatestOrder = React.useCallback(async () => {
    if (!orderId) {
      setLoadingOrder(false);
      return;
    }
    if (orderFetchInFlight.current) return;
    orderFetchInFlight.current = true;
    try {
      let orderToken = '';
      if (typeof window !== 'undefined') {
        orderToken = new URLSearchParams(window.location.search).get('token') || '';
        if (!orderToken) {
          try {
            const tokMap = JSON.parse(localStorage.getItem('ls_order_tokens') || '{}');
            orderToken = tokMap?.[orderId] || '';
          } catch {}
        }
      }
      const res = await fetch(`/api/cms/orders?orderId=${encodeURIComponent(orderId)}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: orderToken ? { 'x-order-token': orderToken } : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.order) {
          setServerOrder((prev: any) => {
            if (prev && prev.paymentStatus !== 'Paid' && data.order.paymentStatus === 'Paid') {
              showToast('Payment Verified & Approved! Your Official GST Bill is ready.');
            }
            return data.order;
          });
          syncLocalOrderCache(data.order);
        }
      }
    } catch {} finally {
      orderFetchInFlight.current = false;
      setLoadingOrder(false);
    }
  }, [orderId, showToast, syncLocalOrderCache]);

  // Instant cache hydration + authoritative server fetch (never stop on stale localStorage)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const lastOrd = JSON.parse(localStorage.getItem('ls_last_order') || 'null');
      if (lastOrd && (lastOrd.orderId === orderId || !orderId)) {
        setLocalOrder(lastOrd);
        setLoadingOrder(false);
      } else {
        const savedOrders = JSON.parse(localStorage.getItem('ls_orders') || '[]');
        const match = savedOrders.find((o: any) => o.orderId === orderId);
        if (match) {
          setLocalOrder(match);
          setLoadingOrder(false);
        }
      }
    } catch {}
    fetchLatestOrder();
  }, [orderId, fetchLatestOrder]);

  // Live Realtime updates (Supabase channel + fast fallback poll while awaiting approval/delivery)
  useEffect(() => {
    if (!orderId) return;
    const isSettled =
      serverOrder?.paymentStatus === 'Paid' &&
      serverOrder?.orderStatus === 'Delivered';

    const pollTimer = !isSettled ? setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchLatestOrder();
      }
    }, 10000) : null;

    let channel: any = null;
    try {
      channel = supabase
        .channel(`lapiez_notifications_order_${orderId}`)
        .on('broadcast', { event: 'order-updated' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchLatestOrder();
        })
        .on('broadcast', { event: 'customer_order_update' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchLatestOrder();
        })
        .on('broadcast', { event: 'payment-verified' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchLatestOrder();
        })
        .subscribe();
    } catch {}

    // Also subscribe directly on shared lapiez_notifications topic
    let sharedChannel: any = null;
    try {
      sharedChannel = supabase
        .channel('lapiez_notifications')
        .on('broadcast', { event: 'order-updated' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchLatestOrder();
        })
        .on('broadcast', { event: 'customer_order_update' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchLatestOrder();
        })
        .on('broadcast', { event: 'payment-verified' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchLatestOrder();
        })
        .subscribe();
    } catch {}

    return () => {
      if (pollTimer) clearInterval(pollTimer);
      if (channel) try { supabase.removeChannel(channel); } catch {}
      if (sharedChannel) try { supabase.removeChannel(sharedChannel); } catch {}
    };
  }, [orderId, serverOrder?.paymentStatus, serverOrder?.orderStatus, fetchLatestOrder]);

  // Server order ALWAYS takes highest priority over stale localStorage / StoreContext
  const order = serverOrder || orders.find(o => o.orderId === orderId) || localOrder;

  if (loadingOrder && !order) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-sm font-semibold text-gray-600">Retrieving order details...</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-black text-gray-900">Order not available</h1>
        <p className="text-sm text-gray-600">This order is not stored in this browser session.</p>
        <Link href="/shop" className="rounded-lg bg-[#1A56DB] px-5 py-3 text-sm font-bold text-white">Continue shopping</Link>
      </div>
    );
  }

  const handlePrintA4 = () => {
    if (typeof window !== 'undefined') {
      window.open(`/invoice/${order.orderId}?print=true`, '_blank');
    }
  };

  const handleWhatsApp = () => {
    if (!order) return;
    const itemsList = order.items?.map((it: any) => `• ${it.name} (Qty: ${it.quantity}) - ₹${((it.price || 0) * (it.quantity || 1)).toLocaleString('en-IN')}`).join('\n') || '';
    const deliveryLineText = deliveryFee > 0 ? `₹${deliveryFee.toLocaleString('en-IN')}` : (isPickup ? 'Counter Pickup (FREE)' : 'FREE');
    const waText = `🛍️ *NEW ORDER NOTIFICATION #${order.orderId}*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *Customer Name:* ${order.customerName}\n` +
      `📞 *Customer Phone:* ${order.phone}\n` +
      `📍 *Delivery Address:* ${order.address}\n` +
      `🚚 *Delivery Charge:* ${deliveryLineText}\n` +
      `💳 *Payment Mode:* ${order.paymentMethod}${order.utrNumber ? `\n🔢 *UTR / Ref:* ${order.utrNumber}` : ''}\n` +
      `💰 *Total Amount:* ₹${Number(order.totalAmount || 0).toLocaleString('en-IN')}\n\n` +
      `📦 *Items Ordered:*\n${itemsList}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🌐 *Order URL:* https://www.lapiez.com/order-success/${order.orderId}\n` +
      `✅ Please confirm and dispatch this order.`;
    const waNum = getCleanWhatsAppNumber(siteSettings?.whatsapp || '9471152304');
    const waUrl = `https://wa.me/${waNum}?text=${encodeURIComponent(waText)}`;
    if (typeof window !== 'undefined') {
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      if (isMobile) {
        window.location.href = waUrl;
      } else {
        window.open(waUrl, '_blank');
      }
    }
  };

  // Calculate taxes and delivery breakdown for display preview
  const grandTotal = Number(order.totalAmount || 0);
  const computedItemsSubtotal = Array.isArray(order.items)
    ? order.items.reduce((sum: number, it: any) => sum + (Number(it.price || 0) * Number(it.quantity || 1)), 0)
    : 0;
  const itemsSubtotal = Number(order.subtotalAmount || 0) || computedItemsSubtotal;
  const couponDiscount = Math.max(0, Number(order.couponDiscount || 0));
  const explicitDelivery = Number(
    order.deliveryFee ??
    order.deliveryCharge ??
    (order.deliveryBreakdown?.finalDeliveryChargePaise
      ? Number(order.deliveryBreakdown.finalDeliveryChargePaise) / 100
      : 0)
  );
  const deliveryFee = !isNaN(explicitDelivery) && explicitDelivery > 0
    ? explicitDelivery
    : (grandTotal > 0 && itemsSubtotal > 0 ? Math.max(0, Math.round(grandTotal - Math.max(0, itemsSubtotal - couponDiscount))) : 0);
  const itemsNetTotal = Math.max(0, grandTotal - deliveryFee);
  const taxableValue = Math.round((itemsNetTotal / 1.18) * 100) / 100;
  const totalTax = Math.round((itemsNetTotal - taxableValue) * 100) / 100;
  const cgst = Math.round((totalTax / 2) * 100) / 100;
  const sgst = Math.round((totalTax - cgst) * 100) / 100;
  const { upiId: displayUpiId, upiUri: safeUpiUri } = resolveUpiMerchant(
    paymentSettings?.upiId,
    paymentSettings?.upiName,
    grandTotal,
    `Invoice ${order.orderId}`
  );
  const isUpiOrder = String(order.paymentMethod || '').toLowerCase().includes('upi');
  const isPaymentVerified = ['Paid', 'Verified'].includes(order.paymentStatus);

  // Pickup & approval detection
  const isPickup = Boolean(
    order.isStorePickup ||
    String(order.address || '').toLowerCase().includes('pickup') ||
    String(order.paymentMethod || '').toLowerCase().includes('pickup')
  );
  const isApproved = isUpiOrder ? isPaymentVerified : Boolean(
    order.approvedBy ||
    order.address?.includes('Approved By:') ||
    order.paymentStatus === 'Paid' ||
    order.orderStatus === 'Delivered'
  );
  const upiQrDataUrl = !isUpiOrder && !isApproved ? generateQrSvgDataUrl(safeUpiUri, 180) : null;

  return (
    <div className="bg-[#F1F3F6] pb-24 sm:pb-10 min-h-[90vh]">
      {/* Mobile Sticky Order Confirmation Header */}
      <div className="sm:hidden sticky top-0 z-40 bg-white border-b border-slate-200 px-3 py-2.5 flex items-center justify-between gap-2 shadow-2xs">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 truncate">Order Placed</div>
            <div className="text-[10.5px] font-mono text-slate-500 truncate">#{order.orderId}</div>
          </div>
        </div>
        <Link
          href="/shop"
          className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold shrink-0"
        >
          Shop More
        </Link>
      </div>

      <div className="max-w-4xl mx-auto px-2.5 sm:px-6 pt-3 sm:pt-8 space-y-4 sm:space-y-6">
        
        {/* 1. SUCCESS HEADER BANNER */}
        <div className="rounded-2xl bg-white border border-emerald-200 p-4 sm:p-8 shadow-sm text-center space-y-3 sm:space-y-4">
          <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto">
            <CheckCircle2 className="w-7 h-7 sm:w-10 sm:h-10" />
          </div>

          <div>
            <span className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full inline-block mb-2 border ${
              isApproved
                ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                : 'text-amber-800 bg-amber-50 border-amber-200'
            }`}>
              {isApproved
                ? (isPickup ? 'Store Pickup Approved • Official Bill Ready' : 'Payment Verified & Approved • Official Bill Ready')
                : (isPickup ? 'Store Pickup Reserved • Pending Counter Approval' : 'Order Received • Awaiting Payment Approval')}
            </span>
            <h1 className="text-xl sm:text-3xl font-black text-gray-900 tracking-tight">
              Thank You, {order.customerName}!
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 mt-1.5 max-w-xl mx-auto leading-relaxed">
              {!isApproved ? (
                <>
                  Your order <strong className="text-gray-900 font-mono font-bold">#{order.orderId}</strong> is received. This page updates automatically in real time as soon as our Showroom Manager/Admin approves your payment.
                </>
              ) : (
                <>
                  Your order <strong className="text-gray-900 font-mono font-bold">#{order.orderId}</strong> has been verified &amp; approved{order.approvedBy ? ` by ${order.approvedBy}` : ''}. Your official 18% GST Tax Invoice is ready below.
                </>
              )}
            </p>
          </div>

          {/* Action CTAs: Mobile Grid + Desktop Row */}
          <div className="pt-1 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2 sm:gap-3">
            <Link
              href={`/invoice/${encodeURIComponent(order.orderId)}`}
              target="_blank"
              className="col-span-2 sm:col-span-1 h-11 px-4 rounded-xl bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">{!isApproved ? 'View Live Bill / Slip' : 'Download GST Invoice'}</span>
              <ExternalLink className="w-3.5 h-3.5 text-blue-200 shrink-0" />
            </Link>

            <button
              onClick={handlePrintA4}
              className="h-10 sm:h-11 px-3 rounded-xl bg-white hover:bg-gray-50 border border-gray-300 text-gray-800 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#1A56DB] shrink-0" />
              <span>{!isApproved ? 'Print Slip' : 'Print Bill'}</span>
            </button>

            <button
              onClick={handleWhatsApp}
              className="h-10 sm:h-11 px-3 rounded-xl bg-[#25D366] hover:bg-[#1EBE5B] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
            >
              <WhatsAppIcon variant="monochrome" className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>

        {/* HIGH-PRIORITY WHATSAPP ORDER NOTIFICATION ALERT CARD */}
        <div className="rounded-2xl bg-gradient-to-r from-emerald-600 via-emerald-700 to-green-800 text-white p-5 sm:p-6 shadow-lg border-2 border-emerald-400/60 flex flex-col sm:flex-row items-center justify-between gap-4 animate-in fade-in duration-300">
          <div className="flex items-center gap-3.5 text-center sm:text-left">
            <div className="w-12 h-12 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center flex-shrink-0 shadow-sm">
              <WhatsAppIcon variant="monochrome" className="w-7 h-7 text-white" />
            </div>
            <div>
              <span className="inline-block text-[10px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full bg-white/20 text-white mb-1">
                Direct Showroom Dispatch Alert
              </span>
              <h3 className="text-base sm:text-lg font-black leading-tight text-white">
                Send Order Confirmation to Lapiez WhatsApp Desk
              </h3>
              <p className="text-xs text-emerald-100 mt-1 max-w-lg">
                Tap the green button below to send your Order <strong className="text-white">#{order.orderId}</strong> directly to our WhatsApp Helpline (<strong className="text-white">+91 9471152304</strong>). Showroom team will prepare your dispatch immediately!
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full sm:w-auto flex-shrink-0">
            <button
              type="button"
              onClick={handleWhatsApp}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white hover:bg-emerald-50 text-emerald-900 font-black text-sm active:scale-95 transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <WhatsAppIcon variant="monochrome" className="w-5 h-5 text-emerald-700" />
              <span>Send Order on WhatsApp</span>
            </button>
            <a
              href="tel:+919608828288"
              className="w-full sm:w-auto px-4 py-3 rounded-xl bg-emerald-900/60 hover:bg-emerald-900 text-white font-bold text-xs flex items-center justify-center gap-1.5 border border-emerald-400/40 transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Call Helpline</span>
            </a>
          </div>
        </div>

        {/* 2. OFFICIAL GST TAX INVOICE PREVIEW CARD (CBIC RULE 46 COMPLIANT) */}
        <div className="rounded-2xl bg-white border border-[#E5E7EB] p-3.5 sm:p-7 shadow-sm space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-gray-200 gap-3">
            <div>
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-50 text-[#1A56DB] border border-blue-200 inline-block mb-1">
                {!isApproved && (isPickup || isUpiOrder) ? 'PROVISIONAL ORDER SLIP' : 'ORIGINAL TAX INVOICE / BILL OF SUPPLY'}
              </span>
              <h2 className="text-base sm:text-lg font-black text-gray-900 tracking-tight">
                {siteSettings?.siteName || STORE_INFO.name}
              </h2>
              <p className="text-xs text-gray-500">
                {siteSettings?.address || STORE_INFO.address} • Phone: {siteSettings?.phone || STORE_INFO.phone}
              </p>
              <p className="text-xs font-mono text-gray-700 font-bold mt-0.5">
                GSTIN: <span className="text-blue-900">{paymentSettings?.gstin || '20AABCL1234F1Z5'}</span> • PAN: AABCL1234F
              </p>
            </div>

            <div className="sm:text-right font-mono text-xs">
              <span className="text-gray-400 block text-[10px] uppercase font-bold">INVOICE NUMBER</span>
              <strong className="text-gray-900 text-sm">INV-LS-{order.orderId}</strong>
              <div className="text-gray-500 text-[11px] mt-0.5">Date &amp; Time: <strong className="text-gray-900 font-semibold">{order.billedAt || order.orderDate || 'Today'}</strong></div>
              <div className="text-[10px] text-emerald-700 font-bold mt-0.5">Place of Supply: Jharkhand (20)</div>
            </div>
          </div>

          {/* Billed To Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-[#F9FAFB] p-3.5 rounded-xl border border-gray-200 text-xs">
            <div>
              <span className="font-bold text-gray-400 uppercase text-[10px] block">BILLED TO (CUSTOMER)</span>
              <strong className="font-extrabold text-sm text-gray-900 block mt-0.5">
                {order.customerName}
              </strong>
              <span className="text-gray-600 block mt-0.5 font-mono">{order.phone}</span>
              <span className="text-gray-500 block text-[11px] mt-0.5 leading-snug">{order.address}</span>
              {order.gstin && (
                <span className="text-blue-900 font-mono font-bold block mt-1">Recipient GSTIN: {order.gstin}</span>
              )}
            </div>

            <div className="sm:text-right">
              <span className="font-bold text-gray-400 uppercase text-[10px] block">PAYMENT & SETTLEMENT</span>
              <strong className="font-bold text-emerald-700 block mt-0.5">
                {order.paymentStatus || 'Verification Pending'}
              </strong>
              <span className="text-gray-600 block font-mono text-[11px] mt-0.5">
                Mode: {order.paymentMethod}
              </span>
              {order.utrNumber && (
                <span className="text-blue-700 block font-mono text-[11px] mt-0.5">
                  UTR: {order.utrNumber}
                </span>
              )}
              <span className="text-gray-500 block text-[11px] mt-0.5">State Code: 20 (Jharkhand)</span>
            </div>
          </div>

          {/* Mobile Item Cards (No cramped horizontal scroll on phones) */}
          <div className="sm:hidden divide-y divide-gray-100 rounded-xl border border-gray-200 overflow-hidden">
            {order.items?.map((it: any, idx: number) => {
              const lineTotal = Number(it.price || 0) * Number(it.quantity || 1);
              return (
                <div key={idx} className="p-3 bg-white flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <span className="font-bold text-gray-900 block leading-snug">{idx + 1}. {it.name}</span>
                    <span className="text-[11px] text-gray-500 block font-mono">
                      Qty: {it.quantity} • ₹{Number(it.price || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <span className="font-black text-gray-900 font-mono shrink-0">
                    ₹{lineTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Desktop Itemized Products Table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-gray-100/80 border-y border-gray-200 font-extrabold text-gray-700 text-[11px]">
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Item Description</th>
                  <th className="py-2.5 px-2 text-center">HSN</th>
                  <th className="py-2.5 px-2 text-center">Qty</th>
                  <th className="py-2.5 px-3 text-right">Taxable (₹)</th>
                  <th className="py-2.5 px-3 text-right">GST</th>
                  <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {order.items?.map((it: any, idx: number) => {
                  const lineTotal = Number(it.price || 0) * Number(it.quantity || 1);
                  const lineTaxable = Math.round((lineTotal / 1.18) * 100) / 100;
                  const hsnCode = getHsnCodeForCategory(it.category || it.name);

                  return (
                    <tr key={idx} className="text-gray-800 hover:bg-gray-50/50">
                      <td className="py-2.5 px-3 font-mono text-gray-400">{idx + 1}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-gray-900 block">{it.name}</span>
                        <span className="text-[10.5px] text-gray-400">SKU: {it.sku || 'Not available'}</span>
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-gray-500 text-[11px]">{hsnCode}</td>
                      <td className="py-2.5 px-2 text-center font-bold">{it.quantity}</td>
                      <td className="py-2.5 px-3 text-right font-mono">₹{lineTaxable.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right text-gray-500 font-mono text-[11px]">18%</td>
                      <td className="py-2.5 px-3 text-right font-mono font-extrabold text-gray-900">
                        ₹{lineTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tax Calculation & UPI QR Box */}
          <div className="pt-3 border-t border-gray-200 flex flex-col sm:flex-row justify-end items-center gap-4 text-xs">
            {upiQrDataUrl && <div className="flex items-center gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200 w-full sm:w-auto sm:mr-auto">
              <div className="rounded-lg border border-gray-300 bg-white p-0.5 flex-shrink-0">
                <img
                  src={upiQrDataUrl}
                  alt="Official UPI Payment QR"
                  className="w-16 h-16 object-contain rounded-md bg-white"
                />
              </div>
              <div className="space-y-0.5 text-[11px]">
                <span className="font-bold text-gray-900 block flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-[#1A56DB]" />
                  <span>Official UPI Payment QR</span>
                </span>
                <span className="text-gray-500 font-mono block">VPA: {displayUpiId}</span>
                <span className="text-emerald-700 font-bold block">Amount: ₹{grandTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>}

            <div className="w-full sm:w-72 space-y-1.5 text-xs bg-gray-50 p-3.5 rounded-xl border border-gray-200">
              {itemsSubtotal > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Items Subtotal:</span>
                  <span className="font-mono">₹{itemsSubtotal.toLocaleString('en-IN')}</span>
                </div>
              )}
              {couponDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Coupon Discount:</span>
                  <span className="font-mono">-₹{couponDiscount.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div className="flex justify-between text-gray-600">
                <span>Taxable Amount:</span>
                <span className="font-mono">₹{taxableValue.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>CGST (9%):</span>
                <span className="font-mono">₹{cgst.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>SGST (9%):</span>
                <span className="font-mono">₹{sgst.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between text-gray-700">
                <span>{isPickup ? 'Showroom Pickup:' : 'Delivery / Shipping:'}</span>
                <span className={deliveryFee > 0 ? "font-mono font-bold text-gray-900" : "font-semibold text-emerald-700"}>
                  {deliveryFee > 0 ? `₹${deliveryFee.toLocaleString('en-IN')}` : 'FREE'}
                </span>
              </div>
              <div className="flex justify-between font-extrabold text-sm text-gray-900 pt-2 border-t border-gray-200">
                <span>Grand Total:</span>
                <span className="font-mono text-[#1A56DB]">₹{grandTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 text-[11px] text-gray-500 italic">
            Amount in words: <strong className="text-gray-800 not-italic">{convertAmountToWords(grandTotal)}</strong>
          </div>

          {/* Quick Button Strip inside Invoice */}
          <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[10.5px] text-gray-400">
              {isApproved ? 'Computer generated tax invoice.' : isUpiOrder ? 'UPI payment is subject to bank verification.' : null}
            </span>
            <div className="flex items-center gap-2">
              <Link
                href={`/invoice/${order.orderId}`}
                target="_blank"
                className="px-3.5 py-1.5 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold text-xs flex items-center gap-1.5 transition-colors shadow-2xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isApproved ? 'Open A4 Bill' : 'Open Order Slip'}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 3. LIVE ORDER TRACKING PROGRESS STEPPER */}
        <div className="rounded-2xl bg-white border border-gray-200 p-4 sm:p-7 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <h3 className="text-sm font-bold text-gray-900">
              Showroom Delivery &amp; Verification Status
            </h3>
            <span className="text-[11px] font-bold text-[#1A56DB] bg-blue-50 px-2.5 py-1 rounded-full border border-blue-100">
              Expected Today
            </span>
          </div>

          <div className="flex flex-col sm:grid sm:grid-cols-5 gap-2.5">
            {order.trackingSteps?.map((step: any, idx: number) => (
              <div key={idx} className="flex sm:flex-col items-center gap-3 sm:gap-1 p-3 rounded-xl bg-gray-50 border border-gray-200/70 sm:text-center">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 sm:mb-1 ${
                  step.done ? 'bg-emerald-600 text-white shadow-2xs' : 'bg-gray-200 text-gray-500'
                }`}>
                  {step.done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : idx + 1}
                </div>
                <div className="flex-1 sm:flex-initial text-left sm:text-center">
                  <strong className={`text-xs sm:text-[11px] block font-bold leading-tight ${step.done ? 'text-gray-900' : 'text-gray-400'}`}>
                    {step.step}
                  </strong>
                  <span className="text-[10px] text-gray-500 block mt-0.5">{step.time}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 3B. LIVE DELIVERY PARTNER & IN-APP CHAT */}
        <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#1A56DB]">
                <Bike className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {order.rider ? `Delivery Partner: ${order.rider.name}` : 'Lapiez Showroom Express Dispatch'}
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  {order.orderStatus === 'Delivered'
                    ? 'Order delivered successfully to your address.'
                    : isOrderDispatched(order.orderStatus)
                    ? 'Rider is currently on the way to your location.'
                    : 'Showroom staff is packing your items for dispatch.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setIsChatOpen(true)}
                className="flex-1 sm:flex-initial px-4 py-2 bg-blue-50 hover:bg-blue-100 text-[#1A56DB] font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-blue-200 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Live Chat with Rider</span>
              </button>

              {order.rider?.phone && (
                <a
                  href={`tel:${order.rider.phone}`}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1 border border-slate-200 transition-colors"
                  title="Call Delivery Partner"
                >
                  <Phone className="w-3.5 h-3.5 text-[#1A56DB]" />
                  <span>Call</span>
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Live Chat Modal */}
        {isChatOpen && (
          <OrderChatModal
            orderId={order.orderId}
            isOpen={isChatOpen}
            onClose={() => setIsChatOpen(false)}
            currentUserType="CUSTOMER"
          />
        )}

        {/* 4. RETURN TO SHOP CTA (Desktop) */}
        <div className="hidden sm:block text-center pt-2">
          <Link
            href="/shop"
            className="inline-flex items-center gap-2 text-xs font-bold text-[#1A56DB] hover:text-[#1E40AF]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Continue Shopping ({products.length || 413}+ Hardware Items)</span>
          </Link>
        </div>

      </div>

      {/* Mobile Sticky Bottom Action Bar on Order Success */}
      <div
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-3 pt-2.5 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
        style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom, 10px))' }}
      >
        <div className="flex items-center gap-2.5">
          <Link
            href={`/invoice/${encodeURIComponent(order.orderId)}`}
            target="_blank"
            className="flex-1 h-11 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            <span>{!isApproved ? 'View Slip' : 'View Bill'}</span>
          </Link>
          <Link
            href="/shop"
            className="flex-1 h-11 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5"
          >
            <span>Continue Shopping</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
