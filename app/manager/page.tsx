'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, Lock, Key, Phone, LogOut, RefreshCw, Package, Users, Bike,
  Wrench, Boxes, MessageSquare, CheckCircle2, XCircle, Clock, Search,
  ExternalLink, FileText, Store, AlertTriangle, TrendingUp, Eye, EyeOff,
  CreditCard, ClipboardList, Check, UserCheck, LayoutDashboard, Copy, ArrowRight
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { getCleanWhatsAppNumber, BRAND_ASSETS } from '@/data/storeData';
import { WhatsAppIcon } from '@/components/WhatsAppIcon';
import StaffManager from '@/components/admin/StaffManager';
import RidersManager from '@/components/admin/RidersManager';
import { FleetOpsConsole } from '@/components/admin/FleetOpsConsole';
import { UpiAutomationManager } from '@/components/admin/UpiAutomationManager';
import WarrantyManager from '@/components/admin/WarrantyManager';
import OrderRiderAssignModal from '@/components/admin/OrderRiderAssignModal';
import OrderChatModal from '@/components/OrderChatModal';
import SectionErrorBoundary from '@/components/SectionErrorBoundary';

type ManagerTab = 'overview' | 'orders' | 'staff' | 'riders' | 'fleetops' | 'warranty' | 'inventory';

interface LeadRecord {
  id: string;
  name: string;
  phone: string;
  email?: string;
  interest: string;
  notes: string;
  source: string;
  status: 'NEW' | 'CONTACTED' | 'CLOSED';
  createdAt: string;
}

export default function MainManagerPortalPage() {
  const { products, syncWithDatabase, showToast } = useStore();

  // Auth State
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [managerName, setManagerName] = useState('Main Manager');
  const [managerCode, setManagerCode] = useState('MANAGER');

  // Login Form
  const [loginMode, setLoginMode] = useState<'account' | 'passkey'>('account');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [passkey, setPasskey] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const loginGuard = React.useRef(false);

  // Dashboard State
  const [activeTab, setActiveTab] = useState<ManagerTab>('overview');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  const [ridersSummary, setRidersSummary] = useState<any[]>([]);
  const [staffSummary, setStaffSummary] = useState<any[]>([]);
  const [attendanceTodayCount, setAttendanceTodayCount] = useState(0);
  const [warrantyStats, setWarrantyStats] = useState({ total: 0, pending: 0 });
  const [leads, setLeads] = useState<LeadRecord[]>([]);

  // Orders Filter & Modals
  const [orderFilter, setOrderFilter] = useState<'all' | 'verify' | 'paid' | 'active' | 'pickup' | 'delivered'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [assignModalOrder, setAssignModalOrder] = useState<any | null>(null);
  const [chatOrder, setChatOrder] = useState<any | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Stock & Leads State
  const [stockSearch, setStockSearch] = useState('');
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [inventorySubTab, setInventorySubTab] = useState<'stock' | 'leads'>('stock');
  const [copiedPortalUrl, setCopiedPortalUrl] = useState(false);

  const loadAllOperationalData = useCallback(async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const todayStr = new Date().toISOString().split('T')[0];
      const [ordersRes, ridersRes, staffRes, attRes, warrantyRes, leadsRes] = await Promise.allSettled([
        fetch('/api/cms/orders', { cache: 'no-store' }),
        fetch('/api/admin/riders?includeQueue=true', { cache: 'no-store' }),
        fetch('/api/admin/staff', { cache: 'no-store' }),
        fetch(`/api/admin/staff/attendance?date=${todayStr}`, { cache: 'no-store' }),
        fetch('/api/warranty', { cache: 'no-store' }),
        fetch('/api/leads', { cache: 'no-store' }),
      ]);

      if (ordersRes.status === 'fulfilled' && ordersRes.value.ok) {
        const data = await ordersRes.value.json();
        if (Array.isArray(data)) setOrders(data);
      }
      if (ridersRes.status === 'fulfilled' && ridersRes.value.ok) {
        const data = await ridersRes.value.json();
        const list = Array.isArray(data) ? data : Array.isArray(data?.riders) ? data.riders : [];
        setRidersSummary(list);
      }
      if (staffRes.status === 'fulfilled' && staffRes.value.ok) {
        const data = await staffRes.value.json();
        if (Array.isArray(data)) setStaffSummary(data);
      }
      if (attRes.status === 'fulfilled' && attRes.value.ok) {
        const data = await attRes.value.json();
        if (typeof data?.stats?.presentCount === 'number') {
          setAttendanceTodayCount(data.stats.presentCount);
        } else if (Array.isArray(data?.todaySheet)) {
          const present = data.todaySheet.filter(
            (r: any) => r?.status === 'PRESENT' || r?.status === 'HALF_DAY'
          ).length;
          setAttendanceTodayCount(present);
        } else {
          const entries = data?.attendance || data?.records || {};
          if (entries && typeof entries === 'object') {
            const present = Object.values(entries).filter(
              (r: any) => r?.status === 'PRESENT' || r?.status === 'HALF_DAY'
            ).length;
            setAttendanceTodayCount(present);
          }
        }
      }
      if (warrantyRes.status === 'fulfilled' && warrantyRes.value.ok) {
        const data = await warrantyRes.value.json();
        const claims = Array.isArray(data?.claims) ? data.claims : Array.isArray(data) ? data : [];
        const openCount = claims.filter(
          (c: any) => !['DELIVERED_CLOSED', 'REJECTED'].includes(c.status)
        ).length;
        setWarrantyStats({ total: claims.length, pending: openCount });
      }
      if (leadsRes.status === 'fulfilled' && leadsRes.value.ok) {
        const data = await leadsRes.value.json();
        if (Array.isArray(data?.leads)) setLeads(data.leads);
      }
    } catch (err) {
      console.error('Manager dashboard load error:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/manager/auth', { cache: 'no-store' })
      .then(async (res) => {
        if (res.ok) {
          const data = await res.json();
          if (data?.authenticated) {
            setIsAuthenticated(true);
            setManagerName(data.staffName || 'Main Manager');
            setManagerCode(data.staffCode || 'MANAGER');
            loadAllOperationalData(true);
          }
        }
      })
      .catch(() => {})
      .finally(() => setIsCheckingAuth(false));
  }, [loadAllOperationalData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginGuard.current || isLoggingIn) return;
    if ((loginMode === 'account' && password.length > 128) || (loginMode === 'passkey' && passkey.length > 128)) {
      setLoginError('Password exceeds maximum allowed length.');
      return;
    }
    loginGuard.current = true;
    setLoginError('');
    setIsLoggingIn(true);
    try {
      const payload =
        loginMode === 'account'
          ? { identifier: identifier.trim(), password }
          : { pin: passkey, managerName: 'Main Manager' };

      const res = await fetch('/api/manager/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 429) {
        const retryAfter = Math.max(1, Number(res.headers.get('Retry-After')) || 30);
        setLoginError(`Too many attempts. Please wait ${retryAfter}s.`);
        setPassword('');
        setPasskey('');
        return;
      }
      if (!res.ok || !data?.success) {
        setLoginError(data?.error || 'Login failed. Credentials check karein.');
        setPassword('');
        setPasskey('');
        return;
      }
      setPassword('');
      setPasskey('');
      setIsAuthenticated(true);
      setManagerName(data.staffName || 'Main Manager');
      setManagerCode(data.staffCode || 'MANAGER');
      loadAllOperationalData(false);
    } catch {
      setLoginError('Network error. Dobara try karein.');
    } finally {
      loginGuard.current = false;
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/manager/auth', { method: 'DELETE' }).catch(() => {});
    setIsAuthenticated(false);
    setPassword('');
    setPasskey('');
  };

  // Order & Payment Controls
  const handlePaymentDecision = async (order: any, status: 'Paid' | 'Rejected') => {
    setUpdatingOrderId(order.orderId);
    try {
      let updatedAddr = order.address || '';
      const label = status === 'Paid' ? `Approved By: ${managerName}` : `Rejected By: ${managerName}`;
      if (/(?:Approved|Rejected) By:/i.test(updatedAddr)) {
        updatedAddr = updatedAddr.replace(/(?:Approved|Rejected) By:\s*([^•\n]+)/i, label);
      } else {
        updatedAddr = `${updatedAddr} • ${label}`;
      }

      const nextOrderStatus =
        status === 'Paid' && (order.orderStatus === 'Confirmed' || order.orderStatus === 'Pending')
          ? 'Packed'
          : order.orderStatus;

      const res = await fetch('/api/cms/orders', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.orderId,
          paymentStatus: status,
          orderStatus: nextOrderStatus,
          approvedBy: managerName,
          address: updatedAddr,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(
          status === 'Paid'
            ? `Order #${order.orderId} payment verified by ${managerName}!`
            : `Order #${order.orderId} payment marked Rejected.`
        );
        await loadAllOperationalData(true);
      } else {
        showToast(data.error || 'Order payment update failed.');
      }
    } catch {
      showToast('Failed to update order payment.');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleOrderStatusChange = async (orderId: string, newStatus: string) => {
    setUpdatingOrderId(orderId);
    try {
      const res = await fetch('/api/cms/orders', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, orderStatus: newStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`Order #${orderId} updated to ${newStatus}`);
        await loadAllOperationalData(true);
      } else {
        showToast(data.error || 'Failed to update status');
      }
    } catch {
      showToast('Network error updating order status');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleQuickRiderDecision = async (riderId: string, approvalStatus: 'APPROVED' | 'REJECTED') => {
    try {
      const res = await fetch(`/api/admin/riders/${riderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvalStatus }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(
          approvalStatus === 'APPROVED'
            ? 'Rider Approved! Ab yeh deliveries accept kar sakta hai.'
            : 'Rider application rejected.'
        );
        await loadAllOperationalData(true);
      } else {
        showToast(data.error || 'Rider update failed');
      }
    } catch {
      showToast('Failed to update rider approval');
    }
  };

  const handleToggleProductStock = async (product: any) => {
    setSavingProductId(product.id);
    try {
      const nextInStock = !product.inStock;
      const res = await fetch('/api/cms/products', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: product.id,
          inStock: nextInStock,
          stockQuantity: nextInStock ? Math.max(1, Number(product.stockQuantity) || 5) : 0,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast(`${product.name} marked ${nextInStock ? 'In Stock' : 'Out of Stock'}`);
        await syncWithDatabase?.({ forceFresh: true });
      } else {
        showToast(data.error || 'Stock update failed');
      }
    } catch {
      showToast('Network error updating stock');
    } finally {
      setSavingProductId(null);
    }
  };

  const handleUpdateLeadStatus = async (leadId: string, status: 'NEW' | 'CONTACTED' | 'CLOSED') => {
    try {
      const res = await fetch('/api/leads', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: leadId, status }),
      });
      if (res.ok) {
        setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status } : l)));
        showToast(`Lead status marked ${status}`);
      }
    } catch {
      showToast('Failed to update lead status');
    }
  };

  const handleCopyStaffPortal = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard.writeText(`${window.location.origin}/staff`);
    setCopiedPortalUrl(true);
    setTimeout(() => setCopiedPortalUrl(false), 2000);
  };

  // Computed KPI Metrics
  const pendingPaymentOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.paymentStatus === 'Verification Pending' ||
          o.paymentStatus === 'Pending' ||
          (!o.paymentStatus && o.paymentMethod !== 'COD')
      ),
    [orders]
  );

  const pendingRiders = useMemo(
    () => ridersSummary.filter((r) => r.approvalStatus === 'PENDING'),
    [ridersSummary]
  );

  const activeOrders = useMemo(
    () =>
      orders.filter(
        (o) => !['Delivered', 'Cancelled', 'Refunded'].includes(o.orderStatus)
      ),
    [orders]
  );

  const newLeadsCount = useMemo(
    () => leads.filter((l) => l.status === 'NEW').length,
    [leads]
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter === 'verify') {
        const isPending =
          o.paymentStatus === 'Verification Pending' ||
          o.paymentStatus === 'Pending' ||
          o.paymentStatus === 'COD Pending';
        if (!isPending) return false;
      } else if (orderFilter === 'paid') {
        if (o.paymentStatus !== 'Paid' && o.paymentStatus !== 'Verified') return false;
      } else if (orderFilter === 'active') {
        if (['Delivered', 'Cancelled'].includes(o.orderStatus)) return false;
      } else if (orderFilter === 'pickup') {
        if (!String(o.address || '').toLowerCase().includes('pickup')) return false;
      } else if (orderFilter === 'delivered') {
        if (o.orderStatus !== 'Delivered') return false;
      }

      if (!q) return true;
      return (
        String(o.orderId || '').toLowerCase().includes(q) ||
        String(o.customerName || '').toLowerCase().includes(q) ||
        String(o.customerPhone || o.phone || '').toLowerCase().includes(q) ||
        String(o.transactionId || o.utrNumber || '').toLowerCase().includes(q)
      );
    });
  }, [orders, orderFilter, orderSearch]);

  const filteredStockProducts = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    const list = products || [];
    if (!q) return list.slice(0, 60);
    return list
      .filter(
        (p: any) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.sku || '').toLowerCase().includes(q) ||
          String(p.brand || '').toLowerCase().includes(q) ||
          String(p.category || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [products, stockSearch]);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center mx-auto animate-pulse">
            <ShieldCheck className="w-6 h-6 text-indigo-400" />
          </div>
          <p className="text-sm font-bold text-slate-300">Verifying Main Manager Session...</p>
        </div>
      </div>
    );
  }

  // LOGIN SCREEN
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-indigo-800 px-6 py-6 text-white">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20">
                <ShieldCheck className="w-6 h-6 text-white" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full">
                  Operations HQ
                </span>
                <h1 className="text-xl font-black tracking-tight mt-1">Main Manager Command Center</h1>
              </div>
            </div>
            <p className="text-xs text-indigo-100 mt-2.5">
              Staff management, rider approval, payment verification, orders, attendance & warranty control — bina Super Admin load ke.
            </p>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => { setLoginMode('account'); setLoginError(''); }}
                className={`py-2 rounded-lg transition-all cursor-pointer ${
                  loginMode === 'account' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Manager ID Login
              </button>
              <button
                type="button"
                onClick={() => { setLoginMode('passkey'); setLoginError(''); }}
                className={`py-2 rounded-lg transition-all cursor-pointer ${
                  loginMode === 'passkey' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Master Passkey
              </button>
            </div>

            {loginError && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              {loginMode === 'account' ? (
                <>
                  <div>
                    <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wider block mb-1.5">
                      Manager Staff Code or Phone
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="e.g. LPZ-MGR-01 or 9471152304"
                        className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wider block mb-1.5">
                      Password / PIN
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter manager password"
                        className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="text-[11px] font-extrabold text-slate-600 uppercase tracking-wider block mb-1.5">
                    Owner / Master Passkey
                  </label>
                  <div className="relative">
                    <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      value={passkey}
                      onChange={(e) => setPasskey(e.target.value)}
                      placeholder="Enter Master Passkey"
                      className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 text-sm font-bold text-slate-900 focus:outline-none focus:border-indigo-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full h-11 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-black text-sm shadow-md transition-all cursor-pointer disabled:opacity-50"
              >
                {isLoggingIn ? 'Signing in...' : 'Open Manager Command Center'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-bold">
              <Link href="/staff" className="text-slate-500 hover:text-slate-900">
                ← Counter Staff Portal
              </Link>
              <Link href="/admin" className="text-indigo-600 hover:text-indigo-800">
                Super Admin →
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-900 pb-20 sm:pb-10">
      {/* Top Command Header */}
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-white border border-indigo-400/40 flex items-center justify-center flex-shrink-0 shadow-sm overflow-hidden">
              <img src={BRAND_ASSETS.LOGO_ICON_URL} alt="Lapiez" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base tracking-tight truncate">
                  LAPIEZ OPERATIONS HQ
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 text-[10px] font-mono font-bold">
                  {managerCode}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {managerName} • Staff, Attendance, Riders, Orders &amp; Delivery Control
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={handleCopyStaffPortal}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 cursor-pointer"
            >
              {copiedPortalUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedPortalUrl ? 'Copied /staff Link' : 'Share Staff Link'}</span>
            </button>

            <Link
              href="/staff"
              target="_blank"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Staff Desk</span>
            </Link>

            <Link
              href="/"
              target="_blank"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Storefront</span>
            </Link>

            <button
              type="button"
              onClick={() => loadAllOperationalData(false)}
              disabled={isRefreshing}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              title="Refresh All Data"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-indigo-400' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 text-xs font-bold border border-rose-500/30 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 flex items-center gap-1.5 overflow-x-auto pb-2.5 pt-1 scrollbar-hide">
          {[
            { id: 'overview', label: 'Command Overview', icon: LayoutDashboard },
            {
              id: 'orders',
              label: 'Orders & Payments',
              icon: CreditCard,
              badge: pendingPaymentOrders.length || undefined,
              badgeColor: 'bg-amber-400 text-slate-950',
            },
            {
              id: 'staff',
              label: 'Staff & Attendance',
              icon: Users,
              badge: staffSummary.length || undefined,
              badgeColor: 'bg-blue-500 text-white',
            },
            {
              id: 'riders',
              label: 'Riders & Approvals',
              icon: Bike,
              badge: pendingRiders.length || undefined,
              badgeColor: 'bg-rose-500 text-white',
            },
            {
              id: 'fleetops',
              label: 'Fleet-Ops Map',
              icon: ClipboardList,
              badge: undefined,
              badgeColor: 'bg-blue-500 text-white',
            },
            {
              id: 'warranty',
              label: 'Warranty & RMA',
              icon: Wrench,
              badge: warrantyStats.pending || undefined,
              badgeColor: 'bg-emerald-500 text-white',
            },
            {
              id: 'inventory',
              label: 'Stock & Leads',
              icon: Boxes,
              badge: newLeadsCount || undefined,
              badgeColor: 'bg-purple-500 text-white',
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as ManagerTab)}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${tab.badgeColor}`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            {/* Top 6 Action KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
              <button
                type="button"
                onClick={() => { setActiveTab('orders'); setOrderFilter('verify'); }}
                className="bg-white p-4 rounded-2xl border border-amber-200 hover:border-amber-400 text-left shadow-2xs transition-all cursor-pointer"
              >
                <span className="text-[10px] font-black text-amber-700 uppercase tracking-wider block">
                  Verify Payments
                </span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {pendingPaymentOrders.length}
                </span>
                <span className="text-[11px] font-bold text-amber-600 mt-1 flex items-center gap-1">
                  <span>Pending UTR/UPI</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('riders')}
                className="bg-white p-4 rounded-2xl border border-rose-200 hover:border-rose-400 text-left shadow-2xs transition-all cursor-pointer"
              >
                <span className="text-[10px] font-black text-rose-700 uppercase tracking-wider block">
                  New Rider Approvals
                </span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {pendingRiders.length}
                </span>
                <span className="text-[11px] font-bold text-rose-600 mt-1 flex items-center gap-1">
                  <span>{ridersSummary.length} Total Fleet</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('orders'); setOrderFilter('active'); }}
                className="bg-white p-4 rounded-2xl border border-blue-200 hover:border-blue-400 text-left shadow-2xs transition-all cursor-pointer"
              >
                <span className="text-[10px] font-black text-blue-700 uppercase tracking-wider block">
                  Active Orders
                </span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {activeOrders.length}
                </span>
                <span className="text-[11px] font-bold text-blue-600 mt-1 flex items-center gap-1">
                  <span>{orders.length} Total Orders</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('staff')}
                className="bg-white p-4 rounded-2xl border border-indigo-200 hover:border-indigo-400 text-left shadow-2xs transition-all cursor-pointer"
              >
                <span className="text-[10px] font-black text-indigo-700 uppercase tracking-wider block">
                  Staff Attendance Today
                </span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {attendanceTodayCount} / {staffSummary.length}
                </span>
                <span className="text-[11px] font-bold text-indigo-600 mt-1 flex items-center gap-1">
                  <span>Manage Staff &amp; IDs</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('warranty')}
                className="bg-white p-4 rounded-2xl border border-emerald-200 hover:border-emerald-400 text-left shadow-2xs transition-all cursor-pointer"
              >
                <span className="text-[10px] font-black text-emerald-700 uppercase tracking-wider block">
                  Open Warranty RMA
                </span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {warrantyStats.pending}
                </span>
                <span className="text-[11px] font-bold text-emerald-600 mt-1 flex items-center gap-1">
                  <span>{warrantyStats.total} All Claims</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('inventory'); setInventorySubTab('leads'); }}
                className="bg-white p-4 rounded-2xl border border-purple-200 hover:border-purple-400 text-left shadow-2xs transition-all cursor-pointer"
              >
                <span className="text-[10px] font-black text-purple-700 uppercase tracking-wider block">
                  New Customer Leads
                </span>
                <span className="text-2xl font-black text-slate-900 mt-1 block">
                  {newLeadsCount}
                </span>
                <span className="text-[11px] font-bold text-purple-600 mt-1 flex items-center gap-1">
                  <span>{leads.length} Inquiries</span>
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            </div>

            {/* Urgent Queues Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Pending Payment Approvals Queue */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-amber-50/50">
                  <h2 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-amber-600" />
                    <span>Pending Payment Verifications</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => { setActiveTab('orders'); setOrderFilter('verify'); }}
                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    View All →
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {pendingPaymentOrders.length === 0 ? (
                    <div className="p-6 text-center text-xs font-semibold text-slate-400">
                      Sabhi payments verified hain. Koi pending approval nahi hai!
                    </div>
                  ) : (
                    pendingPaymentOrders.slice(0, 5).map((order) => (
                      <div key={order.orderId} className="p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-xs text-slate-900">
                              #{order.orderId}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                              {order.paymentMethod || 'UPI'}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-slate-700 truncate mt-0.5">
                            {order.customerName} • ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                          </p>
                          {(order.transactionId || order.utrNumber) && (
                            <p className="text-[11px] font-mono font-bold text-indigo-700 mt-0.5">
                              UTR: {order.transactionId || order.utrNumber}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            disabled={updatingOrderId === order.orderId}
                            onClick={() => handlePaymentDecision(order, 'Paid')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={updatingOrderId === order.orderId}
                            onClick={() => handlePaymentDecision(order, 'Rejected')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Pending Rider Applications Queue */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-rose-50/50">
                  <h2 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-rose-600" />
                    <span>New Rider Onboarding Approvals</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('riders')}
                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    Open Fleet Control →
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {pendingRiders.length === 0 ? (
                    <div className="p-6 text-center text-xs font-semibold text-slate-400">
                      Abhi koi new rider approval ke liye pending nahi hai.
                    </div>
                  ) : (
                    pendingRiders.slice(0, 5).map((r) => (
                      <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900">{r.name}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {r.vehicleType || 'BIKE'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {r.phone} • {r.city || 'Garhwa'} {r.dlNumber ? `• DL: ${r.dlNumber}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => handleQuickRiderDecision(r.id, 'APPROVED')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickRiderDecision(r.id, 'REJECTED')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ORDERS & PAYMENT VERIFICATION */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {[
                  { key: 'all', label: `All (${orders.length})` },
                  { key: 'verify', label: `Verify Payment (${pendingPaymentOrders.length})` },
                  { key: 'active', label: `Active (${activeOrders.length})` },
                  { key: 'paid', label: 'Paid' },
                  { key: 'pickup', label: 'Store Pickup' },
                  { key: 'delivered', label: 'Delivered' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setOrderFilter(f.key as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                      orderFilter === f.key
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Order ID, Phone, Name, UTR..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            {orderFilter === 'verify' && (
              <UpiAutomationManager usePlainFetch />
            )}

            {filteredOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm font-bold text-slate-400">
                Is filter mein koi order nahi mila.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const isPaid = order.paymentStatus === 'Paid' || order.paymentStatus === 'Verified';
                  const isRejected = order.paymentStatus === 'Rejected';
                  const itemsList = Array.isArray(order.items) ? order.items : [];
                  const custPhone = order.customerPhone || order.phone || '';
                  const waNum = getCleanWhatsAppNumber(custPhone);
                  return (
                    <div
                      key={order.orderId}
                      className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-mono font-black text-sm text-slate-900">
                            #{order.orderId}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                              isPaid
                                ? 'bg-emerald-100 text-emerald-800'
                                : isRejected
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            Payment: {order.paymentStatus || 'Pending'}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                            {order.paymentMethod || 'UPI'}
                          </span>
                          {(order.transactionId || order.utrNumber) && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              UTR: {order.transactionId || order.utrNumber}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-base font-black text-slate-900">
                            ₹{Number(order.totalAmount || 0).toLocaleString('en-IN')}
                          </span>
                          <select
                            value={order.orderStatus || 'Confirmed'}
                            disabled={updatingOrderId === order.orderId}
                            onChange={(e) => handleOrderStatusChange(order.orderId, e.target.value)}
                            className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 cursor-pointer"
                          >
                            {['Confirmed', 'Packed', 'Ready', 'Out For Delivery', 'Shipped', 'Delivered', 'Cancelled'].map(
                              (st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              )
                            )}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-[10px] font-extrabold text-slate-400 uppercase block">
                            Customer
                          </span>
                          <p className="font-bold text-slate-900">{order.customerName}</p>
                          <p className="text-slate-600">{order.customerPhone || order.phone}</p>
                          <p className="text-slate-500 mt-0.5 line-clamp-2">{order.address}</p>
                        </div>

                        <div>
                          <span className="text-[10px] font-extrabold text-slate-400 uppercase block">
                            Items ({itemsList.length})
                          </span>
                          <ul className="space-y-0.5 text-slate-700 font-medium mt-0.5">
                            {itemsList.slice(0, 3).map((it: any, idx: number) => (
                              <li key={idx} className="truncate">
                                • {it.quantity || 1}x {it.name}
                              </li>
                            ))}
                            {itemsList.length > 3 && (
                              <li className="text-indigo-600 font-bold">
                                +{itemsList.length - 3} more items
                              </li>
                            )}
                          </ul>
                        </div>

                        <div className="flex flex-wrap items-center justify-start md:justify-end gap-2">
                          {!isPaid && (
                            <button
                              type="button"
                              disabled={updatingOrderId === order.orderId}
                              onClick={() => handlePaymentDecision(order, 'Paid')}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve Payment</span>
                            </button>
                          )}
                          {!isRejected && !isPaid && (
                            <button
                              type="button"
                              disabled={updatingOrderId === order.orderId}
                              onClick={() => handlePaymentDecision(order, 'Rejected')}
                              className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setAssignModalOrder(order)}
                            className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Bike className="w-3.5 h-3.5" />
                            <span>{order.riderId ? 'Change Rider' : 'Assign Rider'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setChatOrder(order)}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Chat</span>
                          </button>

                          <Link
                            href={`/invoice/${order.orderId}`}
                            target="_blank"
                            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>GST Bill</span>
                          </Link>

                          <a
                            href={`https://wa.me/${waNum}?text=${encodeURIComponent(
                              `Namaste ${order.customerName}, Lapiez Order #${order.orderId} (₹${order.totalAmount}) status: ${order.orderStatus}, Payment: ${order.paymentStatus}.`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200"
                            title="WhatsApp Customer"
                          >
                            <WhatsAppIcon className="w-4 h-4" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: STAFF, ATTENDANCE & PAYROLL */}
        {activeTab === 'staff' && (
          <div className="space-y-4">
            <SectionErrorBoundary title="Staff, Attendance & Payroll">
              <StaffManager />
            </SectionErrorBoundary>
          </div>
        )}

        {/* TAB 4: RIDERS FLEET & APPROVALS */}
        {activeTab === 'riders' && (
          <div className="space-y-4">
            <SectionErrorBoundary title="Riders Fleet & Approvals">
              <RidersManager initialTab={pendingRiders.length > 0 ? 'pending' : 'all'} />
            </SectionErrorBoundary>
          </div>
        )}

        {/* TAB 4B: FLEET-OPS DISPATCH & LIVE MAP */}
        {activeTab === 'fleetops' && (
          <div className="space-y-4">
            <SectionErrorBoundary title="Fleet-Ops Dispatch & Live Map">
              <FleetOpsConsole usePlainFetch />
            </SectionErrorBoundary>
          </div>
        )}

        {/* TAB 5: WARRANTY & RMA */}
        {activeTab === 'warranty' && (
          <div className="space-y-4">
            <SectionErrorBoundary title="Warranty & RMA Desk">
              <WarrantyManager staffName={managerName} />
            </SectionErrorBoundary>
          </div>
        )}

        {/* TAB 6: STOCK & LEADS */}
        {activeTab === 'inventory' && (
          <div className="space-y-4">
            <div className="flex bg-white p-1.5 rounded-2xl border border-slate-200 text-xs font-bold gap-1 max-w-md">
              <button
                type="button"
                onClick={() => setInventorySubTab('stock')}
                className={`flex-1 py-2 rounded-xl cursor-pointer ${
                  inventorySubTab === 'stock' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                }`}
              >
                Quick Stock Control ({(products || []).length})
              </button>
              <button
                type="button"
                onClick={() => setInventorySubTab('leads')}
                className={`flex-1 py-2 rounded-xl cursor-pointer ${
                  inventorySubTab === 'leads' ? 'bg-indigo-600 text-white' : 'text-slate-600'
                }`}
              >
                Customer Leads ({leads.length})
              </button>
            </div>

            {inventorySubTab === 'stock' ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-black text-sm text-slate-900">Live Product Stock Toggle</h2>
                    <p className="text-xs text-slate-500">
                      Product ko instant In-Stock / Out-of-Stock mark karein (bina Super Admin login kiye).
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={stockSearch}
                      onChange={(e) => setStockSearch(e.target.value)}
                      placeholder="Product name, SKU, brand..."
                      className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div className="divide-y divide-slate-100">
                  {filteredStockProducts.map((product: any) => (
                    <div
                      key={product.id}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{product.name}</p>
                        <p className="text-slate-500 mt-0.5">
                          ₹{Number(product.price || 0).toLocaleString('en-IN')} • {product.brand} • {product.category}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingProductId === product.id}
                        onClick={() => handleToggleProductStock(product)}
                        className={`px-3 py-1.5 rounded-xl font-extrabold flex-shrink-0 cursor-pointer transition-all disabled:opacity-50 ${
                          product.inStock
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                        }`}
                      >
                        {savingProductId === product.id
                          ? 'Saving...'
                          : product.inStock
                          ? '● In Stock (Click to Mark Out)'
                          : '○ Out of Stock (Enable)'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                <h2 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-indigo-600" />
                  <span>Customer Inquiries &amp; Store Leads</span>
                </h2>
                {leads.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-400 py-8 text-center">
                    Abhi tak koi customer lead record nahi hui hai.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {leads.map((lead) => (
                      <div
                        key={lead.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900">{lead.name}</span>
                            <span className="text-slate-600 font-mono">{lead.phone}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                lead.status === 'NEW'
                                  ? 'bg-amber-100 text-amber-800'
                                  : lead.status === 'CONTACTED'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {lead.status}
                            </span>
                          </div>
                          <p className="font-semibold text-indigo-700 mt-0.5">{lead.interest}</p>
                          {lead.notes && <p className="text-slate-600 mt-0.5">{lead.notes}</p>}
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          <select
                            value={lead.status}
                            onChange={(e) =>
                              handleUpdateLeadStatus(lead.id, e.target.value as any)
                            }
                            className="h-8 px-2 rounded-lg border border-slate-200 font-bold text-xs cursor-pointer"
                          >
                            <option value="NEW">NEW</option>
                            <option value="CONTACTED">CONTACTED</option>
                            <option value="CLOSED">CLOSED</option>
                          </select>
                          <a
                            href={`https://wa.me/${getCleanWhatsAppNumber(lead.phone)}?text=${encodeURIComponent(
                              `Namaste ${lead.name}, Lapiez team se call/message kar rahe hain aapke "${lead.interest}" inquiry ke liye.`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                            <span>Reply</span>
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      {assignModalOrder && (
        <OrderRiderAssignModal
          orderId={assignModalOrder.orderId}
          customerName={assignModalOrder.customerName}
          customerPhone={assignModalOrder.customerPhone || assignModalOrder.phone || ''}
          address={assignModalOrder.address || ''}
          totalAmount={Number(assignModalOrder.totalAmount || 0)}
          currentRiderId={assignModalOrder.riderId}
          onClose={() => setAssignModalOrder(null)}
          onSuccess={() => {
            setAssignModalOrder(null);
            loadAllOperationalData(true);
          }}
        />
      )}

      {chatOrder && (
        <OrderChatModal
          orderId={chatOrder.orderId}
          isOpen={true}
          onClose={() => setChatOrder(null)}
          currentUserType="ADMIN"
          currentUserName={managerName}
          riderId={chatOrder.riderId || undefined}
        />
      )}
    </div>
  );
}
