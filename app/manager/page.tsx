'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  LayoutGrid,
  ShoppingBag,
  Box,
  Boxes,
  Users,
  Bike,
  Truck,
  RotateCcw,
  Wallet,
  BarChart3,
  Receipt,
  Calendar,
  User,
  Bell,
  Clock,
  Menu,
  X,
  Search,
  Check,
  Plus,
  LogOut,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import StaffAttendanceRegister from '@/components/admin/StaffAttendanceRegister';
import { BRAND_ASSETS } from '@/data/storeData';
import { subscribeToCmsUpdates, broadcastCmsUpdate } from '@/lib/adminApi';

type ManagerPageId =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'staff'
  | 'riders'
  | 'deliveries'
  | 'returns'
  | 'collections'
  | 'expenses'
  | 'attendance'
  | 'reports'
  | 'profile';

const NAV_ITEMS: Array<{
  id: ManagerPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'products', label: 'Products', icon: Box },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'staff', label: 'Staff', icon: Users },
  { id: 'riders', label: 'Riders', icon: Bike },
  { id: 'deliveries', label: 'Deliveries', icon: Truck },
  { id: 'returns', label: 'Returns', icon: RotateCcw },
  { id: 'collections', label: 'Collections', icon: Wallet },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'attendance', label: 'Attendance', icon: Calendar },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export default function ManagerDashboardPage() {
  const { products, syncWithDatabase, showToast } = useStore();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [actorName, setActorName] = useState('Manager');
  const [actorCode, setActorCode] = useState('MANAGER');
  const [actorRole, setActorRole] = useState('MANAGER');
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  // Login form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Navigation
  const [page, setPage] = useState<ManagerPageId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Data
  const [overview, setOverview] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [deliveryAssignments, setDeliveryAssignments] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [codData, setCodData] = useState<any>({ summary: {}, collections: [], settlements: [] });
  const [expenses, setExpenses] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [reportData, setReportData] = useState<any>(null);

  // Interactive controls
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [inventorySearch, setInventorySearch] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [selectedDeliveryOrderId, setSelectedDeliveryOrderId] = useState<string | null>(null);
  const [allowSpecialVehicle, setAllowSpecialVehicle] = useState(false);

  // Forms
  const [taskTitle, setTaskTitle] = useState('');
  const [taskStaffId, setTaskStaffId] = useState('');
  const [taskOrderId, setTaskOrderId] = useState('');
  const [taskPriority, setTaskPriority] = useState('NORMAL');

  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Operations');
  const [expAmount, setExpAmount] = useState('');
  const [expMode, setExpMode] = useState('CASH');

  const [showAddProduct, setShowAddProduct] = useState(false);
  const [newProd, setNewProd] = useState({
    name: '',
    brand: '',
    category: 'Accessories',
    price: '',
    mrp: '',
    stockQuantity: '10',
    weightKg: '0.5',
    lengthCm: '20',
    widthCm: '15',
    heightCm: '10',
  });

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch('/api/ops/session', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.authenticated && (d.role === 'MANAGER' || d.role === 'ADMIN')) {
          setAuthenticated(true);
          setActorName(d.actorName || 'Manager');
          setActorCode(d.actorCode || 'MANAGER');
          setActorRole(d.role);
          setPermissions(d.permissions || {});
          return;
        }
      }
      setAuthenticated(false);
    } catch {
      setAuthenticated(false);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [ovRes, ordRes, stfRes, tskRes, ridRes, delRes, retRes, codRes, expRes, lvRes] =
        await Promise.allSettled([
          fetch('/api/ops/overview', { cache: 'no-store' }),
          fetch('/api/cms/orders', { cache: 'no-store' }),
          fetch('/api/admin/staff', { cache: 'no-store' }),
          fetch('/api/ops/tasks', { cache: 'no-store' }),
          fetch('/api/admin/riders?includeQueue=true', { cache: 'no-store' }),
          fetch('/api/ops/deliveries', { cache: 'no-store' }),
          fetch('/api/ops/returns', { cache: 'no-store' }),
          fetch('/api/ops/cod', { cache: 'no-store' }),
          fetch('/api/ops/expenses', { cache: 'no-store' }),
          fetch('/api/ops/leaves', { cache: 'no-store' }),
        ]);

      if (ovRes.status === 'fulfilled' && ovRes.value.ok) setOverview(await ovRes.value.json());
      if (ordRes.status === 'fulfilled' && ordRes.value.ok) {
        const d = await ordRes.value.json();
        setOrders(Array.isArray(d.orders) ? d.orders : []);
      }
      if (stfRes.status === 'fulfilled' && stfRes.value.ok) {
        const d = await stfRes.value.json();
        setStaffList(Array.isArray(d) ? d : []);
      }
      if (tskRes.status === 'fulfilled' && tskRes.value.ok) {
        const d = await tskRes.value.json();
        setTasks(Array.isArray(d.tasks) ? d.tasks : []);
      }
      if (ridRes.status === 'fulfilled' && ridRes.value.ok) {
        const d = await ridRes.value.json();
        setRiders(Array.isArray(d.riders) ? d.riders : Array.isArray(d) ? d : []);
      }
      if (delRes.status === 'fulfilled' && delRes.value.ok) {
        const d = await delRes.value.json();
        const list = Array.isArray(d.assignments) ? d.assignments : [];
        setDeliveryAssignments(list);
        if (!selectedDeliveryOrderId && list.length > 0) {
          setSelectedDeliveryOrderId(list[0].orderId);
        }
      }
      if (retRes.status === 'fulfilled' && retRes.value.ok) {
        const d = await retRes.value.json();
        setReturnsList(Array.isArray(d.returns) ? d.returns : []);
      }
      if (codRes.status === 'fulfilled' && codRes.value.ok) {
        setCodData(await codRes.value.json());
      }
      if (expRes.status === 'fulfilled' && expRes.value.ok) {
        const d = await expRes.value.json();
        setExpenses(Array.isArray(d.expenses) ? d.expenses : []);
      }
      if (lvRes.status === 'fulfilled' && lvRes.value.ok) {
        const d = await lvRes.value.json();
        setLeaves(Array.isArray(d.leaves) ? d.leaves : []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedDeliveryOrderId]);

  const loadReports = useCallback(async (period: 'daily' | 'weekly' | 'monthly') => {
    try {
      const res = await fetch(`/api/ops/reports?period=${period}`, { cache: 'no-store' });
      if (res.ok) setReportData(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!authenticated) return;
    loadData();
    const poll = setInterval(() => loadData(true), 15000);
    const onFocus = () => loadData(true);
    window.addEventListener('focus', onFocus);
    const unsub = subscribeToCmsUpdates(() => loadData(true));
    return () => {
      clearInterval(poll);
      window.removeEventListener('focus', onFocus);
      unsub();
    };
  }, [authenticated, loadData]);

  useEffect(() => {
    if (authenticated && page === 'reports') {
      loadReports(reportPeriod);
    }
  }, [authenticated, page, reportPeriod, loadReports]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    setLoginErr('');
    try {
      const res = await fetch('/api/ops/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        if (d.role === 'STAFF') {
          window.location.href = '/staff';
          return;
        }
        if (d.role === 'RIDER') {
          window.location.href = '/rider';
          return;
        }
        await loadSession();
      } else {
        setLoginErr(d.error || 'Invalid credentials.');
      }
    } catch {
      setLoginErr('Sign in failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/ops/session', { method: 'DELETE' });
    setAuthenticated(false);
    setPassword('');
  };

  const handleOrderStatus = async (orderId: string, orderStatus: string) => {
    const res = await fetch('/api/cms/orders', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ orderId, orderStatus }),
    });
    if (res.ok) {
      showToast(`Order #${orderId} updated.`);
      broadcastCmsUpdate('orders');
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to update order.');
    }
  };

  const handleAssignStaff = async (orderId: string, staffId: string) => {
    const res = await fetch('/api/ops/deliveries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ action: 'confirm_and_assign_staff', orderId, staffId }),
    });
    if (res.ok) {
      showToast(`Assigned to staff.`);
      broadcastCmsUpdate('orders');
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Assignment failed.');
    }
  };

  const handleAssignRider = async (orderId: string, riderId: string) => {
    const res = await fetch('/api/ops/deliveries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        action: 'assign_rider',
        orderId,
        riderId,
        allowSpecialVehicle,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast(`Rider assigned to #${orderId}.`);
      setAllowSpecialVehicle(false);
      broadcastCmsUpdate('orders');
      loadData();
    } else {
      showToast(d.error || 'Failed to assign rider.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await fetch('/api/ops/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        title: taskTitle.trim(),
        assignedToId: taskStaffId || null,
        orderId: taskOrderId.trim() || null,
        priority: taskPriority,
      }),
    });
    if (res.ok) {
      setTaskTitle('');
      setTaskOrderId('');
      showToast('Task assigned.');
      loadData();
    }
  };

  const handleUpdateStock = async (product: any) => {
    const qty = Number(stockDrafts[product.id] ?? product.stockQuantity ?? 0);
    if (isNaN(qty) || qty < 0) return;
    const res = await fetch('/api/cms/products', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ id: product.id, stockQuantity: qty, inStock: qty > 0 }),
    });
    if (res.ok) {
      showToast(`Stock updated for ${product.name}.`);
      await syncWithDatabase();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to update stock.');
    }
  };

  const handleToggleProductAvail = async (product: any) => {
    const nextInStock = !product.inStock;
    const res = await fetch('/api/cms/products', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ id: product.id, inStock: nextInStock, stockQuantity: nextInStock ? Math.max(1, Number(product.stockQuantity) || 10) : 0 }),
    });
    if (res.ok) {
      showToast(`${product.name} updated.`);
      await syncWithDatabase();
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/cms/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        ...newProd,
        price: Number(newProd.price) || 0,
        mrp: Number(newProd.mrp) || Number(newProd.price) || 0,
        stockQuantity: Number(newProd.stockQuantity) || 10,
        weightKg: Number(newProd.weightKg) || 0.5,
        lengthCm: Number(newProd.lengthCm) || 20,
        widthCm: Number(newProd.widthCm) || 15,
        heightCm: Number(newProd.heightCm) || 10,
        specs: newProd.brand,
        description: newProd.name,
        image: BRAND_ASSETS.LOGO_ICON_URL,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      setShowAddProduct(false);
      setNewProd({
        name: '',
        brand: '',
        category: 'Accessories',
        price: '',
        mrp: '',
        stockQuantity: '10',
        weightKg: '0.5',
        lengthCm: '20',
        widthCm: '15',
        heightCm: '10',
      });
      showToast('Product added.');
      await syncWithDatabase();
    } else {
      showToast(d.error || 'Failed to add product.');
    }
  };

  const handleReturnAction = async (id: string, action: 'approve' | 'reject' | 'exchange') => {
    const res = await fetch('/api/ops/returns', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ id, action }),
    });
    if (res.ok) {
      showToast(`Return ${action}d.`);
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Action failed.');
    }
  };

  const handleConfirmSettlement = async (settlementId: string) => {
    const res = await fetch('/api/ops/cod', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ settlementId }),
    });
    if (res.ok) {
      showToast('Settlement confirmed.');
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Confirmation failed.');
    }
  };

  const handleReconcileSingleCollection = async (collectionId: string) => {
    const res = await fetch('/api/ops/cod', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ collectionId }),
    });
    if (res.ok) {
      showToast('Collection settled.');
      loadData();
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim() || !expAmount) return;
    const res = await fetch('/api/ops/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        title: expTitle.trim(),
        category: expCategory,
        amount: Number(expAmount),
        paymentMode: expMode,
      }),
    });
    if (res.ok) {
      setExpTitle('');
      setExpAmount('');
      showToast('Expense recorded.');
      loadData();
    }
  };

  const handleRiderApproval = async (riderId: string, approvalStatus: 'APPROVED' | 'REJECTED') => {
    const res = await fetch(`/api/admin/riders/${encodeURIComponent(riderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ approvalStatus }),
    });
    if (res.ok) {
      showToast(`Rider ${approvalStatus.toLowerCase()}.`);
      loadData();
    }
  };

  const handleLeaveAction = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const res = await fetch('/api/ops/leaves', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      showToast(`Leave ${status.toLowerCase()}.`);
      loadData();
    }
  };

  const metrics = overview?.metrics || {};
  const activity = Array.isArray(overview?.orderActivity) ? overview.orderActivity : [];
  const maxBar = Math.max(1, ...activity.map((a: any) => Number(a.count || 0)));
  const recentOrders = Array.isArray(overview?.recentOrders) ? overview.recentOrders : [];

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderFilter !== 'ALL' && o.orderStatus !== orderFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        return (
          String(o.orderId || '').toLowerCase().includes(q) ||
          String(o.customerName || '').toLowerCase().includes(q) ||
          String(o.phone || '').includes(q)
        );
      }
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const selectedDelivery = useMemo(() => {
    return (
      deliveryAssignments.find((d) => d.orderId === selectedDeliveryOrderId) ||
      deliveryAssignments[0] ||
      null
    );
  }, [deliveryAssignments, selectedDeliveryOrderId]);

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
            <h1 className="text-lg font-bold text-slate-900">Manager Panel</h1>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">ID or Phone</label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Manager ID, phone, or admin"
                required
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full h-10 px-3 pr-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-[#2563EB]"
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
              className="w-full h-10 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {loggingIn ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex justify-between text-xs text-slate-500">
            <Link href="/staff" className="hover:text-slate-900">Staff Panel</Link>
            <Link href="/rider" className="hover:text-slate-900">Rider App</Link>
            <Link href="/admin" className="text-[#2563EB] font-medium">Admin</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <Box className="w-4 h-4" />
            </div>
            <span className="font-bold text-base text-slate-900">Manager Panel</span>
          </div>

          <div className="flex items-center gap-2.5">
            {actorRole === 'ADMIN' && (
              <Link
                href="/admin"
                className="text-xs font-medium text-[#2563EB] hover:underline px-2 py-1"
              >
                Admin
              </Link>
            )}
            <button
              type="button"
              onClick={() => loadData()}
              className="p-2 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setPage('orders')}
              className="relative p-2 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Pending Orders"
            >
              <Bell className="w-4 h-4" />
              {Number(metrics.pendingOrders || 0) > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setPage('profile')}
              className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
              title={actorName}
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar (Desktop) */}
        <aside className="hidden lg:block w-52 shrink-0 bg-white border-r border-slate-200 min-h-[calc(100vh-3.5rem)] p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-x-0 top-14 z-40 bg-white border-b border-slate-200 p-3 grid grid-cols-2 gap-1.5 shadow-md">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPage(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                    active ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold' : 'text-slate-700 bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-5xl space-y-5">
          {/* 1. OVERVIEW */}
          {page === 'overview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-slate-900">Overview</h1>
                <span className="text-xs font-medium text-slate-500">Today</span>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Today&apos;s orders</span>
                    <ShoppingBag className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">{metrics.todayOrders ?? 0}</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Pending orders</span>
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">{metrics.pendingOrders ?? 0}</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Active deliveries</span>
                    <Truck className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(metrics.activeDeliveries ?? 0).padStart(2, '0')}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Today&apos;s sales</span>
                    <Wallet className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    ₹{Number(metrics.todaySales || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Order Activity Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Order Activity</h2>
                <div className="relative h-44 flex items-end justify-between gap-2 pt-4 border-b border-dashed border-slate-200">
                  {activity.map((bar: any, idx: number) => {
                    const heightPct = Math.max(10, Math.round((Number(bar.count || 0) / maxBar) * 100));
                    return (
                      <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          title={`${bar.label}: ${bar.count} orders`}
                          style={{ height: `${heightPct}%` }}
                          className="w-full max-w-[26px] rounded-t-lg bg-[#2563EB] transition-all"
                        />
                        <span className="text-[10px] text-slate-400 hidden sm:block">{bar.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Orders */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Recent Orders</h2>
                {recentOrders.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No orders yet</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentOrders.slice(0, 5).map((ord: any) => (
                      <div key={ord.id} className="py-2.5 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">#{ord.orderId}</span>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold text-slate-900">
                            ₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              ord.orderStatus === 'Delivered'
                                ? 'bg-emerald-50 text-emerald-700'
                                : ord.orderStatus === 'Packed' || ord.orderStatus === 'Ready for Pickup'
                                ? 'bg-slate-100 text-slate-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {ord.orderStatus}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Staff & Riders */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Staff &amp; Riders</h2>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-slate-500 block">Staff on duty</span>
                    <strong className="text-lg font-bold text-slate-900 mt-0.5 block">
                      {String(metrics.staffOnDuty ?? 0).padStart(2, '0')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Riders available</span>
                    <strong className="text-lg font-bold text-slate-900 mt-0.5 block">
                      {String(metrics.ridersAvailable ?? 0).padStart(2, '0')}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. ORDERS */}
          {page === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-slate-900">Orders</h1>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order..."
                      className="h-9 pl-8 pr-3 rounded-xl bg-white border border-slate-200 text-xs"
                    />
                  </div>
                  <select
                    value={orderFilter}
                    onChange={(e) => setOrderFilter(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium"
                  >
                    <option value="ALL">All</option>
                    <option value="Pending">Pending</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Assigned to Staff">Assigned to Staff</option>
                    <option value="Packing">Packing</option>
                    <option value="Ready for Pickup">Ready for Pickup</option>
                    <option value="Out For Delivery">Out For Delivery</option>
                    <option value="Delivered">Delivered</option>
                  </select>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {filteredOrders.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No orders yet</p>
                ) : (
                  filteredOrders.slice(0, 60).map((ord) => (
                    <div key={ord.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-slate-900 font-bold">#{ord.orderId}</strong>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                            {ord.orderStatus}
                          </span>
                          <span className="text-slate-500">
                            {ord.paymentMethod} • {ord.paymentStatus}
                          </span>
                        </div>
                        <p className="text-slate-700 font-medium">
                          {ord.customerName} • {ord.phone}
                        </p>
                        <p className="text-slate-500">{ord.address}</p>
                        {ord.assignedStaffName && (
                          <p className="text-[#2563EB] font-medium">Staff: {ord.assignedStaffName}</p>
                        )}
                        {ord.rider?.name && (
                          <p className="text-emerald-700 font-medium">Rider: {ord.rider.name} {ord.rider.phone ? `(${ord.rider.phone})` : ''}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <div className="text-right mr-2">
                          <strong className="text-sm font-bold text-slate-900 block">
                            ₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}
                          </strong>
                          {Number(ord.deliveryFee || 0) > 0 && (
                            <span className="text-[11px] font-medium text-[#2563EB] block">
                              Delivery: ₹{Number(ord.deliveryFee).toLocaleString('en-IN')}
                            </span>
                          )}
                        </div>
                        {ord.orderStatus === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => handleOrderStatus(ord.orderId, 'Confirmed')}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                        )}
                        {['Pending', 'Confirmed'].includes(ord.orderStatus) && (
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (e.target.value) handleAssignStaff(ord.orderId, e.target.value);
                            }}
                            className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-medium cursor-pointer"
                          >
                            <option value="">Assign Staff</option>
                            {staffList
                              .filter((s) => s.role !== 'MANAGER')
                              .map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.name}
                                </option>
                              ))}
                          </select>
                        )}
                        {['Ready for Pickup', 'Packed', 'Ready'].includes(ord.orderStatus) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDeliveryOrderId(ord.orderId);
                              setPage('deliveries');
                            }}
                            className="h-8 px-3 rounded-lg bg-blue-50 text-[#2563EB] font-semibold cursor-pointer"
                          >
                            Assign Rider
                          </button>
                        )}
                        {ord.orderStatus !== 'Delivered' && ord.orderStatus !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => handleOrderStatus(ord.orderId, 'Cancelled')}
                            className="h-8 px-2.5 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 3. PRODUCTS */}
          {page === 'products' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-slate-900">Products</h1>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products..."
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                  />
                  {permissions.add_products !== false && (
                    <button
                      type="button"
                      onClick={() => setShowAddProduct((v) => !v)}
                      className="h-9 px-3.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Product</span>
                    </button>
                  )}
                </div>
              </div>

              {showAddProduct && (
                <form
                  onSubmit={handleCreateProduct}
                  className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="Product Name"
                    value={newProd.name}
                    onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Brand"
                    value={newProd.brand}
                    onChange={(e) => setNewProd({ ...newProd, brand: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Category"
                    value={newProd.category}
                    onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="number"
                    required
                    placeholder="Price (₹)"
                    value={newProd.price}
                    onChange={(e) => setNewProd({ ...newProd, price: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="number"
                    placeholder="Stock Qty"
                    value={newProd.stockQuantity}
                    onChange={(e) => setNewProd({ ...newProd, stockQuantity: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Weight (kg)"
                    value={newProd.weightKg}
                    onChange={(e) => setNewProd({ ...newProd, weightKg: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddProduct(false)}
                      className="h-9 px-4 rounded-lg bg-slate-100 text-slate-700 font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                    >
                      Save Product
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {products
                  .filter((p) =>
                    !productSearch.trim() ||
                    p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
                    p.brand.toLowerCase().includes(productSearch.toLowerCase())
                  )
                  .slice(0, 60)
                  .map((p) => (
                    <div key={p.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <strong className="text-slate-900 block truncate">{p.name}</strong>
                        <span className="text-slate-500">
                          {p.brand} • ₹{Number(p.price).toLocaleString('en-IN')} • Stock: {p.stockQuantity ?? 0}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleProductAvail(p)}
                        className={`h-8 px-3 rounded-lg font-medium cursor-pointer shrink-0 ${
                          p.inStock ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.inStock ? 'In Stock' : 'Out of Stock'}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* 4. INVENTORY */}
          {page === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-slate-900">Inventory</h1>
                <input
                  type="text"
                  value={inventorySearch}
                  onChange={(e) => setInventorySearch(e.target.value)}
                  placeholder="Search SKU or name..."
                  className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {products
                  .filter((p) =>
                    !inventorySearch.trim() ||
                    p.name.toLowerCase().includes(inventorySearch.toLowerCase()) ||
                    String(p.sku || '').toLowerCase().includes(inventorySearch.toLowerCase())
                  )
                  .slice(0, 60)
                  .map((p) => {
                    const qty = Number(p.stockQuantity ?? 0);
                    return (
                      <div key={p.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <strong className="text-slate-900 truncate">{p.name}</strong>
                            {qty <= 3 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[10px] font-semibold">
                                Low Stock
                              </span>
                            )}
                          </div>
                          <span className="text-slate-500">SKU: {p.sku}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min="0"
                            value={stockDrafts[p.id] ?? String(qty)}
                            onChange={(e) => setStockDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                            className="w-20 h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-center"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateStock(p)}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                          >
                            Update
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* 5. STAFF & TASKS */}
          {page === 'staff' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Staff</h1>

              <form
                onSubmit={handleCreateTask}
                className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Task title (e.g. Pack order #1048)"
                  className="sm:col-span-2 h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <select
                  value={taskStaffId}
                  onChange={(e) => setTaskStaffId(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <option value="">Any Staff</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.staffCode})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={taskOrderId}
                  onChange={(e) => setTaskOrderId(e.target.value)}
                  placeholder="Order # (optional)"
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  Assign Task
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">Team</h2>
                  <div className="divide-y divide-slate-100 text-xs">
                    {staffList.map((s) => (
                      <div key={s.id} className="py-2.5 flex items-center justify-between">
                        <div>
                          <strong className="text-slate-900 block">{s.name}</strong>
                          <span className="text-slate-500">
                            {s.staffCode} • {s.role} • {s.phone}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${
                            s.isBlocked ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {s.isBlocked ? 'Inactive' : 'Active'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">Tasks</h2>
                  <div className="divide-y divide-slate-100 text-xs">
                    {tasks.length === 0 ? (
                      <p className="text-slate-400 py-4">No tasks assigned</p>
                    ) : (
                      tasks.slice(0, 20).map((t) => (
                        <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <strong className="text-slate-900 block">{t.title}</strong>
                            <span className="text-slate-500">
                              {t.assignedToName || 'All Staff'}
                              {t.orderId ? ` • #${t.orderId}` : ''}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full font-medium ${
                              t.status === 'COMPLETED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6. RIDERS */}
          {page === 'riders' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Riders</h1>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {riders.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No riders yet</p>
                ) : (
                  riders.map((r) => (
                    <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <strong className="text-slate-900">{r.name}</strong>
                          <span className="text-slate-500">{r.riderCode || ''}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              r.isOnline ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {r.isOnline ? 'On duty' : 'Off duty'}
                          </span>
                        </div>
                        <span className="text-slate-500">
                          {r.vehicleType} {r.vehicleNumber ? `• ${r.vehicleNumber}` : ''} • {r.phone}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {r.approvalStatus === 'PENDING' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRiderApproval(r.id, 'APPROVED')}
                              className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRiderApproval(r.id, 'REJECTED')}
                              className="h-8 px-3 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                            {r.approvalStatus}
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 7. DELIVERIES (SMART VEHICLE ELIGIBILITY) */}
          {page === 'deliveries' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Assign Delivery</h1>
              {deliveryAssignments.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-400">
                  No orders ready for delivery
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {deliveryAssignments.map((d) => (
                      <button
                        key={d.orderId}
                        type="button"
                        onClick={() => setSelectedDeliveryOrderId(d.orderId)}
                        className={`w-full text-left p-3.5 text-xs flex items-center justify-between cursor-pointer ${
                          selectedDelivery?.orderId === d.orderId ? 'bg-[#EFF6FF]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <strong className="text-slate-900 block">#{d.orderId}</strong>
                          <span className="text-slate-500">
                            {d.cargo.totalActualWeightKg} kg • {d.requiredVehicle}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {d.orderStatus}
                        </span>
                      </button>
                    ))}
                  </div>

                  {selectedDelivery && (
                    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h2 className="text-base font-bold text-slate-900">#{selectedDelivery.orderId}</h2>
                        <span className="text-xs font-medium text-slate-500">
                          {selectedDelivery.customerName}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50">
                          <span className="text-slate-500 block">Distance</span>
                          <strong className="text-sm font-bold text-slate-900">
                            {selectedDelivery.cargo.roadDistanceKm || 0} km
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50">
                          <span className="text-slate-500 block">Actual weight</span>
                          <strong className="text-sm font-bold text-slate-900">
                            {selectedDelivery.cargo.totalActualWeightKg} kg
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50">
                          <span className="text-slate-500 block">Delivery charge</span>
                          <strong className="text-sm font-bold text-slate-900">
                            ₹{Number(selectedDelivery.deliveryFee || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-blue-50">
                          <span className="text-[#2563EB] block">Required vehicle</span>
                          <strong className="text-sm font-bold text-slate-900">
                            {selectedDelivery.requiredVehicle}
                          </strong>
                        </div>
                      </div>

                      {selectedDelivery.dimensionMismatchFlagged && (
                        <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-medium">
                          Packed dimensions flagged by staff. Customer charge remains unchanged.
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold text-slate-900">Available Riders</h3>
                          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowSpecialVehicle}
                              onChange={(e) => setAllowSpecialVehicle(e.target.checked)}
                              className="accent-[#2563EB]"
                            />
                            <span>Allow special vehicle override</span>
                          </label>
                        </div>

                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                          {selectedDelivery.riders.map((r: any) => {
                            const disabled = !r.eligible && !allowSpecialVehicle;
                            return (
                              <div key={r.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                                <div>
                                  <strong className="text-slate-900 block">{r.name}</strong>
                                  <span className="text-slate-500">
                                    {r.vehicleName} · {r.activeOrders} active orders
                                  </span>
                                  {!r.eligible && (
                                    <span className="block text-rose-600 font-medium mt-0.5">
                                      {r.reason || 'Insufficient capacity'}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => handleAssignRider(selectedDelivery.orderId, r.id)}
                                  className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  Assign Delivery
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 8. RETURNS */}
          {page === 'returns' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Returns</h1>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {returnsList.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No returns yet</p>
                ) : (
                  returnsList.map((ret) => (
                    <div key={ret.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <strong className="text-slate-900">{ret.returnNumber}</strong>
                          <span className="text-slate-500">Order #{ret.orderId}</span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                            {ret.status}
                          </span>
                        </div>
                        <p className="text-slate-700 mt-1">
                          {ret.customerName} ({ret.customerPhone}) • {ret.reason}
                        </p>
                        <p className="text-slate-500">Refund: ₹{Number(ret.refundAmount || 0).toLocaleString('en-IN')}</p>
                      </div>

                      {['REQUESTED', 'RECEIVED_BY_STAFF'].includes(ret.status) && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleReturnAction(ret.id, 'approve')}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                          >
                            Approve Return
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReturnAction(ret.id, 'exchange')}
                            className="h-8 px-3 rounded-lg bg-emerald-50 text-emerald-700 font-medium cursor-pointer"
                          >
                            Exchange
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReturnAction(ret.id, 'reject')}
                            className="h-8 px-3 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 9. COLLECTIONS (COD RECONCILIATION) */}
          {page === 'collections' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Cash Collections</h1>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 block">Total collected</span>
                  <strong className="text-xl font-bold text-slate-900 mt-1 block">
                    ₹{Number(codData.summary?.totalCollected || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 block">Submitted</span>
                  <strong className="text-xl font-bold text-emerald-700 mt-1 block">
                    ₹{Number(codData.summary?.reconciledTotal || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 block">Pending</span>
                  <strong className="text-xl font-bold text-amber-700 mt-1 block">
                    ₹
                    {Number(
                      (codData.summary?.pendingSubmission || 0) +
                        (codData.summary?.submittedAwaitingConfirm || 0)
                    ).toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>

              {(codData.settlements || []).filter((s: any) => s.status === 'SUBMITTED').length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h2 className="text-sm font-bold text-slate-900">Settlement Requests</h2>
                  {codData.settlements
                    .filter((s: any) => s.status === 'SUBMITTED')
                    .map((s: any) => (
                      <div key={s.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                        <div>
                          <strong className="text-slate-900 block">
                            {s.settlementNumber} • {s.riderName}
                          </strong>
                          <span className="text-slate-500">
                            Submitted ₹{Number(s.amountSubmitted || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleConfirmSettlement(s.id)}
                          className="h-8 px-3.5 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                        >
                          Confirm Cash Received
                        </button>
                      </div>
                    ))}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {(codData.collections || []).length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No COD collections yet</p>
                ) : (
                  codData.collections.map((c: any) => (
                    <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-slate-900 block">#{c.orderId}</strong>
                        <span className="text-slate-500">
                          {c.riderName} • {c.collectionMethod}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <strong className="text-slate-900">
                          ₹{Number(c.collectedAmount || 0).toLocaleString('en-IN')}
                        </strong>
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${
                            c.status === 'RECONCILED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {c.status === 'RECONCILED' ? 'Submitted' : 'Pending'}
                        </span>
                        {c.status !== 'RECONCILED' && (
                          <button
                            type="button"
                            onClick={() => handleReconcileSingleCollection(c.id)}
                            className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium cursor-pointer"
                          >
                            Settle
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 10. EXPENSES */}
          {page === 'expenses' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Expenses</h1>
              <form
                onSubmit={handleAddExpense}
                className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="Expense title"
                  className="sm:col-span-2 h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <option value="Fuel">Fuel</option>
                  <option value="Packaging">Packaging</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Utilities">Utilities</option>
                  <option value="Operations">Operations</option>
                </select>
                <input
                  type="number"
                  required
                  min="1"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  Add Expense
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No expenses recorded</p>
                ) : (
                  expenses.map((ex) => (
                    <div key={ex.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-slate-900 block">{ex.title}</strong>
                        <span className="text-slate-500">
                          {ex.category} • {ex.expenseDate} • {ex.paymentMode}
                        </span>
                      </div>
                      <strong className="text-slate-900">₹{Number(ex.amount || 0).toLocaleString('en-IN')}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 11. ATTENDANCE */}
          {page === 'attendance' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Attendance</h1>
              {leaves.filter((l) => l.status === 'PENDING').length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h2 className="text-sm font-bold text-slate-900">Leave Requests</h2>
                  {leaves
                    .filter((l) => l.status === 'PENDING')
                    .map((l) => (
                      <div key={l.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                        <div>
                          <strong className="text-slate-900 block">{l.employeeName}</strong>
                          <span className="text-slate-500">
                            {l.fromDate} to {l.toDate} • {l.reason}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleLeaveAction(l.id, 'APPROVED')}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLeaveAction(l.id, 'REJECTED')}
                            className="h-8 px-3 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
              <StaffAttendanceRegister />
            </div>
          )}

          {/* 12. REPORTS */}
          {page === 'reports' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-slate-900">Reports</h1>
                <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 gap-1 text-xs font-medium">
                  {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setReportPeriod(p)}
                      className={`px-3 py-1 rounded-lg capitalize cursor-pointer ${
                        reportPeriod === p ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Orders</span>
                  <strong className="text-xl font-bold text-slate-900 mt-1 block">
                    {reportData?.summary?.totalOrders ?? 0}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Delivered</span>
                  <strong className="text-xl font-bold text-emerald-700 mt-1 block">
                    {reportData?.summary?.deliveredOrders ?? 0}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Gross Sales</span>
                  <strong className="text-xl font-bold text-slate-900 mt-1 block">
                    ₹{Number(reportData?.summary?.grossSales || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Expenses</span>
                  <strong className="text-xl font-bold text-rose-700 mt-1 block">
                    ₹{Number(reportData?.summary?.totalExpenses || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* 13. PROFILE */}
          {page === 'profile' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md space-y-4 text-xs">
              <h1 className="text-xl font-bold text-slate-900">Profile</h1>
              <div className="space-y-2">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Name</span>
                  <strong className="text-slate-900">{actorName}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Role</span>
                  <strong className="text-slate-900">{actorRole}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Code</span>
                  <strong className="text-slate-900">{actorCode}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="h-9 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
