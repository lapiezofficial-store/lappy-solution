'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  LayoutGrid,
  ListChecks,
  ShoppingBag,
  Package,
  Box,
  Boxes,
  RotateCcw,
  Calendar,
  User,
  Bell,
  Menu,
  X,
  Check,
  LogOut,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { subscribeToCmsUpdates, broadcastCmsUpdate } from '@/lib/adminApi';

type StaffPageId =
  | 'overview'
  | 'tasks'
  | 'orders'
  | 'packing'
  | 'inventory'
  | 'products'
  | 'returns'
  | 'attendance'
  | 'profile';

export default function StaffPanelPage() {
  const { products, syncWithDatabase, showToast } = useStore();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [actorId, setActorId] = useState('');
  const [actorName, setActorName] = useState('Staff');
  const [actorCode, setActorCode] = useState('STAFF');
  const [actorRole, setActorRole] = useState('STAFF');
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  // Auth form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Navigation
  const [page, setPage] = useState<StaffPageId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Operational state
  const [overview, setOverview] = useState<any>(null);
  const [packingQueue, setPackingQueue] = useState<any[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [attendanceSheet, setAttendanceSheet] = useState<any>(null);
  const [attendanceHistory, setAttendanceHistory] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);

  // Packing Checklist state
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [actualWeight, setActualWeight] = useState('');
  const [actualL, setActualL] = useState('');
  const [actualW, setActualW] = useState('');
  const [actualH, setActualH] = useState('');
  const [damagedReported, setDamagedReported] = useState(false);
  const [damageNotes, setDamageNotes] = useState('');
  const [savingPack, setSavingPack] = useState(false);

  // Inventory & leave form state
  const [invSearch, setInvSearch] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [leaveFrom, setLeaveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveTo, setLeaveTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch('/api/ops/session', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.authenticated && (d.role === 'STAFF' || d.role === 'MANAGER' || d.role === 'ADMIN')) {
          setAuthenticated(true);
          setActorId(d.actorId || '');
          setActorName(d.actorName || 'Staff');
          setActorCode(d.actorCode || 'STAFF');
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
      const todayStr = new Date().toISOString().slice(0, 10);
      const [ovRes, packRes, tskRes, retRes, attRes, lvRes] = await Promise.allSettled([
        fetch('/api/ops/overview', { cache: 'no-store' }),
        fetch('/api/ops/packing', { cache: 'no-store' }),
        fetch('/api/ops/tasks', { cache: 'no-store' }),
        fetch('/api/ops/returns', { cache: 'no-store' }),
        fetch(`/api/admin/staff/attendance?date=${todayStr}`, { cache: 'no-store' }),
        fetch('/api/ops/leaves', { cache: 'no-store' }),
      ]);

      if (ovRes.status === 'fulfilled' && ovRes.value.ok) setOverview(await ovRes.value.json());
      if (packRes.status === 'fulfilled' && packRes.value.ok) {
        const d = await packRes.value.json();
        const q = Array.isArray(d.queue) ? d.queue : [];
        setPackingQueue(q);
        if (!selectedOrderId && q.length > 0) setSelectedOrderId(q[0].orderId);
      }
      if (tskRes.status === 'fulfilled' && tskRes.value.ok) {
        const d = await tskRes.value.json();
        setTasks(Array.isArray(d.tasks) ? d.tasks : []);
      }
      if (retRes.status === 'fulfilled' && retRes.value.ok) {
        const d = await retRes.value.json();
        setReturnsList(Array.isArray(d.returns) ? d.returns : []);
      }
      if (attRes.status === 'fulfilled' && attRes.value.ok) {
        const d = await attRes.value.json();
        const records = Array.isArray(d.records) ? d.records : [];
        setAttendanceHistory(records);
        const sheet = Array.isArray(d.todaySheet) ? d.todaySheet : [];
        const mine = sheet.find((r: any) => r.staffId === actorId) || sheet[0] || null;
        setAttendanceSheet(mine);
      }
      if (lvRes.status === 'fulfilled' && lvRes.value.ok) {
        const d = await lvRes.value.json();
        setLeaves(Array.isArray(d.leaves) ? d.leaves : []);
      }
    } finally {
      setLoading(false);
    }
  }, [actorId, selectedOrderId]);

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

  const activePackOrder = useMemo(() => {
    return (
      packingQueue.find((o) => o.orderId === selectedOrderId) ||
      packingQueue[0] ||
      null
    );
  }, [packingQueue, selectedOrderId]);

  useEffect(() => {
    if (!activePackOrder) return;
    let savedChecklist: Record<string, boolean> = {};
    if (activePackOrder.packingRecord?.checklistJson) {
      try {
        const arr = JSON.parse(activePackOrder.packingRecord.checklistJson);
        if (Array.isArray(arr)) {
          arr.forEach((it: any) => {
            if (it?.key) savedChecklist[it.key] = Boolean(it.checked);
          });
        }
      } catch {}
    }
    setCheckedItems(savedChecklist);
    setActualWeight(String(activePackOrder.packingRecord?.actualWeightKg ?? activePackOrder.cargo?.totalActualWeightKg ?? ''));
    setActualL(String(activePackOrder.packingRecord?.actualLengthCm ?? activePackOrder.cargo?.maxDimensions?.lengthCm ?? ''));
    setActualW(String(activePackOrder.packingRecord?.actualWidthCm ?? activePackOrder.cargo?.maxDimensions?.widthCm ?? ''));
    setActualH(String(activePackOrder.packingRecord?.actualHeightCm ?? activePackOrder.cargo?.maxDimensions?.heightCm ?? ''));
    setDamagedReported(Boolean(activePackOrder.packingRecord?.damagedReported));
    setDamageNotes(activePackOrder.packingRecord?.damageNotes || '');
  }, [activePackOrder?.orderId]);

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

  const handleToggleTask = async (task: any) => {
    const nextStatus = task.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED';
    const res = await fetch('/api/ops/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ taskId: task.id, status: nextStatus }),
    });
    if (res.ok) {
      loadData();
    }
  };

  const handleSavePacking = async (markPacked: boolean) => {
    if (!activePackOrder) return;
    setSavingPack(true);
    try {
      const items = activePackOrder.cargo?.items || [];
      const checklist = items.map((it: any, i: number) => {
        const key = `${it.productId || i}_${i}`;
        return { key, name: it.name, checked: Boolean(checkedItems[key]) };
      });
      const res = await fetch('/api/ops/packing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          orderId: activePackOrder.orderId,
          checklist,
          actualWeightKg: actualWeight ? Number(actualWeight) : undefined,
          actualLengthCm: actualL ? Number(actualL) : undefined,
          actualWidthCm: actualW ? Number(actualW) : undefined,
          actualHeightCm: actualH ? Number(actualH) : undefined,
          damagedReported,
          damageNotes,
          markPacked,
          status: markPacked ? 'PACKED' : 'PACKING',
        }),
      });
      if (res.ok) {
        showToast(markPacked ? 'Order marked as packed.' : 'Packing progress saved.');
        broadcastCmsUpdate('orders');
        await loadData();
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || 'Failed to update packing.');
      }
    } finally {
      setSavingPack(false);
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
      showToast(d.error || 'Permission denied.');
    }
  };

  const handleReceiveReturn = async (id: string) => {
    const res = await fetch('/api/ops/returns', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ id, action: 'receive' }),
    });
    if (res.ok) {
      showToast('Return received.');
      loadData();
    }
  };

  const handleAttendanceAction = async (mode: 'checkin' | 'checkout') => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const res = await fetch('/api/admin/staff/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        staffId: actorId || undefined,
        staffName: actorName,
        staffCode: actorCode,
        date: todayStr,
        status: 'PRESENT',
        ...(mode === 'checkin' ? { checkInTime: nowTime } : { checkOutTime: nowTime }),
      }),
    });
    if (res.ok) {
      showToast(mode === 'checkin' ? 'Checked in.' : 'Checked out.');
      loadData();
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveReason.trim()) return;
    const res = await fetch('/api/ops/leaves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ fromDate: leaveFrom, toDate: leaveTo, reason: leaveReason.trim() }),
    });
    if (res.ok) {
      setLeaveReason('');
      showToast('Leave request submitted.');
      loadData();
    }
  };

  const metrics = overview?.metrics || {};
  const navItems: Array<{
    id: StaffPageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'tasks', label: 'My Tasks', icon: ListChecks },
    { id: 'orders', label: 'Orders', icon: ShoppingBag },
    { id: 'packing', label: 'Packing', icon: Package },
    { id: 'inventory', label: 'Inventory', icon: Boxes },
    ...(permissions.add_products ? [{ id: 'products' as const, label: 'Products', icon: Box }] : []),
    { id: 'returns', label: 'Returns', icon: RotateCcw },
    { id: 'attendance', label: 'Attendance', icon: Calendar },
    { id: 'profile', label: 'Profile', icon: User },
  ];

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
            <h1 className="text-lg font-bold text-slate-900">Staff Panel</h1>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Staff ID or Phone</label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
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
            <Link href="/manager" className="hover:text-slate-900">Manager Panel</Link>
            <Link href="/rider" className="hover:text-slate-900">Rider App</Link>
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
            <span className="font-bold text-base text-slate-900">Staff Panel</span>
          </div>

          <div className="flex items-center gap-2.5">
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
              onClick={() => setPage('packing')}
              className="relative p-2 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Packing Queue"
            >
              <Bell className="w-4 h-4" />
              {Number(metrics.toPack || 0) > 0 && (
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
        {/* Sidebar */}
        <aside className="hidden lg:block w-52 shrink-0 bg-white border-r border-slate-200 min-h-[calc(100vh-3.5rem)] p-3 space-y-1">
          {navItems.map((item) => {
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
            {navItems.map((item) => {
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

        {/* Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-4xl space-y-5">
          {/* 1. OVERVIEW */}
          {page === 'overview' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Overview</h1>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <span className="text-xs text-slate-500 block">Assigned orders</span>
                  <div className="text-2xl font-bold text-slate-900">{metrics.assignedOrders ?? 0}</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <span className="text-xs text-slate-500 block">To pack</span>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(metrics.toPack ?? 0).padStart(2, '0')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <span className="text-xs text-slate-500 block">Packed</span>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(metrics.packed ?? 0).padStart(2, '0')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <span className="text-xs text-slate-500 block">Pending tasks</span>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(metrics.pendingTasks ?? 0).padStart(2, '0')}
                  </div>
                </div>
              </div>

              {/* Packing Queue */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Packing Queue</h2>
                {packingQueue.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">No orders in packing queue</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {packingQueue.slice(0, 6).map((item) => {
                      const count = item.cargo?.items?.length || 1;
                      const parcelLabel =
                        item.cargo?.totalActualWeightKg >= 10 ? 'Heavy parcel' : 'Small parcel';
                      return (
                        <div key={item.orderId} className="py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                              <Box className="w-4 h-4" />
                            </div>
                            <div>
                              <strong className="text-xs font-bold text-slate-900 block">#{item.orderId}</strong>
                              <span className="text-xs text-slate-500">
                                {count} items · {parcelLabel}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrderId(item.orderId);
                              setPage('packing');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 text-[#2563EB] text-xs font-semibold cursor-pointer"
                          >
                            View
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Today's Tasks */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Today&apos;s Tasks</h2>
                {tasks.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">No tasks assigned</p>
                ) : (
                  <div className="space-y-2.5">
                    {tasks.slice(0, 8).map((t) => {
                      const done = t.status === 'COMPLETED';
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleToggleTask(t)}
                          className="w-full text-left flex items-center gap-2.5 text-xs cursor-pointer py-1"
                        >
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              done ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {done && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span className={done ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                            {t.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. MY TASKS */}
          {page === 'tasks' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">My Tasks</h1>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {tasks.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No tasks assigned</p>
                ) : (
                  tasks.map((t) => (
                    <div key={t.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleToggleTask(t)}
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${
                            t.status === 'COMPLETED'
                              ? 'bg-[#2563EB] border-[#2563EB] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {t.status === 'COMPLETED' && <Check className="w-3 h-3" />}
                        </button>
                        <div>
                          <strong className={t.status === 'COMPLETED' ? 'line-through text-slate-400' : 'text-slate-900'}>
                            {t.title}
                          </strong>
                          {t.orderId && <span className="block text-slate-500">Order #{t.orderId}</span>}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {t.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 3. ORDERS */}
          {page === 'orders' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Orders</h1>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {packingQueue.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No assigned orders</p>
                ) : (
                  packingQueue.map((ord) => (
                    <div key={ord.orderId} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <strong className="text-slate-900">#{ord.orderId}</strong>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                            {ord.orderStatus}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-0.5">
                          {ord.customerName} • {ord.cargo?.items?.length || 0} items • {ord.cargo?.totalActualWeightKg} kg
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOrderId(ord.orderId);
                          setPage('packing');
                        }}
                        className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                      >
                        Pack
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 4. PACKING CHECKLIST (EXACT SECTION 3 WIREFRAME) */}
          {page === 'packing' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h1 className="text-xl font-bold text-slate-900">Packing</h1>
                {packingQueue.length > 1 && (
                  <select
                    value={activePackOrder?.orderId || ''}
                    onChange={(e) => setSelectedOrderId(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold"
                  >
                    {packingQueue.map((o) => (
                      <option key={o.orderId} value={o.orderId}>
                        #{o.orderId} ({o.orderStatus})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {!activePackOrder ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-400">
                  No orders to pack
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Order #{activePackOrder.orderId}</h2>
                      <span className="text-xs text-slate-500">
                        {activePackOrder.cargo?.items?.length || 0} products
                      </span>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#2563EB] text-xs font-semibold">
                      {activePackOrder.orderStatus}
                    </span>
                  </div>

                  {/* Checklist */}
                  <div className="divide-y divide-slate-100">
                    {(activePackOrder.cargo?.items || []).map((it: any, idx: number) => {
                      const key = `${it.productId || idx}_${idx}`;
                      const checked = Boolean(checkedItems[key]);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setCheckedItems((p) => ({ ...p, [key]: !checked }))}
                          className="w-full py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                checked ? 'bg-[#2563EB] border-[#2563EB] text-white' : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <div className="min-w-0">
                              <strong className="text-xs font-semibold text-slate-900 block truncate">
                                {it.name}
                              </strong>
                              <span className="text-xs text-slate-500">
                                {it.quantity} unit · {it.weightKg} kg · {it.lengthCm} × {it.widthCm} × {it.heightCm} cm
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Summary Metrics */}
                  <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <div>
                      <span className="text-slate-500 block">Total weight</span>
                      <strong className="text-sm font-bold text-slate-900">
                        {activePackOrder.cargo?.totalActualWeightKg || 0} kg
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Delivery vehicle</span>
                      <strong className="text-sm font-bold text-slate-900">
                        {activePackOrder.cargo?.requiredVehicleName || 'Auto'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Packing progress</span>
                      <strong className="text-sm font-bold text-[#2563EB]">
                        {Object.values(checkedItems).filter(Boolean).length}/{activePackOrder.cargo?.items?.length || 0}
                      </strong>
                    </div>
                  </div>

                  {/* Actual Packed Measurements */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div>
                      <label className="text-slate-600 font-medium block mb-1">Actual weight (kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={actualWeight}
                        onChange={(e) => setActualWeight(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-600 font-medium block mb-1">Length (cm)</label>
                      <input
                        type="number"
                        value={actualL}
                        onChange={(e) => setActualL(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-600 font-medium block mb-1">Width (cm)</label>
                      <input
                        type="number"
                        value={actualW}
                        onChange={(e) => setActualW(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-600 font-medium block mb-1">Height (cm)</label>
                      <input
                        type="number"
                        value={actualH}
                        onChange={(e) => setActualH(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                      />
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={damagedReported}
                        onChange={(e) => setDamagedReported(e.target.checked)}
                        className="accent-rose-600"
                      />
                      <span>Report damaged or missing item</span>
                    </label>
                    {damagedReported && (
                      <input
                        type="text"
                        value={damageNotes}
                        onChange={(e) => setDamageNotes(e.target.value)}
                        placeholder="Describe damaged or missing item..."
                        className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                      />
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={savingPack}
                      onClick={() => handleSavePacking(false)}
                      className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      Save Progress
                    </button>
                    <button
                      type="button"
                      disabled={savingPack}
                      onClick={() => handleSavePacking(true)}
                      className="flex-1 h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                    >
                      Mark as Packed
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. INVENTORY & PRODUCTS */}
          {(page === 'inventory' || page === 'products') && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-slate-900">
                  {page === 'products' ? 'Products' : 'Inventory'}
                </h1>
                <input
                  type="text"
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="Search SKU or product..."
                  className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {products
                  .filter((p) =>
                    !invSearch.trim() ||
                    p.name.toLowerCase().includes(invSearch.toLowerCase()) ||
                    String(p.sku || '').toLowerCase().includes(invSearch.toLowerCase())
                  )
                  .slice(0, 60)
                  .map((p) => {
                    const qty = Number(p.stockQuantity ?? 0);
                    return (
                      <div key={p.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <strong className="text-slate-900 block truncate">{p.name}</strong>
                          <span className="text-slate-500">
                            SKU: {p.sku} • ₹{Number(p.price).toLocaleString('en-IN')}
                          </span>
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

          {/* 6. RETURNS */}
          {page === 'returns' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Returns</h1>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {returnsList.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No returns yet</p>
                ) : (
                  returnsList.map((ret) => (
                    <div key={ret.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <strong className="text-slate-900 block">
                          {ret.returnNumber} • Order #{ret.orderId}
                        </strong>
                        <span className="text-slate-500">
                          {ret.customerName} • {ret.reason} • {ret.status}
                        </span>
                      </div>
                      {ret.status === 'REQUESTED' && (
                        <button
                          type="button"
                          onClick={() => handleReceiveReturn(ret.id)}
                          className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                        >
                          Receive Return
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 7. ATTENDANCE */}
          {page === 'attendance' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Attendance</h1>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <strong className="text-sm text-slate-900 block">
                    Today: {attendanceSheet?.status || 'NOT_MARKED'}
                  </strong>
                  <span className="text-slate-500">
                    {attendanceSheet?.checkInTime ? `In: ${attendanceSheet.checkInTime}` : 'Not checked in'}
                    {attendanceSheet?.checkOutTime ? ` • Out: ${attendanceSheet.checkOutTime}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAttendanceAction('checkin')}
                    className="h-9 px-4 rounded-xl bg-[#2563EB] text-white font-semibold cursor-pointer"
                  >
                    Check In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttendanceAction('checkout')}
                    className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                  >
                    Check Out
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleSubmitLeave}
                className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs"
              >
                <input
                  type="date"
                  value={leaveFrom}
                  onChange={(e) => setLeaveFrom(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <input
                  type="date"
                  value={leaveTo}
                  onChange={(e) => setLeaveTo(e.target.value)}
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <input
                  type="text"
                  required
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Leave reason"
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  Request Leave
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {leaves.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">No leave requests</p>
                ) : (
                  leaves.map((l) => (
                    <div key={l.id} className="p-3.5 flex items-center justify-between text-xs">
                      <span>
                        {l.fromDate} to {l.toDate} — {l.reason}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 font-medium">{l.status}</span>
                    </div>
                  ))
                )}
              </div>

              {attendanceHistory.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                  {attendanceHistory.slice(0, 15).map((r) => (
                    <div key={r.id} className="p-3 flex items-center justify-between text-xs">
                      <span>{r.date}</span>
                      <span className="font-medium text-slate-700">
                        {r.status} {r.checkInTime ? `(${r.checkInTime})` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8. PROFILE */}
          {page === 'profile' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md space-y-4 text-xs">
              <h1 className="text-xl font-bold text-slate-900">Profile</h1>
              <div className="space-y-2">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Name</span>
                  <strong className="text-slate-900">{actorName}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Staff ID</span>
                  <strong className="text-slate-900">{actorCode}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Role</span>
                  <strong className="text-slate-900">{actorRole}</strong>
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
