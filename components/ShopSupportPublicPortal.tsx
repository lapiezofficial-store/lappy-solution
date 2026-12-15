'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ChevronRight,
  FileText,
  Home,
  MessageSquare,
  Search,
  Wrench,
} from 'lucide-react';
import { computeServiceDuration } from '@/lib/serviceDuration';

type PublicTab = 'service' | 'inquiry' | 'track';

interface TrackResponse {
  kind: 'SERVICE' | 'INQUIRY';
  record: {
    code: string;
    serviceType?: string;
    customerName?: string;
    name?: string;
    itemName?: string | null;
    product?: string;
    serialNumber?: string;
    reportedProblem?: string;
    inquiryType?: string;
    question?: string;
    response?: string;
    handledByName?: string | null;
    status: string;
    advanceRequired?: number;
    paidAmount?: number;
    quotedAmount?: number | null;
    finalAmount?: number | null;
    partsCost?: number;
    balance?: number;
    assignedToName?: string | null;
    expectedCompletion?: string | null;
    actualProblem?: string | null;
    partsUsed?: string | null;
    completedByName?: string | null;
    completedAt?: string | null;
    createdAt: string;
    billToken?: string;
    billUrl?: string;
  };
}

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

const FIELD_CLS =
  'w-full h-11 px-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-[#1A56DB] focus:ring-2 focus:ring-blue-100 focus:outline-none shadow-2xs transition-colors';

export function ShopSupportPublicPortal() {
  const [tab, setTab] = useState<PublicTab>('service');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Service Form
  const [serviceForm, setServiceForm] = useState({
    serviceType: 'Bench' as 'Bench' | 'Home',
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    serialNumber: '',
    itemName: '',
    product: 'Laptop',
    reportedProblem: '',
  });

  // Inquiry Form
  const [inquiryForm, setInquiryForm] = useState({
    name: '',
    phone: '',
    inquiryType: 'Product',
    itemName: '',
    question: '',
  });

  // Track Form
  const [trackCode, setTrackCode] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackResult, setTrackResult] = useState<TrackResponse | null>(null);

  const handleTrackLookup = async (codeVal: string, phoneVal: string) => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/shop-support/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ action: 'TRACK', code: codeVal, phone: phoneVal }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTrackResult(null);
        setErrorMsg(json.error || 'No matching record found.');
        return;
      }
      const typed = json as TrackResponse;
      setTrackResult(typed);
      if (typed.kind === 'SERVICE' && typed.record.billToken && typeof window !== 'undefined') {
        try {
          const saved = JSON.parse(localStorage.getItem('ls_service_tokens') || '{}') as Record<string, string>;
          saved[typed.record.code] = typed.record.billToken;
          localStorage.setItem('ls_service_tokens', JSON.stringify(saved));
        } catch {}
      }
    } catch {
      setErrorMsg('Network error while checking status.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleServiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const digits = serviceForm.customerPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setErrorMsg(`Please enter a valid 10-digit Mobile Number (currently ${digits.length} digits).`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/shop-support/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ action: 'CREATE_SERVICE', ...serviceForm }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to submit service request.');
        return;
      }
      const code = String(json.code || '');
      const phone = serviceForm.customerPhone;
      setSuccessMsg(
        `Request submitted! Your Ticket ID is ${code}. ${
          serviceForm.serviceType === 'Home'
            ? 'Home Service requires a ₹590 advance visit fee before technician dispatch.'
            : 'Please visit our showroom counter for diagnosis and service estimate.'
        }`
      );
      setServiceForm({
        serviceType: 'Bench',
        customerName: '',
        customerPhone: '',
        customerAddress: '',
        serialNumber: '',
        itemName: '',
        product: 'Laptop',
        reportedProblem: '',
      });
      setTrackCode(code);
      setTrackPhone(phone);
      setTab('track');
      await handleTrackLookup(code, phone);
    } catch {
      setErrorMsg('Network error submitting service request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const digits = inquiryForm.phone.replace(/\D/g, '');
    if (digits.length < 10) {
      setErrorMsg(`Please enter a valid 10-digit Mobile Number (currently ${digits.length} digits).`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/shop-support/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ action: 'CREATE_INQUIRY', ...inquiryForm }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Failed to submit inquiry.');
        return;
      }
      const code = String(json.code || '');
      const phone = inquiryForm.phone;
      setSuccessMsg(`Inquiry submitted! Your Inquiry ID is ${code}.`);
      setInquiryForm({ name: '', phone: '', inquiryType: 'Product', itemName: '', question: '' });
      setTrackCode(code);
      setTrackPhone(phone);
      setTab('track');
      await handleTrackLookup(code, phone);
    } catch {
      setErrorMsg('Network error submitting inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16">
      {/* Blue Hero Bar matching Lapiez Contact/Warranty pages */}
      <div className="bg-[#1A56DB] text-white py-8 sm:py-10 px-4 sm:px-8 border-b border-blue-700">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-blue-200">
              <Link href="/" className="hover:text-white transition-colors">
                Home
              </Link>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-white font-semibold">Support &amp; Service Desk</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Lapiez Support &amp; Service
            </h1>
            <p className="text-blue-100 text-xs sm:text-sm max-w-2xl">
              Submit product or shop inquiries, book showroom Bench Service, or request a Home Visit.
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-6">
          <div className="space-y-6">
            {/* Customer 3 Tabs */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
              <button
                type="button"
                onClick={() => {
                  setTab('service');
                  setErrorMsg('');
                }}
                className={`p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-all cursor-pointer shadow-2xs ${
                  tab === 'service'
                    ? 'bg-white border-[#1A56DB] ring-2 ring-blue-100 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <Wrench className={`w-5 h-5 mb-1.5 ${tab === 'service' ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                <div className="font-extrabold text-xs sm:text-sm text-slate-900">Service Request</div>
                <div className="text-[11px] text-slate-500 hidden sm:block">Bench Service or Home Visit</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('inquiry');
                  setErrorMsg('');
                }}
                className={`p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-all cursor-pointer shadow-2xs ${
                  tab === 'inquiry'
                    ? 'bg-white border-[#1A56DB] ring-2 ring-blue-100 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <MessageSquare className={`w-5 h-5 mb-1.5 ${tab === 'inquiry' ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                <div className="font-extrabold text-xs sm:text-sm text-slate-900">Shop / Item Inquiry</div>
                <div className="text-[11px] text-slate-500 hidden sm:block">Products, price, stock &amp; store info</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('track');
                  setErrorMsg('');
                }}
                className={`p-3.5 sm:p-4 rounded-2xl border-2 text-left transition-all cursor-pointer shadow-2xs ${
                  tab === 'track'
                    ? 'bg-white border-[#1A56DB] ring-2 ring-blue-100 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <Search className={`w-5 h-5 mb-1.5 ${tab === 'track' ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                <div className="font-extrabold text-xs sm:text-sm text-slate-900">Track Status</div>
                <div className="text-[11px] text-slate-500 hidden sm:block">Check repair or inquiry progress</div>
              </button>
            </div>

            {successMsg ? (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-semibold flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            ) : null}

            {errorMsg ? (
              <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold">
                {errorMsg}
              </div>
            ) : null}

            {/* SERVICE FORM */}
            {tab === 'service' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button
                    type="button"
                    onClick={() => setServiceForm({ ...serviceForm, serviceType: 'Bench' })}
                    className={`p-4 rounded-xl border-2 text-left cursor-pointer transition-all flex flex-col justify-between gap-1.5 ${
                      serviceForm.serviceType === 'Bench'
                        ? 'bg-blue-50/50 border-[#1A56DB] ring-2 ring-blue-100'
                        : 'bg-white border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                        <Wrench className="w-4 h-4 text-[#1A56DB]" />
                        Bench Service
                      </span>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-[#1A56DB]">
                        Showroom Counter
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Drop off your device at our showroom for diagnosis and repair.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setServiceForm({ ...serviceForm, serviceType: 'Home' })}
                    className={`p-4 rounded-xl border-2 text-left cursor-pointer transition-all flex flex-col justify-between gap-1.5 ${
                      serviceForm.serviceType === 'Home'
                        ? 'bg-indigo-50/50 border-indigo-600 ring-2 ring-indigo-100'
                        : 'bg-white border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                        <Home className="w-4 h-4 text-indigo-600" />
                        Home Service
                      </span>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        ₹590 Advance Visit Fee
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Doorstep technician visit at your location (₹590 visit fee applies).
                    </p>
                  </button>
                </div>

                <form onSubmit={handleServiceSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Your Name *</label>
                    <input
                      required
                      placeholder="Full Name"
                      value={serviceForm.customerName}
                      onChange={(e) => setServiceForm({ ...serviceForm, customerName: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">
                      Mobile Number (10 digits) *
                    </label>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      placeholder="10-digit Mobile Number"
                      value={serviceForm.customerPhone}
                      onChange={(e) => setServiceForm({ ...serviceForm, customerPhone: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Item Name *</label>
                    <input
                      required
                      placeholder="e.g. HP Pavilion 15 / Canon G2010"
                      value={serviceForm.itemName}
                      onChange={(e) => setServiceForm({ ...serviceForm, itemName: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Product Category *</label>
                    <select
                      value={serviceForm.product}
                      onChange={(e) => setServiceForm({ ...serviceForm, product: e.target.value })}
                      className={FIELD_CLS}
                    >
                      <option value="Laptop">Laptop</option>
                      <option value="Desktop">Desktop / CPU</option>
                      <option value="Printer">Printer</option>
                      <option value="Monitor">Monitor / Display</option>
                      <option value="CCTV">CCTV / DVR / Camera</option>
                      <option value="Other">Other IT Hardware</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Serial Number *</label>
                    <input
                      required
                      placeholder="Device Serial No."
                      value={serviceForm.serialNumber}
                      onChange={(e) => setServiceForm({ ...serviceForm, serialNumber: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Full Address *</label>
                    <input
                      required
                      placeholder="House / Area / City / Landmark"
                      value={serviceForm.customerAddress}
                      onChange={(e) => setServiceForm({ ...serviceForm, customerAddress: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Problem Details *</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Describe the issue (e.g. no display, slow performance, broken hinge, printer jam)..."
                      value={serviceForm.reportedProblem}
                      onChange={(e) => setServiceForm({ ...serviceForm, reportedProblem: e.target.value })}
                      className="w-full p-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-[#1A56DB] focus:ring-2 focus:ring-blue-100 focus:outline-none shadow-2xs transition-colors"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-11 px-6 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-sm shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {submitting
                        ? 'Submitting...'
                        : serviceForm.serviceType === 'Home'
                          ? 'Submit Home Service Request (₹590)'
                          : 'Submit Bench Service Request'}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}

            {/* INQUIRY FORM */}
            {tab === 'inquiry' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm">
                <h2 className="text-base font-extrabold text-slate-900 mb-4">
                  Product, Stock or Store Inquiry
                </h2>
                <form onSubmit={handleInquirySubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Your Name *</label>
                    <input
                      required
                      placeholder="Full Name"
                      value={inquiryForm.name}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Mobile Number (10 digits) *</label>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      placeholder="10-digit Mobile Number"
                      value={inquiryForm.phone}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Inquiry Type</label>
                    <select
                      value={inquiryForm.inquiryType}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, inquiryType: e.target.value })}
                      className={FIELD_CLS}
                    >
                      <option value="Product">Product Price &amp; Specifications</option>
                      <option value="Shop">Store Timing / Location / Counter</option>
                      <option value="Stock">Stock Availability</option>
                      <option value="Repair">Repair Estimate Inquiry</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Product / Item Name (Optional)</label>
                    <input
                      placeholder="e.g. Dell Latitude / 512GB SSD"
                      value={inquiryForm.itemName}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, itemName: e.target.value })}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1.5">Your Question / Inquiry *</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Write your question about any product, price, stock or repair..."
                      value={inquiryForm.question}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, question: e.target.value })}
                      className="w-full p-3.5 rounded-xl bg-white border border-slate-300 text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:border-[#1A56DB] focus:ring-2 focus:ring-blue-100 focus:outline-none shadow-2xs transition-colors"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-11 px-6 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-sm shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? 'Sending...' : 'Submit Inquiry'}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}

            {/* TRACK STATUS */}
            {tab === 'track' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleTrackLookup(trackCode, trackPhone);
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs items-end"
                >
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Ticket / Inquiry ID *</label>
                    <input
                      required
                      placeholder="BS-XXXXXX / HS-XXXXXX / INQ-XXXXXX"
                      value={trackCode}
                      onChange={(e) => setTrackCode(e.target.value)}
                      className={FIELD_CLS}
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">Registered Mobile *</label>
                    <input
                      required
                      type="tel"
                      placeholder="10-digit Mobile Number"
                      value={trackPhone}
                      onChange={(e) => setTrackPhone(e.target.value)}
                      className={FIELD_CLS}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-11 px-5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs shadow-xs cursor-pointer"
                  >
                    {submitting ? 'Searching...' : 'Check Live Status'}
                  </button>
                </form>

                {trackResult ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-sm text-slate-900">{trackResult.record.code}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[11px]">
                          {trackResult.record.status}
                        </span>
                      </div>
                      <span className="text-slate-500">Created: {fmtDt(trackResult.record.createdAt)}</span>
                    </div>

                    {trackResult.kind === 'SERVICE' ? (
                      <div className="space-y-3 pt-2 border-t border-slate-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div>
                          <span className="text-slate-400 block">Item &amp; Serial</span>
                          <b className="text-slate-900">
                            {trackResult.record.itemName} ({trackResult.record.product}) · {trackResult.record.serialNumber}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Assigned Engineer &amp; Estimated Time</span>
                          <b className="text-slate-900">
                            {trackResult.record.assignedToName || 'Pending assignment'} ·{' '}
                            {trackResult.record.expectedCompletion || 'TBD'}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Paid / Remaining Balance</span>
                          <b className="text-emerald-700">
                            {fmtInr(trackResult.record.paidAmount)} paid · Bal {fmtInr(trackResult.record.balance)}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Issue Diagnosed</span>
                          <b className="text-slate-900">{trackResult.record.actualProblem || 'Under diagnosis'}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Parts Replaced</span>
                          <b className="text-slate-900">
                            {trackResult.record.partsUsed || '—'}
                            {trackResult.record.partsCost ? ` (${fmtInr(trackResult.record.partsCost)})` : ''}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Final Amount &amp; Completed By</span>
                          <b className="text-slate-900">
                            {trackResult.record.finalAmount !== null && trackResult.record.finalAmount !== undefined
                              ? fmtInr(trackResult.record.finalAmount)
                              : trackResult.record.quotedAmount !== null && trackResult.record.quotedAmount !== undefined
                                ? `Est. ${fmtInr(trackResult.record.quotedAmount)}`
                                : 'Pending'}{' '}
                            {trackResult.record.completedByName ? `· ${trackResult.record.completedByName}` : ''}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Time Taken (Kitna Din Me Bna)</span>
                          <b className="text-[#1A56DB]">
                            {
                              computeServiceDuration(
                                trackResult.record.createdAt,
                                trackResult.record.completedAt,
                                null,
                                trackResult.record.status
                              ).label
                            }
                          </b>
                        </div>
                        </div>
                        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            Download or print itemized parts &amp; service bill for {trackResult.record.code}.
                          </span>
                          <Link
                            href={trackResult.record.billUrl || `/support/bill/${encodeURIComponent(trackResult.record.code)}`}
                            className="px-3.5 py-2 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-2xs"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            View / Print Service Bill
                          </Link>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-2 border-t border-slate-200">
                        <div>
                          <span className="text-slate-400 block">Question ({trackResult.record.inquiryType})</span>
                          <b className="text-slate-900">{trackResult.record.question}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Shop Response</span>
                          <b className="text-emerald-700">{trackResult.record.response || 'Awaiting response from showroom desk.'}</b>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
      </div>
    </div>
  );
}
