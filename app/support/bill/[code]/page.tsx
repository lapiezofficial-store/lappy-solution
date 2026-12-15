'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  Printer,
  Share2,
  Wrench,
} from 'lucide-react';
import { opsFetch } from '@/lib/adminApi';

interface ServiceBillResponse {
  success: boolean;
  viewerRole: string;
  billNumber: string;
  billToken: string;
  billUrl: string;
  ticket: {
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
    workSummary: string | null;
    quotedAmount: number | null;
    finalAmount: number | null;
    paidAmount: number;
    advanceRequired: number;
    status: string;
    assignedToName: string | null;
    expectedCompletion: string | null;
    completedByName: string | null;
    completedAt: string | null;
    deliveredAt: string | null;
    managerName: string | null;
    createdAt: string;
  };
  payments: Array<{
    id: string;
    receiptCode: string;
    amount: number;
    mode: string;
    utrRef: string | null;
    notes: string | null;
    collectedByName: string;
    collectedByRole: string;
    createdAt: string;
  }>;
  breakdown: {
    partsAmount: number;
    serviceCharge: number;
    discountAdjustment: number;
    totalBill: number;
    totalPaid: number;
    balanceDue: number;
    isQuotedOnly: boolean;
    isPaidInFull: boolean;
    turnaroundDays?: number;
    turnaroundHours?: number;
    turnaroundLabel?: string;
    turnaroundShortLabel?: string;
    turnaroundFinished?: boolean;
    lineItems: Array<{
      label: string;
      detail: string;
      amount: number;
      type: 'PART' | 'SERVICE' | 'ADJUSTMENT';
    }>;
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
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export default function ServiceBillPage() {
  const params = useParams();
  const rawCode = (params?.code as string) || '';
  const ticketCode = useMemo(() => {
    try {
      return decodeURIComponent(rawCode).trim().toUpperCase();
    } catch {
      return rawCode.trim().toUpperCase();
    }
  }, [rawCode]);

  const printRef = useRef<HTMLDivElement>(null);
  const [bill, setBill] = useState<ServiceBillResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsPhone, setNeedsPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [copiedNotice, setCopiedNotice] = useState('');

  const fetchBill = useCallback(
    async (verifyPhone?: string) => {
      if (!ticketCode) return;
      setLoading(true);
      setErrorMsg('');
      try {
        let token = '';
        if (typeof window !== 'undefined') {
          const sp = new URLSearchParams(window.location.search);
          token = sp.get('token') || '';
          if (!token) {
            try {
              const saved = JSON.parse(localStorage.getItem('ls_service_tokens') || '{}') as Record<string, string>;
              token = saved[ticketCode] || '';
            } catch {}
          }
        }
        const qs = new URLSearchParams({ code: ticketCode });
        if (token) qs.set('token', token);
        if (verifyPhone) qs.set('phone', verifyPhone);

        const res = await opsFetch(`/api/shop-support/bill?${qs.toString()}`, {
          cache: 'no-store',
        });
        const json = (await res.json().catch(() => ({}))) as Partial<ServiceBillResponse> & { error?: string };
        if (res.status === 401) {
          setNeedsPhone(true);
          if (verifyPhone) {
            setErrorMsg(json.error || 'Registered mobile number did not match.');
          }
          setBill(null);
          return;
        }
        if (!res.ok || !json.ticket) {
          setErrorMsg(json.error || 'Unable to load service bill.');
          setBill(null);
          return;
        }
        setNeedsPhone(false);
        setBill(json as ServiceBillResponse);
        if (json.billToken && typeof window !== 'undefined') {
          try {
            const saved = JSON.parse(localStorage.getItem('ls_service_tokens') || '{}') as Record<string, string>;
            saved[ticketCode] = json.billToken;
            localStorage.setItem('ls_service_tokens', JSON.stringify(saved));
          } catch {}
        }
      } catch {
        setErrorMsg('Network error loading service bill.');
      } finally {
        setLoading(false);
      }
    },
    [ticketCode]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchBill();
    });
    return () => {
      active = false;
    };
  }, [fetchBill]);

  const handlePrint = () => {
    if (typeof window === 'undefined') return;
    window.print();
  };

  const handleShare = async () => {
    if (typeof window === 'undefined' || !bill) return;
    const shareUrl = `${window.location.origin}${bill.billUrl}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Service Bill ${bill.billNumber} — ${bill.store.name}`,
          text: `Official Service & Repair Bill ${bill.billNumber} for ${bill.ticket.itemName} (Total: ${fmtInr(bill.breakdown.totalBill)})`,
          url: shareUrl,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedNotice('Customer bill link copied!');
      setTimeout(() => setCopiedNotice(''), 2500);
    } catch {}
  };

  const backHref =
    bill?.viewerRole === 'ADMIN'
      ? '/admin?tab=support'
      : bill?.viewerRole === 'MANAGER'
        ? '/manager'
        : '/support';

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-6 px-3 sm:px-6 print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: ${paperSize === 'A5' ? 'A5 portrait' : 'A4 portrait'};
            margin: 10mm;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* Top Toolbar (Hidden on Print) */}
      <div className="max-w-4xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={backHref}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>

        {bill ? (
          <div className="flex flex-wrap items-center gap-2">
            {copiedNotice ? (
              <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                {copiedNotice}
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
              Share / Copy Bill Link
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

      {/* Loading */}
      {loading ? (
        <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-6 h-6 text-[#1A56DB] animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600">Loading Service Bill {ticketCode}...</p>
        </div>
      ) : needsPhone ? (
        <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1A56DB] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-slate-900">Verify Mobile to View Service Bill</h1>
              <p className="text-xs text-slate-500">Ticket: {ticketCode}</p>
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
              void fetchBill(phoneInput);
            }}
            className="space-y-3 text-xs"
          >
            <input
              required
              type="tel"
              inputMode="numeric"
              placeholder="Enter 10-digit Registered Mobile Number"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 focus:border-[#1A56DB] focus:outline-none"
            />
            <button
              type="submit"
              className="w-full h-10 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold cursor-pointer"
            >
              View Service Bill
            </button>
          </form>
        </div>
      ) : errorMsg || !bill ? (
        <div className="max-w-md mx-auto bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-rose-700">{errorMsg || 'Service bill not found.'}</p>
          <Link href="/support" className="inline-block px-4 py-2 rounded-xl bg-[#1A56DB] text-white text-xs font-bold">
            Go to Support Desk
          </Link>
        </div>
      ) : (
        /* PRINTABLE BILL SHEET */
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
                src={bill.store.logoUrl}
                alt={bill.store.name}
                className="w-12 h-12 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
              <div className="space-y-0.5 text-xs">
                <h1 className="text-lg font-black text-slate-900 tracking-tight uppercase">{bill.store.name}</h1>
                <p className="text-slate-600 max-w-sm">{bill.store.address}</p>
                <p className="text-slate-600">
                  Phone: <b>{bill.store.phone}</b> · {bill.store.email}
                </p>
                {bill.store.gstNumber ? (
                  <p className="text-slate-700 font-semibold">GSTIN: {bill.store.gstNumber}</p>
                ) : null}
              </div>
            </div>

            <div className="text-left sm:text-right space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1A56DB] text-white text-[11px] font-extrabold uppercase tracking-wider">
                <Wrench className="w-3 h-3" />
                Service &amp; Parts Bill
              </div>
              <div className="font-mono font-black text-base text-slate-900">{bill.billNumber}</div>
              <div className="text-xs text-slate-500">
                Ticket: <b className="text-slate-800">{bill.ticket.ticketCode}</b> · {bill.ticket.serviceType} Service
              </div>
              <div className="text-[11px] text-slate-500">Date: {fmtDt(bill.ticket.createdAt)}</div>
            </div>
          </div>

          <div className="p-5 sm:p-7 space-y-5 text-xs">
            {/* Customer & Device Information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Billed To (Customer)</div>
                <div className="text-sm font-extrabold text-slate-900">{bill.ticket.customerName}</div>
                <div className="text-slate-700">Mobile: <b>{bill.ticket.customerPhone}</b></div>
                <div className="text-slate-600">{bill.ticket.customerAddress}</div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Device &amp; Service Record</div>
                <div className="text-sm font-extrabold text-slate-900">
                  {bill.ticket.itemName} ({bill.ticket.product})
                </div>
                <div className="text-slate-700">
                  Serial No: <b className="font-mono">{bill.ticket.serialNumber}</b> · Status:{' '}
                  <b className="text-[#1A56DB]">{bill.ticket.status}</b>
                </div>
                <div className="text-slate-600">
                  Engineer Attended: <b>{bill.ticket.assignedToName || bill.ticket.completedByName || 'Showroom Desk'}</b>
                  {bill.ticket.completedByName && bill.ticket.completedByName !== bill.ticket.assignedToName
                    ? ` · Completed by: ${bill.ticket.completedByName}`
                    : ''}
                  {bill.ticket.managerName ? ` · Handled by: ${bill.ticket.managerName}` : ''}
                </div>
                <div className="text-slate-600">
                  Time Taken (Kitna Din Me Bna):{' '}
                  <b className="text-[#1A56DB]">{bill.breakdown.turnaroundLabel || '—'}</b>
                </div>
                {bill.ticket.completedAt ? (
                  <div className="text-slate-500">
                    Started: {fmtDt(bill.ticket.createdAt)} · Completed: {fmtDt(bill.ticket.completedAt)}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Diagnosis & Work Summary */}
            <div className="p-4 rounded-xl border border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Reported Issue
                </span>
                <p className="font-semibold text-slate-800 mt-0.5">{bill.ticket.reportedProblem}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Diagnosed Fault &amp; Work Done
                </span>
                <p className="font-semibold text-slate-800 mt-0.5">
                  {bill.ticket.actualProblem || 'Inspection / Service in progress'}
                  {bill.ticket.workSummary ? ` — ${bill.ticket.workSummary}` : ''}
                </p>
              </div>
            </div>

            {/* Itemized Parts & Service Cost Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3.5 w-10">#</th>
                    <th className="py-2.5 px-3.5">Parts &amp; Service Description</th>
                    <th className="py-2.5 px-3.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bill.breakdown.lineItems.map((line, idx) => (
                    <tr key={`${line.type}-${idx}`}>
                      <td className="py-3 px-3.5 text-slate-500 font-semibold align-top">{idx + 1}</td>
                      <td className="py-3 px-3.5">
                        <div className="font-bold text-slate-900">{line.label}</div>
                        <div className="text-slate-600 mt-0.5">{line.detail}</div>
                      </td>
                      <td className="py-3 px-3.5 text-right font-bold text-slate-900 whitespace-nowrap align-top">
                        {line.amount < 0 ? `-${fmtInr(Math.abs(line.amount))}` : fmtInr(line.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Payment Summary */}
            <div className="flex flex-col sm:flex-row justify-between gap-4 items-start sm:items-end">
              <div className="space-y-1.5">
                {bill.breakdown.isPaidInFull ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    PAID IN FULL
                  </div>
                ) : bill.breakdown.isQuotedOnly ? (
                  <div className="inline-flex items-center px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                    ESTIMATE / PROFORMA SERVICE BILL
                  </div>
                ) : null}
                <p className="text-[11px] text-slate-500 max-w-sm">
                  Includes parts replaced &amp; service charges recorded on Ticket {bill.ticket.ticketCode}.
                </p>
              </div>

              <div className="w-full sm:w-72 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex justify-between text-slate-600">
                  <span>Parts Cost</span>
                  <b className="text-slate-900">{fmtInr(bill.breakdown.partsAmount)}</b>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Service &amp; Labor</span>
                  <b className="text-slate-900">{fmtInr(bill.breakdown.serviceCharge)}</b>
                </div>
                <div className="flex justify-between text-sm font-black text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Service Bill</span>
                  <span>{fmtInr(bill.breakdown.totalBill)}</span>
                </div>
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Amount Paid</span>
                  <span>{fmtInr(bill.breakdown.totalPaid)}</span>
                </div>
                <div className="flex justify-between text-sm font-black pt-1 border-t border-slate-200">
                  <span className={bill.breakdown.balanceDue > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    Balance Due
                  </span>
                  <span className={bill.breakdown.balanceDue > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                    {fmtInr(bill.breakdown.balanceDue)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Receipts Breakdown */}
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Payment Receipts ({bill.payments.length})
              </div>
              {bill.payments.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-500">
                  No payment collected yet.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                      <tr>
                        <th className="py-2 px-3">Receipt</th>
                        <th className="py-2 px-3">Mode</th>
                        <th className="py-2 px-3">UTR / Ref</th>
                        <th className="py-2 px-3">Collected By</th>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3 text-right">Paid</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bill.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-mono font-bold text-slate-900">{p.receiptCode}</td>
                          <td className="py-2 px-3">{p.mode}</td>
                          <td className="py-2 px-3 font-mono">{p.utrRef || '—'}</td>
                          <td className="py-2 px-3">
                            {p.collectedByName} ({p.collectedByRole})
                          </td>
                          <td className="py-2 px-3 text-slate-500">{fmtDt(p.createdAt)}</td>
                          <td className="py-2 px-3 text-right font-bold text-emerald-700">{fmtInr(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Official Footer */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-end justify-between gap-4 text-[11px] text-slate-500">
              <div>
                <p className="font-bold text-slate-700">Terms &amp; Service Warranty Note</p>
                <p>Keep this bill number ({bill.billNumber}) for future support, parts verification, or balance settlement.</p>
              </div>
              <div className="text-right">
                <div className="font-extrabold text-slate-900">{bill.store.name}</div>
                <div>Authorized Service Center Signatory</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
