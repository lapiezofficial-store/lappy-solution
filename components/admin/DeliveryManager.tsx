'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  MapPin,
  SlidersHorizontal,
  Truck,
  Calculator,
  ClipboardCheck,
  PackageCheck,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Navigation,
  Plus,
  Trash2,
  Scale,
  Edit3,
  Power,
  ShieldCheck,
  X,
} from 'lucide-react';
import { adminFetch, broadcastCmsUpdate } from '@/lib/adminApi';
import { useStore } from '@/context/StoreContext';
import {
  DEFAULT_SMART_CONFIG,
  DeliveryVehicleInput,
  paiseToRupees,
  SmartDeliveryConfigInput,
  SmartDeliveryResult,
} from '@/lib/smartDeliveryEngine';
import { CustomerLocationRecord } from '@/lib/deliveryCalculator';

type DeliverySubTab =
  | 'general'
  | 'vehicles'
  | 'rules'
  | 'calculator'
  | 'quotations'
  | 'orders';

const EMPTY_VEHICLE_FORM = {
  id: '',
  name: '',
  vehicleCategory: 'custom',
  maxPayloadWeightKg: '50',
  cargoLengthCm: '100',
  cargoWidthCm: '70',
  cargoHeightCm: '70',
  usableCargoVolumeCm3: '450000',
  baseChargeRupees: '40',
  includedDistanceKm: '2',
  additionalPerKmRupees: '8',
  includedChargeableWeightKg: '10',
  additionalWeightPerKgRupees: '2',
  vehicleHandlingChargeRupees: '0',
  roundTripEnabled: false,
  roundTripMultiplier: '2',
  allowMultiTrip: true,
  isActive: true,
  capacityConfirmedByAdmin: false,
  notes: '',
};

export const DeliveryManager: React.FC = () => {
  const { showToast, updateDeliverySettingsInStore } = useStore();
  const [activeSubTab, setActiveSubTab] = useState<DeliverySubTab>('general');

  // Config & ORS state
  const [config, setConfig] = useState<SmartDeliveryConfigInput>(DEFAULT_SMART_CONFIG);
  const [orsConfigured, setOrsConfigured] = useState(false);
  const [vehicles, setVehicles] = useState<DeliveryVehicleInput[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [locations, setLocations] = useState<CustomerLocationRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Vehicle Modal State
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({ ...EMPTY_VEHICLE_FORM });
  const [savingVehicle, setSavingVehicle] = useState(false);

  // Simulator State
  const [simWeightKg, setSimWeightKg] = useState('4.2');
  const [simLengthCm, setSimLengthCm] = useState('45');
  const [simWidthCm, setSimWidthCm] = useState('35');
  const [simHeightCm, setSimHeightCm] = useState('18');
  const [simQty, setSimQty] = useState('2');
  const [simDistanceKm, setSimDistanceKm] = useState('6.5');
  const [simCartValue, setSimCartValue] = useState('18500');
  const [simHandlingRupees, setSimHandlingRupees] = useState('0');
  const [simIsFragile, setSimIsFragile] = useState(false);
  const [simClass, setSimClass] = useState('automatic');
  const [simOverride, setSimOverride] = useState('automatic');
  const [simResult, setSimResult] = useState<SmartDeliveryResult | null>(null);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState('');

  // Manual Quote edit map
  const [quoteAmounts, setQuoteAmounts] = useState<Record<string, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<string, string>>({});
  const [quotingId, setQuotingId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [cfgRes, vehRes, qRes, ordRes, locRes] = await Promise.all([
        adminFetch('/api/delivery/smart-config'),
        adminFetch('/api/delivery/vehicles'),
        adminFetch('/api/delivery/quote'),
        adminFetch('/api/cms/orders'),
        adminFetch('/api/customer/location'),
      ]);

      if (cfgRes.ok) {
        const d = await cfgRes.json();
        if (d.config) setConfig(d.config);
        setOrsConfigured(Boolean(d.orsConfigured));
      }
      if (vehRes.ok) {
        const d = await vehRes.json();
        if (Array.isArray(d.vehicles)) setVehicles(d.vehicles);
      }
      if (qRes.ok) {
        const d = await qRes.json();
        if (Array.isArray(d.quotes)) setQuotes(d.quotes);
      }
      if (ordRes.ok) {
        const d = await ordRes.json();
        if (Array.isArray(d.orders)) setOrders(d.orders);
      }
      if (locRes.ok) {
        const d = await locRes.json();
        if (Array.isArray(d.locations)) setLocations(d.locations);
      }
    } catch (e: any) {
      setBanner({ type: 'err', text: e?.message || 'Failed to load delivery console data.' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveConfig = async () => {
    setIsSavingConfig(true);
    setBanner(null);
    try {
      const res = await adminFetch('/api/delivery/smart-config', {
        method: 'POST',
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setConfig(data.config);
        setOrsConfigured(Boolean(data.orsConfigured));
        setBanner({ type: 'ok', text: 'Delivery settings saved and synced live!' });
        showToast('Delivery settings saved!');
        if (updateDeliverySettingsInStore) {
          await updateDeliverySettingsInStore({
            storeCoordinates: {
              lat: data.config.storeLat,
              lng: data.config.storeLng,
              address: data.config.storeAddress,
            },
            enableFreeDelivery: data.config.enableFreeDelivery,
            freeDeliveryAbove: Math.round(data.config.freeDeliveryAbovePaise / 100),
          }).catch(() => {});
        }
        broadcastCmsUpdate('delivery');
      } else {
        setBanner({ type: 'err', text: data.error || 'Failed to save configuration.' });
      }
    } catch (e: any) {
      setBanner({ type: 'err', text: e?.message || 'Error saving settings.' });
    } finally {
      setIsSavingConfig(false);
    }
  };

  const openNewVehicle = () => {
    setVehicleForm({ ...EMPTY_VEHICLE_FORM });
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (v: DeliveryVehicleInput) => {
    setVehicleForm({
      id: v.id,
      name: v.name,
      vehicleCategory: v.vehicleCategory || 'custom',
      maxPayloadWeightKg: String(v.maxPayloadWeightKg),
      cargoLengthCm: String(v.cargoLengthCm),
      cargoWidthCm: String(v.cargoWidthCm),
      cargoHeightCm: String(v.cargoHeightCm),
      usableCargoVolumeCm3: String(v.usableCargoVolumeCm3),
      baseChargeRupees: String(paiseToRupees(v.baseChargePaise)),
      includedDistanceKm: String(v.includedDistanceKm),
      additionalPerKmRupees: String(paiseToRupees(v.additionalPerKmPaise)),
      includedChargeableWeightKg: String(v.includedChargeableWeightKg),
      additionalWeightPerKgRupees: String(paiseToRupees(v.additionalWeightPerKgPaise)),
      vehicleHandlingChargeRupees: String(paiseToRupees(v.vehicleHandlingChargePaise)),
      roundTripEnabled: v.roundTripEnabled,
      roundTripMultiplier: String(v.roundTripMultiplier || 2),
      allowMultiTrip: v.allowMultiTrip,
      isActive: v.isActive,
      capacityConfirmedByAdmin: v.capacityConfirmedByAdmin,
      notes: (v as any).notes || '',
    });
    setVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVehicle(true);
    setBanner(null);
    try {
      const isEdit = Boolean(vehicleForm.id);
      const res = await adminFetch('/api/delivery/vehicles', {
        method: isEdit ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...(isEdit ? { id: vehicleForm.id } : {}),
          name: vehicleForm.name.trim(),
          vehicleCategory: vehicleForm.vehicleCategory,
          maxPayloadWeightKg: Number(vehicleForm.maxPayloadWeightKg),
          cargoLengthCm: Number(vehicleForm.cargoLengthCm),
          cargoWidthCm: Number(vehicleForm.cargoWidthCm),
          cargoHeightCm: Number(vehicleForm.cargoHeightCm),
          usableCargoVolumeCm3: Number(vehicleForm.usableCargoVolumeCm3),
          baseChargeRupees: Number(vehicleForm.baseChargeRupees),
          includedDistanceKm: Number(vehicleForm.includedDistanceKm),
          additionalPerKmRupees: Number(vehicleForm.additionalPerKmRupees),
          includedChargeableWeightKg: Number(vehicleForm.includedChargeableWeightKg),
          additionalWeightPerKgRupees: Number(vehicleForm.additionalWeightPerKgRupees),
          vehicleHandlingChargeRupees: Number(vehicleForm.vehicleHandlingChargeRupees),
          roundTripEnabled: vehicleForm.roundTripEnabled,
          roundTripMultiplier: Number(vehicleForm.roundTripMultiplier) || 2,
          allowMultiTrip: vehicleForm.allowMultiTrip,
          isActive: vehicleForm.isActive,
          capacityConfirmedByAdmin: vehicleForm.capacityConfirmedByAdmin,
          notes: vehicleForm.notes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVehicleModalOpen(false);
        showToast(isEdit ? 'Vehicle updated!' : 'New delivery vehicle created!');
        await loadAll();
      } else {
        alert(data.error || 'Failed to save vehicle.');
      }
    } catch (e: any) {
      alert(e?.message || 'Error saving vehicle.');
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleToggleVehicleActive = async (v: DeliveryVehicleInput) => {
    try {
      const res = await adminFetch('/api/delivery/vehicles', {
        method: 'PUT',
        body: JSON.stringify({ id: v.id, isActive: !v.isActive }),
      });
      if (res.ok) {
        await loadAll();
        showToast(`${v.name} ${!v.isActive ? 'activated' : 'deactivated'}.`);
      }
    } catch {}
  };

  const handleDeleteVehicle = async (v: DeliveryVehicleInput) => {
    if (!confirm(`Delete vehicle "${v.name}"?`)) return;
    try {
      const res = await adminFetch(`/api/delivery/vehicles?id=${encodeURIComponent(v.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await loadAll();
        showToast(`Deleted "${v.name}".`);
      }
    } catch {}
  };

  const handleRunSimulation = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSimLoading(true);
    setSimError('');
    try {
      const res = await adminFetch('/api/delivery/quote', {
        method: 'POST',
        body: JSON.stringify({
          simulate: true,
          weightKg: Number(simWeightKg),
          lengthCm: Number(simLengthCm),
          widthCm: Number(simWidthCm),
          heightCm: Number(simHeightCm),
          quantity: Number(simQty) || 1,
          distanceKm: Number(simDistanceKm) || 0,
          cartValueRupees: Number(simCartValue) || 0,
          handlingChargeRupees: Number(simHandlingRupees) || 0,
          isFragile: simIsFragile,
          deliveryClass: simClass,
          deliveryPricingOverride: simOverride,
        }),
      });
      const data = await res.json();
      if (data.simulation) {
        setSimResult(data.simulation);
        if (!data.simulation.success) {
          setSimError(data.simulation.errorMessage || 'Simulation reported an issue.');
        }
      } else {
        setSimError(data.error || 'Failed to run simulation.');
      }
    } catch (err: any) {
      setSimError(err?.message || 'Network error running simulation.');
    } finally {
      setSimLoading(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'calculator' && !simResult && !simLoading) {
      handleRunSimulation();
    }
  }, [activeSubTab]);

  const handleSendManualQuote = async (quoteId: string) => {
    const raw = quoteAmounts[quoteId];
    const amt = Number(raw);
    if (!raw || isNaN(amt) || amt < 0) {
      alert('Enter a valid quoted delivery fee in INR.');
      return;
    }
    setQuotingId(quoteId);
    try {
      const res = await adminFetch('/api/delivery/quote', {
        method: 'PATCH',
        body: JSON.stringify({
          quoteId,
          action: 'admin_quote',
          manualQuotedChargeRupees: amt,
          adminNotes: quoteNotes[quoteId] || '',
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast('Manual quote sent! Customer can now confirm & pay at checkout.');
        await loadAll();
      } else {
        alert(data.error || 'Failed to send manual quote.');
      }
    } catch (e: any) {
      alert(e?.message || 'Error updating quote.');
    } finally {
      setQuotingId(null);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, orderStatus: string) => {
    setUpdatingOrderId(orderId);
    try {
      const res = await adminFetch('/api/cms/orders', {
        method: 'PUT',
        body: JSON.stringify({ orderId, orderStatus }),
      });
      if (res.ok) {
        showToast(`Order #${orderId} updated to ${orderStatus}`);
        await loadAll();
      }
    } catch {} finally {
      setUpdatingOrderId(null);
    }
  };

  const manualQuotes = quotes.filter(
    (q) => q.requiresManualQuotation || q.status === 'MANUAL_REQUESTED' || q.status === 'MANUAL_QUOTED'
  );
  const deliveryOrders = orders.filter(
    (o) => !String(o.paymentMethod || '').toLowerCase().includes('pickup')
  );

  const navItems: Array<{
    id: DeliverySubTab;
    label: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'general', label: 'General Settings', subtitle: 'Store location, maps API', icon: MapPin },
    { id: 'vehicles', label: 'Vehicle & Pricing', subtitle: 'Bike, auto, truck rates', icon: Truck, badge: vehicles.length },
    { id: 'rules', label: 'Weight & Size Rules', subtitle: 'Volumetric weight & handling', icon: Scale },
    { id: 'calculator', label: 'Delivery Calculator', subtitle: 'Test automatic pricing', icon: Calculator },
    { id: 'quotations', label: 'Manual Quotations', subtitle: 'Special oversized orders', icon: ClipboardCheck, badge: manualQuotes.filter((q) => q.status === 'MANUAL_REQUESTED').length || undefined },
    { id: 'orders', label: 'Delivery Orders', subtitle: 'Manage & update order status', icon: PackageCheck, badge: deliveryOrders.length },
  ];

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Delivery Management
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
              Smart Product-Based Engine
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Automatic multi-vehicle pricing calculated in integer paise from verified product dimensions, weight, and road distance.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={loadAll}
            disabled={isLoading}
            className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {(activeSubTab === 'general' || activeSubTab === 'rules') && (
            <button
              type="button"
              onClick={handleSaveConfig}
              disabled={isSavingConfig}
              className="h-9 px-4 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSavingConfig ? 'Saving...' : 'Save Settings'}</span>
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Organized 2-Pane White Layout: Left Sub-Page Sidebar + Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sub-page Left Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-2.5 shadow-2xs space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSubTab(item.id)}
                className={`w-full text-left p-2.5 rounded-xl transition-all flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-[#1A56DB] border border-blue-200 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#1A56DB] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-extrabold truncate">{item.label}</span>
                    <span className="block text-[10.5px] text-slate-500 truncate">{item.subtitle}</span>
                  </div>
                </div>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      active ? 'bg-[#1A56DB] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </aside>

        {/* Main Content Pane */}
        <div className="lg:col-span-9 space-y-5">
          {/* 1. GENERAL SETTINGS */}
          {activeSubTab === 'general' && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                      Store Dispatch Origin &amp; Maps API
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Origin coordinates used by OpenRouteService / road routing for every checkout quote
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black border ${
                      orsConfigured
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {orsConfigured ? 'OpenRouteService API Active' : 'ORS Key Optional (OSRM/Road Active)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Store Latitude</label>
                    <input
                      type="number"
                      step="0.0001"
                      value={config.storeLat}
                      onChange={(e) => setConfig({ ...config, storeLat: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Store Longitude</label>
                    <input
                      type="number"
                      step="0.0001"
                      value={config.storeLng}
                      onChange={(e) => setConfig({ ...config, storeLng: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-bold text-slate-700 block mb-1">Showroom Dispatch Address</label>
                    <input
                      type="text"
                      value={config.storeAddress}
                      onChange={(e) => setConfig({ ...config, storeAddress: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Delivery Quote Validity (Minutes)</label>
                    <input
                      type="number"
                      min="5"
                      max="180"
                      value={config.quoteTtlMinutes}
                      onChange={(e) => setConfig({ ...config, quoteTtlMinutes: Number(e.target.value) || 20 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div>
                      <strong className="block text-slate-900">Allow Multiple Trips</strong>
                      <span className="text-[11px] text-slate-500">Split large carts across multiple trips before manual quote</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={config.allowMultiTrip}
                      onChange={(e) => setConfig({ ...config, allowMultiTrip: e.target.checked })}
                      className="w-4 h-4 accent-[#1A56DB] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                  <strong>No Distance Rejection Policy:</strong> Orders are never blocked based on distance. Configure environment variable <code className="bg-white px-1.5 py-0.5 rounded border border-blue-200">OPENROUTESERVICE_API_KEY</code> for dedicated OpenRouteService quota (falls back smoothly to road routing when unset).
                </div>
              </div>

              {/* Recent Customer Location Pings */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-[#1A56DB]" />
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      Recent Customer Distance Checks ({locations.length})
                    </h4>
                  </div>
                </div>
                {locations.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No customer location checks recorded yet.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
                    {locations.slice(0, 12).map((loc) => (
                      <div key={loc.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs flex justify-between gap-2">
                        <div className="min-w-0">
                          <strong className="block text-slate-800 truncate">{loc.area}</strong>
                          <span className="text-[11px] text-slate-500">{loc.city} {loc.pincode}</span>
                        </div>
                        <span className="font-mono font-bold text-slate-900 shrink-0">{loc.distanceKm} km</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. VEHICLE & PRICING */}
          {activeSubTab === 'vehicles' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                    Delivery Vehicles &amp; Capacity Pricing
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Seeded values are editable defaults — review and confirm actual safe payload &amp; cargo hold measurements for your fleet.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewVehicle}
                  className="h-9 px-3.5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Vehicle</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {vehicles.map((v) => (
                  <div
                    key={v.id}
                    className={`p-4 rounded-2xl border transition-all space-y-3 ${
                      v.isActive ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-black text-sm text-slate-900">{v.name}</h4>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                              v.isActive
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-200 text-slate-600 border-slate-300'
                            }`}
                          >
                            {v.isActive ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                        </div>
                        <span className="text-[10.5px] font-mono text-slate-400">Code: {v.code}</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditVehicle(v)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-[#1A56DB] cursor-pointer"
                          title="Edit Vehicle"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleVehicleActive(v)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-700 cursor-pointer"
                          title={v.isActive ? 'Deactivate' : 'Activate'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteVehicle(v)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-600 cursor-pointer"
                          title="Delete Vehicle"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-500 block">Base / Included</span>
                        <strong className="text-slate-900">
                          ₹{paiseToRupees(v.baseChargePaise)} ({v.includedDistanceKm} km)
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Extra Distance</span>
                        <strong className="text-slate-900">
                          ₹{paiseToRupees(v.additionalPerKmPaise)}/km
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Weight Included / Extra</span>
                        <strong className="text-slate-900">
                          {v.includedChargeableWeightKg} kg • ₹{paiseToRupees(v.additionalWeightPerKgPaise)}/kg
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Max Payload</span>
                        <strong className="text-slate-900">{v.maxPayloadWeightKg} kg</strong>
                      </div>
                      <div className="col-span-2 pt-1 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
                        <span className="text-slate-600">
                          Cargo: <strong>{v.cargoLengthCm}×{v.cargoWidthCm}×{v.cargoHeightCm} cm</strong> ({Math.round(v.usableCargoVolumeCm3).toLocaleString()} cm³)
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] flex-wrap gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          v.capacityConfirmedByAdmin ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {v.capacityConfirmedByAdmin ? 'Capacity Verified by Admin' : 'Verify Safe Capacity'}
                      </span>
                      {v.roundTripEnabled && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1A56DB] font-bold">
                          Round-Trip ×{v.roundTripMultiplier}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. WEIGHT & SIZE RULES */}
          {activeSubTab === 'rules' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                  Volumetric Weight, Handling &amp; Missing-Data Policy
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Chargeable Weight = max(Actual Weight, (L × W × H) / Volumetric Divisor). Products with missing dimensions never default silently to zero.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Volumetric Divisor</label>
                  <input
                    type="number"
                    min="100"
                    value={config.volumetricDivisor}
                    onChange={(e) => setConfig({ ...config, volumetricDivisor: Number(e.target.value) || 5000 })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                  />
                  <span className="text-[10.5px] text-slate-400">Standard road courier divisor: 5000</span>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Global Packaging Charge (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.packagingChargePaise)}
                    onChange={(e) => setConfig({ ...config, packagingChargePaise: Math.round((Number(e.target.value) || 0) * 100) })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Fragile Item Handling Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.fragileHandlingChargePaise)}
                    onChange={(e) => setConfig({ ...config, fragileHandlingChargePaise: Math.round((Number(e.target.value) || 0) * 100) })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Special Handling Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.specialHandlingChargePaise)}
                    onChange={(e) => setConfig({ ...config, specialHandlingChargePaise: Math.round((Number(e.target.value) || 0) * 100) })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Explicit Heavy/Oversized Surcharge (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.explicitSizeSurchargePaise)}
                    onChange={(e) => setConfig({ ...config, explicitSizeSurchargePaise: Math.round((Number(e.target.value) || 0) * 100) })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900"
                  />
                  <span className="text-[10.5px] text-slate-400">Set ₹0 if volumetric weight &amp; vehicle cover it</span>
                </div>
              </div>

              {/* Missing Shipping Data Handling */}
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <strong className="text-slate-900 block">Missing Product Shipping Information Policy</strong>
                    <span className="text-[11px] text-slate-600">
                      Choose whether products missing packed weight/dimensions block checkout or use your explicit fallback profile.
                    </span>
                  </div>
                  <select
                    value={config.missingShippingPolicy}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        missingShippingPolicy: e.target.value === 'admin_fallback' ? 'admin_fallback' : 'block',
                      })
                    }
                    className="h-9 px-3 rounded-xl bg-white border border-amber-300 font-bold text-slate-900"
                  >
                    <option value="block">Strict: Require Product Data (Recommended)</option>
                    <option value="admin_fallback">Use Explicit Admin Fallback Dimensions</option>
                  </select>
                </div>

                {config.missingShippingPolicy === 'admin_fallback' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-amber-200/80">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Fallback Weight (kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={config.fallbackWeightKg ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackWeightKg: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-amber-200 font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Length (cm)</label>
                      <input
                        type="number"
                        min="1"
                        value={config.fallbackLengthCm ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackLengthCm: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-amber-200 font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Width (cm)</label>
                      <input
                        type="number"
                        min="1"
                        value={config.fallbackWidthCm ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackWidthCm: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-amber-200 font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Height (cm)</label>
                      <input
                        type="number"
                        min="1"
                        value={config.fallbackHeightCm ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackHeightCm: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-amber-200 font-bold"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Free Delivery Rules */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <strong className="text-slate-900 block">Order Value Free Delivery Threshold</strong>
                    <span className="text-[11px] text-slate-500">Applies only when explicitly enabled below</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.enableFreeDelivery}
                    onChange={(e) => setConfig({ ...config, enableFreeDelivery: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer"
                  />
                </div>
                {config.enableFreeDelivery && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Free Delivery Above (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={paiseToRupees(config.freeDeliveryAbovePaise)}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            freeDeliveryAbovePaise: Math.round((Number(e.target.value) || 0) * 100),
                          })
                        }
                        className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 font-bold"
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.freeDeliveryRequiresEligibleProduct}
                        onChange={(e) =>
                          setConfig({ ...config, freeDeliveryRequiresEligibleProduct: e.target.checked })
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span>Require Free-Delivery Eligible Flag on Product</span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. DELIVERY CALCULATOR (SIMULATOR) */}
          {activeSubTab === 'calculator' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleRunSimulation}
                className="xl:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4 text-xs"
              >
                <div className="border-b border-slate-100 pb-2.5">
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                    Test Automatic Product Pricing
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Simulates exact backend integer-paise math against active vehicles and current rules
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={simWeightKg}
                      onChange={(e) => setSimWeightKg(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Length (cm)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={simLengthCm}
                      onChange={(e) => setSimLengthCm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Width (cm)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={simWidthCm}
                      onChange={(e) => setSimWidthCm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Height (cm)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={simHeightCm}
                      onChange={(e) => setSimHeightCm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      value={simQty}
                      onChange={(e) => setSimQty(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Road Distance (km)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={simDistanceKm}
                      onChange={(e) => setSimDistanceKm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Cart Value (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={simCartValue}
                      onChange={(e) => setSimCartValue(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Handling Fee (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={simHandlingRupees}
                      onChange={(e) => setSimHandlingRupees(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Delivery Class</label>
                    <select
                      value={simClass}
                      onChange={(e) => setSimClass(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    >
                      <option value="automatic">Automatic</option>
                      <option value="small">Small</option>
                      <option value="medium">Medium</option>
                      <option value="heavy">Heavy</option>
                      <option value="oversized">Oversized</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Pricing Override</label>
                    <select
                      value={simOverride}
                      onChange={(e) => setSimOverride(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    >
                      <option value="automatic">Automatic</option>
                      <option value="free_delivery">Free Delivery Eligible</option>
                      <option value="manual_quotation">Manual Quotation</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simIsFragile}
                    onChange={(e) => setSimIsFragile(e.target.checked)}
                    className="w-4 h-4 accent-[#1A56DB]"
                  />
                  <span>Fragile / Special Handling</span>
                </label>

                <button
                  type="submit"
                  disabled={simLoading}
                  className="w-full h-10 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-extrabold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Calculator className="w-4 h-4" />
                  <span>{simLoading ? 'Calculating...' : 'Run Delivery Simulation'}</span>
                </button>
              </form>

              <div className="xl:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4 text-xs">
                <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                    Simulation Output
                  </h3>
                  {simResult?.selectedVehicle && (
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1A56DB] border border-blue-200 font-black text-[10.5px]">
                      Selected: {simResult.selectedVehicle.name}
                      {simResult.selectedVehicle.tripCount > 1 ? ` (${simResult.selectedVehicle.tripCount} trips)` : ''}
                    </span>
                  )}
                </div>

                {simError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                    {simError}
                  </div>
                )}

                {simResult && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Actual Weight</span>
                        <strong className="text-sm font-black text-slate-900">{simResult.metrics.totalActualWeightKg} kg</strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Volumetric Weight</span>
                        <strong className="text-sm font-black text-slate-900">{simResult.metrics.totalVolumetricWeightKg} kg</strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[10px] text-slate-500 block">Cargo Volume</span>
                        <strong className="text-sm font-black text-slate-900">
                          {Math.round(simResult.metrics.totalCargoVolumeCm3).toLocaleString()} cm³
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                        <span className="text-[10px] text-blue-700 font-bold block">Chargeable Weight</span>
                        <strong className="text-sm font-black text-[#1A56DB]">{simResult.metrics.chargeableWeightKg} kg</strong>
                      </div>
                    </div>

                    {simResult.requiresManualQuotation ? (
                      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold">
                        Manual Quotation Required: {simResult.manualQuotationReason}
                      </div>
                    ) : (
                      <div className="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Distance Charge</span>
                          <strong className="text-slate-900">₹{paiseToRupees(simResult.chargesPaise.distanceChargePaise)}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Weight Surcharge</span>
                          <strong className="text-slate-900">₹{paiseToRupees(simResult.chargesPaise.weightChargePaise)}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Additional Fees (Handling + Packaging + Size)</span>
                          <strong className="text-slate-900">
                            ₹
                            {paiseToRupees(
                              simResult.chargesPaise.handlingChargePaise +
                                simResult.chargesPaise.packagingChargePaise +
                                simResult.chargesPaise.sizeSurchargePaise +
                                simResult.chargesPaise.overrideAdjustmentPaise
                            )}
                          </strong>
                        </div>
                        <div className="flex justify-between pt-2 border-t border-slate-200 text-sm">
                          <span className="font-bold text-slate-900">Final Delivery Charge</span>
                          <strong className="font-black text-[#1A56DB]">
                            ₹{paiseToRupees(simResult.chargesPaise.finalDeliveryChargePaise)}
                          </strong>
                        </div>
                        <div className="flex justify-between text-base">
                          <span className="font-black text-slate-900">Grand Total Payable</span>
                          <strong className="font-black text-emerald-700">
                            ₹{paiseToRupees(simResult.chargesPaise.totalPayablePaise).toLocaleString('en-IN')}
                          </strong>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* 5. MANUAL QUOTATIONS */}
          {activeSubTab === 'quotations' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                  Manual Delivery Quotations (Oversized &amp; Custom Loads)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Quote exact delivery fees for customer requests that require custom dispatch. Customers confirm your quoted fee before checkout payment.
                </p>
              </div>

              {manualQuotes.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No manual quotation requests at the moment.
                </div>
              ) : (
                <div className="space-y-3">
                  {manualQuotes.map((q) => (
                    <div key={q.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-black text-[#1A56DB]">{q.quoteNumber}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800">
                              {q.status}
                            </span>
                          </div>
                          <p className="text-slate-700 font-bold mt-1">
                            {q.customerName || 'Guest'} • {q.customerPhone || 'N/A'} • {q.deliveryAddress}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {q.roadDistanceKm} km • {q.totalActualWeightKg} kg actual / {q.chargeableWeightKg} kg chargeable • {q.manualReason || 'Special dispatch'}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-slate-500 block">Order Subtotal</span>
                          <strong className="text-sm font-black text-slate-900">
                            ₹{paiseToRupees(q.subtotalPaise).toLocaleString('en-IN')}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200">
                        <input
                          type="number"
                          min="0"
                          placeholder={`Quoted Fee ₹ (Current: ${paiseToRupees(q.manualQuotedChargePaise ?? q.finalDeliveryChargePaise)})`}
                          value={quoteAmounts[q.id] ?? ''}
                          onChange={(e) => setQuoteAmounts((p) => ({ ...p, [q.id]: e.target.value }))}
                          className="h-9 px-3 rounded-xl bg-white border border-slate-300 font-bold w-full sm:w-48"
                        />
                        <input
                          type="text"
                          placeholder="Vehicle / dispatch note for customer..."
                          value={quoteNotes[q.id] ?? ''}
                          onChange={(e) => setQuoteNotes((p) => ({ ...p, [q.id]: e.target.value }))}
                          className="h-9 px-3 rounded-xl bg-white border border-slate-300 flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendManualQuote(q.id)}
                          disabled={quotingId === q.id}
                          className="h-9 px-4 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold cursor-pointer shrink-0"
                        >
                          {quotingId === q.id ? 'Saving...' : 'Send Quote'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. DELIVERY ORDERS */}
          {activeSubTab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                  Delivery Orders &amp; Verified Shipping Snapshots ({deliveryOrders.length})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Manage dispatch status and inspect immutable vehicle, distance, weight, and charge snapshots locked at checkout.
                </p>
              </div>

              {deliveryOrders.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No delivery orders recorded yet.</div>
              ) : (
                <div className="space-y-3">
                  {deliveryOrders.slice(0, 40).map((ord) => {
                    const snap = ord.deliveryBreakdown || null;
                    return (
                      <div key={ord.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-black text-[#1A56DB]">#{ord.orderId}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800">
                                {ord.orderStatus}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-700">
                                Delivery Fee: ₹{Number(ord.deliveryFee || 0)}
                              </span>
                            </div>
                            <p className="font-bold text-slate-900 mt-1">
                              {ord.customerName} ({ord.phone})
                            </p>
                            <p className="text-[11px] text-slate-500">{ord.address}</p>
                            {snap && (
                              <p className="text-[11px] text-slate-600 mt-1 font-mono">
                                Vehicle: {snap.selectedVehicleName || 'Auto'} • {snap.roadDistanceKm} km ({snap.distanceSource || 'road'}) • Actual: {snap.totalActualWeightKg} kg • Chargeable: {snap.chargeableWeightKg} kg
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={ord.orderStatus}
                              disabled={updatingOrderId === ord.orderId}
                              onChange={(e) => handleUpdateOrderStatus(ord.orderId, e.target.value)}
                              className="h-9 px-3 rounded-xl bg-white border border-slate-300 font-bold text-slate-900 cursor-pointer"
                            >
                              <option value="Confirmed">Confirmed</option>
                              <option value="Packed">Packed</option>
                              <option value="Shipped">Shipped</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Vehicle Modal */}
      {vehicleModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">
                {vehicleForm.id ? 'Edit Delivery Vehicle' : 'Add Custom Delivery Vehicle'}
              </h3>
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Vehicle Name *</label>
                  <input
                    type="text"
                    required
                    value={vehicleForm.name}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, name: e.target.value })}
                    placeholder="e.g. Electric Cargo Van"
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Category</label>
                  <select
                    value={vehicleForm.vehicleCategory}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleCategory: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  >
                    <option value="bike">Bike / Scooter</option>
                    <option value="auto">Auto / E-Rickshaw</option>
                    <option value="mini_truck">Mini Truck</option>
                    <option value="custom">Custom Vehicle</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Max Payload Weight (kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={vehicleForm.maxPayloadWeightKg}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, maxPayloadWeightKg: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Usable Cargo Volume (cm³)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={vehicleForm.usableCargoVolumeCm3}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, usableCargoVolumeCm3: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-3 gap-2">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Cargo Length (cm)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={vehicleForm.cargoLengthCm}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, cargoLengthCm: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Cargo Width (cm)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={vehicleForm.cargoWidthCm}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, cargoWidthCm: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Cargo Height (cm)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={vehicleForm.cargoHeightCm}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, cargoHeightCm: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Base Delivery Charge (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={vehicleForm.baseChargeRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, baseChargeRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Included Distance (km)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={vehicleForm.includedDistanceKm}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, includedDistanceKm: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Additional Rate (₹/km)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    required
                    value={vehicleForm.additionalPerKmRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, additionalPerKmRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Included Weight (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={vehicleForm.includedChargeableWeightKg}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, includedChargeableWeightKg: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Extra Weight Rate (₹/kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    required
                    value={vehicleForm.additionalWeightPerKgRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, additionalWeightPerKgRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Vehicle Handling Fee (₹, optional)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={vehicleForm.vehicleHandlingChargeRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleHandlingChargeRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vehicleForm.roundTripEnabled}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, roundTripEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#1A56DB]"
                  />
                  <span>Enable Round-Trip Distance Pricing</span>
                </label>
                {vehicleForm.roundTripEnabled && (
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Round-Trip Multiplier (e.g. 2)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      value={vehicleForm.roundTripMultiplier}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, roundTripMultiplier: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                )}
                <label className="flex items-center gap-2 font-semibold text-emerald-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vehicleForm.capacityConfirmedByAdmin}
                    onChange={(e) =>
                      setVehicleForm({ ...vehicleForm, capacityConfirmedByAdmin: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>I confirm actual safe payload &amp; cargo dimensions</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vehicleForm.isActive}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, isActive: e.target.checked })}
                    className="w-4 h-4 accent-[#1A56DB]"
                  />
                  <span>Vehicle Active</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setVehicleModalOpen(false)}
                  className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVehicle}
                  className="h-9 px-5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold cursor-pointer"
                >
                  {savingVehicle ? 'Saving...' : 'Save Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
