'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Home,
  Package,
  Wallet,
  History,
  User,
  Phone,
  Navigation,
  CheckCircle2,
  MapPin,
  MessageSquare,
  RefreshCw,
  LogOut,
  Lock,
  Eye,
  EyeOff,
  ChevronRight,
} from 'lucide-react';
import { subscribeToCmsUpdates, broadcastCmsUpdate } from '@/lib/adminApi';
import { supabase } from '@/lib/supabase';
import OrderChatModal from '@/components/OrderChatModal';

function riderFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('lapiez-rider-token') : null;
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (token) {
    headers.set('x-rider-token', token);
    if (!headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  return fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });
}

type RiderNavTab = 'home' | 'orders' | 'details' | 'collections' | 'history' | 'profile';

export default function RiderMobileDashboardPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  // Login form
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Operational data
  const [tab, setTab] = useState<RiderNavTab>('home');
  const [loading, setLoading] = useState(false);
  const [rider, setRider] = useState<any>(null);
  const [metrics, setMetrics] = useState<any>({
    pendingDeliveries: 0,
    deliveredToday: 0,
    codToSubmit: 0,
    walletBalance: 0,
  });
  const [assignedOrders, setAssignedOrders] = useState<any[]>([]);
  const [readyOrders, setReadyOrders] = useState<any[]>([]);
  const [completedOrders, setCompletedOrders] = useState<any[]>([]);
  const [codRows, setCodRows] = useState<any[]>([]);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [chatOrderId, setChatOrderId] = useState<string | null>(null);
  const [requirePhotoProof, setRequirePhotoProof] = useState(false);

  // Action states
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [failureReasonMap, setFailureReasonMap] = useState<Record<string, string>>({});
  const [photoProofMap, setPhotoProofMap] = useState<Record<string, string>>({});
  const [submittingCod, setSubmittingCod] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Leave request
  const [leaveDate, setLeaveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');
  const [leaves, setLeaves] = useState<any[]>([]);

  const toast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [ovRes, lvRes] = await Promise.allSettled([
        riderFetch('/api/ops/overview?portal=rider', { cache: 'no-store' }),
        riderFetch('/api/ops/leaves?portal=rider', { cache: 'no-store' }),
      ]);
      if (ovRes.status === 'fulfilled' && ovRes.value.ok) {
        const d = await ovRes.value.json();
        setRider(d.rider || null);
        setMetrics(d.metrics || {});
        setAssignedOrders(Array.isArray(d.assignedOrders) ? d.assignedOrders : []);
        setReadyOrders(Array.isArray(d.readyOrders) ? d.readyOrders : []);
        setCompletedOrders(Array.isArray(d.completedOrders) ? d.completedOrders : []);
        setCodRows(Array.isArray(d.codRows) ? d.codRows : []);
        setSettlements(Array.isArray(d.settlements) ? d.settlements : []);
        if (d.requireDeliveryPhotoProof) setRequirePhotoProof(Boolean(d.requireDeliveryPhotoProof));
      }
      if (lvRes.status === 'fulfilled' && lvRes.value.ok) {
        const d = await lvRes.value.json();
        setLeaves(Array.isArray(d.leaves) ? d.leaves : []);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await riderFetch('/api/ops/session?portal=rider', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.authenticated && d.role === 'RIDER') {
          setAuthenticated(true);
          await loadData();
          return;
        }
      }
      setAuthenticated(false);
    } catch {
      setAuthenticated(false);
    } finally {
      setCheckingAuth(false);
    }
  }, [loadData]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const q = new URLSearchParams(window.location.search).get('id');
        if (q) {
          setPhoneInput(q);
        } else {
          const pending = JSON.parse(localStorage.getItem('ls_rider_pending_app') || 'null');
          if (pending?.riderCode || pending?.phone) {
            setPhoneInput(pending.riderCode || pending.phone);
          }
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!authenticated) return;
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') loadData(true);
    }, 20000);
    const onFocus = () => loadData(true);
    window.addEventListener('focus', onFocus);
    const unsub = subscribeToCmsUpdates(() => loadData(true));

    let rtChannel: any = null;
    try {
      rtChannel = supabase
        .channel('lapiez_notifications')
        .on('broadcast', { event: 'order-updated' }, () => loadData(true))
        .on('broadcast', { event: 'order-created' }, () => loadData(true))
        .on('broadcast', { event: 'new_order' }, () => loadData(true))
        .on('broadcast', { event: 'ops_alert' }, () => loadData(true))
        .subscribe();
    } catch {}

    return () => {
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
      unsub();
      if (rtChannel) try { supabase.removeChannel(rtChannel); } catch {}
    };
  }, [authenticated, loadData]);

  const handleAcceptReadyOrder = async (order: any) => {
    setBusyOrderId(order.orderId);
    try {
      const res = await riderFetch(`/api/orders/${encodeURIComponent(order.orderId)}/accept?portal=rider`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.success) {
        toast(`Accepted #${order.orderId}`);
        broadcastCmsUpdate('orders');
        await loadData();
      } else {
        toast(d.error || 'Unable to accept order.');
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    setLoginErr('');
    try {
      const res = await fetch('/api/ops/session', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ identifier: phoneInput.trim(), password: passwordInput }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        if (d.role && d.role !== 'RIDER') {
          window.location.href = d.redirectTo || '/staff';
          return;
        }
        if (d.token) {
          try {
            localStorage.setItem('lapiez-rider-token', d.token);
            if (d.rider) localStorage.setItem('lapiez-rider', JSON.stringify(d.rider));
          } catch {}
        }
        await loadSession();
      } else {
        setLoginErr(d.error || 'Invalid Rider ID/Phone or password.');
      }
    } catch {
      setLoginErr('Sign in failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      localStorage.removeItem('lapiez-rider-token');
      localStorage.removeItem('lapiez-rider');
    } catch {}
    await fetch('/api/auth/rider', { method: 'DELETE', credentials: 'include' }).catch(() => {});
    setAuthenticated(false);
    setPasswordInput('');
  };

  const handleToggleDuty = async () => {
    if (!rider) return;
    const nextOnline = !rider.isOnline;
    const res = await riderFetch('/api/rider/status?portal=rider', {
      method: 'PATCH',
      body: JSON.stringify({ isOnline: nextOnline }),
    });
    if (res.ok) {
      setRider({ ...rider, isOnline: nextOnline });
      toast(nextOnline ? 'On duty' : 'Off duty');
    }
  };

  const handleOrderStatus = async (
    order: any,
    status:
      | 'Picked Up'
      | 'Out For Delivery'
      | 'Delivered'
      | 'Customer Unavailable'
      | 'Delivery Failed'
      | 'Returned to Store'
  ) => {
    setBusyOrderId(order.orderId);
    try {
      const res = await riderFetch('/api/rider/status?portal=rider', {
        method: 'POST',
        body: JSON.stringify({
          orderId: order.orderId,
          status,
          failureReason: failureReasonMap[order.orderId] || status,
          deliveryPhotoUrl: photoProofMap[order.orderId] || undefined,
          collectionMethod: 'CASH',
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.success) {
        toast(`#${order.orderId}: ${status}`);
        broadcastCmsUpdate('orders');
        await loadData();
        if (tab === 'details') setTab('home');
      } else {
        toast(d.error || 'Update failed.');
      }
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSubmitCod = async () => {
    setSubmittingCod(true);
    try {
      const res = await riderFetch('/api/ops/cod?portal=rider', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.success) {
        toast('COD settlement submitted.');
        await loadData();
      } else {
        toast(d.error || 'Failed to submit COD.');
      }
    } finally {
      setSubmittingCod(false);
    }
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveReason.trim()) return;
    const res = await riderFetch('/api/ops/leaves?portal=rider', {
      method: 'POST',
      body: JSON.stringify({ fromDate: leaveDate, toDate: leaveDate, reason: leaveReason.trim() }),
    });
    if (res.ok) {
      setLeaveReason('');
      toast('Leave request submitted.');
      loadData();
    }
  };

  const parseBreakdown = (ord: any) => {
    let breakdown: any = null;
    if (ord?.deliveryBreakdownJson) {
      try {
        breakdown = JSON.parse(ord.deliveryBreakdownJson);
      } catch {}
    }
    let items: any[] = [];
    if (ord?.itemsJson) {
      try {
        const parsed = JSON.parse(ord.itemsJson);
        if (Array.isArray(parsed)) items = parsed;
      } catch {}
    }
    const cleanAddr = String(ord?.address || '').split('•')[0].trim();
    const isCod =
      String(ord?.paymentMethod || '').toLowerCase().includes('cod') ||
      String(ord?.paymentMethod || '').toLowerCase().includes('cash');

    return {
      cleanAddr,
      distanceKm: breakdown?.roadDistanceKm || null,
      weightKg: ord?.packedWeightKg || breakdown?.totalActualWeightKg || null,
      items,
      itemCount: items.reduce((s, it) => s + (Number(it.quantity) || 1), 0) || items.length,
      isCod,
      payable: isCod && ord?.paymentStatus !== 'Paid' ? Number(ord?.totalAmount || 0) : 0,
    };
  };

  const getMapUrl = (order: any) => {
    const addr = String(order?.address || '').split('•')[0].trim();
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr || 'Garhwa, Jharkhand')}`;
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">Rider Panel</h1>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Rider ID or Phone</label>
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  required
                  className="w-full h-11 px-3 pr-10 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#2563EB]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginErr && <p className="text-rose-600 font-medium">{loginErr}</p>}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full h-11 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
            >
              {loggingIn ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex justify-between text-xs text-slate-500">
            <Link href="/rider/register" className="text-[#2563EB] font-medium">Register</Link>
            <Link href="/staff" className="hover:text-slate-900">Staff Panel</Link>
          </div>
        </div>
      </div>
    );
  }

  const currentOrder = assignedOrders[0] || null;
  const upcomingOrders = assignedOrders.slice(1);
  const currentMeta = currentOrder ? parseBreakdown(currentOrder) : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 pb-24 max-w-md mx-auto border-x border-slate-200/80 shadow-xs">
      {/* Header */}
      <header className="bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 py-3 sticky top-0 z-20 flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="text-base font-bold text-slate-900 leading-tight truncate">
            {rider?.name ? `${rider.name}` : 'Rider App'}
          </h1>
          <span className="text-[11px] font-medium text-slate-500">
            {rider?.riderCode || 'DELIVERY'} • {rider?.vehicleType || 'Bike'}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleDuty}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              rider?.isOnline
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-slate-100 text-slate-600 border border-slate-200'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${rider?.isOnline ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            <span>{rider?.isOnline ? 'On duty' : 'Off duty'}</span>
          </button>
          <button
            type="button"
            onClick={() => loadData()}
            className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {toastMsg && (
        <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium text-center shadow-sm">
          {toastMsg}
        </div>
      )}

      {/* Body */}
      <main className="p-4 space-y-4">
        {/* Top 4 Compact KPI Tiles */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
            <span className="text-[11px] font-medium text-slate-500 block">Pending Deliveries</span>
            <strong className="text-xl font-bold text-slate-900 mt-0.5 block">
              {String(metrics.pendingDeliveries || 0).padStart(2, '0')}
            </strong>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
            <span className="text-[11px] font-medium text-slate-500 block">Delivered Today</span>
            <strong className="text-xl font-bold text-emerald-700 mt-0.5 block">
              {String(metrics.deliveredToday || 0).padStart(2, '0')}
            </strong>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
            <span className="text-[11px] font-medium text-slate-500 block">COD to Submit</span>
            <strong className="text-lg font-bold text-slate-900 mt-0.5 block">
              ₹{Number(metrics.codToSubmit || 0).toLocaleString('en-IN')}
            </strong>
          </div>
          <div
            onClick={() => setTab('collections')}
            className="bg-blue-50/70 border border-blue-200 rounded-2xl p-3.5 shadow-2xs cursor-pointer"
          >
            <span className="text-[11px] font-semibold text-[#2563EB] block">Available Payout</span>
            <strong className="text-lg font-bold text-[#1E3A8A] mt-0.5 block">
              ₹{Number(metrics.walletBalance || 0).toLocaleString('en-IN')}
            </strong>
          </div>
        </div>

        {/* 1. HOME */}
        {tab === 'home' && (
          <div className="space-y-4">
            {currentOrder && currentMeta ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#2563EB]">{currentOrder.orderStatus}</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {currentMeta.isCod ? 'COD' : 'Prepaid'}
                  </span>
                </div>

                <div>
                  <h2 className="text-lg font-bold text-slate-900">#{currentOrder.orderId}</h2>
                  <p className="text-sm font-semibold text-slate-800 mt-0.5">{currentOrder.customerName}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1 text-xs">
                  <span className="text-slate-500 block">Customer Address</span>
                  <p className="font-medium text-slate-900">{currentMeta.cleanAddr}</p>
                  <p className="text-slate-500">
                    {currentMeta.distanceKm ? `${currentMeta.distanceKm} km · ` : ''}
                    {currentMeta.itemCount} items
                    {currentMeta.weightKg ? ` · ${currentMeta.weightKg} kg` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div>
                    <span className="text-[11px] text-slate-500 block">Amount to collect</span>
                    <strong className="text-lg font-bold text-slate-900">
                      {currentMeta.payable > 0 ? `₹${currentMeta.payable.toLocaleString('en-IN')}` : '₹0 (Paid)'}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrder(currentOrder);
                      setTab('details');
                    }}
                    className="text-xs font-semibold text-[#2563EB] flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>Details</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {requirePhotoProof && (
                  <input
                    type="text"
                    placeholder="Delivery photo link (optional)"
                    value={photoProofMap[currentOrder.orderId] || ''}
                    onChange={(e) => setPhotoProofMap((m) => ({ ...m, [currentOrder.orderId]: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  />
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={`tel:${currentOrder.phone}`}
                    className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Call</span>
                  </a>
                  <a
                    href={getMapUrl(currentOrder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-4 h-4" />
                    <span>Navigate</span>
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => setChatOrderId(currentOrder.orderId)}
                  className="w-full h-10 rounded-xl border border-blue-200 text-[#2563EB] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-4 h-4" />
                  Order Chat
                </button>

                {/* Controlled Status Actions */}
                <div className="space-y-2 pt-1">
                  {currentOrder.orderStatus === 'Rider Assigned' && (
                    <button
                      type="button"
                      disabled={busyOrderId === currentOrder.orderId}
                      onClick={() => handleOrderStatus(currentOrder, 'Picked Up')}
                      className="w-full h-11 rounded-xl bg-[#2563EB] text-white text-sm font-semibold cursor-pointer"
                    >
                      Mark Picked Up
                    </button>
                  )}

                  {['Rider Assigned', 'Picked Up', 'Packed', 'Ready for Pickup'].includes(currentOrder.orderStatus) && (
                    <button
                      type="button"
                      disabled={busyOrderId === currentOrder.orderId}
                      onClick={() => handleOrderStatus(currentOrder, 'Out For Delivery')}
                      className="w-full h-11 rounded-xl bg-[#2563EB] text-white text-sm font-semibold cursor-pointer"
                    >
                      Out for Delivery
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyOrderId === currentOrder.orderId}
                    onClick={() => handleOrderStatus(currentOrder, 'Delivered')}
                    className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Mark Delivered</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-400">
                No active deliveries assigned
              </div>
            )}

            {/* Upcoming Deliveries */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900">Upcoming Deliveries</h3>
              {upcomingOrders.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">No upcoming deliveries</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {upcomingOrders.map((ord) => {
                    const m = parseBreakdown(ord);
                    return (
                      <button
                        key={ord.orderId}
                        type="button"
                        onClick={() => {
                          setSelectedOrder(ord);
                          setTab('details');
                        }}
                        className="w-full py-2.5 flex items-center justify-between text-xs cursor-pointer"
                      >
                        <div className="text-left">
                          <strong className="text-slate-900 block">#{ord.orderId}</strong>
                          <span className="text-slate-500">
                            {m.distanceKm ? `${m.distanceKm} km` : ord.customerName}
                          </span>
                        </div>
                        <span className="font-semibold text-slate-900">
                          {m.isCod ? `₹${Number(ord.totalAmount || 0).toLocaleString('en-IN')}` : 'Prepaid'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Available Packed Orders Ready to Claim */}
            {readyOrders.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-bold text-slate-900">Ready for Pickup ({readyOrders.length})</h3>
                <div className="divide-y divide-slate-100">
                  {readyOrders.map((ord) => (
                    <div key={ord.orderId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <strong className="text-slate-900 block">#{ord.orderId} • {ord.customerName}</strong>
                        <span className="text-slate-500 block truncate">{ord.address}</span>
                      </div>
                      <button
                        type="button"
                        disabled={busyOrderId === ord.orderId}
                        onClick={() => handleAcceptReadyOrder(ord)}
                        className="px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {busyOrderId === ord.orderId ? 'Wait...' : 'Accept'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 2. ALL MY ORDERS */}
        {tab === 'orders' && (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {assignedOrders.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">No pending deliveries</p>
            ) : (
              assignedOrders.map((ord) => {
                const m = parseBreakdown(ord);
                return (
                  <button
                    key={ord.orderId}
                    type="button"
                    onClick={() => {
                      setSelectedOrder(ord);
                      setTab('details');
                    }}
                    className="w-full p-4 flex items-center justify-between text-left text-xs cursor-pointer hover:bg-slate-50"
                  >
                    <div>
                      <strong className="text-slate-900 block">#{ord.orderId} • {ord.customerName}</strong>
                      <span className="text-slate-500 block">{m.cleanAddr}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#2563EB] font-medium shrink-0">
                      {ord.orderStatus}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* 3. ORDER DETAILS & FAILURE / RETURN OPTIONS */}
        {tab === 'details' && selectedOrder && (() => {
          const m = parseBreakdown(selectedOrder);
          return (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-base font-bold text-slate-900">Order #{selectedOrder.orderId}</h2>
                <button
                  type="button"
                  onClick={() => setTab('home')}
                  className="text-[#2563EB] font-semibold cursor-pointer"
                >
                  Back
                </button>
              </div>

              <div className="space-y-1">
                <strong className="text-slate-900 block">{selectedOrder.customerName}</strong>
                <p className="text-slate-600">{selectedOrder.phone}</p>
                <p className="text-slate-600">{m.cleanAddr}</p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <strong className="text-slate-800 block">Products ({m.itemCount})</strong>
                {m.items.map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between text-slate-600">
                    <span>{it.name} × {it.quantity || 1}</span>
                    <span>₹{Number(it.price || 0).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href={`tel:${selectedOrder.phone}`}
                  className="h-10 rounded-xl bg-slate-100 text-slate-800 font-semibold flex items-center justify-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Customer</span>
                </a>
                <a
                  href={getMapUrl(selectedOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 rounded-xl bg-blue-50 text-[#2563EB] font-semibold flex items-center justify-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Navigate</span>
                </a>
              </div>
              <button
                type="button"
                onClick={() => setChatOrderId(selectedOrder.orderId)}
                className="w-full h-10 rounded-xl border border-blue-200 text-[#2563EB] text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4" />
                Order Chat
              </button>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busyOrderId === selectedOrder.orderId}
                  onClick={() => handleOrderStatus(selectedOrder, 'Delivered')}
                  className="w-full h-11 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer"
                >
                  Mark Delivered
                </button>

                <input
                  type="text"
                  placeholder="Reason if delivery cannot be completed"
                  value={failureReasonMap[selectedOrder.orderId] || ''}
                  onChange={(e) =>
                    setFailureReasonMap((prev) => ({ ...prev, [selectedOrder.orderId]: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200"
                />

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={busyOrderId === selectedOrder.orderId}
                    onClick={() => handleOrderStatus(selectedOrder, 'Customer Unavailable')}
                    className="h-9 rounded-lg bg-amber-50 text-amber-800 font-medium cursor-pointer"
                  >
                    Unavailable
                  </button>
                  <button
                    type="button"
                    disabled={busyOrderId === selectedOrder.orderId}
                    onClick={() => handleOrderStatus(selectedOrder, 'Delivery Failed')}
                    className="h-9 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                  >
                    Failed
                  </button>
                  <button
                    type="button"
                    disabled={busyOrderId === selectedOrder.orderId}
                    onClick={() => handleOrderStatus(selectedOrder, 'Returned to Store')}
                    className="h-9 rounded-lg bg-slate-100 text-slate-700 font-medium cursor-pointer"
                  >
                    Returned
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 4. PAYOUT & COD SETTLEMENT */}
        {tab === 'collections' && (
          <div className="space-y-4">
            <div className="bg-gradient-to-br from-[#1E3A8A] to-[#2563EB] text-white rounded-2xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-medium text-blue-100 uppercase tracking-wider block">
                    Total Payout Balance
                  </span>
                  <strong className="text-3xl font-bold mt-1 block">
                    ₹{Number(metrics.walletBalance || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
                  <Wallet className="w-5 h-5 text-white" />
                </div>
              </div>
              <div className="pt-2.5 border-t border-white/15 flex items-center justify-between text-xs text-blue-100">
                <span>Payout Mode: {rider?.salaryModel || 'Per Delivery'}</span>
                <span className="font-semibold text-white">
                  {rider?.commissionPerOrder ? `₹${rider.commissionPerOrder} / delivery` : 'Active'}
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs text-slate-500 block">COD Cash to Submit</span>
                  <strong className="text-xl font-bold text-slate-900">
                    ₹{Number(metrics.codToSubmit || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <button
                  type="button"
                  disabled={submittingCod || Number(metrics.codToSubmit || 0) <= 0}
                  onClick={handleSubmitCod}
                  className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  Submit COD
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {codRows.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No COD collections yet</p>
              ) : (
                codRows.map((c) => (
                  <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <strong className="text-slate-900 block">#{c.orderId}</strong>
                      <span className="text-slate-500">{c.collectionMethod}</span>
                    </div>
                    <div className="text-right">
                      <strong className="text-slate-900 block">₹{Number(c.collectedAmount || 0).toLocaleString('en-IN')}</strong>
                      <span className="text-[11px] text-slate-500">{c.status}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {settlements.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 text-xs">
                <strong className="text-slate-900 block">Settlement History</strong>
                {settlements.map((s) => (
                  <div key={s.id} className="flex justify-between py-1.5 border-t border-slate-100">
                    <span>{s.settlementNumber}</span>
                    <span>
                      ₹{Number(s.amountSubmitted || 0).toLocaleString('en-IN')} ({s.status})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 5. HISTORY */}
        {tab === 'history' && (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {completedOrders.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-400">No delivery history yet</p>
            ) : (
              completedOrders.map((ord) => (
                <div key={ord.id} className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <strong className="text-slate-900 block">#{ord.orderId} • {ord.customerName}</strong>
                    <span className="text-slate-500">{ord.orderStatus}</span>
                  </div>
                  <strong className="text-slate-900">₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}</strong>
                </div>
              ))
            )}
          </div>
        )}

        {/* 6. PROFILE, PAYOUT & ATTENDANCE */}
        {tab === 'profile' && (
          <div className="space-y-4 text-xs">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <strong className="text-sm text-slate-900 block">{rider?.name}</strong>
              <p className="text-slate-500">
                {rider?.riderCode} • {rider?.phone}
              </p>
              <p className="text-slate-500">
                Vehicle: {rider?.vehicleType} {rider?.vehicleNumber ? `• ${rider.vehicleNumber}` : ''}
              </p>
              <div className="pt-2 border-t border-slate-100 flex justify-between">
                <span className="text-slate-500">Payout Model</span>
                <strong className="text-slate-900">{rider?.salaryModel || 'PER_DELIVERY'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payout Balance</span>
                <strong className="text-emerald-700">₹{Number(rider?.walletBalance || 0).toLocaleString('en-IN')}</strong>
              </div>
            </div>

            <form onSubmit={handleLeaveSubmit} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <strong className="text-slate-900 block">Leave Request</strong>
              <input
                type="date"
                value={leaveDate}
                onChange={(e) => setLeaveDate(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
              />
              <input
                type="text"
                required
                placeholder="Reason"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
              />
              <button
                type="submit"
                className="w-full h-9 rounded-xl bg-[#2563EB] text-white font-semibold cursor-pointer"
              >
                Submit Leave
              </button>
              {leaves.length > 0 && (
                <div className="pt-2 space-y-1">
                  {leaves.map((l) => (
                    <div key={l.id} className="flex justify-between text-slate-600">
                      <span>{l.fromDate}</span>
                      <span>{l.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </form>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full h-11 rounded-xl bg-rose-50 text-rose-700 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </main>

      {/* Bottom Fixed Mobile Navigation */}
      <nav className="fixed bottom-0 inset-x-0 max-w-md mx-auto bg-white/95 backdrop-blur-xs border-t border-slate-200 px-2 py-2 grid grid-cols-5 z-30 shadow-xs">
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'orders', label: 'Orders', icon: Package },
            { id: 'collections', label: 'Payout', icon: Wallet },
            { id: 'history', label: 'History', icon: History },
            { id: 'profile', label: 'Profile', icon: User },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id || (tab === 'details' && item.id === 'home');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center py-1 gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#2563EB]' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      {chatOrderId && (
        <OrderChatModal
          key={chatOrderId}
          orderId={chatOrderId}
          isOpen
          onClose={() => setChatOrderId(null)}
          currentUserType="RIDER"
        />
      )}
    </div>
  );
}
