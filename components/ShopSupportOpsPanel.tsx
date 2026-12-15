'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  IndianRupee,
  MessageSquare,
  Plus,
  Printer,
  RefreshCw,
  Search,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { adminFetch, opsFetch } from '@/lib/adminApi';
import { computeServiceDuration } from '@/lib/serviceDuration';
import { supabase } from '@/lib/supabase';

export interface ShopInquiryRow {
  id: string;
  inquiryCode: string;
  name: string;
  phone: string;
  inquiryType: string;
  itemName: string | null;
  question: string;
  status: string;
  response: string;
  handledByName: string | null;
  handledByRole: string | null;
  createdAt: string;
}

export interface ShopTicketRow {
  id: string;
  ticketCode: string;
  serviceType: 'Bench' | 'Home' | string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  serialNumber: string;
  itemName: string;
  product: string;
  reportedProblem: string;
  status: string;
  advanceRequired: number;
  paidAmount: number;
  quotedAmount: number | null;
  finalAmount: number | null;
  actualProblem: string | null;
  partsUsed: string | null;
  partsCost: number;
  workSummary: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  expectedCompletion: string | null;
  completedByName: string | null;
  completedAt: string | null;
  deliveredAt: string | null;
  managerId: string | null;
  managerName: string | null;
  createdAt: string;
  billToken?: string;
  billUrl?: string;
}

export interface ShopPaymentRow {
  id: string;
  receiptCode: string;
  ticketId: string;
  ticketCode: string;
  amount: number;
  mode: string;
  utrRef: string | null;
  notes: string | null;
  collectedByName: string;
  collectedByRole: string;
  createdAt: string;
}

export interface ShopActivityRow {
  id: string;
  ticketId: string | null;
  ticketCode: string | null;
  actorRole: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface ShopStaffMember {
  id: string;
  staffCode: string;
  name: string;
  phone: string;
  role: string;
}

export interface ShopSupportPayload {
  actor: {
    role: 'ADMIN' | 'MANAGER' | 'ENGINEER' | 'STAFF';
    actorId: string | null;
    actorCode: string;
    actorName: string;
    isAdmin: boolean;
  };
  inquiries: ShopInquiryRow[];
  tickets: ShopTicketRow[];
  payments: ShopPaymentRow[];
  activityLogs: ShopActivityRow[];
  staffList: ShopStaffMember[];
  summary: {
    totalInquiries: number;
    openInquiries: number;
    totalTickets: number;
    benchCount: number;
    homeCount: number;
    completedCount: number;
    pendingCount: number;
    totalCollected: number;
    cashCollected: number;
    upiCollected: number;
    cardBankCollected: number;
    totalPartsCost: number;
    netServiceRevenue: number;
  };
}

interface OpsAuditRow {
  id: string;
  actorRole: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  details?: Record<string, unknown> | null;
}

interface OpsExpenseRow {
  id: string;
  title: string;
  category: string;
  amount: number;
  paymentMode: string;
  expenseDate: string;
  notes?: string | null;
  recordedByName?: string | null;
}

type SubTab = 'tickets' | 'inquiries' | 'payments' | 'report';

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

function statusPillClass(status: string): string {
  if (['Completed', 'Delivered', 'Resolved'].includes(status)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (['Advance Paid', 'Assigned', 'In Progress', 'Responded'].includes(status)) {
    return 'bg-blue-50 text-blue-700 border-blue-200';
  }
  if (['Waiting for Parts', 'Quote Raised', 'New'].includes(status)) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function exportTicketsCsv(tickets: ShopTicketRow[]) {
  const cols = [
    'Ticket Code',
    'Service Type',
    'Status',
    'Customer Name',
    'Mobile',
    'Address',
    'Item Name',
    'Product',
    'Serial Number',
    'Customer Reported Problem',
    'Real Problem (Diagnosis)',
    'Parts Used (Kya Liya)',
    'Parts Cost (Rs)',
    'Quoted Amount (Rs)',
    'Final Amount (Kitna Me Bana)',
    'Paid Amount (Rs)',
    'Assigned To',
    'Expected Completion (Kb Hoga)',
    'Completed By (Kon Banaya)',
    'Completed At (Kb Bana)',
    'Manager Name',
    'Created At',
  ];

  const esc = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };

  const rows = tickets.map((t) =>
    [
      t.ticketCode,
      t.serviceType,
      t.status,
      t.customerName,
      t.customerPhone,
      t.customerAddress,
      t.itemName,
      t.product,
      t.serialNumber,
      t.reportedProblem,
      t.actualProblem || '',
      t.partsUsed || '',
      t.partsCost,
      t.quotedAmount ?? '',
      t.finalAmount ?? '',
      t.paidAmount,
      t.assignedToName || '',
      t.expectedCompletion || '',
      t.completedByName || '',
      t.completedAt ? fmtDt(t.completedAt) : '',
      t.managerName || '',
      fmtDt(t.createdAt),
    ]
      .map(esc)
      .join(',')
  );

  const csv = '\ufeff' + cols.map(esc).join(',') + '\r\n' + rows.join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `lapiez-service-manager-report-${new Date().toLocaleDateString('en-CA')}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ShopSupportOpsPanel({
  forcedDefaultTab,
  portalMode,
  onSignedOut,
}: {
  forcedDefaultTab?: SubTab;
  portalMode?: 'admin' | 'manager' | 'staff';
  onSignedOut?: () => void;
}) {
  const [data, setData] = useState<ShopSupportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState('');
  const [toast, setToast] = useState('');
  const [lastGeneratedBill, setLastGeneratedBill] = useState<{
    ticketCode: string;
    billUrl: string;
    customerName: string;
    status: string;
  } | null>(null);

  const [tab, setTab] = useState<SubTab>(forcedDefaultTab || 'tickets');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Bench' | 'Home'>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activityFilter, setActivityFilter] = useState<string>('ALL');
  const [opsAuditLogs, setOpsAuditLogs] = useState<OpsAuditRow[]>([]);
  const [opsExpenses, setOpsExpenses] = useState<OpsExpenseRow[]>([]);

  // Modals
  const [createTicketOpen, setCreateTicketOpen] = useState(false);
  const [payTicket, setPayTicket] = useState<ShopTicketRow | null>(null);
  const [assignTicket, setAssignTicket] = useState<ShopTicketRow | null>(null);
  const [workTicket, setWorkTicket] = useState<ShopTicketRow | null>(null);
  const [replyInquiry, setReplyInquiry] = useState<ShopInquiryRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalErr, setModalErr] = useState('');

  // Form states
  const [newForm, setNewForm] = useState({
    serviceType: 'Bench' as 'Bench' | 'Home',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    serialNumber: '',
    itemName: '',
    product: 'Laptop',
    reportedProblem: '',
    quotedAmount: '',
  });
  const [payForm, setPayForm] = useState({ amount: '', mode: 'Cash', utrRef: '', notes: '' });
  const [assignForm, setAssignForm] = useState({
    assignedToId: '',
    assignedToName: '',
    expectedCompletion: '',
    quotedAmount: '',
  });
  const [workForm, setWorkForm] = useState({
    status: 'In Progress',
    actualProblem: '',
    partsUsed: '',
    partsCost: '0',
    workSummary: '',
    expectedCompletion: '',
    finalAmount: '',
    completedByName: '',
  });
  const [inqForm, setInqForm] = useState({ response: '', status: 'Responded' });

  const loadData = useCallback(async () => {
    try {
      const res = await opsFetch('/api/shop-support', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrMsg(json.error || 'Unable to load Shop Support workflow.');
        return;
      }
      setData(json as ShopSupportPayload);
      setErrMsg('');
      if (json?.actor?.isAdmin) {
        const repRes = await adminFetch('/api/ops/reports?period=monthly', { cache: 'no-store' }).catch(() => null);
        if (repRes?.ok) {
          const repJson = await repRes.json().catch(() => ({}));
          setOpsAuditLogs(Array.isArray(repJson.auditLogs) ? repJson.auditLogs : []);
          setOpsExpenses(Array.isArray(repJson.expenses) ? repJson.expenses : []);
        }
      }
    } catch {
      setErrMsg('Network error loading support workflow.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadData();
    });

    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void loadData();
    }, 20000);

    let rtChannel: ReturnType<typeof supabase.channel> | null = null;
    try {
      rtChannel = supabase
        .channel(`shop_support_sync_${forcedDefaultTab || 'ops'}`)
        .on('broadcast', { event: 'ops_alert' }, () => {
          void loadData();
        })
        .on('broadcast', { event: 'notifications-updated' }, () => {
          void loadData();
        })
        .subscribe();
    } catch {}

    return () => {
      active = false;
      clearInterval(poll);
      if (rtChannel) {
        try {
          void supabase.removeChannel(rtChannel);
        } catch {}
      }
    };
  }, [loadData, forcedDefaultTab]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const runPost = async (payload: Record<string, unknown>): Promise<boolean> => {
    setModalErr('');
    setSubmitting(true);
    try {
      const res = await opsFetch('/api/shop-support', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalErr(json.error || 'Operation failed.');
        return false;
      }
      if (payload.action === 'UPDATE_SERVICE_WORK' && json?.ticket?.ticketCode) {
        setLastGeneratedBill({
          ticketCode: String(json.ticket.ticketCode),
          billUrl: String(
            json.billUrl || `/support/bill/${encodeURIComponent(String(json.ticket.ticketCode))}`
          ),
          customerName: String(json.ticket.customerName || 'Customer'),
          status: String(json.ticket.status || 'Updated'),
        });
      }
      await loadData();
      showNotice(
        payload.action === 'UPDATE_SERVICE_WORK'
          ? 'Work saved & Service Bill generated for Customer, Manager & Admin'
          : 'Saved & recorded in Admin report'
      );
      return true;
    } catch {
      setModalErr('Network error.');
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const filteredTickets = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.tickets.filter((t) => {
      if (typeFilter !== 'ALL' && t.serviceType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.ticketCode.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.customerPhone.includes(q) ||
        t.serialNumber.toLowerCase().includes(q) ||
        t.itemName.toLowerCase().includes(q) ||
        (t.assignedToName || '').toLowerCase().includes(q)
      );
    });
  }, [data, search, typeFilter, statusFilter]);

  const managerStats = useMemo(() => {
    if (!data) return [];
    const map = new Map<
      string,
      {
        name: string;
        tickets: number;
        inquiriesHandled: number;
        completed: number;
        pending: number;
        collected: number;
        partsCost: number;
        activities: number;
      }
    >();
    const ensure = (name: string) => {
      const key = name || 'Unassigned / Self-Created';
      let cur = map.get(key);
      if (!cur) {
        cur = {
          name: key,
          tickets: 0,
          inquiriesHandled: 0,
          completed: 0,
          pending: 0,
          collected: 0,
          partsCost: 0,
          activities: 0,
        };
        map.set(key, cur);
      }
      return cur;
    };
    for (const t of data.tickets) {
      const cur = ensure(t.managerName || 'Unassigned / Customer Self-Raised');
      cur.tickets += 1;
      if (['Completed', 'Delivered'].includes(t.status)) cur.completed += 1;
      else if (t.status !== 'Cancelled') cur.pending += 1;
      cur.partsCost += t.partsCost;
    }
    for (const p of data.payments) {
      const cur = ensure(p.collectedByName || 'Manager');
      cur.collected += p.amount;
    }
    for (const inq of data.inquiries) {
      if (inq.handledByName) {
        const cur = ensure(inq.handledByName);
        cur.inquiriesHandled += 1;
      }
    }
    for (const log of data.activityLogs) {
      if (log.actorRole !== 'CUSTOMER') {
        const cur = ensure(log.actorName);
        cur.activities += 1;
      }
    }
    return Array.from(map.values());
  }, [data]);

  if (loading) {
    return (
      <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
        Loading Shop Support &amp; Service Workflow...
      </div>
    );
  }

  if (errMsg || !data) {
    return (
      <div className="p-6 bg-amber-50 rounded-2xl border border-amber-200 text-sm text-amber-800 flex items-center justify-between gap-4">
        <span>{errMsg || 'Sign in required to access Support Operations.'}</span>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const isEngineer = data.actor.role === 'ENGINEER';
  const isManagerOrAdmin = data.actor.role === 'ADMIN' || data.actor.role === 'MANAGER';
  const canExportCsv = data.actor.isAdmin && portalMode !== 'manager';
  const roleBadgeLabel =
    portalMode === 'manager' && data.actor.isAdmin ? 'MANAGER PORTAL (ADMIN)' : data.actor.role;

  const copyCustomerBillLink = async (ticketCode: string, billUrl?: string) => {
    const rel = billUrl || `/support/bill/${encodeURIComponent(ticketCode)}`;
    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${rel}` : rel;
    try {
      await navigator.clipboard.writeText(fullUrl);
      showNotice(`Customer Service Bill link copied for ${ticketCode}`);
    } catch {
      showNotice(`Open Service Bill: ${rel}`);
    }
  };

  return (
    <div className="space-y-5">
      {toast ? (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      ) : null}

      {/* Top Header & KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1A56DB] text-[11px] font-bold border border-blue-200">
                {roleBadgeLabel}
              </span>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Service &amp; Inquiry Operations
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Signed in as <b>{data.actor.actorName}</b> · Bench Counter &amp; Home Service (₹590 Advance) · Every action is audited for Admin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            {!isEngineer ? (
              <button
                type="button"
                onClick={() => {
                  setModalErr('');
                  setCreateTicketOpen(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                New Bench / Home Ticket
              </button>
            ) : null}
            {canExportCsv ? (
              <button
                type="button"
                onClick={() => exportTicketsCsv(data.tickets)}
                className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            ) : null}
            {onSignedOut ? (
              <button
                type="button"
                onClick={onSignedOut}
                className="h-9 px-3 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
              >
                Sign Out
              </button>
            ) : null}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Inquiries</div>
            <div className="text-lg font-black text-slate-900 mt-0.5">{data.summary.totalInquiries}</div>
            <div className="text-[10px] text-amber-700 font-semibold">{data.summary.openInquiries} open</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Bench Service</div>
            <div className="text-lg font-black text-slate-900 mt-0.5">{data.summary.benchCount}</div>
            <div className="text-[10px] text-slate-500">Counter workshop</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Home Service (₹590)</div>
            <div className="text-lg font-black text-slate-900 mt-0.5">{data.summary.homeCount}</div>
            <div className="text-[10px] text-blue-700 font-semibold">₹590 advance lock</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-semibold text-slate-500">Pending / Done</div>
            <div className="text-lg font-black text-slate-900 mt-0.5">
              {data.summary.pendingCount} / {data.summary.completedCount}
            </div>
            <div className="text-[10px] text-emerald-700 font-semibold">Active vs Completed</div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-semibold text-emerald-700">Total Collected</div>
            <div className="text-lg font-black text-emerald-900 mt-0.5">{fmtInr(data.summary.totalCollected)}</div>
            <div className="text-[10px] text-emerald-700">
              Cash {fmtInr(data.summary.cashCollected)} · UPI {fmtInr(data.summary.upiCollected)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
            <div className="text-[11px] font-semibold text-blue-700">Net After Parts</div>
            <div className="text-lg font-black text-blue-900 mt-0.5">{fmtInr(data.summary.netServiceRevenue)}</div>
            <div className="text-[10px] text-blue-700">Parts: {fmtInr(data.summary.totalPartsCost)}</div>
          </div>
        </div>

        {/* Sub-Tabs */}
        {!isEngineer ? (
          <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100">
            {(
              [
                ['tickets', `Service Jobs (${data.tickets.length})`, Wrench],
                ['inquiries', `Inquiries (${data.inquiries.length})`, MessageSquare],
                ['payments', `Payments (${data.payments.length})`, IndianRupee],
                ['report', `Manager Summary (${data.activityLogs.length})`, FileText],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  tab === id
                    ? 'bg-[#1A56DB] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* TAB 1: SERVICE JOBS */}
      {(tab === 'tickets' || isEngineer) && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
          {lastGeneratedBill ? (
            <div className="p-3.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <b>Service Bill Generated for {lastGeneratedBill.ticketCode}</b> ({lastGeneratedBill.customerName} · {lastGeneratedBill.status}) — ready for Customer, Manager &amp; Admin.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  href={lastGeneratedBill.billUrl}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                >
                  <Printer className="w-3 h-3" />
                  View / Print Bill
                </Link>
                <button
                  type="button"
                  onClick={() => void copyCustomerBillLink(lastGeneratedBill.ticketCode, lastGeneratedBill.billUrl)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Copy Customer Link
                </button>
                <button
                  type="button"
                  onClick={() => setLastGeneratedBill(null)}
                  className="p-1 text-emerald-700 hover:text-emerald-900 cursor-pointer"
                  title="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : null}
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Ticket ID, Customer, Phone, Serial, Item..."
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-[#1A56DB]"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'Bench' | 'Home')}
              className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold"
            >
              <option value="ALL">All Types (Bench + Home)</option>
              <option value="Bench">Bench Service</option>
              <option value="Home">Home Service (₹590)</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold"
            >
              <option value="ALL">All Statuses</option>
              {[
                'Quote Raised',
                'Advance Paid',
                'Assigned',
                'In Progress',
                'Waiting for Parts',
                'Completed',
                'Delivered',
                'Cancelled',
              ].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No service tickets found yet. Click <b>New Bench / Home Ticket</b> to create one.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTickets.map((t) => {
                const payable = Number(t.finalAmount ?? t.quotedAmount ?? t.advanceRequired);
                const balance = Math.max(0, payable - t.paidAmount);
                const homeBlocked = t.serviceType === 'Home' && t.paidAmount < 590;
                const isPaidInFull =
                  t.status === 'Cancelled' ||
                  (t.paidAmount > 0 && balance === 0);
                const collectLabel =
                  homeBlocked
                    ? `Collect ${fmtInr(590 - t.paidAmount)} Advance`
                    : balance > 0
                      ? `Collect ${fmtInr(balance)}`
                      : 'Collect Payment';
                return (
                  <div key={t.id} className="p-4 hover:bg-slate-50/60 transition-colors space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-sm text-slate-900">{t.ticketCode}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              t.serviceType === 'Home'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {t.serviceType} Service
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClass(t.status)}`}>
                            {t.status}
                          </span>
                          {homeBlocked ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              ₹590 Advance Pending
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs font-bold text-slate-900">
                          {t.itemName} ({t.product}) · <span className="font-mono text-slate-600">S/N: {t.serialNumber}</span>
                        </div>
                        <div className="text-xs text-slate-600">
                          <b>{t.customerName}</b> · {t.customerPhone} · {t.customerAddress}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!isEngineer ? (
                          isPaidInFull ? (
                            <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                              {t.status === 'Cancelled' ? 'Cancelled' : `Paid ${fmtInr(t.paidAmount)}`}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setModalErr('');
                                setPayForm({
                                  amount:
                                    homeBlocked
                                      ? String(590 - t.paidAmount)
                                      : balance > 0
                                        ? String(balance)
                                        : '',
                                  mode: 'Cash',
                                  utrRef: '',
                                  notes: '',
                                });
                                setPayTicket(t);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <IndianRupee className="w-3 h-3" />
                              {collectLabel}
                            </button>
                          )
                        ) : null}

                        {isManagerOrAdmin && t.status !== 'Cancelled' ? (
                          <button
                            type="button"
                            disabled={homeBlocked}
                            title={homeBlocked ? 'Collect ₹590 Home Service advance first' : 'Assign Technician'}
                            onClick={() => {
                              setModalErr('');
                              setAssignForm({
                                assignedToId: t.assignedToId || data.staffList[0]?.id || '',
                                assignedToName: t.assignedToName || data.staffList[0]?.name || '',
                                expectedCompletion: t.expectedCompletion || '',
                                quotedAmount: t.quotedAmount !== null ? String(t.quotedAmount) : '',
                              });
                              setAssignTicket(t);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                              homeBlocked
                                ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                : 'bg-[#1A56DB] hover:bg-[#1545B0] text-white cursor-pointer'
                            }`}
                          >
                            <UserCheck className="w-3 h-3" />
                            {t.assignedToName ? 'Reassign' : 'Assign Technician'}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => {
                            setModalErr('');
                            setWorkForm({
                              status: t.status,
                              actualProblem: t.actualProblem || '',
                              partsUsed: t.partsUsed || '',
                              partsCost: String(t.partsCost || 0),
                              workSummary: t.workSummary || '',
                              expectedCompletion: t.expectedCompletion || '',
                              finalAmount: t.finalAmount !== null ? String(t.finalAmount) : t.quotedAmount !== null ? String(t.quotedAmount) : '',
                              completedByName: t.completedByName || t.assignedToName || data.actor.actorName,
                            });
                            setWorkTicket(t);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Wrench className="w-3 h-3" />
                          Update Work
                        </button>

                        <Link
                          href={t.billUrl || `/support/bill/${encodeURIComponent(t.ticketCode)}`}
                          className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1A56DB] text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Printer className="w-3 h-3" />
                          Service Bill
                        </Link>
                        <button
                          type="button"
                          onClick={() => void copyCustomerBillLink(t.ticketCode, t.billUrl)}
                          title="Copy customer-accessible Service Bill link"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          Customer Link
                        </button>
                      </div>
                    </div>

                    {/* Systematic Workflow Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px] bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                      <div>
                        <span className="text-slate-400 block">Reported Issue</span>
                        <b className="text-slate-800">{t.reportedProblem}</b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Diagnosed Issue</span>
                        <b className="text-slate-800">{t.actualProblem || 'Pending diagnosis'}</b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Technician &amp; Target</span>
                        <b className="text-slate-800">
                          {t.assignedToName || 'Unassigned'} · {t.expectedCompletion || 'Not set'}
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Parts Used &amp; Cost</span>
                        <b className="text-slate-800">
                          {t.partsUsed || 'None'} {t.partsCost > 0 ? `(${fmtInr(t.partsCost)})` : ''}
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Estimate &amp; Final Bill</span>
                        <b className="text-slate-900">
                          Est: {t.quotedAmount !== null ? fmtInr(t.quotedAmount) : '—'} · Final:{' '}
                          {t.finalAmount !== null ? fmtInr(t.finalAmount) : '—'}
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Payment Status</span>
                        <b className="text-emerald-700">
                          Paid: {fmtInr(t.paidAmount)}{' '}
                          <span className={balance > 0 ? 'text-amber-700' : 'text-slate-500'}>
                            {balance > 0 ? `/ Due: ${fmtInr(balance)}` : '· Settled'}
                          </span>
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Completed By &amp; Time Taken</span>
                        <b className="text-slate-800 block">
                          {t.completedByName || '—'} · {t.completedAt ? fmtDt(t.completedAt) : 'Pending'}
                        </b>
                        <span className="text-[10px] font-bold text-[#1A56DB]">
                          {computeServiceDuration(t.createdAt, t.completedAt, t.deliveredAt, t.status).label}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Handled By</span>
                        <b className="text-slate-800">{t.managerName || '—'}</b>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INQUIRIES */}
      {tab === 'inquiries' && !isEngineer && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
          {data.inquiries.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No inquiries yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.inquiries.map((inq) => (
                <div key={inq.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-slate-900">{inq.inquiryCode}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {inq.inquiryType}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClass(inq.status)}`}>
                        {inq.status}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900">
                      {inq.name} · {inq.phone} {inq.itemName ? `· Item: ${inq.itemName}` : ''}
                    </div>
                    <p className="text-xs text-slate-700">{inq.question}</p>
                    {inq.response ? (
                      <p className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200">
                        <b>Reply ({inq.handledByName || 'Team'}):</b> {inq.response}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalErr('');
                      setInqForm({ response: inq.response || '', status: inq.status === 'Resolved' ? 'Resolved' : 'Responded' });
                      setReplyInquiry(inq);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#1A56DB] text-white text-xs font-bold cursor-pointer"
                  >
                    Respond / Resolve
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PAYMENTS */}
      {tab === 'payments' && !isEngineer && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-x-auto">
          {data.payments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No payments recorded yet.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="p-3">Receipt</th>
                  <th className="p-3">Ticket</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">Mode</th>
                  <th className="p-3">UTR / Ref</th>
                  <th className="p-3">Collected By</th>
                  <th className="p-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-mono font-bold">{p.receiptCode}</td>
                    <td className="p-3 font-mono">{p.ticketCode}</td>
                    <td className="p-3 font-bold text-emerald-700">{fmtInr(p.amount)}</td>
                    <td className="p-3">{p.mode}</td>
                    <td className="p-3 font-mono">{p.utrRef || '—'}</td>
                    <td className="p-3">
                      {p.collectedByName} ({p.collectedByRole})
                    </td>
                    <td className="p-3 text-slate-500">{fmtDt(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* TAB 4: ADMIN MANAGER REPORT & ACTIVITY LOG */}
      {tab === 'report' && !isEngineer && (
        <div className="space-y-4">
          {/* Manager-wise Performance Summary */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-x-auto">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Manager Report Summary (Admin Visibility)
              </h3>
              {canExportCsv ? (
                <button
                  type="button"
                  onClick={() => exportTicketsCsv(data.tickets)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Full Excel CSV
                </button>
              ) : null}
            </div>
            {managerStats.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No manager ticket data yet.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Manager / Staff</th>
                    <th className="p-3">Inquiries</th>
                    <th className="p-3">Service Jobs</th>
                    <th className="p-3">Completed</th>
                    <th className="p-3">Pending</th>
                    <th className="p-3">Collected</th>
                    <th className="p-3">Parts Cost</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {managerStats.map((m) => (
                    <tr key={m.name}>
                      <td className="p-3 font-bold text-slate-900">{m.name}</td>
                      <td className="p-3 text-blue-700 font-bold">{m.inquiriesHandled}</td>
                      <td className="p-3">{m.tickets}</td>
                      <td className="p-3 text-emerald-700 font-bold">{m.completed}</td>
                      <td className="p-3 text-amber-700 font-bold">{m.pending}</td>
                      <td className="p-3 font-bold">{fmtInr(m.collected)}</td>
                      <td className="p-3">{fmtInr(m.partsCost)}</td>
                      <td className="p-3 font-semibold text-slate-700">{m.activities}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Complete Manager & Engineer Inquiry + Service Activity Timeline */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#1A56DB]" />
                Inquiry &amp; Service Step-by-Step Activity Timeline ({data.activityLogs.length})
              </h3>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {(
                  [
                    ['ALL', 'All'],
                    ['INQUIRY_HANDLED', 'Inquiries'],
                    ['TICKET_CREATED', 'Service Desk'],
                    ['PAYMENT_COLLECTED', 'Payments'],
                    ['ENGINEER_ASSIGNED', 'Engineer Assign'],
                    ['WORK_UPDATED', 'Work Updates'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActivityFilter(key)}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      activityFilter === key ? 'bg-[#1A56DB] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {data.activityLogs.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">No activity logged yet.</div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {data.activityLogs
                  .filter((l) => activityFilter === 'ALL' || l.action === activityFilter)
                  .map((log) => (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-start justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          <span className="text-[#1A56DB]">{log.action}</span>{' '}
                          {log.ticketCode ? `· ${log.ticketCode}` : ''}
                        </div>
                        <div className="text-slate-700 mt-0.5">{log.summary}</div>
                      </div>
                      <div className="text-right text-[11px] text-slate-500">
                        <div className="font-semibold text-slate-700">
                          {log.actorName} ({log.actorRole})
                        </div>
                        <div>{fmtDt(log.createdAt)}</div>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>

          {/* Complete Manager Panel Activity & Expenses Feed (Admin Only) */}
          {data.actor.isAdmin ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs p-4 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Complete Manager &amp; Ops Audit Log (All Modules: {opsAuditLogs.length})
                </h3>
                {opsAuditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No system audit logs found.</p>
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1 text-xs">
                    {opsAuditLogs.map((log) => {
                      const d = log.details || {};
                      const str = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : '');
                      const num = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null);
                      const desc =
                        str('summary') ||
                        str('reason') ||
                        (str('orderStatus') || str('paymentStatus')
                          ? `Order ${str('orderStatus')}${str('paymentStatus') ? ` / ${str('paymentStatus')}` : ''}`
                          : '') ||
                        (str('title') ? `${str('title')}${num('amount') !== null ? ` (₹${num('amount')})` : ''}` : '');
                      return (
                        <div key={log.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">
                              <span className="text-[#1A56DB]">{log.action}</span> • {log.entityType}
                              {log.entityId ? ` #${log.entityId}` : ''}
                            </div>
                            {desc ? <div className="text-slate-700 mt-0.5">{desc}</div> : null}
                          </div>
                          <div className="text-right text-[11px] text-slate-500 shrink-0">
                            <div className="font-semibold text-slate-700">
                              {log.actorName} ({log.actorRole})
                            </div>
                            <div>{fmtDt(log.createdAt)}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs p-4 space-y-3">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Manager Expenses &amp; Reasons ({opsExpenses.length})
                </h3>
                {opsExpenses.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No expenses recorded yet.</p>
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1 text-xs">
                    {opsExpenses.map((ex) => (
                      <div key={ex.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">{ex.title}</div>
                          <div className="text-slate-700 mt-0.5">
                            Reason: <span className="font-medium">{ex.notes || 'No reason provided'}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {ex.category} • {ex.paymentMode} • {ex.expenseDate} • By {ex.recordedByName || 'Manager'}
                          </div>
                        </div>
                        <div className="font-extrabold text-rose-700 shrink-0">{fmtInr(ex.amount)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* MODAL: CREATE TICKET AT DESK */}
      {createTicketOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base text-slate-900">Raise Customer Service Request (Desk)</h3>
              <button type="button" onClick={() => setCreateTicketOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {modalErr ? <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{modalErr}</div> : null}
            <form
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runPost({ action: 'CREATE_TICKET_AT_DESK', ...newForm });
                if (ok) {
                  setCreateTicketOpen(false);
                  setNewForm({
                    serviceType: 'Bench',
                    customerName: '',
                    customerPhone: '',
                    customerAddress: '',
                    serialNumber: '',
                    itemName: '',
                    product: 'Laptop',
                    reportedProblem: '',
                    quotedAmount: '',
                  });
                }
              }}
            >
              <div>
                <label className="font-bold block mb-1">Service Type *</label>
                <select
                  value={newForm.serviceType}
                  onChange={(e) => setNewForm({ ...newForm, serviceType: e.target.value as 'Bench' | 'Home' })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                >
                  <option value="Bench">Bench Service (Counter)</option>
                  <option value="Home">Home Service (₹590 Advance Mandatory)</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Customer Name *</label>
                <input
                  required
                  value={newForm.customerName}
                  onChange={(e) => setNewForm({ ...newForm, customerName: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Mobile Number (10 digits) *</label>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  placeholder="10-digit mobile"
                  value={newForm.customerPhone}
                  onChange={(e) => setNewForm({ ...newForm, customerPhone: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Serial Number *</label>
                <input
                  required
                  value={newForm.serialNumber}
                  onChange={(e) => setNewForm({ ...newForm, serialNumber: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Item Name *</label>
                <input
                  required
                  placeholder="e.g. HP Pavilion 15 / Epson L3210"
                  value={newForm.itemName}
                  onChange={(e) => setNewForm({ ...newForm, itemName: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Product Category *</label>
                <input
                  required
                  placeholder="Laptop / Desktop / Printer / CCTV"
                  value={newForm.product}
                  onChange={(e) => setNewForm({ ...newForm, product: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Address *</label>
                <input
                  required
                  value={newForm.customerAddress}
                  onChange={(e) => setNewForm({ ...newForm, customerAddress: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Initial Quote Estimate (₹, optional)</label>
                <input
                  type="number"
                  min={0}
                  value={newForm.quotedAmount}
                  onChange={(e) => setNewForm({ ...newForm, quotedAmount: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Customer Problem *</label>
                <textarea
                  required
                  rows={2}
                  value={newForm.reportedProblem}
                  onChange={(e) => setNewForm({ ...newForm, reportedProblem: e.target.value })}
                  className="w-full p-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateTicketOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-[#1A56DB] text-white font-bold cursor-pointer">
                  {submitting ? 'Saving...' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL: COLLECT PAYMENT */}
      {payTicket ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base">Collect Payment · {payTicket.ticketCode}</h3>
              <button type="button" onClick={() => setPayTicket(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {payTicket.serviceType === 'Home' ? (
              <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-800">
                Home Service: ₹590 advance must be collected before assigning a technician. (Paid so far: {fmtInr(payTicket.paidAmount)})
              </div>
            ) : null}
            {modalErr ? <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{modalErr}</div> : null}
            <form
              className="space-y-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runPost({ action: 'COLLECT_PAYMENT', ticketId: payTicket.id, ...payForm });
                if (ok) setPayTicket(null);
              }}
            >
              <div>
                <label className="font-bold block mb-1">Amount (₹) *</label>
                <input
                  required
                  type="number"
                  min={1}
                  step="0.01"
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Payment Mode *</label>
                <select
                  value={payForm.mode}
                  onChange={(e) => setPayForm({ ...payForm, mode: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Card">Card</option>
                  <option value="Bank">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">UTR / Transaction Reference (Required for non-Cash)</label>
                <input
                  value={payForm.utrRef}
                  onChange={(e) => setPayForm({ ...payForm, utrRef: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Notes</label>
                <input
                  value={payForm.notes}
                  onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPayTicket(null)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
                  {submitting ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL: ASSIGN ENGINEER */}
      {assignTicket ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base">Assign Staff / Engineer · {assignTicket.ticketCode}</h3>
              <button type="button" onClick={() => setAssignTicket(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {modalErr ? <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{modalErr}</div> : null}
            <form
              className="space-y-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runPost({ action: 'ASSIGN_ENGINEER', ticketId: assignTicket.id, ...assignForm });
                if (ok) setAssignTicket(null);
              }}
            >
              <div>
                <label className="font-bold block mb-1">Select Staff / Engineer *</label>
                {data.staffList.length > 0 ? (
                  <select
                    value={assignForm.assignedToId}
                    onChange={(e) => {
                      const picked = data.staffList.find((s) => s.id === e.target.value);
                      setAssignForm({
                        ...assignForm,
                        assignedToId: e.target.value,
                        assignedToName: picked?.name || '',
                      });
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-slate-300"
                  >
                    <option value="">-- Select Staff / Engineer --</option>
                    {data.staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.staffCode} · {s.role})
                      </option>
                    ))}
                  </select>
                ) : null}
                <input
                  required
                  placeholder="Or type Engineer name"
                  value={assignForm.assignedToName}
                  onChange={(e) => setAssignForm({ ...assignForm, assignedToName: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 mt-2"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Expected Completion *</label>
                <input
                  required
                  placeholder="e.g. 15 Dec, 6:00 PM"
                  value={assignForm.expectedCompletion}
                  onChange={(e) => setAssignForm({ ...assignForm, expectedCompletion: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Quote Estimate (₹, optional)</label>
                <input
                  type="number"
                  min={0}
                  value={assignForm.quotedAmount}
                  onChange={(e) => setAssignForm({ ...assignForm, quotedAmount: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAssignTicket(null)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-[#1A56DB] text-white font-bold cursor-pointer">
                  {submitting ? 'Assigning...' : 'Assign Work'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL: MANAGER/ENGINEER WORK & REPORT UPDATE */}
      {workTicket ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base">Service Work &amp; Admin Report Details · {workTicket.ticketCode}</h3>
              <button type="button" onClick={() => setWorkTicket(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {modalErr ? <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{modalErr}</div> : null}
            <form
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runPost({ action: 'UPDATE_SERVICE_WORK', ticketId: workTicket.id, ...workForm });
                if (ok) setWorkTicket(null);
              }}
            >
              <div>
                <label className="font-bold block mb-1">Work Status *</label>
                <select
                  value={workForm.status}
                  onChange={(e) => setWorkForm({ ...workForm, status: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                >
                  {['Quote Raised', 'Advance Paid', 'Assigned', 'In Progress', 'Waiting for Parts', 'Completed', 'Delivered', 'Cancelled'].map(
                    (s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="font-bold block mb-1">Expected Completion</label>
                <input
                  value={workForm.expectedCompletion}
                  onChange={(e) => setWorkForm({ ...workForm, expectedCompletion: e.target.value })}
                  placeholder="e.g. Today 7 PM"
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Diagnosed Issue *</label>
                <textarea
                  rows={2}
                  value={workForm.actualProblem}
                  onChange={(e) => setWorkForm({ ...workForm, actualProblem: e.target.value })}
                  placeholder="Actual hardware or software fault identified"
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Parts Replaced / Used</label>
                <input
                  value={workForm.partsUsed}
                  onChange={(e) => setWorkForm({ ...workForm, partsUsed: e.target.value })}
                  placeholder="e.g. 256GB NVMe SSD + Thermal Paste"
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Parts Cost (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={workForm.partsCost}
                  onChange={(e) => setWorkForm({ ...workForm, partsCost: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Final Customer Bill (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={workForm.finalAmount}
                  onChange={(e) => setWorkForm({ ...workForm, finalAmount: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Completed By (Technician)</label>
                <input
                  value={workForm.completedByName}
                  onChange={(e) => setWorkForm({ ...workForm, completedByName: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold block mb-1">Work Summary / Remarks</label>
                <textarea
                  rows={2}
                  value={workForm.workSummary}
                  onChange={(e) => setWorkForm({ ...workForm, workSummary: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setWorkTicket(null)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-[#1A56DB] text-white font-bold cursor-pointer">
                  {submitting ? 'Saving...' : 'Save Work & Send to Admin Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* MODAL: RESPOND TO INQUIRY */}
      {replyInquiry ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base">Reply · {replyInquiry.inquiryCode}</h3>
              <button type="button" onClick={() => setReplyInquiry(null)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {modalErr ? <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{modalErr}</div> : null}
            <form
              className="space-y-3 text-xs"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await runPost({ action: 'RESPOND_INQUIRY', id: replyInquiry.id, ...inqForm });
                if (ok) setReplyInquiry(null);
              }}
            >
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                <b>{replyInquiry.name}:</b> {replyInquiry.question}
              </div>
              <div>
                <label className="font-bold block mb-1">Response *</label>
                <textarea
                  required
                  rows={3}
                  value={inqForm.response}
                  onChange={(e) => setInqForm({ ...inqForm, response: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Status</label>
                <select
                  value={inqForm.status}
                  onChange={(e) => setInqForm({ ...inqForm, status: e.target.value })}
                  className="w-full h-9 px-3 rounded-xl border border-slate-300"
                >
                  <option value="Responded">Responded</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReplyInquiry(null)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl bg-[#1A56DB] text-white font-bold cursor-pointer">
                  {submitting ? 'Saving...' : 'Send Response'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
