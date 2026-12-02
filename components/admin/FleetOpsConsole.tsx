'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Map as MapIcon,
  Kanban,
  Truck,
  Radar,
  RefreshCw,
  Zap,
  Navigation,
  CheckCircle2,
  Clock,
  Bike,
  Plus,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Route,
  MapPin,
  AlertCircle,
} from 'lucide-react';
import { FleetLiveMap, MapHub, MapOrder, MapRider, MapZone } from '../fleetops/FleetLiveMap';
import { adminFetch } from '@/lib/adminApi';

interface FleetVehicle {
  id: string;
  plateNumber: string;
  modelName: string;
  vehicleType: 'BIKE' | 'SCOOTY' | 'VAN' | 'TRUCK' | 'EV';
  assignedRiderId?: string | null;
  status: 'ACTIVE' | 'MAINTENANCE' | 'IDLE';
  hubName: string;
  fuelOrBatteryPct?: number;
  notes?: string;
}

interface FleetEvent {
  id: string;
  orderId: string;
  riderName?: string;
  action: string;
  note: string;
  createdAt: string;
}

interface BoardMetrics {
  totalActiveOrders: number;
  unassignedOrders: number;
  outForDelivery: number;
  deliveredToday: number;
  onlineRiders: number;
  totalRiders: number;
  activeVehicles: number;
}

type FleetSubTab = 'operations' | 'kanban' | 'vehicles' | 'zones';

const KANBAN_COLUMNS: Array<{ key: string; label: string; badge: string; next?: string }> = [
  { key: 'Confirmed', label: 'Confirmed', badge: 'bg-slate-100 text-slate-800', next: 'Packed' },
  { key: 'Packed', label: 'Packed', badge: 'bg-indigo-100 text-indigo-800', next: 'Ready' },
  { key: 'Ready', label: 'Ready to Dispatch', badge: 'bg-amber-100 text-amber-800', next: 'Out For Delivery' },
  { key: 'Out For Delivery', label: 'In Transit', badge: 'bg-blue-100 text-[#1A56DB]', next: 'Delivered' },
  { key: 'Delivered', label: 'Delivered', badge: 'bg-emerald-100 text-emerald-800' },
];

export const FleetOpsConsole: React.FC<{ usePlainFetch?: boolean }> = ({ usePlainFetch = false }) => {
  const [subTab, setSubTab] = useState<FleetSubTab>('operations');
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<MapOrder[]>([]);
  const [riders, setRiders] = useState<MapRider[]>([]);
  const [vehicles, setVehicles] = useState<FleetVehicle[]>([]);
  const [zones, setZones] = useState<MapZone[]>([]);
  const [hubs, setHubs] = useState<MapHub[]>([]);
  const [events, setEvents] = useState<FleetEvent[]>([]);
  const [metrics, setMetrics] = useState<BoardMetrics>({
    totalActiveOrders: 0,
    unassignedOrders: 0,
    outForDelivery: 0,
    deliveredToday: 0,
    onlineRiders: 0,
    totalRiders: 0,
    activeVehicles: 0,
  });

  const [selectedOrder, setSelectedOrder] = useState<MapOrder | null>(null);
  const [routeData, setRouteData] = useState<{
    distanceKm: number;
    durationMin: number;
    geometry: Array<[number, number]>;
    source: string;
  } | null>(null);
  const [riderSelections, setRiderSelections] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedTrackId, setCopiedTrackId] = useState<string | null>(null);

  // Add Vehicle form
  const [vehPlate, setVehPlate] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehType, setVehType] = useState<FleetVehicle['vehicleType']>('BIKE');
  const [vehRiderId, setVehRiderId] = useState('');
  const [vehHub, setVehHub] = useState('Lapiez Garhwa Flagship');

  // Add Zone form
  const [zoneName, setZoneName] = useState('');
  const [zoneRadius, setZoneRadius] = useState('12');
  const [zoneSla, setZoneSla] = useState('60');
  const [zoneLat, setZoneLat] = useState('24.1611');
  const [zoneLng, setZoneLng] = useState('83.8055');
  const [zoneColor, setZoneColor] = useState('#1A56DB');

  const apiCall = useCallback(
    async (url: string, init?: RequestInit) => {
      if (usePlainFetch) {
        return fetch(url, {
          ...init,
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(init?.headers || {}),
          },
        });
      }
      return adminFetch(url, init);
    },
    [usePlainFetch]
  );

  const loadBoard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await apiCall('/api/fleetops/board');
        if (res.ok) {
          const data = await res.json();
          setOrders(data.orders || []);
          setRiders(data.riders || []);
          setVehicles(data.vehicles || []);
          setZones(data.zones || []);
          setHubs(data.hubs || []);
          setEvents(data.events || []);
          if (data.metrics) setMetrics(data.metrics);
        }
      } catch (err) {
        console.error('Error loading Fleet-Ops board:', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [apiCall]
  );

  useEffect(() => {
    loadBoard();
    const timer = setInterval(() => loadBoard(true), 15000);
    return () => clearInterval(timer);
  }, [loadBoard]);

  const inspectOrderRoute = async (order: MapOrder) => {
    setSelectedOrder(order);
    const assignedRider = riders.find((r) => r.id === order.riderId);
    const fromLat = assignedRider?.currentLat ?? hubs[0]?.lat ?? 24.1611;
    const fromLng = assignedRider?.currentLng ?? hubs[0]?.lng ?? 83.8055;
    try {
      const res = await fetch(
        `/api/fleetops/route?fromLat=${fromLat}&fromLng=${fromLng}&toLat=${order.destLat}&toLng=${order.destLng}`
      );
      if (res.ok) {
        const data = await res.json();
        setRouteData({
          distanceKm: data.distanceKm,
          durationMin: data.durationMin,
          geometry: data.geometry || [],
          source: data.source || 'osrm',
        });
      }
    } catch {
      // ignore
    }
  };

  const handleDispatch = async (orderId: string, autoAssign: boolean) => {
    const chosenRiderId = riderSelections[orderId];
    if (!autoAssign && !chosenRiderId) {
      setBanner({ type: 'err', text: 'Pehle Rider select karein ya Auto-Dispatch button dabayein.' });
      return;
    }
    setBusyId(orderId);
    setBanner(null);
    try {
      const res = await apiCall('/api/fleetops/dispatch', {
        method: 'POST',
        body: JSON.stringify({
          orderId,
          ...(autoAssign ? { autoAssign: true } : { riderId: chosenRiderId }),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({
          type: 'ok',
          text: `Order #${orderId} dispatched to ${data.rider?.name} (${data.reason || 'Dispatched'})`,
        });
        await loadBoard(true);
      } else {
        setBanner({ type: 'err', text: data.error || 'Dispatch fail hua.' });
      }
    } catch {
      setBanner({ type: 'err', text: 'Network error during dispatch.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveStage = async (orderId: string, nextStatus: string) => {
    setBusyId(orderId);
    setBanner(null);
    try {
      const res = await apiCall('/api/fleetops/board', {
        method: 'POST',
        body: JSON.stringify({
          action: 'move_stage',
          orderId,
          orderStatus: nextStatus,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setBanner({ type: 'ok', text: `Order #${orderId} moved to ${nextStatus}.` });
        await loadBoard(true);
      } else {
        setBanner({ type: 'err', text: data.error || 'Stage update fail hua.' });
      }
    } catch {
      setBanner({ type: 'err', text: 'Network error updating order stage.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehPlate.trim() || !vehModel.trim()) return;
    setBusyId('add-veh');
    try {
      const res = await apiCall('/api/fleetops/board', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save_vehicle',
          vehicle: {
            plateNumber: vehPlate.trim(),
            modelName: vehModel.trim(),
            vehicleType: vehType,
            assignedRiderId: vehRiderId || null,
            hubName: vehHub,
            status: 'ACTIVE',
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVehicles(data.vehicles || []);
        setVehPlate('');
        setVehModel('');
        setVehRiderId('');
        setBanner({ type: 'ok', text: `Vehicle ${data.vehicle.plateNumber} added to Fleet Registry.` });
      } else {
        setBanner({ type: 'err', text: data.error || 'Could not save vehicle' });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteVehicle = async (id: string) => {
    setBusyId(id);
    try {
      const res = await apiCall('/api/fleetops/board', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete_vehicle', id }),
      });
      const data = await res.json();
      if (res.ok && data.success) setVehicles(data.vehicles || []);
    } finally {
      setBusyId(null);
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneName.trim()) return;
    setBusyId('add-zone');
    try {
      const res = await apiCall('/api/fleetops/board', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save_zone',
          zone: {
            name: zoneName.trim(),
            hubName: 'Lapiez Garhwa Flagship',
            centerLat: Number(zoneLat) || 24.1611,
            centerLng: Number(zoneLng) || 83.8055,
            radiusKm: Number(zoneRadius) || 12,
            slaMinutes: Number(zoneSla) || 60,
            color: zoneColor,
            active: true,
          },
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setZones(data.zones || []);
        setZoneName('');
        setBanner({ type: 'ok', text: `Service Zone "${data.zone.name}" saved on Live Map.` });
      } else {
        setBanner({ type: 'err', text: data.error || 'Could not save zone' });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteZone = async (id: string) => {
    setBusyId(id);
    try {
      const res = await apiCall('/api/fleetops/board', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete_zone', id }),
      });
      const data = await res.json();
      if (res.ok && data.success) setZones(data.zones || []);
    } finally {
      setBusyId(null);
    }
  };

  const copyTrackingUrl = (orderId: string) => {
    const url = `${window.location.origin}/track/${encodeURIComponent(orderId)}`;
    navigator.clipboard?.writeText(url);
    setCopiedTrackId(orderId);
    setTimeout(() => setCopiedTrackId(null), 1800);
  };

  const activeQueue = useMemo(
    () => orders.filter((o) => o.orderStatus !== 'Delivered' && o.orderStatus !== 'Cancelled'),
    [orders]
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#1A56DB] text-white rounded-2xl p-5 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-blue-200">
            <Radar className="w-3 h-3 text-emerald-400 animate-pulse" />
            <span>Fleet-Ops Logistics Engine • OpenStreetMap + OSRM</span>
          </div>
          <h2 className="text-xl font-black tracking-tight">
            Lapiez Fleet-Ops Command &amp; Live Dispatch
          </h2>
          <p className="text-xs text-slate-300">
            Real-time rider radar, OSRM road ETA routing, 1-click nearest rider auto-dispatch, Kanban order board, and geofence service zones.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadBoard()}
          disabled={loading}
          className="h-10 px-4 rounded-xl bg-white text-slate-900 hover:bg-blue-50 font-bold text-xs flex items-center gap-2 shadow-sm cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Telemetry</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Active Queue', val: metrics.totalActiveOrders, color: 'text-slate-900' },
          { label: 'Unassigned', val: metrics.unassignedOrders, color: 'text-amber-600' },
          { label: 'In Transit', val: metrics.outForDelivery, color: 'text-[#1A56DB]' },
          { label: 'Delivered Today', val: metrics.deliveredToday, color: 'text-emerald-600' },
          { label: 'Online Riders', val: `${metrics.onlineRiders}/${metrics.totalRiders}`, color: 'text-emerald-700' },
          { label: 'Active Vehicles', val: metrics.activeVehicles, color: 'text-indigo-700' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              {k.label}
            </span>
            <span className={`text-xl font-black mt-0.5 block ${k.color}`}>{k.val}</span>
          </div>
        ))}
      </div>

      {/* Sub-Navigation Pills */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs">
        {[
          { id: 'operations', label: 'Live Operations Map', icon: MapIcon },
          { id: 'kanban', label: `Order Board (${activeQueue.length})`, icon: Kanban },
          { id: 'vehicles', label: `Vehicles (${vehicles.length})`, icon: Truck },
          { id: 'zones', label: `Service Zones (${zones.length})`, icon: Radar },
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as FleetSubTab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                active ? 'bg-[#1A56DB] text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="px-2 font-black cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* TAB 1: LIVE OPERATIONS MAP + DISPATCH QUEUE */}
      {subTab === 'operations' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Queue Panel */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 max-h-[590px] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-black text-xs uppercase tracking-wider text-slate-800">
                Active Dispatch Queue ({activeQueue.length})
              </h3>
              <span className="text-[10px] font-bold text-slate-400">Tap order to trace route</span>
            </div>

            {activeQueue.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <CheckCircle2 className="w-7 h-7 mx-auto mb-1.5 text-emerald-500 opacity-70" />
                Abhi koi pending delivery queue me nahi hai.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeQueue.map((ord) => {
                  const isSel = selectedOrder?.orderId === ord.orderId;
                  const assigned = riders.find((r) => r.id === ord.riderId);
                  return (
                    <div
                      key={ord.id}
                      onClick={() => inspectOrderRoute(ord)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                        isSel
                          ? 'border-[#1A56DB] bg-blue-50/40 ring-2 ring-blue-100'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-black text-xs text-slate-900">
                            #{ord.orderId}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            {ord.orderStatus}
                          </span>
                        </div>
                        <span className="font-bold text-xs text-slate-900">
                          ₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-600">
                        <strong className="text-slate-900">{ord.customerName}</strong> •{' '}
                        {ord.matchedLocality || ord.address}
                      </div>

                      {assigned ? (
                        <div className="flex items-center justify-between text-[11px] bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          <span className="font-bold text-emerald-800 flex items-center gap-1">
                            <Bike className="w-3.5 h-3.5" />
                            {assigned.name} ({assigned.riderCode || 'Rider'})
                          </span>
                          <Link
                            href={`/track/${encodeURIComponent(ord.orderId)}`}
                            target="_blank"
                            onClick={(e) => e.stopPropagation()}
                            className="text-[10px] font-bold text-[#1A56DB] hover:underline flex items-center gap-0.5"
                          >
                            Track <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      ) : (
                        <div
                          className="flex flex-wrap items-center gap-1.5 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            value={riderSelections[ord.orderId] || ''}
                            onChange={(e) =>
                              setRiderSelections((p) => ({ ...p, [ord.orderId]: e.target.value }))
                            }
                            className="flex-1 min-w-[120px] h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-800"
                          >
                            <option value="">Select Rider...</option>
                            {riders.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.isOnline ? '🟢' : '⚪'} {r.name} ({r.vehicleType})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyId === ord.orderId}
                            onClick={() => handleDispatch(ord.orderId, false)}
                            className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-black text-white text-[10.5px] font-bold cursor-pointer"
                          >
                            Assign
                          </button>
                          <button
                            type="button"
                            disabled={busyId === ord.orderId}
                            onClick={() => handleDispatch(ord.orderId, true)}
                            className="h-8 px-2.5 rounded-lg bg-[#1A56DB] hover:bg-blue-700 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                            title="Automatically assign nearest online rider"
                          >
                            <Zap className="w-3 h-3" />
                            Auto
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Live Map + Route ETA + Events */}
          <div className="lg:col-span-7 space-y-3">
            {selectedOrder && routeData && (
              <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#1A56DB] text-white flex items-center justify-center">
                    <Route className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-black text-slate-900">
                      Order #{selectedOrder.orderId} → {selectedOrder.matchedLocality}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Road Distance: <strong>{routeData.distanceKm} km</strong> • Estimated ETA:{' '}
                      <strong className="text-emerald-700">{routeData.durationMin} mins</strong> (
                      {routeData.source.toUpperCase()})
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyTrackingUrl(selectedOrder.orderId)}
                    className="h-8 px-3 rounded-lg bg-white border border-blue-200 text-[#1A56DB] font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedTrackId === selectedOrder.orderId ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Track Link
                      </>
                    )}
                  </button>
                  <Link
                    href={`/track/${encodeURIComponent(selectedOrder.orderId)}`}
                    target="_blank"
                    className="h-8 px-3 rounded-lg bg-[#1A56DB] text-white font-bold text-[11px] flex items-center gap-1"
                  >
                    Open Live Track <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            )}

            <FleetLiveMap
              hubs={hubs}
              zones={zones}
              riders={riders}
              orders={activeQueue}
              routeGeometry={routeData?.geometry || []}
              selectedOrderId={selectedOrder?.orderId}
              onSelectOrder={inspectOrderRoute}
            />

            {/* Recent Dispatch Feed */}
            {events.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <h4 className="font-black text-[11px] uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#1A56DB]" />
                  Recent Fleet-Ops Activity Stream
                </h4>
                <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
                  {events.slice(0, 8).map((ev) => (
                    <div key={ev.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="truncate">
                        <span className="font-mono font-bold text-slate-900">#{ev.orderId}</span>{' '}
                        <span className="text-slate-600">{ev.note}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 flex-shrink-0">
                        {new Date(ev.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: KANBAN ORDER BOARD */}
      {subTab === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {KANBAN_COLUMNS.map((col) => {
            const colOrders = orders.filter((o) => o.orderStatus === col.key);
            return (
              <div
                key={col.key}
                className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 flex flex-col max-h-[600px]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className={`px-2 py-0.5 rounded-lg text-[10.5px] font-black ${col.badge}`}>
                    {col.label}
                  </span>
                  <span className="text-xs font-black text-slate-500">{colOrders.length}</span>
                </div>

                <div className="space-y-2 overflow-y-auto pr-0.5 flex-1">
                  {colOrders.length === 0 ? (
                    <p className="text-[11px] text-slate-400 text-center py-6">No orders</p>
                  ) : (
                    colOrders.map((ord) => {
                      const assigned = riders.find((r) => r.id === ord.riderId);
                      return (
                        <div
                          key={ord.id}
                          className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-black text-slate-900 text-[11px]">
                              #{ord.orderId}
                            </span>
                            <span className="font-bold text-slate-800 text-[11px]">
                              ₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <div className="font-semibold text-slate-800 truncate text-[11px]">
                            {ord.customerName}
                          </div>
                          <div className="text-[10.5px] text-slate-500 truncate">
                            {ord.matchedLocality || ord.address}
                          </div>
                          {assigned && (
                            <div className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 truncate">
                              🏍️ {assigned.name}
                            </div>
                          )}
                          <div className="flex items-center gap-1 pt-1">
                            {!assigned && col.key !== 'Delivered' && (
                              <button
                                type="button"
                                disabled={busyId === ord.orderId}
                                onClick={() => handleDispatch(ord.orderId, true)}
                                className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Zap className="w-3 h-3" /> Auto
                              </button>
                            )}
                            {col.next && (
                              <button
                                type="button"
                                disabled={busyId === ord.orderId}
                                onClick={() => handleMoveStage(ord.orderId, col.next!)}
                                className="flex-1 h-7 rounded-lg bg-slate-900 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Move →
                              </button>
                            )}
                            <Link
                              href={`/track/${encodeURIComponent(ord.orderId)}`}
                              target="_blank"
                              className="h-7 px-2 rounded-lg border border-slate-300 bg-white text-slate-700 flex items-center justify-center"
                              title="Open Customer Track Link"
                            >
                              <Navigation className="w-3 h-3" />
                            </Link>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: FLEET VEHICLES REGISTRY */}
      {subTab === 'vehicles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleAddVehicle}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <h3 className="font-black text-xs uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#1A56DB]" />
              Add Fleet Vehicle
            </h3>
            <input
              type="text"
              required
              placeholder="Plate Number (e.g. JH-14-AB-1024)"
              value={vehPlate}
              onChange={(e) => setVehPlate(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
            />
            <input
              type="text"
              required
              placeholder="Vehicle Model (e.g. Honda Activa / Cargo EV)"
              value={vehModel}
              onChange={(e) => setVehModel(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={vehType}
                onChange={(e) => setVehType(e.target.value as any)}
                className="h-9 rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
              >
                <option value="BIKE">BIKE</option>
                <option value="SCOOTY">SCOOTY</option>
                <option value="EV">ELECTRIC EV</option>
                <option value="VAN">DELIVERY VAN</option>
                <option value="TRUCK">TRUCK</option>
              </select>
              <select
                value={vehHub}
                onChange={(e) => setVehHub(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
              >
                {hubs.map((h) => (
                  <option key={h.id} value={h.name}>
                    {h.city} Hub
                  </option>
                ))}
              </select>
            </div>
            <select
              value={vehRiderId}
              onChange={(e) => setVehRiderId(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
            >
              <option value="">Assign Driver / Rider (Optional)</option>
              {riders.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.riderCode || r.vehicleType})
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busyId === 'add-veh'}
              className="w-full h-9 rounded-xl bg-[#1A56DB] hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
            >
              {busyId === 'add-veh' ? 'Saving...' : 'Save Fleet Vehicle'}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h3 className="font-black text-xs uppercase tracking-wider text-slate-800">
              Registered Fleet Vehicles ({vehicles.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {vehicles.map((v) => {
                const driver = riders.find((r) => r.id === v.assignedRiderId);
                return (
                  <div
                    key={v.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-xs text-slate-900">
                          {v.plateNumber}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          {v.status}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-700">
                        {v.modelName} ({v.vehicleType})
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        Hub: {v.hubName} • Driver: {driver ? driver.name : 'Pool / Unassigned'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === v.id}
                      onClick={() => handleDeleteVehicle(v.id)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete Vehicle"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GEOFENCE SERVICE ZONES */}
      {subTab === 'zones' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleAddZone}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <h3 className="font-black text-xs uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#1A56DB]" />
              Add Service Zone / Geofence
            </h3>
            <input
              type="text"
              required
              placeholder="Zone Name (e.g. Rehla Express Belt)"
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 px-3 text-xs text-slate-900"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-bold text-slate-500">Center Lat</label>
                <input
                  type="number"
                  step="0.0001"
                  value={zoneLat}
                  onChange={(e) => setZoneLat(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500">Center Lng</label>
                <input
                  type="number"
                  step="0.0001"
                  value={zoneLng}
                  onChange={(e) => setZoneLng(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold text-slate-500">Radius (km)</label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={zoneRadius}
                  onChange={(e) => setZoneRadius(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500">SLA (mins)</label>
                <input
                  type="number"
                  min={15}
                  value={zoneSla}
                  onChange={(e) => setZoneSla(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500">Color</label>
                <input
                  type="color"
                  value={zoneColor}
                  onChange={(e) => setZoneColor(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 p-1 cursor-pointer"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busyId === 'add-zone'}
              className="w-full h-9 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
            >
              {busyId === 'add-zone' ? 'Saving...' : 'Save Service Zone'}
            </button>
          </form>

          <div className="lg:col-span-8 space-y-3">
            <FleetLiveMap hubs={hubs} zones={zones} riders={riders} heightClass="h-[320px]" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {zones.map((z) => (
                <div
                  key={z.id}
                  className="p-3 bg-white border border-slate-200 rounded-xl flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: z.color }} />
                      <span>{z.name}</span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5">
                      {z.radiusKm} km radius • {z.slaMinutes} min SLA
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteZone(z.id)}
                    className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    title="Delete Zone"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
