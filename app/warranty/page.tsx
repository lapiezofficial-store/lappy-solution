'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ShieldCheck, Wrench, Search, Phone, CheckCircle2, Clock,
  Laptop, AlertCircle, ArrowRight, Store, Calendar, HelpCircle,
  FileText, ChevronRight, RefreshCw, Send, Check,
  Upload, Camera, Globe, History, FileCheck, Eye, Sparkles, User
} from 'lucide-react';
import { WhatsAppIcon } from '../../components/WhatsAppIcon';
import { useStore } from '../../context/StoreContext';
import { PortalSidebarShell } from '../../components/PortalSidebarShell';
import { prepareWarrantyFileForUpload, openDocumentInNewTab } from '../../lib/documentPreview';

interface ClaimResult {
  id: string;
  claimId: string;
  customerName: string;
  customerPhone: string;
  productName: string;
  brand?: string;
  serialNumber?: string;
  invoiceNumber?: string;
  orderId?: string;
  purchaseChannel?: string;
  status: string;
  verificationStatus?: string;
  issueDescription: string;
  faultCategory?: string;
  estimatedReadyDate?: string;
  technicianNotes?: string;
  brandRmaNumber?: string;
  billDocumentUrl?: string;
  createdAt: string;
}

const STATUS_STEPS = [
  { key: 'RECEIVED', label: '1. Received at Desk' },
  { key: 'UNDER_INSPECTION', label: '2. Under Diagnosis' },
  { key: 'SENT_TO_BRAND', label: '3. Brand Service Center' },
  { key: 'REPAIRED_READY', label: '4. Repaired & Ready' },
  { key: 'DELIVERED_CLOSED', label: '5. Delivered' },
];

export default function WarrantyPage() {
  const { siteSettings, showToast } = useStore();

  // Active Main Tab: 'claim' (Naya Claim Darj Karein) | 'track' (Status Check Karein)
  const [activeMainTab, setActiveMainTab] = useState<'claim' | 'track'>('claim');

  // Tracking State
  const [trackQuery, setTrackQuery] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [needsTrackPhone, setNeedsTrackPhone] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [searchResults, setSearchResults] = useState<ClaimResult[]>([]);
  const [trackError, setTrackError] = useState('');

  // Claim Form State (3 Channels)
  const [purchaseChannel, setPurchaseChannel] = useState<'OFFLINE_STORE' | 'ONLINE_WEBSITE' | 'PAST_LEGACY'>('OFFLINE_STORE');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [orderId, setOrderId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('HP');
  const [category, setCategory] = useState('Laptop');
  const [serialNumber, setSerialNumber] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [accessoriesReceived, setAccessoriesReceived] = useState('Device + Original Charger');
  
  // File upload state
  const [billFileBase64, setBillFileBase64] = useState<string | null>(null);
  const [billFileName, setBillFileName] = useState('');
  const [deviceFileBase64, setDeviceFileBase64] = useState<string | null>(null);
  const [deviceFileName, setDeviceFileName] = useState('');
  
  const [isSubmittingClaim, setIsSubmittingClaim] = useState(false);
  const [createdClaim, setCreatedClaim] = useState<ClaimResult | null>(null);

  // File to Base64 Handler
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, type: 'bill' | 'device') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const prepared = await prepareWarrantyFileForUpload(file);
    if ('error' in prepared) {
      showToast(prepared.error);
      e.target.value = '';
      return;
    }

    if (type === 'bill') {
      setBillFileBase64(prepared.dataUrl);
      setBillFileName(prepared.fileName);
    } else {
      setDeviceFileBase64(prepared.dataUrl);
      setDeviceFileName(prepared.fileName);
    }
  };

  // Submit Claim
  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim() || !productName.trim() || !issueDescription.trim()) {
      showToast('Please fill all required fields (Name, Phone, Product Name, Problem)');
      return;
    }

    if (purchaseChannel === 'OFFLINE_STORE' && !invoiceNumber.trim() && !billFileBase64) {
      showToast('Showroom purchase requires Bill Number or Bill Photo upload.');
      return;
    }

    if (purchaseChannel === 'PAST_LEGACY' && !billFileBase64 && !serialNumber.trim()) {
      showToast('Past customer claim requires Old Bill Photo or Device Serial Number.');
      return;
    }

    setIsSubmittingClaim(true);
    try {
      const res = await fetch('/api/warranty', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purchaseChannel,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerAddress: customerAddress.trim() || undefined,
          orderId: orderId.trim() || undefined,
          invoiceNumber: invoiceNumber.trim() || undefined,
          purchaseDate: purchaseDate.trim() || undefined,
          productName: productName.trim(),
          productCategory: category,
          brand,
          serialNumber: serialNumber.trim().toUpperCase() || undefined,
          issueDescription: issueDescription.trim(),
          accessoriesReceived: accessoriesReceived.trim() || undefined,
          billDocumentUrl: billFileBase64 || undefined,
          devicePhotoUrl: deviceFileBase64 || undefined,
          warrantyType: purchaseChannel === 'ONLINE_WEBSITE' ? 'Online Website Order Warranty' : (purchaseChannel === 'PAST_LEGACY' ? 'Past Purchase Claim' : 'Showroom Counter Warranty'),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        if (data.claimAccessToken && data.claim?.claimId) {
          try {
            const tokMap = JSON.parse(localStorage.getItem('ls_claim_tokens') || '{}');
            tokMap[data.claim.claimId] = data.claimAccessToken;
            localStorage.setItem('ls_claim_tokens', JSON.stringify(tokMap));
          } catch {}
        }
        setCreatedClaim(data.claim);
        showToast(`Warranty Claim #${data.claim.claimId} submitted successfully!`);
      } else {
        showToast(data.error || 'Failed to submit warranty claim');
      }
    } catch {
      showToast('Connection error. Please try again.');
    } finally {
      setIsSubmittingClaim(false);
    }
  };

  // Track Status
  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = trackQuery.trim();
    if (!clean) {
      setTrackError('Please enter Job Sheet No, Mobile Number, or Serial Number.');
      return;
    }
    if (needsTrackPhone && /^\d{10}$/.test(clean.replace(/\D/g, ''))) {
      setTrackError('Enter your Job Sheet No or serial number in the first field.');
      return;
    }

    setIsSearching(true);
    setTrackError('');
    setSearched(true);

    try {
      let claimToken = '';
      if (typeof window !== 'undefined') {
        try {
          const tokMap = JSON.parse(localStorage.getItem('ls_claim_tokens') || '{}');
          claimToken = tokMap?.[clean] || '';
        } catch {}
      }
      const headers: Record<string, string> = {};
      if (claimToken) headers['x-claim-token'] = claimToken;
      if (needsTrackPhone) headers['x-verify-phone'] = trackPhone;

      const res = await fetch(`/api/warranty?publicLookup=true&q=${encodeURIComponent(clean)}`, {
        credentials: 'include',
        headers,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const claims = data.claims || [];
        setSearchResults(claims);
        if (claims.length === 0) setTrackError('No matching warranty records found.');
      } else {
        setSearchResults([]);
        if (res.status === 401) {
          setNeedsTrackPhone(true);
          setTrackError('Enter your Job Sheet No or serial number and the mobile number registered on the claim.');
        } else {
          setTrackError(data.error || 'No matching warranty records found.');
        }
      }
    } catch {
      setTrackError('Network error. Please try again.');
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const getStepIndex = (status: string) => {
    switch (status) {
      case 'RECEIVED': return 0;
      case 'UNDER_INSPECTION': return 1;
      case 'SENT_TO_BRAND': return 2;
      case 'REPAIRED_READY': return 3;
      case 'DELIVERED_CLOSED': return 4;
      default: return 0;
    }
  };

  return (
    <PortalSidebarShell
      brandTitle="Warranty & Service Desk"
      brandSubtitle="Register claims, track job sheets & upload invoices"
      badgeText="SERVICE CENTER"
      activeNavId={activeMainTab}
      onSelectNav={(id) => {
        if (id === 'claim' || id === 'track') setActiveMainTab(id);
      }}
      navItems={[
        { id: 'claim', label: '+ Register Claim', subtitle: 'New repair or warranty request', icon: ShieldCheck },
        { id: 'track', label: 'Track Job Status', subtitle: 'Real-time service progress', icon: Search },
      ]}
      headerActions={
        <Link
          href="/"
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold"
        >
          ← Back to Store
        </Link>
      }
      sidebarFooter={
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
          <div className="font-bold text-slate-900">Garhwa Service Desk</div>
          <p className="text-[11px] text-slate-500">Chiniya Road, Garhwa, Jharkhand</p>
          <a
            href="https://wa.me/919608828288"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold flex items-center justify-center gap-1.5"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-600" />
            <span>WhatsApp Desk</span>
          </a>
        </div>
      }
    >
      {/* Crisp White Service Center Intro Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-2xs space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[#1A56DB] text-[11px] font-bold uppercase tracking-wider">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Lapiez Garhwa Service Desk</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900">
          Warranty Claim &amp; Service Center
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
          Whether purchased at our Garhwa Showroom, ordered online on Lapiez.com, or an existing device — enter your invoice or serial number to register and track warranty claims.
        </p>
      </div>

      <div className="space-y-6">

        {/* VIEW 1: REGISTER WARRANTY CLAIM */}
        {activeMainTab === 'claim' && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-200 space-y-6">
            
            {createdClaim ? (
              <div className="p-8 bg-emerald-50 border border-emerald-200 rounded-3xl text-center space-y-4">
                <CheckCircle2 className="w-16 h-16 text-emerald-600 mx-auto" />
                <h2 className="text-2xl font-black text-emerald-950">
                  Warranty Claim Registered Successfully!
                </h2>
                <div className="inline-block px-4 py-2 bg-white rounded-2xl border border-emerald-300 font-mono text-lg font-black text-emerald-700">
                  Job Sheet No: #{createdClaim.claimId}
                </div>
                <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
                  Your warranty claim has been received by our service team. Please drop off your device and original charger at the showroom desk or call our helpline.
                </p>
                <div className="text-xs font-mono font-semibold text-slate-700 space-y-1">
                  <div>Device: <strong>{createdClaim.productName}</strong></div>
                  <div>Customer: <strong>{createdClaim.customerName}</strong> ({createdClaim.customerPhone})</div>
                </div>
                <div className="pt-2 flex items-center justify-center gap-3">
                  <button
                    onClick={() => {
                      setCreatedClaim(null);
                      setCustomerName('');
                      setCustomerPhone('');
                      setInvoiceNumber('');
                      setSerialNumber('');
                      setIssueDescription('');
                      setBillFileBase64(null);
                    }}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer shadow-md"
                  >
                    Submit Another Claim
                  </button>
                  <button
                    onClick={() => {
                      setTrackQuery(createdClaim.claimId);
                      setActiveMainTab('track');
                    }}
                    className="px-6 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-extrabold text-xs cursor-pointer"
                  >
                    Track This Job Status
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleClaimSubmit} className="space-y-6">

                {/* 3 Purchase Channels Selector */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                    Step 1: Choose Purchase Channel
                  </label>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {/* Option 1: Showroom Offline Purchase */}
                    <button
                      type="button"
                      onClick={() => setPurchaseChannel('OFFLINE_STORE')}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        purchaseChannel === 'OFFLINE_STORE'
                          ? 'bg-purple-50/80 border-purple-500 ring-2 ring-purple-400/30'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Store className="w-5 h-5 text-purple-600" />
                        <span className="font-extrabold text-xs text-purple-950">Showroom Purchase</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        Purchased in-person at Garhwa showroom
                      </p>
                    </button>

                    {/* Option 2: Online Website Order */}
                    <button
                      type="button"
                      onClick={() => setPurchaseChannel('ONLINE_WEBSITE')}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        purchaseChannel === 'ONLINE_WEBSITE'
                          ? 'bg-blue-50/80 border-blue-500 ring-2 ring-blue-400/30'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Globe className="w-5 h-5 text-blue-600" />
                        <span className="font-extrabold text-xs text-blue-950">Online Website Order</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        Purchased online on Lapiez.com storefront
                      </p>
                    </button>

                    {/* Option 3: Past / Legacy Customer */}
                    <button
                      type="button"
                      onClick={() => setPurchaseChannel('PAST_LEGACY')}
                      className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                        purchaseChannel === 'PAST_LEGACY'
                          ? 'bg-amber-50/80 border-amber-500 ring-2 ring-amber-400/30'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <History className="w-5 h-5 text-amber-600" />
                        <span className="font-extrabold text-xs text-amber-950">Past / Old Customer</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                        Prior offline purchase, legacy bill, or receipt
                      </p>
                    </button>
                  </div>
                </div>

                {/* Step 2: Contact Details */}
                <div className="space-y-3 pt-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-blue-600" />
                    <span>Step 2: Customer Contact Information</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Your Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Ramesh Kumar"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        10-Digit Mobile Number *
                      </label>
                      <input
                        type="tel"
                        required
                        maxLength={10}
                        placeholder="e.g. 9608828288"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      City / Area Address
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Ranka More, Garhwa"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                {/* Step 3: Purchase Bill & Invoice Proof */}
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-purple-600" />
                    <span>
                      Step 3: {purchaseChannel === 'ONLINE_WEBSITE' ? 'Online Order Details' : 'Showroom Bill & Purchase Proof'}
                    </span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {purchaseChannel === 'ONLINE_WEBSITE' ? 'Website Order ID (e.g. LPZ-2601-921)' : 'Bill / Invoice Number'} *
                      </label>
                      <input
                        type="text"
                        placeholder={purchaseChannel === 'ONLINE_WEBSITE' ? 'e.g. LPZ-2601-921' : 'e.g. INV-2026-081 or Receipt No'}
                        value={purchaseChannel === 'ONLINE_WEBSITE' ? orderId : invoiceNumber}
                        onChange={(e) => {
                          if (purchaseChannel === 'ONLINE_WEBSITE') setOrderId(e.target.value);
                          else setInvoiceNumber(e.target.value);
                        }}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600 font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Purchase Date
                      </label>
                      <input
                        type="date"
                        value={purchaseDate}
                        onChange={(e) => setPurchaseDate(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Upload Bill Copy (Mandatory for Offline / Past) */}
                  <div className="p-4 bg-purple-50/60 border border-purple-200 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-purple-900 flex items-center gap-2">
                        <Upload className="w-4 h-4 text-purple-700" />
                        <span>Upload Showroom Bill Photo / PDF</span>
                      </label>
                      {billFileName && (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-emerald-700 font-bold truncate max-w-[140px]">
                            ✓ {billFileName}
                          </span>
                          {billFileBase64 && (
                            <button
                              type="button"
                              onClick={() => openDocumentInNewTab(billFileBase64)}
                              className="px-2 py-0.5 rounded-lg bg-purple-100 hover:bg-purple-200 text-purple-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Preview</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => handleFileChange(e, 'bill')}
                      className="w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-purple-600 file:text-white hover:file:bg-purple-700 cursor-pointer"
                    />
                    <p className="text-[11px] text-purple-800/80">
                      Upload a clear photo or PDF (under 3MB) of your physical bill, tax invoice, or cash memo.
                    </p>
                  </div>
                </div>

                {/* Step 4: Device & Hardware Details */}
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Laptop className="w-4 h-4 text-blue-600" />
                    <span>Step 4: Device Identification</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Device Category</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none"
                      >
                        <option value="Laptop">Laptop</option>
                        <option value="Desktop">Desktop / All-in-One PC</option>
                        <option value="CCTV">CCTV Camera / DVR</option>
                        <option value="Printer">Printer / Scanner</option>
                        <option value="Component">Motherboard / RAM / SSD</option>
                        <option value="Other">Other Hardware</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Brand</label>
                      <select
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-800 focus:outline-none"
                      >
                        <option value="HP">HP</option>
                        <option value="Dell">Dell</option>
                        <option value="Lenovo">Lenovo</option>
                        <option value="Hikvision">Hikvision</option>
                        <option value="CP Plus">CP Plus</option>
                        <option value="Acer">Acer</option>
                        <option value="Asus">Asus</option>
                        <option value="Canon">Canon</option>
                        <option value="Epson">Epson</option>
                        <option value="Other">Other Brand</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Device Serial No / IMEI *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. 5CD1234XYZ"
                        value={serialNumber}
                        onChange={(e) => setSerialNumber(e.target.value.toUpperCase())}
                        className="w-full bg-purple-50/50 border border-purple-300 rounded-xl px-3.5 py-2.5 text-xs text-purple-950 focus:outline-none focus:border-purple-600 font-mono font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Product Name & Model *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. HP 15s Core i5 12th Gen Laptop"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  {/* Device Photo */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-blue-600" />
                        <span>Upload Device / Serial Sticker Photo</span>
                      </label>
                      {deviceFileName && (
                        <span className="text-[11px] text-emerald-700 font-bold">
                          ✓ {deviceFileName}
                        </span>
                      )}
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleFileChange(e, 'device')}
                      className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-slate-700 file:text-white hover:file:bg-slate-800 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Step 5: Problem Complaint */}
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Wrench className="w-4 h-4 text-blue-600" />
                    <span>Step 5: Problem Description</span>
                  </h3>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Describe the exact defect / problem *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="e.g. Display screen flickering, battery charging stop, power dead, CCTV recording black screen."
                      value={issueDescription}
                      onChange={(e) => setIssueDescription(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:border-blue-600 leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Accessories provided with device
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Laptop + Original 65W Charger + Power Cord"
                      value={accessoriesReceived}
                      onChange={(e) => setAccessoriesReceived(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                {/* Submit Action */}
                <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
                  <button
                    type="submit"
                    disabled={isSubmittingClaim}
                    className="w-full sm:w-auto px-8 py-3 rounded-2xl bg-gradient-to-r from-emerald-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-all active:scale-95 disabled:opacity-50"
                  >
                    {isSubmittingClaim ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Uploading Bill & Registering Claim...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>Submit Warranty Claim</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>

              </form>
            )}

          </div>
        )}

        {/* VIEW 2: TRACK WARRANTY STATUS */}
        {activeMainTab === 'track' && (
          <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-200 space-y-6">
            
            <div className="text-center space-y-1">
              <h2 className="text-xl font-black text-slate-900">
                Track Warranty Repair & Job Sheet
              </h2>
              <p className="text-xs text-slate-500">
                Enter your Job Sheet No, Mobile Number, or Serial Number to view real-time repair progress
              </p>
            </div>

            <form onSubmit={handleTrackSubmit} className="max-w-xl mx-auto flex flex-wrap items-center gap-2">
              <div className={`relative ${needsTrackPhone ? 'w-full sm:w-auto sm:flex-1' : 'min-w-0 flex-1'}`}>
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  aria-label="Warranty lookup"
                  placeholder={needsTrackPhone ? 'Job Sheet No / Serial' : 'Job Sheet No (e.g. WAR-26-1001) / Mobile / Serial'}
                  value={trackQuery}
                  onChange={(e) => setTrackQuery(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-3 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                />
              </div>

              {needsTrackPhone && (
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  aria-label="Registered mobile number"
                  placeholder="Registered mobile number"
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  pattern="[0-9]{10}"
                  required
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              )}

              <button
                type="submit"
                disabled={isSearching}
                className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <span>Track</span>}
              </button>
            </form>

            {trackError && (
              <p className="text-xs text-rose-600 font-semibold text-center flex items-center justify-center gap-1">
                <AlertCircle className="w-4 h-4" />
                <span>{trackError}</span>
              </p>
            )}

            {/* Results Display */}
            {searched && searchResults.length > 0 && (
              <div className="space-y-4 pt-4 border-t">
                {searchResults.map((c) => {
                  const currentStep = getStepIndex(c.status);

                  return (
                    <div key={c.id} className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                      
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                        <div>
                          <div className="text-xs font-bold text-blue-600 font-mono">
                            JOB SHEET #{c.claimId}
                          </div>
                          <h3 className="text-base font-black text-slate-900">{c.productName}</h3>
                          <p className="text-xs text-slate-500">
                            Customer: {c.customerName} • Phone: {c.customerPhone}
                          </p>
                        </div>

                        <div className="text-left sm:text-right">
                          <span className="inline-block px-3 py-1 rounded-full text-xs font-black bg-blue-100 text-blue-800">
                            {c.status.replace(/_/g, ' ')}
                          </span>
                          <div className="text-[10px] text-slate-400 mt-1">
                            Date: {new Date(c.createdAt).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                      </div>

                      {/* Stepper */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                        {STATUS_STEPS.map((step, idx) => {
                          const isCurrent = idx === currentStep;
                          const isCompleted = idx <= currentStep;

                          return (
                            <div
                              key={step.key}
                              className={`p-2.5 rounded-xl border ${
                                isCurrent
                                  ? 'bg-blue-600 text-white font-black shadow-md'
                                  : isCompleted
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 font-bold'
                                  : 'bg-white text-slate-400 border-slate-200'
                              }`}
                            >
                              <div className="text-xs">{step.label}</div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs space-y-1">
                        <div><strong className="text-slate-500">Issue:</strong> {c.issueDescription}</div>
                        {c.serialNumber && <div><strong className="text-slate-500">Serial No:</strong> <span className="font-mono text-purple-700">{c.serialNumber}</span></div>}
                        {c.brandRmaNumber && <div><strong className="text-purple-600">Brand RMA No:</strong> <span className="font-mono">{c.brandRmaNumber}</span></div>}
                        {c.estimatedReadyDate && <div><strong className="text-amber-600">Est. Ready:</strong> {c.estimatedReadyDate}</div>}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
                        <span>Showroom Support: +91 9608828288</span>
                        <div className="flex items-center gap-2">
                          {c.billDocumentUrl && (
                            <button
                              type="button"
                              onClick={() => openDocumentInNewTab(c.billDocumentUrl!, c.claimId, 'bill')}
                              className="px-3.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold inline-flex items-center gap-1.5 border border-blue-200 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Uploaded Bill</span>
                            </button>
                          )}
                          <a
                            href={`https://wa.me/919608828288?text=${encodeURIComponent(`Hello Lapiez, I am checking status for Job Sheet #${c.claimId}`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
                          >
                            <WhatsAppIcon variant="monochrome" className="w-3.5 h-3.5" />
                            <span>WhatsApp Desk</span>
                          </a>
                        </div>
                      </div>

                    </div>
                  );
                })}
              </div>
            )}

          </div>
        )}

        {/* Informational Help Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <Store className="w-6 h-6 text-purple-600" />
            <h4 className="font-black text-xs text-slate-900 uppercase tracking-wider">
              1. Showroom Counter Bill
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              If you purchased at the Garhwa showroom counter, file a claim with your invoice photo or bill number.
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <Globe className="w-6 h-6 text-blue-600" />
            <h4 className="font-black text-xs text-slate-900 uppercase tracking-wider">
              2. Website Online Order
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              Enter your Order ID for all online store purchases to get instant warranty registration and tracking.
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <History className="w-6 h-6 text-amber-600" />
            <h4 className="font-black text-xs text-slate-900 uppercase tracking-wider">
              3. Past Customers
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              Purchased a device in the past? Upload a photo of your old bill or serial number sticker and our team will verify it.
            </p>
          </div>
        </div>

      </div>
    </PortalSidebarShell>
  );
}
