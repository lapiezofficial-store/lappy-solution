'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  LayoutGrid,
  ListChecks,
  Calendar,
  User,
  Menu,
  X,
  Check,
  LogOut,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { subscribeToCmsUpdates } from '@/lib/adminApi';

type StaffPageId = 'overview' | 'tasks' | 'attendance' | 'profile';

export default function StaffPanelPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [actorId, setActorId] = useState('');
  const [actorName, setActorName] = useState('Staff');
  const [actorCode, setActorCode] = useState('STAFF');
  const [actorRole, setActorRole] = useState('STAFF');

  // Auth form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Navigation & state
  const [page, setPage] = useState<StaffPageId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Own data
  const [tasks, setTasks] = useState<any[]>([]);
  const [attendanceSheet, setAttendanceSheet] = useState<any | null>(null);
  const [attendanceHistory, setAttendanceHistory] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);

  // Leave request
  const [leaveFrom, setLeaveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveTo, setLeaveTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch('/api/ops/session', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.authenticated) {
          if (d.role === 'MANAGER') {
            window.location.href = '/manager';
            return;
          }
          if (d.role === 'ADMIN') {
            window.location.href = '/admin';
            return;
          }
          if (d.role === 'RIDER') {
            window.location.href = '/rider';
            return;
          }
          if (d.role === 'STAFF') {
            setAuthenticated(true);
            setActorId(d.actorId || '');
            setActorName(d.actorName || 'Staff');
            setActorCode(d.actorCode || 'STAFF');
            setActorRole(d.role);
            return;
          }
        }
      }
      setAuthenticated(false);
    } catch {
      setAuthenticated(false);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const todayStr = new Date().toISOString().slice(0, 10);
        const [tskRes, attRes, lvRes] = await Promise.allSettled([
          fetch('/api/ops/tasks', { cache: 'no-store' }),
          fetch(`/api/admin/staff/attendance?date=${todayStr}`, { cache: 'no-store' }),
          fetch('/api/ops/leaves', { cache: 'no-store' }),
        ]);

        if (tskRes.status === 'fulfilled' && tskRes.value.ok) {
          const d = await tskRes.value.json();
          setTasks(Array.isArray(d.tasks) ? d.tasks : []);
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
        if (!silent) setLoading(false);
      }
    },
    [actorId]
  );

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
        if (d.role === 'MANAGER') {
          window.location.href = '/manager';
          return;
        }
        if (d.role === 'RIDER') {
          window.location.href = '/rider';
          return;
        }
        if (d.role === 'ADMIN') {
          window.location.href = '/admin';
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
      loadData(true);
    }
  };

  const handleAttendanceAction = async (mode: 'checkin' | 'checkout') => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowTime = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const res = await fetch('/api/admin/staff/attendance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        staffId: actorId || 'current',
        staffCode: actorCode,
        staffName: actorName,
        status: 'PRESENT',
        date: todayStr,
        ...(mode === 'checkin' ? { checkInTime: nowTime } : { checkOutTime: nowTime }),
      }),
    });
    if (res.ok) {
      showToast(mode === 'checkin' ? 'Checked in.' : 'Checked out.');
      loadData(true);
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Could not update attendance.');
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
      loadData(true);
    }
  };

  const pendingTasksCount = tasks.filter((t) => t.status !== 'COMPLETED').length;
  const completedTasksCount = tasks.filter((t) => t.status === 'COMPLETED').length;

  const navItems: Array<{
    id: StaffPageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'tasks', label: 'My Tasks', icon: ListChecks },
    { id: 'attendance', label: 'My Attendance', icon: Calendar },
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
              <User className="w-4 h-4" />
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
              onClick={() => setPage('profile')}
              className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
              title={actorName}
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toastMsg}
        </div>
      )}

      <div className="flex">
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

        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-4xl space-y-5">
          {page === 'overview' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Overview</h1>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
                  <span className="text-xs text-slate-500 block">Pending Tasks</span>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(pendingTasksCount).padStart(2, '0')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5">
                  <span className="text-xs text-slate-500 block">Completed Tasks</span>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(completedTasksCount).padStart(2, '0')}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1.5 col-span-2 sm:col-span-1">
                  <span className="text-xs text-slate-500 block">Today&apos;s Attendance</span>
                  <div className="text-lg font-bold text-slate-900">
                    {attendanceSheet?.status || 'NOT MARKED'}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">My Assigned Tasks</h2>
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

          {page === 'attendance' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">My Attendance</h1>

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
