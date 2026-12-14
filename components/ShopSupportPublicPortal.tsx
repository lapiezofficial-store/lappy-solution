'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ChevronRight,
  Home,
  Lock,
  MessageSquare,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { opsFetch, removeAdminToken, removeOpsToken, setAdminToken, setOpsToken } from '@/lib/adminApi';
import { ShopSupportOpsPanel } from './ShopSupportOpsPanel';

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
    balance?: number;
    assignedToName?: string | null;
    expectedCompletion?: string | null;
    actualProblem?: string | null;
    partsUsed?: string | null;
    completedByName?: string | null;
    completedAt?: string | null;
    createdAt: string;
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

export function ShopSupportPublicPortal() {
  const [isOpsAuthed, setIsOpsAuthed] = useState(false);
  const [checkingOps, setCheckingOps] = useState(true);
  const [showOpsWorkspace, setShowOpsWorkspace] = useState(false);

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

  // Team Login Modal
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginId, setLoginId] = useState('');
  const [loginPw, setLoginPw] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const checkSession = useCallback(async () => {
    try {
      const res = await opsFetch('/api/ops/session', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.authenticated && json.role !== 'RIDER') {
        setIsOpsAuthed(true);
        setShowOpsWorkspace(true);
      } else {
        setIsOpsAuthed(false);
        setShowOpsWorkspace(false);
      }
    } catch {
      setIsOpsAuthed(false);
    } finally {
      setCheckingOps(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void checkSession();
    });
    return () => {
      active = false;
    };
  }, [checkSession]);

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
      setTrackResult(json as TrackResponse);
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
        `Request raised! Your Ticket ID is ${code}. ${
          serviceForm.serviceType === 'Home'
            ? 'Home Service requires ₹590 advance verification by our Manager.'
            : 'Our Showroom Manager will collect quote/advance and assign an Engineer.'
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

  const handleTeamLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginErr('');
    setLoggingIn(true);
    try {
      const res = await fetch('/api/ops/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        credentials: 'include',
        body: JSON.stringify({ identifier: loginId.trim(), password: loginPw }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginErr(json.error || 'Invalid credentials.');
        return;
      }
      if (json.token) {
        if (json.role === 'ADMIN') setAdminToken(json.token);
        else setOpsToken(json.token);
      }
      setLoginOpen(false);
      setLoginPw('');
      setIsOpsAuthed(true);
      setShowOpsWorkspace(true);
    } catch {
      setLoginErr('Login failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await opsFetch('/api/ops/session', { method: 'DELETE' }).catch(() => {});
    removeOpsToken();
    removeAdminToken();
    setIsOpsAuthed(false);
    setShowOpsWorkspace(false);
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
              Lapiez SUPPORT — Inquiry &amp; Service Workflow
            </h1>
            <p className="text-blue-100 text-xs sm:text-sm max-w-2xl">
              Shop ya product inquiry karein, Bench Service quote raise karein ya ₹590 advance ke sath Home Service book karein.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOpsAuthed ? (
              <button
                type="button"
                onClick={() => setShowOpsWorkspace((v) => !v)}
                className="px-4 py-2 rounded-xl bg-white text-[#1A56DB] font-bold text-xs shadow-xs cursor-pointer"
              >
                {showOpsWorkspace ? 'Switch to Customer Form' : 'Open Manager / Staff Desk'}
              </button>
            ) : !checkingOps ? (
              <button
                type="button"
                onClick={() => {
                  setLoginErr('');
                  setLoginOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Manager / Engineer / Admin Login
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-8 pt-6">
        {showOpsWorkspace && isOpsAuthed ? (
          <ShopSupportOpsPanel onSignedOut={handleSignOut} />
        ) : (
          <div className="space-y-6">
            {/* Customer 3 Tabs */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => {
                  setTab('service');
                  setErrorMsg('');
                }}
                className={`p-3 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  tab === 'service'
                    ? 'bg-white border-[#1A56DB] ring-2 ring-blue-100 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <Wrench className={`w-5 h-5 mb-1.5 ${tab === 'service' ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                <div className="font-extrabold text-xs sm:text-sm text-slate-900">Service Request</div>
                <div className="text-[11px] text-slate-500 hidden sm:block">Bench Quote ya Home Service (₹590)</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('inquiry');
                  setErrorMsg('');
                }}
                className={`p-3 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  tab === 'inquiry'
                    ? 'bg-white border-[#1A56DB] ring-2 ring-blue-100 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <MessageSquare className={`w-5 h-5 mb-1.5 ${tab === 'inquiry' ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                <div className="font-extrabold text-xs sm:text-sm text-slate-900">Shop / Item Inquiry</div>
                <div className="text-[11px] text-slate-500 hidden sm:block">Shop, Price, Stock ya Samaan puchhein</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('track');
                  setErrorMsg('');
                }}
                className={`p-3 sm:p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  tab === 'track'
                    ? 'bg-white border-[#1A56DB] ring-2 ring-blue-100 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <Search className={`w-5 h-5 mb-1.5 ${tab === 'track' ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                <div className="font-extrabold text-xs sm:text-sm text-slate-900">Track Status</div>
                <div className="text-[11px] text-slate-500 hidden sm:block">Kaam hua ya nahi, kb hoga check karein</div>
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
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setServiceForm({ ...serviceForm, serviceType: 'Bench' })}
                    className={`p-4 rounded-xl border text-left cursor-pointer transition-all ${
                      serviceForm.serviceType === 'Bench'
                        ? 'bg-blue-50/70 border-[#1A56DB]'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                        <Wrench className="w-4 h-4 text-[#1A56DB]" />
                        Bench Service (Showroom Counter)
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200">
                        Quote Raise
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Form fill karein → Manager paisa lekar Engineer ko assign karega → Real problem, parts aur completion update milega.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setServiceForm({ ...serviceForm, serviceType: 'Home' })}
                    className={`p-4 rounded-xl border text-left cursor-pointer transition-all ${
                      serviceForm.serviceType === 'Home'
                        ? 'bg-indigo-50/70 border-indigo-600'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                        <Home className="w-4 h-4 text-indigo-600" />
                        Home Service (Doorstep Visit)
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                        ₹590 Advance Mandatory
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Engineer visit se pehle ₹590 charge jama karna zaroori hai; Manager ₹590 verify karke Engineer bhejega.
                    </p>
                  </button>
                </div>

                <form onSubmit={handleServiceSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Your Name *</label>
                    <input
                      required
                      placeholder="Full Name"
                      value={serviceForm.customerName}
                      onChange={(e) => setServiceForm({ ...serviceForm, customerName: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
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
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Item Name *</label>
                    <input
                      required
                      placeholder="e.g. HP Pavilion 15 / Canon G2010"
                      value={serviceForm.itemName}
                      onChange={(e) => setServiceForm({ ...serviceForm, itemName: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Product Category *</label>
                    <select
                      value={serviceForm.product}
                      onChange={(e) => setServiceForm({ ...serviceForm, product: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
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
                    <label className="font-bold text-slate-700 block mb-1">Serial Number *</label>
                    <input
                      required
                      placeholder="Device Serial No."
                      value={serviceForm.serialNumber}
                      onChange={(e) => setServiceForm({ ...serviceForm, serialNumber: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Full Address *</label>
                    <input
                      required
                      placeholder="Village / Mohalla / Landmark"
                      value={serviceForm.customerAddress}
                      onChange={(e) => setServiceForm({ ...serviceForm, customerAddress: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Problem Details *</label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Kya dikkat aa rahi hai (e.g. No display, slow laptop, hinge broken, printer paper jam)..."
                      value={serviceForm.reportedProblem}
                      onChange={(e) => setServiceForm({ ...serviceForm, reportedProblem: e.target.value })}
                      className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-11 px-6 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                    >
                      {submitting
                        ? 'Submitting...'
                        : serviceForm.serviceType === 'Home'
                          ? 'Raise Home Service Request (₹590 Advance)'
                          : 'Raise Bench Quote & Service Form'}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}

            {/* INQUIRY FORM */}
            {tab === 'inquiry' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs">
                <h2 className="text-base font-extrabold text-slate-900 mb-4">
                  Ask About Shop or Any Product / Samaan
                </h2>
                <form onSubmit={handleInquirySubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Your Name *</label>
                    <input
                      required
                      value={inquiryForm.name}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, name: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Mobile Number (10 digits) *</label>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      placeholder="10-digit Mobile Number"
                      value={inquiryForm.phone}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, phone: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Inquiry Type</label>
                    <select
                      value={inquiryForm.inquiryType}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, inquiryType: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    >
                      <option value="Product">Product / Samaan Price &amp; Specs</option>
                      <option value="Shop">Shop Timing / Location / Counter</option>
                      <option value="Stock">Stock Availability</option>
                      <option value="Repair">Repair Estimate Inquiry</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Product / Item Name (Optional)</label>
                    <input
                      placeholder="e.g. Dell Latitude / 512GB SSD"
                      value={inquiryForm.itemName}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, itemName: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Your Question / Inquiry *</label>
                    <textarea
                      required
                      rows={3}
                      value={inquiryForm.question}
                      onChange={(e) => setInquiryForm({ ...inquiryForm, question: e.target.value })}
                      className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="h-11 px-6 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? 'Sending...' : 'Submit Inquiry'}
                    </button>
                  </div>
                </form>
              </div>
            ) : null}

            {/* TRACK STATUS */}
            {tab === 'track' ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleTrackLookup(trackCode, trackPhone);
                  }}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end"
                >
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Ticket / Inquiry ID *</label>
                    <input
                      required
                      placeholder="BS-XXXXXX / HS-XXXXXX / INQ-XXXXXX"
                      value={trackCode}
                      onChange={(e) => setTrackCode(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Registered Mobile *</label>
                    <input
                      required
                      type="tel"
                      placeholder="10-digit Mobile"
                      value={trackPhone}
                      onChange={(e) => setTrackPhone(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-10 px-5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs cursor-pointer"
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
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                        <div>
                          <span className="text-slate-400 block">Item &amp; Serial</span>
                          <b className="text-slate-900">
                            {trackResult.record.itemName} ({trackResult.record.product}) · {trackResult.record.serialNumber}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Assigned Engineer &amp; Expected (Kb Hoga)</span>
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
                          <span className="text-slate-400 block">Real Problem Found</span>
                          <b className="text-slate-900">{trackResult.record.actualProblem || 'Under diagnosis'}</b>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Parts Used (Kya Liya)</span>
                          <b className="text-slate-900">{trackResult.record.partsUsed || '—'}</b>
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
        )}
      </div>

      {/* LOGIN MODAL FOR MANAGER / ENGINEER / STAFF / ADMIN */}
      {loginOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-base text-slate-900">Team / Admin Login</h3>
              <button type="button" onClick={() => setLoginOpen(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {loginErr ? <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">{loginErr}</div> : null}
            <form onSubmit={handleTeamLogin} className="space-y-3 text-xs">
              <div>
                <label className="font-bold block mb-1">Staff/Manager ID, Phone or &quot;admin&quot; *</label>
                <input
                  required
                  placeholder="admin / LAP-STF-001 / phone"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200"
                />
              </div>
              <div>
                <label className="font-bold block mb-1">Password *</label>
                <input
                  required
                  type="password"
                  value={loginPw}
                  onChange={(e) => setLoginPw(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setLoginOpen(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={loggingIn} className="px-4 py-2 rounded-xl bg-[#1A56DB] text-white font-bold cursor-pointer">
                  {loggingIn ? 'Signing in...' : 'Sign In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
