'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Pusher from 'pusher-js';
import {
  Bike, Power, MapPin, Phone, CheckCircle, Navigation,
  Wallet, RefreshCw, User, ExternalLink, Bell, Package, Download,
  MessageSquare, Radio, Check, CreditCard, Copy
} from 'lucide-react';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';
import OrderChatModal from '../../components/OrderChatModal';
import { BRAND_ASSETS } from '../../data/storeData';
import { PortalSidebarShell } from '../../components/PortalSidebarShell';

interface OrderItem {
  id?: string;
  name: string;
  price: number;
  quantity: number;
}

interface Order {
  id: string;
  orderId: string;
  customerName: string;
  phone: string;
  address: string;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  orderStatus: string;
  itemsJson?: string;
  createdAt: string;
  deliveredAt?: string;
}

function parseOrderItems(itemsJson?: string): OrderItem[] {
  if (!itemsJson) return [];
  try {
    const arr = JSON.parse(itemsJson);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function getRiderAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...extra,
  };
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('lapiez-rider-token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export default function RiderApp() {
  const router = useRouter();
  const [rider, setRider] = useState<any>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [activeTab, setActiveTab] = useState<'available' | 'active' | 'completed' | 'payouts'>('active');

  const [availableOrders, setAvailableOrders] = useState<Order[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [completedOrders, setCompletedOrders] = useState<Order[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [loadingPayouts, setLoadingPayouts] = useState(false);
  const [copiedPayoutUtr, setCopiedPayoutUtr] = useState<string | null>(null);
  const [stats, setStats] = useState({
    todayDeliveries: 0,
    todayEarnings: 0,
    codCollectedToday: 0,
    totalCompleted: 0,
  });
  const [initialLoading, setInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const hasLoadedOnceRef = useRef(false);

  // Rapido-Style Live Chat, Call Logging & Real-time GPS State
  const [chatOrderId, setChatOrderId] = useState<string | null>(null);
  const [callModalOrder, setCallModalOrder] = useState<Order | null>(null);
  const [callOutcomeNote, setCallOutcomeNote] = useState('');
  const [isSavingCallOutcome, setIsSavingCallOutcome] = useState(false);
  const [currentCoordsText, setCurrentCoordsText] = useState('');

  const fetchPayouts = useCallback(async (riderId: string) => {
    try {
      setLoadingPayouts(true);
      const res = await fetch(`/api/admin/payouts?riderId=${encodeURIComponent(riderId)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setPayouts(data);
      }
    } catch (err) {
      console.error('Failed to load payouts:', err);
    } finally {
      setLoadingPayouts(false);
    }
  }, []);

  // 1. Check Login
  useEffect(() => {
    const localRiderStr = localStorage.getItem('lapiez-rider');
    if (!localRiderStr) {
      router.push('/rider/login');
      return;
    }
    try {
      const parsed = JSON.parse(localRiderStr);
      setRider(parsed);
      setIsOnline(parsed.isOnline ?? true);
    } catch {
      router.push('/rider/login');
    }
  }, [router]);

  // 2. Fetch Real Orders, Stats & Live Profile from PostgreSQL (Zero Flicker)
  const fetchOrders = useCallback(async (riderId: string, silent = false) => {
    if (!hasLoadedOnceRef.current && !silent) {
      setInitialLoading(true);
    } else {
      setIsRefreshing(true);
    }
    try {
      const res = await fetch(`/api/rider/orders?riderId=${encodeURIComponent(riderId)}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: getRiderAuthHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.rider) {
          if (data.rider.isBlocked) {
            localStorage.removeItem('lapiez-rider');
            localStorage.removeItem('lapiez-rider-token');
            router.push('/rider/login');
            return;
          }
          setRider((prev: any) => {
            const merged = { ...prev, ...data.rider };
            try { localStorage.setItem('lapiez-rider', JSON.stringify(merged)); } catch {}
            return merged;
          });
          setIsOnline(Boolean(data.rider.isOnline));
        }
        const avail = Array.isArray(data.availableOrders) ? data.availableOrders : [];
        const act = Array.isArray(data.activeOrders) ? data.activeOrders : [];
        const comp = Array.isArray(data.completedOrders) ? data.completedOrders : [];
        setAvailableOrders(avail);
        setActiveOrders(act);
        setCompletedOrders(comp);
        if (data.stats) setStats(data.stats);
        if (!hasLoadedOnceRef.current && act.length === 0 && avail.length > 0) {
          setActiveTab('available');
        }
        hasLoadedOnceRef.current = true;
      }
    } catch (err) {
      console.error('Failed to load rider orders:', err);
    } finally {
      setInitialLoading(false);
      setIsRefreshing(false);
    }
  }, [router]);

  useEffect(() => {
    if (!rider?.id) return;
    fetchOrders(rider.id, false);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchOrders(rider.id, true);
      }
    }, 25000);
    return () => clearInterval(interval);
  }, [rider?.id, fetchOrders]);

  // 3. Pusher Real-time Listener
  useEffect(() => {
    if (!rider?.id) return;

    const pusherKey = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const pusherCluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'ap2';
    if (!pusherKey) return;

    let pusher: Pusher | null = null;
    try {
      pusher = new Pusher(pusherKey, { cluster: pusherCluster });
      const channel = pusher.subscribe('riders-channel');

      channel.bind('new-order', () => {
        try {
          new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3').play().catch(() => {});
        } catch {}
        fetchOrders(rider.id, true);
      });

      channel.bind('order-assigned', (data: { riderId?: string }) => {
        if (data?.riderId === rider.id) {
          try {
            new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3').play().catch(() => {});
          } catch {}
          setActiveTab('active');
        }
        fetchOrders(rider.id, true);
      });

      channel.bind('order-taken', (data: { orderId: string; dbId: string }) => {
        setAvailableOrders((prev) => prev.filter((o) => o.orderId !== data.orderId && o.id !== data.dbId));
      });
    } catch (err) {
      console.warn('Pusher init skipped:', err);
    }

    return () => {
      if (pusher) pusher.unsubscribe('riders-channel');
    };
  }, [rider?.id, fetchOrders]);

  // 4. Live Continuous GPS Location Streaming (Rapido Captain Style)
  useEffect(() => {
    if (!rider?.id || !isOnline) return;

    let watchId: number | null = null;

    const sendCoords = (lat: number, lng: number) => {
      const coordsString = `GPS: ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      setCurrentCoordsText(coordsString);
      fetch('/api/rider/location', {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          riderId: rider.id,
          lat,
          lng,
          locationText: coordsString,
        }),
      }).catch(() => {});
    };

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendCoords(pos.coords.latitude, pos.coords.longitude),
        () => {},
        { enableHighAccuracy: true, timeout: 10000 }
      );

      try {
        watchId = navigator.geolocation.watchPosition(
          (pos) => sendCoords(pos.coords.latitude, pos.coords.longitude),
          () => {},
          { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
        );
      } catch {}
    }

    const interval = setInterval(() => {
      if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => sendCoords(pos.coords.latitude, pos.coords.longitude),
          () => {},
          { enableHighAccuracy: false, timeout: 5000 }
        );
      }
    }, 15000);

    return () => {
      if (watchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      clearInterval(interval);
    };
  }, [rider?.id, isOnline]);

  // Toggle Online/Offline Duty (With Activity Logging)
  const handleToggleOnline = async () => {
    if (!rider) return;
    const nextState = !isOnline;
    setIsOnline(nextState);

    try {
      await fetch(`/api/admin/riders/${rider.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isOnline: nextState }),
      });

      await fetch('/api/rider/activity', {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          riderId: rider.id,
          activityType: nextState ? 'ONLINE' : 'OFFLINE',
          title: nextState ? 'Duty Switched ON' : 'Duty Switched OFF',
          description: nextState
            ? 'Rider is now online, transmitting live GPS, and ready to accept deliveries.'
            : 'Rider switched duty off.',
          locationText: currentCoordsText || rider.city || 'Garhwa',
        }),
      }).catch(() => {});

      const updated = { ...rider, isOnline: nextState };
      setRider(updated);
      localStorage.setItem('lapiez-rider', JSON.stringify(updated));
    } catch (err) {
      console.error('Failed to sync online status:', err);
    }
  };

  // Handle Call Customer
  const handleCallCustomer = async (order: Order) => {
    if (!rider) return;
    try {
      await fetch('/api/rider/call-log', {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          riderId: rider.id,
          orderId: order.orderId,
          customerName: order.customerName,
          customerPhone: order.phone,
          callStatus: 'INITIATED',
        }),
      });
    } catch (err) {
      console.error('Error logging call:', err);
    }

    window.location.href = `tel:${order.phone}`;
    setCallModalOrder(order);
    setCallOutcomeNote('');
  };

  const handleSaveCallOutcome = async (status: string, note?: string) => {
    if (!callModalOrder || !rider) return;
    try {
      setIsSavingCallOutcome(true);
      await fetch('/api/rider/call-log', {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          riderId: rider.id,
          orderId: callModalOrder.orderId,
          customerName: callModalOrder.customerName,
          customerPhone: callModalOrder.phone,
          callStatus: status,
          outcomeNote: note || callOutcomeNote,
        }),
      });
      setCallModalOrder(null);
      setCallOutcomeNote('');
    } catch (err) {
      console.error('Failed to update call log:', err);
    } finally {
      setIsSavingCallOutcome(false);
    }
  };

  // Accept Order
  const handleAcceptOrder = async (order: Order) => {
    if (!rider) return;
    try {
      setActionLoading(order.id);
      const res = await fetch(`/api/orders/${order.orderId || order.id}/accept`, {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ riderId: rider.id }),
      });

      const data = await res.json();
      if (res.ok) {
        setActiveTab('active');
        await fetchOrders(rider.id, true);
      } else {
        alert(data.error || 'Unable to accept order.');
      }
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  // Step 1 Report: Picked Up from Showroom
  const handleReportPickup = async (order: Order) => {
    if (!rider) return;
    try {
      setActionLoading(`pickup-${order.id}`);
      await fetch('/api/rider/activity', {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          riderId: rider.id,
          orderId: order.orderId,
          activityType: 'PICKED_UP',
          title: `Picked Up from Showroom (#${order.orderId})`,
          description: `Rider ${rider.name} (${rider.riderCode}) picked up the order from Lapiez Showroom and is out for delivery.`,
          locationText: currentCoordsText || 'Lapiez Showroom, Chiniya Road, Garhwa',
        }),
      });

      // Update status to Out For Delivery
      await fetch('/api/staff/orders', {
        method: 'PUT',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          orderId: order.orderId,
          orderStatus: 'Out For Delivery',
          staffName: `Rider: ${rider.name}`,
        }),
      }).catch(() => {});

      alert(`✅ Order #${order.orderId} Picked Up report sent! Admin & Staff have been notified live.`);
      await fetchOrders(rider.id, true);
    } catch (err: any) {
      alert('Error reporting pickup: ' + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  // Step 2 Report: Reached Customer Address
  const handleReportArrived = async (order: Order) => {
    if (!rider) return;
    try {
      setActionLoading(`arrived-${order.id}`);
      await fetch('/api/rider/activity', {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          riderId: rider.id,
          orderId: order.orderId,
          activityType: 'ARRIVED_CUSTOMER',
          title: `Arrived at Customer Address (#${order.orderId})`,
          description: `Rider ${rider.name} has arrived at the customer address (${order.address}).`,
          locationText: currentCoordsText || order.address,
        }),
      });

      alert(`📍 Arrival report sent! Showroom Staff & Admin have been notified.`);
      await fetchOrders(rider.id, true);
    } catch (err: any) {
      alert('Error reporting arrival: ' + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  // Mark Delivered
  const handleMarkDelivered = async (order: Order) => {
    const rate = Number(rider?.commissionPerOrder) || 25;
    if (!confirm(`Confirm delivery of #${order.orderId} to ${order.customerName}?`)) return;

    try {
      setActionLoading(order.id);
      const res = await fetch(`/api/orders/${order.orderId || order.id}/deliver`, {
        method: 'POST',
        credentials: 'include',
        headers: getRiderAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ payoutAmount: rate }),
      });

      const data = await res.json();
      if (res.ok) {
        await fetchOrders(rider.id, true);
      } else {
        alert(data.error || 'Failed to mark delivered');
      }
    } catch (err: any) {
      alert('Error: ' + err.message);
    } finally {
      setActionLoading(null);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/rider', { method: 'DELETE', credentials: 'include' }).catch(() => {});
    localStorage.removeItem('lapiez-rider');
    localStorage.removeItem('lapiez-rider-token');
    router.replace('/rider/login');
  };

  if (!rider) {
    return (
      <div className="min-h-screen bg-slate-50 text-gray-800 flex items-center justify-center text-sm font-semibold">
        Loading Lapiez Rider App...
      </div>
    );
  }

  const rate = Number(rider.commissionPerOrder) || 25;

  return (
    <PortalSidebarShell
      brandTitle={rider.name}
      brandSubtitle={`${rider.vehicleType || 'BIKE'}${rider.vehicleNumber ? ` • ${rider.vehicleNumber}` : ''}`}
      badgeText={rider.riderCode || undefined}
      activeNavId={activeTab}
      onSelectNav={(id) => {
        if (id === 'payouts' && rider?.id) fetchPayouts(rider.id);
        if (id === 'available' || id === 'active' || id === 'completed' || id === 'payouts') {
          setActiveTab(id);
        }
      }}
      navItems={[
        { id: 'available', label: 'Ready Orders', subtitle: 'Available delivery pool', icon: Bell, badge: availableOrders.length || undefined },
        { id: 'active', label: 'Active Deliveries', subtitle: 'Assigned to you', icon: Navigation, badge: activeOrders.length || undefined },
        { id: 'completed', label: 'Completed', subtitle: 'Delivery history', icon: CheckCircle, badge: completedOrders.length || undefined },
        { id: 'payouts', label: 'Earnings & Payouts', subtitle: 'Settlement ledger', icon: Wallet },
      ]}
      headerActions={
        <>
          <button
            type="button"
            onClick={handleToggleOnline}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              isOnline
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-white animate-pulse' : 'bg-slate-400'}`} />
            <span>{isOnline ? 'ONLINE' : 'OFFLINE'}</span>
          </button>

          <Link
            href="/rider/portal"
            className="p-2 bg-white hover:bg-slate-50 text-slate-700 rounded-xl border border-slate-200 transition-colors"
            title="Payout & Bank Portal"
          >
            <User className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </>
      }
      sidebarFooter={
        <div className="space-y-1.5">
          <Link
            href="/rider/portal"
            className="w-full px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-2 border border-slate-200"
          >
            <CreditCard className="w-3.5 h-3.5 text-[#1A56DB]" />
            <span>Bank &amp; UPI Portal</span>
          </Link>
          <a
            href="/downloads/lapiez-rider.apk"
            download="Lapiez-Rider-App.apk"
            className="w-full px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-2 border border-emerald-200"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Download Rider APK</span>
          </a>
        </div>
      }
    >
      {/* Main Body */}
      <div className="space-y-4 pb-20 lg:pb-6">
        {/* Rapido-Style Duty ON / Live GPS Streaming Indicator */}
        <div className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between transition-all ${
          isOnline
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : 'bg-slate-100 border-slate-200 text-slate-600'
        }`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-3 h-3 rounded-full flex-shrink-0 ${isOnline ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'}`} />
            <div className="min-w-0">
              <strong className="block font-bold truncate">
                {isOnline ? 'Duty Online • Realtime GPS Active' : 'Duty Offline • Go Online to receive orders'}
              </strong>
              <span className="text-[11px] text-slate-500 font-mono block truncate">
                {isOnline ? (currentCoordsText || 'Broadcasting live GPS to Admin') : 'GPS tracking paused while offline'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleOnline}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer shrink-0 ${
              isOnline
                ? 'bg-white text-slate-800 border border-slate-300 shadow-xs hover:bg-slate-50'
                : 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
            }`}
          >
            {isOnline ? 'Duty OFF' : 'Duty ON'}
          </button>
        </div>
        {/* Wallet & Today Stats Card (Clean White Executive Theme) */}
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/90 shadow-xs text-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">Wallet Balance</span>
              <div className="text-3xl font-black text-slate-900 mt-0.5 tracking-tight">
                ₹{Number(rider.walletBalance || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <Link
              href="/rider/portal"
              className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-xs text-[#1A56DB] font-extrabold flex items-center gap-1 border border-slate-200 transition-colors"
            >
              <span>Bank / Payouts</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center text-xs">
            <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Today Done</span>
              <strong className="text-sm font-black text-slate-900">{stats.todayDeliveries}</strong>
            </div>
            <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Today Earned</span>
              <strong className="text-sm font-black text-emerald-600">₹{stats.todayEarnings}</strong>
            </div>
            <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">COD Collected</span>
              <strong className="text-sm font-black text-amber-600">₹{stats.codCollectedToday}</strong>
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-gray-100 p-1 rounded-2xl border border-gray-200 text-xs font-bold shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('available')}
            className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'available' ? 'bg-[#1A56DB] text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Ready ({availableOrders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'active' ? 'bg-orange-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Active ({activeOrders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'completed' ? 'bg-emerald-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <CheckCircle className="w-3.5 h-3.5" />
            <span>Done ({completedOrders.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('payouts');
              if (rider?.id) fetchPayouts(rider.id);
            }}
            className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'payouts' ? 'bg-[#1A56DB] text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Payouts</span>
          </button>
        </div>

        {/* Refresh Header */}
        <div className="flex items-center justify-between text-xs text-gray-500 px-1">
          <span className="font-semibold">
            {activeTab === 'available'
              ? 'Available Delivery Pool'
              : activeTab === 'active'
              ? 'Assigned to You'
              : activeTab === 'completed'
              ? 'Completed Deliveries'
              : 'Payout Settlements History'}
          </span>
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'payouts') {
                if (rider?.id) fetchPayouts(rider.id);
              } else {
                fetchOrders(rider.id, true);
              }
            }}
            className="flex items-center gap-1 text-[#1A56DB] hover:text-[#1E40AF] font-bold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing || loadingPayouts ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* TAB 1: AVAILABLE ORDERS */}
        {activeTab === 'available' && (
          <div className="space-y-3">
            {initialLoading && availableOrders.length === 0 ? (
              <div className="py-12 text-center text-gray-500 text-sm">Loading orders...</div>
            ) : availableOrders.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-3xl p-8 text-center space-y-2 shadow-xs">
                <Bike className="w-12 h-12 text-gray-400 mx-auto" />
                <h3 className="font-bold text-gray-900 text-base">No Ready Orders Available</h3>
                <p className="text-gray-500 text-xs">Orders will appear here as soon as the store marks them ready.</p>
              </div>
            ) : (
              availableOrders.map((order) => {
                const items = parseOrderItems(order.itemsJson);
                return (
                  <div key={order.id} className="bg-white border border-gray-200 rounded-3xl p-4 sm:p-5 shadow-xs space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-xs font-mono font-bold text-[#1A56DB] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                          #{order.orderId}
                        </span>
                        <h4 className="font-bold text-gray-900 text-base mt-1.5">{order.customerName}</h4>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-black text-emerald-600">₹{order.totalAmount.toLocaleString('en-IN')}</span>
                        <span className="block text-[10px] text-amber-700 font-bold bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 mt-0.5">
                          {order.paymentMethod} • {order.paymentStatus}
                        </span>
                      </div>
                    </div>

                    {items.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-700">
                        {items.map((it, idx) => (
                          <span key={idx} className="bg-gray-50 px-2 py-0.5 rounded-md border border-gray-200 font-medium">
                            {it.quantity}x {it.name}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="bg-gray-50 p-3 rounded-2xl border border-gray-200 text-xs text-gray-700 flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <span className="leading-relaxed font-medium">{order.address}</span>
                    </div>

                    <div className="pt-1 flex gap-2">
                      <a
                        href={`tel:${order.phone}`}
                        className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-3 rounded-2xl text-xs flex items-center justify-center gap-1.5 border border-gray-200 transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5 text-[#1A56DB]" />
                        <span>Call</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleAcceptOrder(order)}
                        disabled={actionLoading === order.id}
                        className="flex-[2] bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 text-white font-extrabold py-3 rounded-2xl text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>{actionLoading === order.id ? 'Accepting...' : `Accept (₹${rate})`}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: ACTIVE ON-ROAD ORDERS */}
        {activeTab === 'active' && (
          <div className="space-y-3">
            {activeOrders.length > 1 && (
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 flex items-center justify-between text-xs text-blue-900 font-bold shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
                  <span>Multi-Delivery Active ({activeOrders.length} Orders assigned)</span>
                </div>
                <span className="text-[11px] font-semibold text-blue-700 bg-white px-2.5 py-0.5 rounded-md border border-blue-200">
                  Total: ₹{activeOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0).toLocaleString('en-IN')}
                </span>
              </div>
            )}

            {activeOrders.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-3xl p-8 text-center space-y-2 shadow-xs">
                <Navigation className="w-12 h-12 text-gray-400 mx-auto" />
                <h3 className="font-bold text-gray-900 text-base">No Active Deliveries</h3>
                <p className="text-gray-500 text-xs">Accept an order from the Ready tab or wait for dispatch assignment.</p>
              </div>
            ) : (
              activeOrders.map((order) => {
                const items = parseOrderItems(order.itemsJson);
                const cleanCustPhone = (order.phone || '').replace(/\D/g, '').slice(-10);
                return (
                  <div key={order.id} className="bg-white border-2 border-orange-400 rounded-3xl p-4 sm:p-5 shadow-md space-y-3.5">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full font-bold">
                            {order.orderStatus}
                          </span>
                          <span className="text-xs font-mono font-bold text-gray-600">#{order.orderId}</span>
                        </div>
                        <h4 className="font-bold text-gray-900 text-lg mt-1">{order.customerName}</h4>
                        <p className="text-xs text-gray-600 flex items-center gap-1 mt-0.5 font-medium">
                          <Phone className="w-3 h-3 text-[#1A56DB]" /> {order.phone}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-xl font-black text-emerald-600">₹{order.totalAmount.toLocaleString('en-IN')}</span>
                        <span className={`block text-[11px] font-bold ${
                          order.paymentStatus === 'Paid' ? 'text-emerald-700 bg-emerald-50' : 'text-amber-800 bg-amber-50'
                        } px-2 py-0.5 rounded mt-0.5 border border-gray-200`}>
                          {order.paymentMethod === 'COD' && order.paymentStatus !== 'Paid' ? 'Collect Cash (COD)' : order.paymentStatus}
                        </span>
                      </div>
                    </div>

                    {items.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-gray-700">
                        {items.map((it, idx) => (
                          <span key={idx} className="bg-gray-50 px-2.5 py-1 rounded-lg border border-gray-200 flex items-center gap-1 font-medium">
                            <Package className="w-3 h-3 text-[#1A56DB]" />
                            <span>{it.quantity}x {it.name}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="bg-gray-50 p-3.5 rounded-2xl border border-gray-200 space-y-2 text-xs">
                      <div className="flex items-start gap-2 text-gray-700">
                        <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        <span className="leading-relaxed font-medium">{order.address}</span>
                      </div>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.address)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#1A56DB] font-bold hover:underline pt-0.5"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Navigate on Google Maps</span>
                      </a>
                    </div>

                    {/* Rapido-Style Step-by-Step Delivery Progress Reporting */}
                    <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-3 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-700 uppercase tracking-wider">
                        <span>Milestone Progress Reports</span>
                        <span className="text-[10px] text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                          Live to Staff &amp; Admin
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {/* Step 1: Showroom Pickup */}
                        <button
                          type="button"
                          onClick={() => handleReportPickup(order)}
                          disabled={actionLoading === `pickup-${order.id}`}
                          className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
                        >
                          <Package className="w-3.5 h-3.5 text-[#1A56DB]" />
                          <span>{actionLoading === `pickup-${order.id}` ? 'Sending...' : '1. Showroom Picked Up'}</span>
                        </button>

                        {/* Step 2: Arrived at Customer Location */}
                        <button
                          type="button"
                          onClick={() => handleReportArrived(order)}
                          disabled={actionLoading === `arrived-${order.id}`}
                          className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 font-bold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-2xs active:scale-95 disabled:opacity-50"
                        >
                          <MapPin className="w-3.5 h-3.5 text-rose-600" />
                          <span>{actionLoading === `arrived-${order.id}` ? 'Sending...' : '2. Reached Address'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Quick Communication & Final Delivery Action Row */}
                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCallCustomer(order)}
                        className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2.5 rounded-xl text-xs flex flex-col items-center justify-center gap-1 border border-slate-200 transition-colors cursor-pointer"
                        title="Call Customer Directly"
                      >
                        <Phone className="w-4 h-4 text-[#1A56DB]" />
                        <span className="text-[10px]">3. Call</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setChatOrderId(order.orderId)}
                        className="bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold py-2.5 rounded-xl text-xs flex flex-col items-center justify-center gap-1 border border-blue-200 transition-colors cursor-pointer"
                        title="In-App Live Chat"
                      >
                        <MessageSquare className="w-4 h-4 text-[#1A56DB]" />
                        <span className="text-[10px]">Chat</span>
                      </button>

                      <a
                        href={`https://wa.me/91${cleanCustPhone}?text=${encodeURIComponent(`Hello ${order.customerName}, I am your Lapiez Delivery Rider (${rider.name}) on the way with Order #${order.orderId}.`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold py-2.5 rounded-xl text-xs flex flex-col items-center justify-center gap-1 border border-emerald-200 transition-colors"
                        title="WhatsApp Message"
                      >
                        <WhatsAppIcon className="w-4 h-4 text-emerald-600" />
                        <span className="text-[10px]">WhatsApp</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleMarkDelivered(order)}
                        disabled={actionLoading === order.id}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2.5 rounded-xl text-xs flex flex-col items-center justify-center gap-1 shadow-sm active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle className="w-4 h-4" />
                        <span className="text-[10px]">{actionLoading === order.id ? 'Saving...' : `4. Deliver (+₹${rate})`}</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: COMPLETED DELIVERIES */}
        {activeTab === 'completed' && (
          <div className="space-y-3">
            {completedOrders.length === 0 ? (
              <div className="bg-white border border-gray-200 rounded-3xl p-8 text-center space-y-2 shadow-xs">
                <CheckCircle className="w-12 h-12 text-gray-400 mx-auto" />
                <h3 className="font-bold text-gray-900 text-base">No Completed Deliveries Yet</h3>
                <p className="text-gray-500 text-xs">Earn ₹{rate} in your wallet for each completed delivery.</p>
              </div>
            ) : (
              completedOrders.map((order) => (
                <div key={order.id} className="bg-white border border-gray-200 rounded-3xl p-4 flex items-center justify-between gap-3 shadow-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-gray-600">#{order.orderId}</span>
                      <span className="text-[10px] text-gray-500">₹{order.totalAmount.toLocaleString('en-IN')} ({order.paymentMethod})</span>
                    </div>
                    <h5 className="font-bold text-gray-900 text-sm truncate mt-0.5">{order.customerName}</h5>
                    <p className="text-[11px] text-gray-500 truncate">{order.address}</p>
                  </div>

                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 flex-shrink-0">
                    +₹{rate}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: PAYOUT SETTLEMENT HISTORY */}
        {activeTab === 'payouts' && (
          <div className="space-y-3 font-sans">
            <div className="bg-white border border-slate-200/90 rounded-3xl p-4 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Current Wallet Balance</span>
                  <div className="text-2xl font-black text-slate-900 mt-0.5">
                    ₹{Number(rider?.walletBalance || 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <Link
                  href="/rider/portal"
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-[#1A56DB] border border-blue-200 text-xs font-bold flex items-center gap-1 shadow-2xs transition-all"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Update Bank / UPI</span>
                </Link>
              </div>
            </div>

            {loadingPayouts && payouts.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs space-y-2">
                <RefreshCw className="w-6 h-6 animate-spin mx-auto text-slate-900" />
                <p>Loading payout records...</p>
              </div>
            ) : payouts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-2 shadow-xs">
                <CreditCard className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="font-bold text-slate-800 text-base">No Payout Records Yet</h3>
                <p className="text-slate-500 text-xs max-w-xs mx-auto">
                  Transfers made by Lapiez Admin to your UPI or Bank account will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {payouts.map((p) => {
                  const formattedDate = new Date(p.createdAt).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={p.id}
                      className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs space-y-2"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="text-lg font-black text-emerald-700">
                            +₹{Number(p.amount).toLocaleString('en-IN')}
                          </div>
                          <span className="text-[11px] text-slate-400 font-mono block mt-0.5">
                            {formattedDate}
                          </span>
                        </div>

                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {p.status || 'PAID'}
                        </span>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-2.5 border border-slate-200/80 text-xs space-y-1">
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Mode:</span>
                          <strong className="text-slate-900 font-semibold">{p.paymentMode}</strong>
                        </div>

                        {p.utrNumber && (
                          <div className="flex items-center justify-between text-slate-600">
                            <span>UTR / Ref:</span>
                            <div className="flex items-center gap-1.5 font-mono text-slate-900 font-bold">
                              <span>{p.utrNumber}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(p.utrNumber);
                                  setCopiedPayoutUtr(p.utrNumber);
                                  setTimeout(() => setCopiedPayoutUtr(null), 2000);
                                }}
                                className="text-slate-400 hover:text-slate-800 cursor-pointer"
                                title="Copy UTR"
                              >
                                {copiedPayoutUtr === p.utrNumber ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        )}

                        {p.note && (
                          <div className="text-[11px] text-slate-500 pt-0.5 border-t border-slate-200/60">
                            Note: {p.note}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Floating Navigation for Mobile */}
      <footer className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-gray-200 px-3 py-2.5 z-30 shadow-md">
        <div className="max-w-lg mx-auto flex items-center justify-around text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`flex flex-col items-center gap-1 font-bold cursor-pointer ${
              activeTab !== 'completed' ? 'text-[#1A56DB]' : 'text-gray-400 hover:text-gray-700'
            }`}
          >
            <Bike className="w-5 h-5" />
            <span>Orders</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('payouts');
              if (rider?.id) fetchPayouts(rider.id);
            }}
            className={`flex flex-col items-center gap-1 font-bold cursor-pointer transition-colors ${
              activeTab === 'payouts' ? 'text-[#1A56DB]' : 'text-gray-400 hover:text-gray-700'
            }`}
          >
            <Wallet className="w-5 h-5" />
            <span>Earnings</span>
          </button>

          <a
            href="/downloads/lapiez-rider.apk"
            download="Lapiez-Rider-App.apk"
            className="flex flex-col items-center gap-1 font-bold text-emerald-600 hover:text-emerald-700"
          >
            <Download className="w-5 h-5" />
            <span>APK</span>
          </a>

          <button
            type="button"
            onClick={handleLogout}
            className="flex flex-col items-center gap-1 font-bold text-rose-500 hover:text-rose-600 cursor-pointer"
          >
            <Power className="w-5 h-5" />
            <span>Logout</span>
          </button>
        </div>
      </footer>

      {/* Live In-App Chat Modal */}
      {chatOrderId && (
        <OrderChatModal
          orderId={chatOrderId}
          isOpen={!!chatOrderId}
          onClose={() => setChatOrderId(null)}
          currentUserType="RIDER"
          currentUserName={rider?.name || 'Rider'}
          riderId={rider?.id}
        />
      )}

      {/* Call Outcome Quick Logger Modal */}
      {callModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#1A56DB]">
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Call Outcome Log</h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Order #{callModalOrder.orderId} • {callModalOrder.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCallModalOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600 font-medium">
              Select the outcome of your call with the customer:
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { status: 'CONNECTED', label: 'Connected • On the way' },
                { status: 'NOT_REACHABLE', label: 'Not Reachable / Busy' },
                { status: 'UNANSWERED', label: 'Did Not Answer' },
                { status: 'WRONG_NUMBER', label: 'Wrong Number' },
              ].map((opt) => (
                <button
                  key={opt.status}
                  type="button"
                  onClick={() => handleSaveCallOutcome(opt.status, opt.label)}
                  disabled={isSavingCallOutcome}
                  className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-200 text-slate-700 hover:text-blue-700 font-bold text-left transition-colors cursor-pointer text-xs"
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-[11px] font-bold text-slate-500 block">
                Or write a custom note (Optional):
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="e.g. Requested delivery at 5:00 PM"
                  value={callOutcomeNote}
                  onChange={(e) => setCallOutcomeNote(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="button"
                  onClick={() => handleSaveCallOutcome('CUSTOM_NOTE', callOutcomeNote)}
                  disabled={isSavingCallOutcome || !callOutcomeNote.trim()}
                  className="px-3.5 py-2 bg-[#1A56DB] hover:bg-[#1E40AF] text-white rounded-xl text-xs font-bold transition-all disabled:opacity-40 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </PortalSidebarShell>
  );
}
