'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  FileText,
  Loader2,
  Lock,
  Printer,
  Share2,
} from 'lucide-react';
import { opsFetch } from '@/lib/adminApi';

interface QuotationViewResponse {
  success: boolean;
  viewerRole: string;
  quoteToken: string;
  quoteUrl: string;
  quote: {
    quoteCode: string;
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    subject: string;
    ticketCode: string | null;
    items: Array<{
      name: string;
      description: string;
      qty: number;
      unitPrice: number;
      lineTotal: number;
    }>;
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
    status: string;
    notes: string;
    terms: string;
    createdByRole: string;
    createdByName: string;
    createdAt: string;
    updatedAt: string;
  };
  store: {
    name: string;
    address: string;
    phone: string;
    email: string;
    gstNumber: string;
    logoUrl: string;
  };
}

function fmtInr(n: number | null | undefined): string {
  return '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDt(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium' });
  } catch {
    return iso;
  }
}

export default function QuotationPrintPage() {
  const params = useParams();
  const quoteCode = useMemo(() => decodeURIComponent(String(params?.code || '')).trim().toUpperCase(), [params?.code]);
  const printRef = useRef<HTMLDivElement>(null);

  const [data, setData] = useState<QuotationViewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsPhone, setNeedsPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [shareMsg, setShareMsg] = useState('');
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');

  const fetchQuote = useCallback(
    async (explicitPhone?: string) => {
      if (!quoteCode) return;
      setLoading(true);
      setErrorMsg('');
      try {
        let tokenFromUrl = '';
        if (typeof window !== 'undefined') {
          tokenFromUrl = new URLSearchParams(window.location.search).get('token') || '';
        }
        let savedToken = '';
        if (!tokenFromUrl && typeof window !== 'undefined') {
          try {
            const raw = localStorage.getItem('ls_quote_tokens');
            const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
            savedToken = parsed[quoteCode] || '';
          } catch {}
        }
        const effectiveToken = tokenFromUrl || savedToken;
        const headers: Record<string, string> = {};
        if (effectiveToken) headers['x-quote-token'] = effectiveToken;
        if (explicitPhone) headers['x-verify-phone'] = explicitPhone.replace(/\D/g, '').slice(-10);

        const res = await opsFetch(
          `/api/shop-quotations?code=${encodeURIComponent(quoteCode)}${effectiveToken ? `&token=${encodeURIComponent(effectiveToken)}` : ''}`,
          { cache: 'no-store', headers }
        );
        const json = await res.json().catch(() => ({}));
        if (res.status === 401) {
          setNeedsPhone(true);
          setData(null);
          if (explicitPhone) setErrorMsg(json.error || 'Mobile number did not match.');
          return;
        }
        if (!res.ok) {
          setNeedsPhone(false);
          setData(null);
          setErrorMsg(json.error || 'Quotation not found.');
          return;
        }
        const payload = json as QuotationViewResponse;
        setData(payload);
        setNeedsPhone(false);
        if (payload.quoteToken && typeof window !== 'undefined') {
          try {
            const raw = localStorage.getItem('ls_quote_tokens');
            const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
            parsed[quoteCode] = payload.quoteToken;
            localStorage.setItem('ls_quote_tokens', JSON.stringify(parsed));
          } catch {}
        }
      } catch {
        setErrorMsg('Network error loading quotation.');
      } finally {
        setLoading(false);
      }
    },
    [quoteCode]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchQuote();
    });
    return () => {
      active = false;
    };
  }, [fetchQuote]);

  const handlePrint = () => {
    window.print();
  };

  const handleShare = async () => {
    if (!data || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}${data.quoteUrl}`;
    const text = `${data.store.name} Quotation ${data.quote.quoteCode} for ${data.quote.subject} — Total ${fmtInr(data.quote.totalAmount)}: ${shareUrl}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Quotation ${data.quote.quoteCode}`, text, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setShareMsg('Quotation link copied!');
      setTimeout(() => setShareMsg(''), 2500);
    } catch {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setShareMsg('Quotation link copied!');
        setTimeout(() => setShareMsg(''), 2500);
      } catch {}
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 py-6 px-3 sm:px-6 print:bg-white print:p-0">
      <div className="max-w-4xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2">
          <Link
            href="/support?tab=track"
            className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Support Desk
          </Link>
          {data ? (
            <span className="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1A56DB] text-[11px] font-bold">
              View: {data.viewerRole}
            </span>
          ) : null}
        </div>

        {data ? (
          <div className="flex flex-wrap items-center gap-2">
            {shareMsg ? (
              <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                {shareMsg}
              </span>
            ) : null}
            <div className="inline-flex bg-white border border-slate-200 rounded-xl p-0.5 text-xs font-bold">
              {(['A4', 'A5'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                    paperSize === sz ? 'bg-[#1A56DB] text-white' : 'text-slate-600'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share / Copy Link
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-6 h-6 text-[#1A56DB] animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600">Loading Quotation {quoteCode}...</p>
        </div>
      ) : needsPhone ? (
        <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1A56DB] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-slate-900">Verify Mobile to View Quotation</h1>
              <p className="text-xs text-slate-500">Quotation: {quoteCode}</p>
            </div>
          </div>
          {errorMsg ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {errorMsg}
            </div>
          ) : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchQuote(phoneInput);
            }}
            className="space-y-3 text-xs"
          >
            <input
              required
              type="tel"
              inputMode="numeric"
              placeholder="Enter 10-digit Customer Mobile Number"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-[#1A56DB] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold cursor-pointer"
            >
              View Quotation
            </button>
          </form>
        </div>
      ) : errorMsg || !data ? (
        <div className="max-w-md mx-auto bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-rose-700">{errorMsg || 'Quotation not found.'}</p>
          <Link href="/support" className="inline-block px-4 py-2 rounded-xl bg-[#1A56DB] text-white text-xs font-bold">
            Go to Support Desk
          </Link>
        </div>
      ) : (
        <div
          ref={printRef}
          className={`mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden print:border-slate-300 print:shadow-none print:rounded-none ${
            paperSize === 'A5' ? 'max-w-xl' : 'max-w-4xl'
          }`}
        >
          {/* Store Header */}
          <div className="p-5 sm:p-7 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <img
                src={data.store.logoUrl}
                alt={data.store.name}
                className="w-12 h-12 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
              <div className="space-y-0.5 text-xs">
                <h1 className="text-lg font-black text-slate-900 tracking-tight uppercase">{data.store.name}</h1>
                <p className="text-slate-600 max-w-sm">{data.store.address}</p>
                <p className="text-slate-600">
                  Phone: <b>{data.store.phone}</b> · {data.store.email}
                </p>
                {data.store.gstNumber ? (
                  <p className="text-slate-700 font-semibold">GSTIN: {data.store.gstNumber}</p>
                ) : null}
              </div>
            </div>

            <div className="text-left sm:text-right space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1A56DB] text-white text-[11px] font-extrabold uppercase tracking-wider">
                <FileText className="w-3 h-3" />
                Official Quotation
              </div>
              <div className="font-mono font-black text-base text-slate-900">{data.quote.quoteCode}</div>
              <div className="text-xs text-slate-500">
                Date: <b className="text-slate-800">{fmtDt(data.quote.createdAt)}</b> · Valid Till:{' '}
                <b className="text-slate-800">{fmtDt(data.quote.validUntil)}</b>
              </div>
              <div className="text-[11px] text-slate-500">
                Status: <b className="text-[#1A56DB]">{data.quote.status}</b>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-7 space-y-5 text-xs">
            {/* Customer & Quotation Scope */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quotation For</div>
                <div className="text-sm font-extrabold text-slate-900">{data.quote.customerName}</div>
                <div className="text-slate-700">Mobile: <b>{data.quote.customerPhone}</b></div>
                <div className="text-slate-600">{data.quote.customerAddress}</div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Requirement &amp; Timeline</div>
                <div className="text-sm font-extrabold text-slate-900">{data.quote.subject}</div>
                <div className="text-slate-700">
                  Estimated Completion: <b className="text-[#1A56DB]">{data.quote.estimatedDays}</b>
                </div>
                <div className="text-slate-600">
                  Prepared By: <b>{data.quote.createdByName}</b> ({data.quote.createdByRole})
                  {data.quote.ticketCode ? ` · Ticket: ${data.quote.ticketCode}` : ''}
                </div>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3.5 w-10">#</th>
                    <th className="py-2.5 px-3.5">Item / Part / Specification</th>
                    <th className="py-2.5 px-3.5 text-center">Qty</th>
                    <th className="py-2.5 px-3.5 text-right">Rate</th>
                    <th className="py-2.5 px-3.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.quote.items.map((item, idx) => (
                    <tr key={`${item.name}-${idx}`}>
                      <td className="py-3 px-3.5 text-slate-500 font-semibold align-top">{idx + 1}</td>
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-slate-900">{item.name}</div>
                        {item.description ? <div className="text-slate-600 mt-0.5">{item.description}</div> : null}
                      </td>
                      <td className="py-3 px-3.5 text-center font-semibold text-slate-800">{item.qty}</td>
                      <td className="py-3 px-3.5 text-right text-slate-700">{fmtInr(item.unitPrice)}</td>
                      <td className="py-3 px-3.5 text-right font-bold text-slate-900">{fmtInr(item.lineTotal)}</td>
                    </tr>
                  ))}
                  {data.quote.serviceCharge > 0 ? (
                    <tr>
                      <td className="py-3 px-3.5 text-slate-500 font-semibold align-top">{data.quote.items.length + 1}</td>
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-slate-900">Service, Installation &amp; Labor Charge</div>
                      </td>
                      <td className="py-3 px-3.5 text-center font-semibold text-slate-800">1</td>
                      <td className="py-3 px-3.5 text-right text-slate-700">{fmtInr(data.quote.serviceCharge)}</td>
                      <td className="py-3 px-3.5 text-right font-bold text-slate-900">{fmtInr(data.quote.serviceCharge)}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            {/* Totals & Notes */}
            <div className="flex flex-col sm:flex-row justify-between gap-4 items-start sm:items-end">
              <div className="space-y-2 max-w-md">
                {data.quote.notes ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700">
                    <span className="text-[10px] font-bold uppercase text-slate-400 block mb-0.5">Remarks</span>
                    {data.quote.notes}
                  </div>
                ) : null}
                <div className="text-[11px] text-slate-500 whitespace-pre-line">
                  <b className="text-slate-700 block">Terms &amp; Validity ({data.quote.validityDays} Days):</b>
                  {data.quote.terms}
                </div>
              </div>

              <div className="w-full sm:w-72 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between text-slate-600">
                  <span>Items Subtotal</span>
                  <b className="text-slate-900">{fmtInr(data.quote.itemsSubtotal)}</b>
                </div>
                {data.quote.serviceCharge > 0 ? (
                  <div className="flex justify-between text-slate-600">
                    <span>Service / Installation</span>
                    <b className="text-slate-900">{fmtInr(data.quote.serviceCharge)}</b>
                  </div>
                ) : null}
                {data.quote.discount > 0 ? (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Discount</span>
                    <span>-{fmtInr(data.quote.discount)}</span>
                  </div>
                ) : null}
                {data.quote.gstPercent > 0 ? (
                  <div className="flex justify-between text-slate-600">
                    <span>GST ({data.quote.gstPercent}%)</span>
                    <b className="text-slate-900">{fmtInr(data.quote.gstAmount)}</b>
                  </div>
                ) : null}
                <div className="flex justify-between text-sm font-black text-slate-900 pt-2 border-t border-slate-200">
                  <span>Estimated Total</span>
                  <span className="text-[#1A56DB]">{fmtInr(data.quote.totalAmount)}</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-end justify-between gap-4 text-[11px] text-slate-500">
              <div>
                <p>This is an official quotation generated by {data.store.name} ({data.quote.quoteCode}).</p>
              </div>
              <div className="text-right">
                <div className="font-extrabold text-slate-900">{data.store.name}</div>
                <div>Authorized Signatory</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
