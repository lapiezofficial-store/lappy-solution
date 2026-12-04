'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  MapPin,
  Eye,
  StopCircle,
  Smartphone,
  Monitor,
  Tablet,
  RefreshCw,
  Trash2,
  Search,
  ShoppingCart,
  Clock,
  CheckCircle2,
  ArrowRight,
  Globe,
} from 'lucide-react';
import { adminFetch } from '@/lib/adminApi';

interface VisitorStep {
  path: string;
  label: string;
  section?: string;
  scrollPercent?: number;
  at: string;
}

interface VisitorSession {
  sessionId: string;
  visitorId: string;
  city: string;
  region: string;
  country: string;
  locationLabel: string;
  ipMasked: string;
  device: 'Mobile' | 'Tablet' | 'Desktop';
  browser: string;
  referrer: string;
  firstSeenAt: string;
  lastSeenAt: string;
  durationSec: number;
  entryPath: string;
  lastPath: string;
  lastPageLabel: string;
  lastSection: string;
  maxScrollPercent: number;
  stoppedAt: string;
  exited: boolean;
  isActive: boolean;
  cartCount: number;
  cartTotal: number;
  orderPlaced: boolean;
  customerLabel?: string;
  productsViewed: Array<{ id: string; name: string; price?: number; at: string }>;
  journey: VisitorStep[];
}

interface VisitorSummary {
  activeNow: number;
  totalSessions: number;
  ordersCompleted: number;
  topDropoffs: Array<{ point: string; count: number }>;
  topLocations: Array<{ location: string; count: number }>;
  topProducts: Array<{ name: string; views: number }>;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-IN');
}

export const VisitorInsightsPanel: React.FC = () => {
  const [visitors, setVisitors] = useState<VisitorSession[]>([]);
  const [summary, setSummary] = useState<VisitorSummary>({
    activeNow: 0,
    totalSessions: 0,
    ordersCompleted: 0,
    topDropoffs: [],
    topLocations: [],
    topProducts: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'dropped' | 'cart'>('all');
  const [search, setSearch] = useState<string>('');
  const [clearing, setClearing] = useState<boolean>(false);

  const loadAnalytics = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await adminFetch('/api/analytics/visitors', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setVisitors(Array.isArray(data.visitors) ? data.visitors : []);
          if (data.summary) setSummary(data.summary);
        }
      }
    } catch {
      // ignore background poll errors
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(false);
    const interval = setInterval(() => loadAnalytics(true), 15000);
    return () => clearInterval(interval);
  }, [loadAnalytics]);

  const handleClearLogs = async () => {
    if (!confirm('Clear all stored visitor session logs?')) return;
    setClearing(true);
    try {
      const res = await adminFetch('/api/analytics/visitors', { method: 'DELETE' });
      if (res.ok) {
        setVisitors([]);
        setSummary({
          activeNow: 0,
          totalSessions: 0,
          ordersCompleted: 0,
          topDropoffs: [],
          topLocations: [],
          topProducts: [],
        });
      }
    } finally {
      setClearing(false);
    }
  };

  const filteredVisitors = useMemo(() => {
    return visitors.filter((v) => {
      if (filterMode === 'active' && !v.isActive) return false;
      if (filterMode === 'dropped' && v.orderPlaced) return false;
      if (filterMode === 'cart' && v.cartCount <= 0 && !v.lastPath.startsWith('/checkout') && !v.lastPath.startsWith('/cart')) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const inLoc = (v.locationLabel || '').toLowerCase().includes(q);
        const inPath = (v.lastPath || '').toLowerCase().includes(q) || (v.lastPageLabel || '').toLowerCase().includes(q);
        const inSec = (v.lastSection || '').toLowerCase().includes(q);
        const inCust = (v.customerLabel || '').toLowerCase().includes(q);
        const inProd = (v.productsViewed || []).some((p) => (p.name || '').toLowerCase().includes(q));
        return inLoc || inPath || inSec || inCust || inProd;
      }
      return true;
    });
  }, [visitors, filterMode, search]);

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#1A56DB]" />
            <span>Live Visitor Activity &amp; Drop-off Insights</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track where visitors come from, products and pages they view, and exact sections where they stop.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadAnalytics(false)}
            disabled={loading}
            className="h-9 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleClearLogs}
            disabled={clearing || visitors.length === 0}
            className="h-9 px-3 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Right Now</span>
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1.5">{summary.activeNow}</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Recent Visits</span>
            <Globe className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">{summary.totalSessions}</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Orders Completed</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-[#1A56DB] mt-1.5">{summary.ordersCompleted}</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Top Drop-off Point</span>
            <StopCircle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xs font-bold text-slate-900 mt-2 truncate" title={summary.topDropoffs[0]?.point || '—'}>
            {summary.topDropoffs[0]?.point || 'No drop-offs yet'}
          </div>
        </div>
      </div>

      {/* Top Summaries: Locations, Viewed Products, Drop-off Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#1A56DB]" />
            <span>Visitor Locations</span>
          </h3>
          {summary.topLocations.length === 0 ? (
            <p className="text-xs text-slate-400">No location data yet</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {summary.topLocations.map((loc) => (
                <div key={loc.location} className="flex items-center justify-between py-1 border-b border-slate-100 last:border-0">
                  <span className="font-medium text-slate-800 truncate">{loc.location}</span>
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1A56DB] font-bold text-[11px]">{loc.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-emerald-600" />
            <span>Most Viewed Products</span>
          </h3>
          {summary.topProducts.length === 0 ? (
            <p className="text-xs text-slate-400">No product views tracked yet</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {summary.topProducts.map((prod) => (
                <div key={prod.name} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                  <span className="font-medium text-slate-800 truncate">{prod.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px] shrink-0">{prod.views}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <StopCircle className="w-3.5 h-3.5 text-rose-600" />
            <span>Where Visitors Stopped</span>
          </h3>
          {summary.topDropoffs.length === 0 ? (
            <p className="text-xs text-slate-400">No drop-offs recorded yet</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {summary.topDropoffs.map((d) => (
                <div key={d.point} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                  <span className="font-medium text-slate-800 truncate">{d.point}</span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[11px] shrink-0">{d.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'all', label: `All (${visitors.length})` },
                { id: 'active', label: `Active Now (${summary.activeNow})` },
                { id: 'dropped', label: 'Dropped Off' },
                { id: 'cart', label: 'Cart / Checkout' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterMode(t.id)}
                className={`px-3 py-1.5 rounded-xl font-semibold cursor-pointer transition-colors ${
                  filterMode === t.id
                    ? 'bg-[#1A56DB] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search city, product, section..."
              className="h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs w-full sm:w-64 focus:outline-none focus:border-[#1A56DB]"
            />
          </div>
        </div>

        {/* Visitor Sessions Feed */}
        <div className="divide-y divide-slate-100">
          {filteredVisitors.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No matching visitor sessions yet. Visits from customers appear here in real time.
            </div>
          ) : (
            filteredVisitors.map((v) => {
              const DeviceIcon =
                v.device === 'Mobile' ? Smartphone : v.device === 'Tablet' ? Tablet : Monitor;
              return (
                <div key={v.sessionId} className="py-4 space-y-2.5 text-xs">
                  {/* Top Row: Location, Device, Status */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          v.isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : v.orderPlaced
                            ? 'bg-blue-50 text-[#1A56DB] border border-blue-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {v.isActive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                        <span>
                          {v.isActive ? 'Active Now' : v.orderPlaced ? 'Order Placed' : 'Left Site'}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                        <MapPin className="w-3.5 h-3.5 text-[#1A56DB]" />
                        <span>{v.locationLabel}</span>
                      </span>

                      {v.customerLabel && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-semibold">
                          {v.customerLabel}
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <DeviceIcon className="w-3.5 h-3.5" />
                        <span>{v.device} • {v.browser}</span>
                      </span>

                      <span className="text-slate-400">Source: {v.referrer}</span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] text-slate-500 shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{formatDuration(v.durationSec)}</span>
                      </span>
                      <span>{formatRelativeTime(v.lastSeenAt)}</span>
                    </div>
                  </div>

                  {/* Middle Row: Exact Stop / Pause Point & Cart */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-900 font-semibold">
                      <StopCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        {v.isActive ? 'Viewing:' : 'Stopped at:'} {v.stoppedAt || v.lastPageLabel}
                      </span>
                    </div>

                    {v.cartCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>
                          Cart: {v.cartCount} item{v.cartCount > 1 ? 's' : ''} (₹{Number(v.cartTotal || 0).toLocaleString('en-IN')})
                        </span>
                      </span>
                    )}
                  </div>

                  {/* Products Viewed */}
                  {v.productsViewed && v.productsViewed.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">Products Seen:</span>
                      {v.productsViewed.map((pv, idx) => (
                        <span
                          key={`${pv.id || pv.name}-${idx}`}
                          className="px-2 py-0.5 rounded-md bg-blue-50/70 border border-blue-200/70 text-[#1E40AF] text-[11px] font-medium"
                        >
                          {pv.name}
                          {pv.price ? ` (₹${Number(pv.price).toLocaleString('en-IN')})` : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Page Journey Timeline */}
                  {v.journey && v.journey.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600 bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                      <span className="font-semibold text-slate-500 mr-1">Path:</span>
                      {v.journey.map((step, idx) => (
                        <React.Fragment key={`${step.path}-${idx}`}>
                          <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-medium text-slate-800">
                            {step.label}
                            {step.scrollPercent ? ` (${step.scrollPercent}%)` : ''}
                          </span>
                          {idx < v.journey.length - 1 && <ArrowRight className="w-3 h-3 text-slate-400" />}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
