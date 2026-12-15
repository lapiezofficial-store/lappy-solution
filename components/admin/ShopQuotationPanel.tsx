'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Copy,
  Edit2,
  FileText,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import { opsFetch } from '@/lib/adminApi';

interface QuoteLineDraft {
  name: string;
  description: string;
  qty: number;
  unitPrice: number;
}

interface QuotationRow {
  quoteCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  subject: string;
  ticketCode: string | null;
  items: Array<QuoteLineDraft & { lineTotal: number }>;
  serviceCharge: number;
  discount: number;
  gstPercent: number;
  itemsSubtotal: number;
  taxableSubtotal: number;
  gstAmount: number;
  totalAmount: number;
  validityDays: number;
  validUntil: string;
  estimatedDays: string;
  status: 'Draft' | 'Sent' | 'Approved' | 'Converted' | 'Expired';
  notes: string;
  terms: string;
  createdByRole: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  quoteToken: string;
  quoteUrl: string;
}

function fmtInr(n: number | null | undefined): string {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function fmtDt(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' });
  } catch {
    return iso;
  }
}

const DEFAULT_TERMS =
  '1. Quotation prices are subject to stock availability after validity expires.\n2. Parts warranty as per manufacturer / Lapiez showroom policy.';

export function ShopQuotationPanel({
  portalMode,
}: {
  portalMode: 'admin' | 'manager';
}) {
  const { products } = useStore();
  const [quotations, setQuotations] = useState<QuotationRow[]>([]);
  const [isAdminActor, setIsAdminActor] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');

  const [form, setForm] = useState({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    subject: '',
    ticketCode: '',
    serviceCharge: '0',
    discount: '0',
    gstPercent: '0',
    validityDays: '7',
    estimatedDays: '1-2 Days',
    status: 'Sent' as QuotationRow['status'],
    notes: '',
    terms: DEFAULT_TERMS,
  });

  const [items, setItems] = useState<QuoteLineDraft[]>([
    { name: '', description: '', qty: 1, unitPrice: 0 },
  ]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const loadQuotations = useCallback(async () => {
    try {
      const res = await opsFetch('/api/shop-quotations', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return;
      setQuotations(Array.isArray(json.quotations) ? json.quotations : []);
      setIsAdminActor(Boolean(json?.actor?.isAdmin));
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadQuotations();
    });
    return () => {
      active = false;
    };
  }, [loadQuotations]);

  const catalogMatches = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          String(p.sku || '').toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [products, catalogSearch]);

  const liveTotals = useMemo(() => {
    const itemsSubtotal = items.reduce(
      (s, it) => s + Math.max(1, Number(it.qty || 1)) * Math.max(0, Number(it.unitPrice || 0)),
      0
    );
    const serviceCharge = Math.max(0, Number(form.serviceCharge || 0));
    const discount = Math.max(0, Number(form.discount || 0));
    const gstPercent = Number(form.gstPercent || 0);
    const taxable = Math.max(0, itemsSubtotal + serviceCharge - discount);
    const gstAmount = (taxable * gstPercent) / 100;
    const total = taxable + gstAmount;
    return { itemsSubtotal, serviceCharge, discount, gstAmount, total };
  }, [items, form.serviceCharge, form.discount, form.gstPercent]);

  const resetForm = () => {
    setEditingCode(null);
    setFormErr('');
    setCatalogSearch('');
    setForm({
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      subject: '',
      ticketCode: '',
      serviceCharge: '0',
      discount: '0',
      gstPercent: '0',
      validityDays: '7',
      estimatedDays: '1-2 Days',
      status: 'Sent',
      notes: '',
      terms: DEFAULT_TERMS,
    });
    setItems([{ name: '', description: '', qty: 1, unitPrice: 0 }]);
  };

  const openEdit = (q: QuotationRow) => {
    setEditingCode(q.quoteCode);
    setFormErr('');
    setForm({
      customerName: q.customerName,
      customerPhone: q.customerPhone,
      customerAddress: q.customerAddress,
      subject: q.subject,
      ticketCode: q.ticketCode || '',
      serviceCharge: String(q.serviceCharge || 0),
      discount: String(q.discount || 0),
      gstPercent: String(q.gstPercent || 0),
      validityDays: String(q.validityDays || 7),
      estimatedDays: q.estimatedDays || '1-2 Days',
      status: q.status,
      notes: q.notes || '',
      terms: q.terms || DEFAULT_TERMS,
    });
    setItems(
      q.items.map((it) => ({
        name: it.name,
        description: it.description || '',
        qty: it.qty,
        unitPrice: it.unitPrice,
      }))
    );
    setFormOpen(true);
  };

  const handleAddCatalogProduct = (p: (typeof products)[number]) => {
    const newItem: QuoteLineDraft = {
      name: p.name,
      description: `${p.brand} · ${p.category} · SKU: ${p.sku}`,
      qty: 1,
      unitPrice: Number(p.price || 0),
    };
    setItems((prev) => {
      if (prev.length === 1 && !prev[0].name.trim() && prev[0].unitPrice === 0) {
        return [newItem];
      }
      return [...prev, newItem];
    });
    setCatalogSearch('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    const validItems = items.filter((it) => it.name.trim());
    if (validItems.length === 0) {
      setFormErr('Please enter or select at least 1 quotation item.');
      return;
    }
    setSaving(true);
    try {
      const res = await opsFetch('/api/shop-quotations', {
        method: 'POST',
        body: JSON.stringify({
          action: 'SAVE',
          quoteCode: editingCode || undefined,
          customerName: form.customerName,
          customerPhone: form.customerPhone,
          customerAddress: form.customerAddress,
          subject: form.subject,
          ticketCode: form.ticketCode || undefined,
          items: validItems,
          serviceCharge: Number(form.serviceCharge || 0),
          discount: Number(form.discount || 0),
          gstPercent: Number(form.gstPercent || 0),
          validityDays: Number(form.validityDays || 7),
          estimatedDays: form.estimatedDays,
          status: form.status,
          notes: form.notes,
          terms: form.terms,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormErr(json.error || 'Unable to save quotation.');
        return;
      }
      setFormOpen(false);
      resetForm();
      await loadQuotations();
      showNotice(
        `Quotation ${json?.quotation?.quoteCode || ''} saved & logged for Admin!`
      );
    } catch {
      setFormErr('Network error saving quotation.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (quoteCode: string, status: QuotationRow['status']) => {
    const res = await opsFetch('/api/shop-quotations', {
      method: 'POST',
      body: JSON.stringify({ action: 'UPDATE_STATUS', quoteCode, status }),
    });
    if (res.ok) {
      await loadQuotations();
      showNotice(`${quoteCode} marked ${status}`);
    }
  };

  const handleDelete = async (quoteCode: string) => {
    if (!confirm(`Delete quotation ${quoteCode}?`)) return;
    const res = await opsFetch(`/api/shop-quotations?code=${encodeURIComponent(quoteCode)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadQuotations();
      showNotice(`Deleted ${quoteCode}`);
    }
  };

  const copyQuoteLink = async (q: QuotationRow) => {
    const full =
      typeof window !== 'undefined' ? `${window.location.origin}${q.quoteUrl}` : q.quoteUrl;
    try {
      await navigator.clipboard.writeText(full);
      showNotice(`Customer link copied for ${q.quoteCode}`);
    } catch {
      showNotice(`Quote link: ${q.quoteUrl}`);
    }
  };

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return quotations;
    return quotations.filter(
      (q) =>
        q.quoteCode.toLowerCase().includes(s) ||
        q.customerName.toLowerCase().includes(s) ||
        q.customerPhone.includes(s) ||
        q.subject.toLowerCase().includes(s)
    );
  }, [quotations, search]);

  const canDelete = isAdminActor && portalMode === 'admin';

  return (
    <div className="space-y-4">
      {toast ? (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      ) : null}

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1A56DB] text-[11px] font-bold border border-blue-200">
              {portalMode === 'manager' ? 'MANAGER QUOTATIONS' : 'ADMIN QUOTATIONS'}
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Quotation &amp; Estimate Builder ({quotations.length})
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Parts, Laptop, Repair, Custom PC &amp; CCTV ka official printable quotation banayein — sabhi quotations Admin audit report me auto-log hote hain.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadQuotations()}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setFormOpen(true);
            }}
            className="h-9 px-3.5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Create Quotation
          </button>
        </div>
      </div>

      {/* Quotation Builder Form */}
      {formOpen ? (
        <form
          onSubmit={handleSave}
          className="bg-white border border-blue-200 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 text-xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="font-extrabold text-sm text-slate-900">
              {editingCode ? `Edit Quotation ${editingCode}` : 'New Official Quotation'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formErr ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {formErr}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="font-bold block mb-1">Customer Name *</label>
              <input
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                placeholder="Customer full name"
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Mobile Number (10 digits) *</label>
              <input
                required
                type="tel"
                value={form.customerPhone}
                onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                placeholder="10-digit mobile"
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Address</label>
              <input
                value={form.customerAddress}
                onChange={(e) => setForm({ ...form, customerAddress: e.target.value })}
                placeholder="Village / Area / City"
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Service Ticket ID (optional)</label>
              <input
                value={form.ticketCode}
                onChange={(e) => setForm({ ...form, ticketCode: e.target.value.toUpperCase() })}
                placeholder="BS-XXXXXX or HS-XXXXXX"
                className="w-full h-9 px-3 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold block mb-1">Quotation Subject / Device / Setup *</label>
              <input
                required
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g. HP Laptop Screen Replacement / Office Custom PC Build"
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Estimated Days (Kitna Din)</label>
              <input
                value={form.estimatedDays}
                onChange={(e) => setForm({ ...form, estimatedDays: e.target.value })}
                placeholder="e.g. Same Day / 2 Days"
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Valid For (Days)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={form.validityDays}
                onChange={(e) => setForm({ ...form, validityDays: e.target.value })}
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          {/* Quick Pick from Store Stock */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-700">Quick Add Product / Part from Catalog (with live stock):</span>
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search catalog product or SKU..."
                className="h-8 px-3 rounded-lg bg-white border border-slate-300 w-64"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {catalogMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAddCatalogProduct(p)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-blue-400 text-[11px] font-semibold text-slate-800 cursor-pointer"
                >
                  + {p.name.slice(0, 34)} ({fmtInr(p.price)} · Stock: {p.stockQuantity ?? 0})
                </button>
              ))}
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">Quotation Line Items *</span>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, { name: '', description: '', qty: 1, unitPrice: 0 }])
                }
                className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#1A56DB] font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Add Custom Row
              </button>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
                <input
                  required
                  placeholder="Part / Item Name *"
                  value={it.name}
                  onChange={(e) =>
                    setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))
                  }
                  className="sm:col-span-4 h-8 px-2.5 rounded-lg bg-white border border-slate-300"
                />
                <input
                  placeholder="Specs / Warranty note"
                  value={it.description}
                  onChange={(e) =>
                    setItems((prev) => prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)))
                  }
                  className="sm:col-span-4 h-8 px-2.5 rounded-lg bg-white border border-slate-300"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Qty"
                  value={it.qty}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, qty: Math.max(1, Number(e.target.value || 1)) } : r))
                    )
                  }
                  className="sm:col-span-1 h-8 px-2 rounded-lg bg-white border border-slate-300 text-center"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="Rate ₹"
                  value={it.unitPrice}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, unitPrice: Math.max(0, Number(e.target.value || 0)) } : r))
                    )
                  }
                  className="sm:col-span-2 h-8 px-2.5 rounded-lg bg-white border border-slate-300"
                />
                <div className="sm:col-span-1 flex items-center justify-between gap-1 font-bold text-slate-900">
                  <span>{fmtInr(it.qty * it.unitPrice)}</span>
                  {items.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-600 p-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="font-bold block mb-1">Service / Labor Charge (₹)</label>
              <input
                type="number"
                min={0}
                value={form.serviceCharge}
                onChange={(e) => setForm({ ...form, serviceCharge: e.target.value })}
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Discount (₹)</label>
              <input
                type="number"
                min={0}
                value={form.discount}
                onChange={(e) => setForm({ ...form, discount: e.target.value })}
                className="w-full h-9 px-3 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">GST % (Optional)</label>
              <select
                value={form.gstPercent}
                onChange={(e) => setForm({ ...form, gstPercent: e.target.value })}
                className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white"
              >
                <option value="0">No GST (0%)</option>
                <option value="5">5% GST</option>
                <option value="12">12% GST</option>
                <option value="18">18% GST</option>
                <option value="28">28% GST</option>
              </select>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 flex flex-col justify-center">
              <span className="text-[10px] font-bold uppercase text-blue-700">Estimated Grand Total</span>
              <strong className="text-base font-black text-slate-900">{fmtInr(liveTotals.total)}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold block mb-1">Customer Notes (optional)</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Warranty details, installation note, advance note..."
                className="w-full p-2.5 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="font-bold block mb-1">Terms &amp; Conditions</label>
              <textarea
                rows={2}
                value={form.terms}
                onChange={(e) => setForm({ ...form, terms: e.target.value })}
                className="w-full p-2.5 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold cursor-pointer"
            >
              {saving ? 'Saving...' : editingCode ? 'Update Quotation' : 'Save & Generate Quotation'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Saved Quotations List */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Quote ID, Customer Name, Mobile, Device..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-[#1A56DB]"
            />
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading quotations...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p>
              No quotations yet. Click <b>Create Quotation</b> to generate an itemized quote for a customer.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((q) => {
              const waPhone = q.customerPhone.replace(/\D/g, '');
              const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.lapiez.com';
              const waMsg = `Hello ${q.customerName}, here is your Lapiez Quotation ${q.quoteCode} for ${q.subject} (Total: ${fmtInr(q.totalAmount)}): ${origin}${q.quoteUrl}`;
              return (
                <div key={q.quoteCode} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs hover:bg-slate-50/60">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-sm text-[#1A56DB]">{q.quoteCode}</span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700">
                        {q.status}
                      </span>
                      <strong className="text-slate-900">{q.customerName}</strong>
                      <span className="text-slate-500">· {q.customerPhone}</span>
                    </div>
                    <div className="font-bold text-slate-800">{q.subject}</div>
                    <div className="text-slate-600">
                      Items: <b>{q.items.length}</b> · Subtotal: <b>{fmtInr(q.itemsSubtotal)}</b> · Total:{' '}
                      <b className="text-emerald-700">{fmtInr(q.totalAmount)}</b> · Est: <b>{q.estimatedDays}</b> · Valid till: {fmtDt(q.validUntil)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Prepared by <b>{q.createdByName}</b> ({q.createdByRole}) on {fmtDt(q.createdAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <select
                      value={q.status}
                      onChange={(e) =>
                        void handleStatusChange(q.quoteCode, e.target.value as QuotationRow['status'])
                      }
                      className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-bold cursor-pointer"
                    >
                      {(['Draft', 'Sent', 'Approved', 'Converted', 'Expired'] as const).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <Link
                      href={q.quoteUrl}
                      className="px-2.5 py-1.5 rounded-lg bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" /> Print / PDF
                    </Link>
                    <button
                      type="button"
                      onClick={() => void copyQuoteLink(q)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Link
                    </button>
                    {waPhone.length === 10 ? (
                      <a
                        href={`https://wa.me/91${waPhone}?text=${encodeURIComponent(waMsg)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" /> WhatsApp
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => openEdit(q)}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3 h-3" /> Edit
                    </button>
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => void handleDelete(q.quoteCode)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
