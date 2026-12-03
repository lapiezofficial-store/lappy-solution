'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Radar, Search, ArrowRight, Package, ArrowLeft } from 'lucide-react';

export default function TrackLookupPage() {
  const router = useRouter();
  const [orderId, setOrderId] = useState('');

  const handleTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = orderId.trim();
    if (!clean) return;
    router.push(`/track/${encodeURIComponent(clean)}`);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-12 px-4">
      <div className="max-w-xl mx-auto space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A56DB] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Store</span>
        </Link>

        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200 text-[#1A56DB] flex items-center justify-center">
              <Radar className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900">Live Fleet Order Tracking</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Track rider location, road ETA, and dispatch milestones in real time.
              </p>
            </div>
          </div>

          <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                placeholder="Enter Order ID (e.g. LAP-2026-1001)"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-300 bg-slate-50 text-sm font-mono font-bold text-slate-900 focus:outline-none focus:border-[#1A56DB] focus:bg-white"
              />
            </div>
            <button
              type="submit"
              className="h-11 px-5 rounded-xl bg-[#1A56DB] hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Track Live</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 text-xs text-slate-600">
            <Package className="w-4 h-4 text-[#1A56DB] flex-shrink-0" />
            <span>
              You can find your Order ID in your WhatsApp/Email confirmation or on the <strong>My Account → Orders</strong> page.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
