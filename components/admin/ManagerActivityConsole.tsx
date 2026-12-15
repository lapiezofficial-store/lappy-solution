'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  CheckCircle2,
  Edit2,
  MessageSquare,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminApi';
import { computeServiceDuration } from '@/lib/serviceDuration';

interface AuditItem {
  id: string;
  actorRole: string;
  actorId: string | null;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  details?: Record<string, unknown> | null;
}

interface ShopLogItem {
  id: string;
  ticketCode: string | null;
  actorRole: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: string;
}

interface InquiryItem {
  id: string;
  inquiryCode: string;
  name: string;
  phone: string;
  inquiryType: string;
  itemName: string | null;
  question: string;
  response: string;
  status: string;
  handledByName: string | null;
  createdAt: string;
}

interface TicketItem {
  id: string;
  ticketCode: string;
  serviceType: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  serialNumber: string;
  itemName: string;
  product: string;
  reportedProblem: string;
  actualProblem: string | null;
  partsUsed: string | null;
  partsCost: number;
  quotedAmount: number | null;
  finalAmount: number | null;
  paidAmount: number;
  status: string;
  assignedToName: string | null;
  expectedCompletion: string | null;
  workSummary: string | null;
  managerName: string | null;
  completedAt?: string | null;
  createdAt: string;
}

interface PaymentItem {
  id: string;
  receiptCode: string;
  ticketId: string;
  ticketCode: string;
  amount: number;
  mode: string;
  utrRef: string | null;
  notes: string | null;
  collectedByName: string;
  createdAt: string;
}

interface ExpenseItem {
  id: string;
  title: string;
  category: string;
  amount: number;
  paymentMode: string;
  expenseDate: string;
  notes: string | null;
  recordedByName: string | null;
  createdAt: string;
}

interface ManagerAccount {
  id: string;
  staffCode: string;
  name: string;
  phone: string;
  isActive: boolean;
  isBlocked: boolean;
  lastActiveAt: string | null;
}

interface ManagerActivityResponse {
  auditLogs: AuditItem[];
  shopActivities: ShopLogItem[];
  inquiries: InquiryItem[];
  tickets: TicketItem[];
  payments: PaymentItem[];
  expenses: ExpenseItem[];
  managers: ManagerAccount[];
  summary: {
    totalAuditLogs: number;
    totalShopActivities: number;
    totalInquiries: number;
    totalTickets: number;
    totalPayments: number;
    totalExpenses: number;
    expensesAmount: number;
    serviceCollected: number;
    activeManagers: number;
  };
}

type SectionTab = 'timeline' | 'inquiries' | 'service' | 'expenses';
type TimelineFilter = 'ALL' | 'MANAGER_ONLY' | 'INQUIRY' | 'SERVICE' | 'ORDERS' | 'EXPENSES' | 'LOGIN';

function fmtInr(n: number | null | undefined): string {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function fmtDt(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export const ManagerActivityConsole: React.FC = () => {
  const [data, setData] = useState<ManagerActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState('');
  const [toast, setToast] = useState('');

  const [tab, setTab] = useState<SectionTab>('timeline');
  const [tlFilter, setTlFilter] = useState<TimelineFilter>('ALL');
  const [managerFilter, setManagerFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Create / Edit Modal
  const [modalMode, setModalMode] = useState<
    | null
    | { kind: 'CREATE_AUDIT' }
    | { kind: 'EDIT_AUDIT'; item: AuditItem }
    | { kind: 'EDIT_SHOP_LOG'; item: ShopLogItem }
    | { kind: 'CREATE_INQUIRY' }
    | { kind: 'EDIT_INQUIRY'; item: InquiryItem }
    | { kind: 'CREATE_TICKET' }
    | { kind: 'EDIT_TICKET'; item: TicketItem }
    | { kind: 'EDIT_PAYMENT'; item: PaymentItem }
    | { kind: 'CREATE_EXPENSE' }
    | { kind: 'EDIT_EXPENSE'; item: ExpenseItem }
  >(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const loadData = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/manager-activity', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(json.error || 'Failed to load Manager Activity.');
        return;
      }
      setData(json as ManagerActivityResponse);
      setErrMsg('');
    } catch {
      setErrMsg('Network error loading Manager Activity.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });
    return () => {
      active = false;
    };
  }, [loadData]);

  const timelineRows = useMemo(() => {
    if (!data) return [];
    const merged: Array<{
      uid: string;
      source: 'AUDIT_LOG' | 'SHOP_LOG';
      rawAudit?: AuditItem;
      rawShop?: ShopLogItem;
      actorName: string;
      actorRole: string;
      action: string;
      summary: string;
      category: TimelineFilter;
      createdAt: string;
    }> = [];

    for (const a of data.auditLogs) {
      const d = a.details || {};
      const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
      const num = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null);
      const summary =
        str('summary') ||
        (str('reason') ? `Reason: ${str('reason')}` : '') ||
        (str('orderStatus') || str('paymentStatus')
          ? `${a.entityType} #${a.entityId || ''} — ${str('orderStatus')} ${str('paymentStatus')}`.trim()
          : '') ||
        (str('title') ? `${str('title')}${num('amount') !== null ? ` (${fmtInr(num('amount'))})` : ''}` : '') ||
        `${a.entityType}${a.entityId ? ` #${a.entityId}` : ''}`;

      let category: TimelineFilter = 'ALL';
      if (a.action.includes('INQUIRY')) category = 'INQUIRY';
      else if (a.action.includes('SERVICE') || a.action.includes('ENGINEER')) category = 'SERVICE';
      else if (a.entityType === 'ORDER' || a.action.includes('ORDER') || a.action.includes('DELIVER') || a.action.includes('PACK') || a.action.includes('RIDER'))
        category = 'ORDERS';
      else if (a.entityType === 'EXPENSE' || a.entityType === 'COD_COLLECTION' || a.entityType === 'COD_SETTLEMENT' || a.action.includes('EXPENSE') || a.action.includes('COD'))
        category = 'EXPENSES';
      else if (a.action.includes('LOGIN') || a.action.includes('LOGOUT')) category = 'LOGIN';

      merged.push({
        uid: `aud-${a.id}`,
        source: 'AUDIT_LOG',
        rawAudit: a,
        actorName: a.actorName || 'System',
        actorRole: a.actorRole || '',
        action: a.action,
        summary,
        category,
        createdAt: a.createdAt,
      });
    }

    for (const s of data.shopActivities) {
      const cat: TimelineFilter = s.action === 'INQUIRY_HANDLED' || s.action === 'INQUIRY_RAISED' ? 'INQUIRY' : 'SERVICE';
      merged.push({
        uid: `shp-${s.id}`,
        source: 'SHOP_LOG',
        rawShop: s,
        actorName: s.actorName || 'Manager',
        actorRole: s.actorRole || 'MANAGER',
        action: `SHOP_${s.action}`,
        summary: `${s.ticketCode ? `[${s.ticketCode}] ` : ''}${s.summary}`,
        category: cat,
        createdAt: s.createdAt,
      });
    }

    merged.sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime());

    const q = search.trim().toLowerCase();
    return merged.filter((row) => {
      if (tlFilter === 'MANAGER_ONLY' && row.actorRole !== 'MANAGER') return false;
      if (tlFilter !== 'ALL' && tlFilter !== 'MANAGER_ONLY' && row.category !== tlFilter) return false;
      if (managerFilter !== 'ALL' && row.actorName !== managerFilter) return false;
      if (!q) return true;
      return (
        row.actorName.toLowerCase().includes(q) ||
        row.action.toLowerCase().includes(q) ||
        row.summary.toLowerCase().includes(q)
      );
    });
  }, [data, tlFilter, managerFilter, search]);

  const openModal = (mode: NonNullable<typeof modalMode>) => {
    setModalMode(mode);
    if (mode.kind === 'CREATE_AUDIT') {
      setForm({ actorRole: 'MANAGER', actorName: data?.managers[0]?.name || 'Manager', action: 'MANAGER_NOTE', entityType: 'MANAGER_MONITOR', entityId: '', summary: '' });
    } else if (mode.kind === 'EDIT_AUDIT') {
      const s = typeof mode.item.details?.summary === 'string' ? (mode.item.details.summary as string) : '';
      setForm({
        actorName: mode.item.actorName,
        action: mode.item.action,
        entityType: mode.item.entityType,
        entityId: mode.item.entityId || '',
        summary: s,
      });
    } else if (mode.kind === 'EDIT_SHOP_LOG') {
      setForm({
        actorName: mode.item.actorName,
        action: mode.item.action,
        ticketCode: mode.item.ticketCode || '',
        summary: mode.item.summary,
      });
    } else if (mode.kind === 'CREATE_INQUIRY') {
      setForm({ name: '', phone: '', inquiryType: 'Product', itemName: '', question: '', response: '', status: 'New' });
    } else if (mode.kind === 'EDIT_INQUIRY') {
      setForm({
        name: mode.item.name,
        phone: mode.item.phone,
        inquiryType: mode.item.inquiryType,
        itemName: mode.item.itemName || '',
        question: mode.item.question,
        response: mode.item.response || '',
        status: mode.item.status,
      });
    } else if (mode.kind === 'CREATE_TICKET') {
      setForm({
        serviceType: 'Bench',
        customerName: '',
        customerPhone: '',
        customerAddress: '',
        serialNumber: '',
        itemName: '',
        product: 'Laptop',
        reportedProblem: '',
        quotedAmount: '',
        assignedToName: '',
        status: 'Quote Raised',
      });
    } else if (mode.kind === 'EDIT_TICKET') {
      setForm({
        serviceType: mode.item.serviceType,
        customerName: mode.item.customerName,
        customerPhone: mode.item.customerPhone,
        customerAddress: mode.item.customerAddress,
        serialNumber: mode.item.serialNumber,
        itemName: mode.item.itemName,
        product: mode.item.product,
        reportedProblem: mode.item.reportedProblem,
        actualProblem: mode.item.actualProblem || '',
        partsUsed: mode.item.partsUsed || '',
        partsCost: String(mode.item.partsCost ?? 0),
        quotedAmount: mode.item.quotedAmount !== null ? String(mode.item.quotedAmount) : '',
        finalAmount: mode.item.finalAmount !== null ? String(mode.item.finalAmount) : '',
        paidAmount: String(mode.item.paidAmount ?? 0),
        assignedToName: mode.item.assignedToName || '',
        expectedCompletion: mode.item.expectedCompletion || '',
        status: mode.item.status,
      });
    } else if (mode.kind === 'EDIT_PAYMENT') {
      setForm({
        amount: String(mode.item.amount),
        mode: mode.item.mode,
        utrRef: mode.item.utrRef || '',
        notes: mode.item.notes || '',
      });
    } else if (mode.kind === 'CREATE_EXPENSE') {
      setForm({
        title: '',
        category: 'Operations',
        amount: '',
        paymentMode: 'CASH',
        expenseDate: new Date().toISOString().slice(0, 10),
        reason: '',
        recordedByName: 'Admin',
      });
    } else if (mode.kind === 'EDIT_EXPENSE') {
      setForm({
        title: mode.item.title,
        category: mode.item.category,
        amount: String(mode.item.amount),
        paymentMode: mode.item.paymentMode,
        expenseDate: mode.item.expenseDate,
        reason: mode.item.notes || '',
      });
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode) return;
    setSaving(true);
    try {
      let method: 'POST' | 'PATCH' = 'POST';
      let payload: Record<string, unknown> = {};

      if (modalMode.kind === 'CREATE_AUDIT') {
        method = 'POST';
        payload = { entity: 'AUDIT_LOG', ...form };
      } else if (modalMode.kind === 'EDIT_AUDIT') {
        method = 'PATCH';
        payload = { entity: 'AUDIT_LOG', id: modalMode.item.id, ...form };
      } else if (modalMode.kind === 'EDIT_SHOP_LOG') {
        method = 'PATCH';
        payload = { entity: 'SHOP_LOG', id: modalMode.item.id, ...form };
      } else if (modalMode.kind === 'CREATE_INQUIRY') {
        method = 'POST';
        payload = { entity: 'INQUIRY', ...form };
      } else if (modalMode.kind === 'EDIT_INQUIRY') {
        method = 'PATCH';
        payload = { entity: 'INQUIRY', id: modalMode.item.id, ...form };
      } else if (modalMode.kind === 'CREATE_TICKET') {
        method = 'POST';
        payload = { entity: 'TICKET', ...form };
      } else if (modalMode.kind === 'EDIT_TICKET') {
        method = 'PATCH';
        payload = { entity: 'TICKET', id: modalMode.item.id, ...form };
      } else if (modalMode.kind === 'EDIT_PAYMENT') {
        method = 'PATCH';
        payload = { entity: 'PAYMENT', id: modalMode.item.id, ...form };
      } else if (modalMode.kind === 'CREATE_EXPENSE') {
        method = 'POST';
        payload = { entity: 'EXPENSE', ...form };
      } else if (modalMode.kind === 'EDIT_EXPENSE') {
        method = 'PATCH';
        payload = { entity: 'EXPENSE', id: modalMode.item.id, ...form };
      }

      const res = await adminFetch('/api/admin/manager-activity', {
        method,
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(json.error || 'Operation failed.');
        return;
      }
      setModalMode(null);
      await loadData();
      showNotice('Saved successfully.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entity: 'AUDIT_LOG' | 'SHOP_LOG' | 'EXPENSE' | 'INQUIRY' | 'TICKET' | 'PAYMENT', id: string, label: string) => {
    if (typeof window !== 'undefined' && !window.confirm(`Delete ${label}? This cannot be undone.`)) return;
    const res = await adminFetch(`/api/admin/manager-activity?entity=${entity}&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadData();
      showNotice(`${label} deleted.`);
    } else {
      const json = await res.json().catch(() => ({}));
      showNotice(json.error || 'Delete failed.');
    }
  };

  if (loading) {
    return (
      <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
        Loading Manager Activity &amp; Control Center...
      </div>
    );
  }

  if (errMsg || !data) {
    return (
      <div className="p-6 bg-amber-50 rounded-2xl border border-amber-200 text-sm text-amber-800 flex items-center justify-between">
        <span>{errMsg || 'Unable to load manager activity.'}</span>
        <button type="button" onClick={() => void loadData()} className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer">
          Retry
        </button>
      </div>
    );
  }

  const actorNames = Array.from(new Set([...data.managers.map((m) => m.name), ...data.auditLogs.map((a) => a.actorName), ...data.shopActivities.map((s) => s.actorName)].filter(Boolean)));
  const qLower = search.trim().toLowerCase();

  return (
    <div className="space-y-5">
      {toast ? (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      ) : null}

      {/* Top Header & Quick Create Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#1A56DB]" />
              Manager 360° Activity &amp; Owner Full Control
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every action by Managers (Orders, Inquiries, Service, Payments, Expenses &amp; Reasons, Leads, Logins). Only Admin can Add, Edit, or Delete.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button type="button" onClick={() => openModal({ kind: 'CREATE_AUDIT' })} className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Log
            </button>
            <button type="button" onClick={() => openModal({ kind: 'CREATE_INQUIRY' })} className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Inquiry
            </button>
            <button type="button" onClick={() => openModal({ kind: 'CREATE_TICKET' })} className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Service
            </button>
            <button type="button" onClick={() => openModal({ kind: 'CREATE_EXPENSE' })} className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add Expense
            </button>
            <button type="button" onClick={() => void loadData()} className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold inline-flex items-center gap-1 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">Active Managers</span>
            <strong className="text-lg font-black text-slate-900">{data.summary.activeManagers}</strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-slate-500 block">Total Logged Events</span>
            <strong className="text-lg font-black text-slate-900">{data.summary.totalAuditLogs + data.summary.totalShopActivities}</strong>
          </div>
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
            <span className="text-blue-700 block">Inquiries</span>
            <strong className="text-lg font-black text-blue-900">{data.summary.totalInquiries}</strong>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="text-emerald-700 block">Service Collected</span>
            <strong className="text-lg font-black text-emerald-900">{fmtInr(data.summary.serviceCollected)}</strong>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
            <span className="text-rose-700 block">Expenses Logged ({data.summary.totalExpenses})</span>
            <strong className="text-lg font-black text-rose-900">{fmtInr(data.summary.expensesAmount)}</strong>
          </div>
        </div>

        {/* Sub-Tabs & Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['timeline', `All Activity (${timelineRows.length})`, Activity],
                ['inquiries', `Inquiries (${data.inquiries.length})`, MessageSquare],
                ['service', `Service & Payments (${data.tickets.length})`, Wrench],
                ['expenses', `Expenses & Reasons (${data.expenses.length})`, Receipt],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  tab === id ? 'bg-[#1A56DB] text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actor, ticket, inquiry, reason..."
              className="h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs w-64"
            />
          </div>
        </div>
      </div>

      {/* TAB 1: UNIFIED TIMELINE */}
      {tab === 'timeline' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['ALL', 'All Events'],
                  ['MANAGER_ONLY', 'Manager Only'],
                  ['INQUIRY', 'Inquiries'],
                  ['SERVICE', 'Service & Work'],
                  ['ORDERS', 'Orders & Dispatch'],
                  ['EXPENSES', 'Expenses & COD'],
                  ['LOGIN', 'Logins / Logouts'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTlFilter(k)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    tlFilter === k ? 'bg-[#1A56DB] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <select
              value={managerFilter}
              onChange={(e) => setManagerFilter(e.target.value)}
              className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-xs"
            >
              <option value="ALL">All Actors</option>
              {actorNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {timelineRows.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-400">No activity records match the current filter.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto pr-1">
              {timelineRows.map((row) => (
                <div key={row.uid} className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1A56DB] font-bold text-[10px]">
                        {row.action}
                      </span>
                      <strong className="text-slate-900">{row.actorName}</strong>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                        {row.actorRole}
                      </span>
                      <span className="text-[11px] text-slate-400">{fmtDt(row.createdAt)}</span>
                    </div>
                    <p className="text-slate-700 font-medium">{row.summary}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        row.source === 'AUDIT_LOG' && row.rawAudit
                          ? openModal({ kind: 'EDIT_AUDIT', item: row.rawAudit })
                          : row.rawShop
                            ? openModal({ kind: 'EDIT_SHOP_LOG', item: row.rawShop })
                            : undefined
                      }
                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                      title="Edit entry"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDelete(
                          row.source,
                          row.rawAudit ? row.rawAudit.id : row.rawShop?.id || '',
                          row.action
                        )
                      }
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INQUIRIES (ADD / EDIT / DELETE) */}
      {tab === 'inquiries' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
          {data.inquiries
            .filter(
              (inq) =>
                !qLower ||
                inq.inquiryCode.toLowerCase().includes(qLower) ||
                inq.name.toLowerCase().includes(qLower) ||
                inq.question.toLowerCase().includes(qLower) ||
                inq.phone.includes(qLower)
            )
            .map((inq) => (
              <div key={inq.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#1A56DB]">{inq.inquiryCode}</span>
                    <strong className="text-slate-900">{inq.name}</strong>
                    <span className="text-slate-500">({inq.phone})</span>
                    <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold">
                      {inq.status}
                    </span>
                    {inq.handledByName ? (
                      <span className="text-[11px] text-emerald-700 font-semibold">Handled by {inq.handledByName}</span>
                    ) : null}
                  </div>
                  <p className="text-slate-800">
                    <b>Q ({inq.inquiryType}):</b> {inq.question}
                  </p>
                  {inq.response ? (
                    <p className="text-emerald-800">
                      <b>Reply:</b> {inq.response}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => openModal({ kind: 'EDIT_INQUIRY', item: inq })} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1">
                    <Edit2 className="w-3 h-3" /> Edit
                  </button>
                  <button type="button" onClick={() => void handleDelete('INQUIRY', inq.id, inq.inquiryCode)} className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-bold hover:bg-rose-100 cursor-pointer inline-flex items-center gap-1">
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* TAB 3: SERVICE TICKETS & PAYMENTS (ADD / EDIT / DELETE) */}
      {tab === 'service' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">Service Tickets ({data.tickets.length})</h3>
            {data.tickets
              .filter(
                (t) =>
                  !qLower ||
                  t.ticketCode.toLowerCase().includes(qLower) ||
                  t.customerName.toLowerCase().includes(qLower) ||
                  t.itemName.toLowerCase().includes(qLower) ||
                  t.serialNumber.toLowerCase().includes(qLower)
              )
              .map((t) => (
                <div key={t.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#1A56DB]">{t.ticketCode}</span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">{t.serviceType}</span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold">{t.status}</span>
                      <strong className="text-slate-900">{t.customerName}</strong>
                      <span className="text-slate-500">({t.customerPhone})</span>
                    </div>
                    <p className="text-slate-700">
                      <b>{t.itemName}</b> ({t.product}, S/N: {t.serialNumber}) — Reported: {t.reportedProblem}
                    </p>
                    <p className="text-slate-600">
                      Manager: <b>{t.managerName || '—'}</b> · Engineer: <b>{t.assignedToName || 'Unassigned'}</b> · Parts: <b>{t.partsUsed || 'None'}{Number(t.partsCost || 0) > 0 ? ` (${fmtInr(t.partsCost)})` : ''}</b> · Time Taken:{' '}
                      <b className="text-[#1A56DB]">
                        {computeServiceDuration(t.createdAt, t.completedAt, null, t.status).label}
                      </b>{' '}
                      · Paid: <b className="text-emerald-700">{fmtInr(t.paidAmount)}</b> · Final Bill: <b>{t.finalAmount !== null ? fmtInr(t.finalAmount) : 'Pending'}</b>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link href={`/support/bill/${encodeURIComponent(t.ticketCode)}`} className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 font-bold text-[#1A56DB] hover:bg-blue-100 inline-flex items-center gap-1">
                      <Printer className="w-3 h-3" /> Bill
                    </Link>
                    <button type="button" onClick={() => openModal({ kind: 'EDIT_TICKET', item: t })} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1">
                      <Edit2 className="w-3 h-3" /> Edit
                    </button>
                    <button type="button" onClick={() => void handleDelete('TICKET', t.id, t.ticketCode)} className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-bold hover:bg-rose-100 cursor-pointer inline-flex items-center gap-1">
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
            <h3 className="text-sm font-extrabold text-slate-900">Service Payments ({data.payments.length})</h3>
            {data.payments.map((p) => (
              <div key={p.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-slate-900">{p.receiptCode}</span> · Ticket <b>{p.ticketCode}</b> · <strong className="text-emerald-700">{fmtInr(p.amount)}</strong> ({p.mode}{p.utrRef ? `, UTR: ${p.utrRef}` : ''}) · By {p.collectedByName}
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={() => openModal({ kind: 'EDIT_PAYMENT', item: p })} className="px-2 py-1 rounded bg-white border border-slate-300 font-bold text-slate-700 cursor-pointer">
                    Edit
                  </button>
                  <button type="button" onClick={() => void handleDelete('PAYMENT', p.id, p.receiptCode)} className="px-2 py-1 rounded bg-rose-50 text-rose-700 font-bold cursor-pointer">
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: EXPENSES & REASONS (ADD / EDIT / DELETE) */}
      {tab === 'expenses' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2.5">
          {data.expenses
            .filter(
              (ex) =>
                !qLower ||
                ex.title.toLowerCase().includes(qLower) ||
                (ex.notes || '').toLowerCase().includes(qLower) ||
                (ex.recordedByName || '').toLowerCase().includes(qLower)
            )
            .map((ex) => (
              <div key={ex.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <strong className="text-slate-900 text-sm block">{ex.title}</strong>
                  <p className="text-slate-800">
                    Reason: <b>{ex.notes || 'No reason entered'}</b>
                  </p>
                  <span className="text-slate-500">
                    {ex.category} • {ex.paymentMode} • {ex.expenseDate} • Recorded by <b>{ex.recordedByName || 'Ops'}</b>
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <strong className="text-rose-700 text-sm">{fmtInr(ex.amount)}</strong>
                  <button type="button" onClick={() => openModal({ kind: 'EDIT_EXPENSE', item: ex })} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer inline-flex items-center gap-1">
                    <Edit2 className="w-3 h-3" /> Edit
                  </button>
                  <button type="button" onClick={() => void handleDelete('EXPENSE', ex.id, ex.title)} className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-bold hover:bg-rose-100 cursor-pointer inline-flex items-center gap-1">
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ADMIN ADD / EDIT MODAL */}
      {modalMode ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base text-slate-900">
                {modalMode.kind.replace(/_/g, ' ')}
              </h3>
              <button type="button" onClick={() => setModalMode(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveModal} className="space-y-3 text-xs">
              {Object.entries(form).map(([key, val]) => (
                <div key={key}>
                  <label className="font-bold text-slate-700 block mb-1 capitalize">
                    {key.replace(/([A-Z])/g, ' $1')}
                  </label>
                  {key === 'question' || key === 'response' || key === 'reportedProblem' || key === 'summary' || key === 'reason' ? (
                    <textarea
                      rows={2}
                      value={val}
                      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  ) : (
                    <input
                      value={val}
                      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200"
                    />
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#1A56DB] text-white font-bold cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
};
