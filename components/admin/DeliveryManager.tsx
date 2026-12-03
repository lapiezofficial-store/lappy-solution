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
import {
  CustomerLocationRecord,
  DEFAULT_BASE_PER_KM_CONFIG,
  DEFAULT_DELIVERY_SETTINGS,
  DeliveryPricingModel,
  DeliverySettings,
} from '@/lib/deliveryCalculator';

type DeliverySubTab =
  | 'general'
  | 'pricing'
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

  const [config, setConfig] = useState<SmartDeliveryConfigInput>(DEFAULT_SMART_CONFIG);
  const [rateSettings, setRateSettings] = useState<DeliverySettings>(DEFAULT_DELIVERY_SETTINGS);
  const [vehicles, setVehicles] = useState<DeliveryVehicleInput[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [locations, setLocations] = useState<CustomerLocationRecord[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [vehicleForm, setVehicleForm] = useState({ ...EMPTY_VEHICLE_FORM });
  const [savingVehicle, setSavingVehicle] = useState(false);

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

  const [quoteAmounts, setQuoteAmounts] = useState<Record<string, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<string, string>>({});
  const [quotingId, setQuotingId] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [cfgRes, rateRes, vehRes, qRes, ordRes, locRes] = await Promise.all([
        adminFetch('/api/delivery/smart-config'),
        adminFetch('/api/delivery/rates'),
        adminFetch('/api/delivery/vehicles'),
        adminFetch('/api/delivery/quote'),
        adminFetch('/api/cms/orders'),
        adminFetch('/api/customer/location'),
      ]);

      if (cfgRes.ok) {
        const d = await cfgRes.json();
        if (d.config) setConfig(d.config);
      }
      if (rateRes.ok) {
        const d = await rateRes.json();
        if (d.settings) {
          setRateSettings({
            ...DEFAULT_DELIVERY_SETTINGS,
            ...d.settings,
            basePerKmConfig: {
              ...DEFAULT_BASE_PER_KM_CONFIG,
              ...(d.settings.basePerKmConfig || {}),
            },
            slabs:
              Array.isArray(d.settings.slabs) && d.settings.slabs.length > 0
                ? d.settings.slabs
                : DEFAULT_DELIVERY_SETTINGS.slabs,
          });
        }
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
      setBanner({ type: 'err', text: e?.message || 'Failed to load delivery settings.' });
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
      const syncedRates: DeliverySettings = {
        ...rateSettings,
        enabled: config.enabled,
        enableFreeDelivery: config.enableFreeDelivery,
        freeDeliveryAbove: Math.round((config.freeDeliveryAbovePaise || 0) / 100),
        storeCoordinates: {
          lat: config.storeLat,
          lng: config.storeLng,
          address: config.storeAddress,
        },
      };

      const [smartRes, ratesRes] = await Promise.all([
        adminFetch('/api/delivery/smart-config', {
          method: 'POST',
          body: JSON.stringify(config),
        }),
        adminFetch('/api/delivery/rates', {
          method: 'POST',
          body: JSON.stringify(syncedRates),
        }),
      ]);

      const smartData = await smartRes.json();
      const ratesData = await ratesRes.json();

      if (smartRes.ok && smartData.success && ratesRes.ok && ratesData.success) {
        setConfig(smartData.config);
        if (ratesData.settings) setRateSettings(ratesData.settings);
        setBanner({ type: 'ok', text: 'Changes saved.' });
        showToast('Delivery settings saved.');
        if (updateDeliverySettingsInStore) {
          await updateDeliverySettingsInStore(syncedRates).catch(() => {});
        }
        broadcastCmsUpdate('delivery');
      } else {
        setBanner({
          type: 'err',
          text: smartData.error || ratesData.error || 'Failed to save settings.',
        });
      }
    } catch (e: any) {
      setBanner({ type: 'err', text: e?.message || 'Failed to save settings.' });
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
        showToast(isEdit ? 'Vehicle updated.' : 'Vehicle added.');
        await loadAll();
      } else {
        setBanner({ type: 'err', text: data.error || 'Failed to save vehicle.' });
      }
    } catch (e: any) {
      setBanner({ type: 'err', text: e?.message || 'Failed to save vehicle.' });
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
    if (!confirm(`Delete "${v.name}"?`)) return;
    try {
      const res = await adminFetch(`/api/delivery/vehicles?id=${encodeURIComponent(v.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        await loadAll();
        showToast(`${v.name} deleted.`);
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
          setSimError(data.simulation.errorMessage || 'Unable to calculate delivery fee.');
        }
      } else {
        setSimError(data.error || 'Calculation failed.');
      }
    } catch (err: any) {
      setSimError(err?.message || 'Calculation failed.');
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
      setBanner({ type: 'err', text: 'Enter a valid delivery charge in INR.' });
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
        showToast('Quotation sent.');
        await loadAll();
      } else {
        setBanner({ type: 'err', text: data.error || 'Failed to send quotation.' });
      }
    } catch (e: any) {
      setBanner({ type: 'err', text: e?.message || 'Failed to send quotation.' });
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
        showToast(`Order #${orderId} updated.`);
        await loadAll();
      }
    } catch {} finally {
      setUpdatingOrderId(null);
    }
  };

  const pricingModel: DeliveryPricingModel = rateSettings.pricingModel || 'base_per_km';
  const baseCfg = rateSettings.basePerKmConfig || DEFAULT_BASE_PER_KM_CONFIG;

  const setPricingModel = (mode: DeliveryPricingModel) => {
    setRateSettings((prev) => ({ ...prev, pricingModel: mode }));
  };

  const updateBaseCfg = (patch: Partial<typeof baseCfg>) => {
    setRateSettings((prev) => ({
      ...prev,
      basePerKmConfig: {
        ...(prev.basePerKmConfig || DEFAULT_BASE_PER_KM_CONFIG),
        ...patch,
      },
    }));
  };

  const updateSlab = (index: number, patch: Record<string, any>) => {
    setRateSettings((prev) => ({
      ...prev,
      slabs: prev.slabs.map((s, idx) => (idx === index ? { ...s, ...patch } : s)),
    }));
  };

  const addSlab = () => {
    setRateSettings((prev) => {
      const lastMax = prev.slabs.reduce((m, s) => Math.max(m, Number(s.maxKm) || 0), 0);
      return {
        ...prev,
        slabs: [
          ...prev.slabs,
          {
            id: `slab-${Date.now()}`,
            name: 'Area Zone',
            minKm: lastMax,
            maxKm: lastMax + 5,
            price: 60,
            estimatedTime: '1 - 2 hours',
          },
        ],
      };
    });
  };

  const removeSlab = (index: number) => {
    setRateSettings((prev) => ({
      ...prev,
      slabs: prev.slabs.filter((_, idx) => idx !== index),
    }));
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
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'general', label: 'Store Location', icon: MapPin },
    { id: 'pricing', label: 'Delivery Pricing', icon: SlidersHorizontal },
    { id: 'vehicles', label: 'Vehicle Pricing', icon: Truck, badge: vehicles.length },
    { id: 'rules', label: 'Weight & Size', icon: Scale },
    { id: 'calculator', label: 'Pricing Preview', icon: Calculator },
    {
      id: 'quotations',
      label: 'Manual Quotations',
      icon: ClipboardCheck,
      badge: manualQuotes.filter((q) => q.status === 'MANUAL_REQUESTED').length || undefined,
    },
    { id: 'orders', label: 'Delivery Orders', icon: PackageCheck, badge: deliveryOrders.length },
  ];

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
          Delivery Settings
        </h2>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={loadAll}
            disabled={isLoading}
            className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleSaveConfig}
            disabled={isSavingConfig}
            className="h-9 px-4 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSavingConfig ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-2 shadow-2xs space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSubTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-[#1A56DB] font-bold'
                    : 'hover:bg-slate-50 text-slate-700 font-medium'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#1A56DB]' : 'text-slate-500'}`} />
                  <span className="text-xs truncate">{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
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

        {/* Content */}
        <div className="lg:col-span-9 space-y-5">
          {/* 1. STORE LOCATION */}
          {activeSubTab === 'general' && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-slate-900">Store Location</h3>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.enabled}
                      onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                      className="w-4 h-4 accent-[#1A56DB]"
                    />
                    <span>Delivery Active</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Latitude</label>
                    <input
                      type="number"
                      step="0.0001"
                      value={config.storeLat}
                      onChange={(e) => setConfig({ ...config, storeLat: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Longitude</label>
                    <input
                      type="number"
                      step="0.0001"
                      value={config.storeLng}
                      onChange={(e) => setConfig({ ...config, storeLng: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="font-semibold text-slate-700 block mb-1">Store Address</label>
                    <input
                      type="text"
                      value={config.storeAddress}
                      onChange={(e) => setConfig({ ...config, storeAddress: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Quote Validity (Minutes)</label>
                    <input
                      type="number"
                      min="5"
                      max="180"
                      value={config.quoteTtlMinutes}
                      onChange={(e) => setConfig({ ...config, quoteTtlMinutes: Number(e.target.value) || 20 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <span className="font-semibold text-slate-900">Allow Multiple Trips</span>
                    <input
                      type="checkbox"
                      checked={config.allowMultiTrip}
                      onChange={(e) => setConfig({ ...config, allowMultiTrip: e.target.checked })}
                      className="w-4 h-4 accent-[#1A56DB]"
                    />
                  </label>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-3">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
                  <Navigation className="w-4 h-4 text-[#1A56DB]" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Customer Locations ({locations.length})
                  </h4>
                </div>
                {locations.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No locations yet</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto">
                    {locations.slice(0, 12).map((loc) => (
                      <div key={loc.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex justify-between gap-2">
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

          {/* 2. DELIVERY PRICING (ONLY ACTIVE MODE FIELDS) */}
          {activeSubTab === 'pricing' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Delivery Pricing</h3>
                <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1 text-xs font-semibold">
                  {(
                    [
                      { id: 'base_per_km', label: 'Per Kilometre' },
                      { id: 'slabs', label: 'Distance Slabs' },
                      { id: 'fixed', label: 'Fixed Charge' },
                    ] as Array<{ id: DeliveryPricingModel; label: string }>
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPricingModel(mode.id)}
                      className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                        pricingModel === mode.id
                          ? 'bg-white text-[#1A56DB] shadow-xs font-bold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {pricingModel === 'base_per_km' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Included Distance (km)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={baseCfg.baseKm}
                      onChange={(e) => updateBaseCfg({ baseKm: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Base Charge (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={baseCfg.baseCharge}
                      onChange={(e) => updateBaseCfg({ baseCharge: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Rate per km (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={baseCfg.perKmRate}
                      onChange={(e) => updateBaseCfg({ perKmRate: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Order Discount Above (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={baseCfg.highOrderMinAmount}
                      onChange={(e) => updateBaseCfg({ highOrderMinAmount: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Order Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={baseCfg.highOrderDiscount}
                      onChange={(e) => updateBaseCfg({ highOrderDiscount: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                </div>
              )}

              {pricingModel === 'slabs' && (
                <div className="space-y-3">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={addSlab}
                      className="h-8 px-3 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Slab</span>
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {rateSettings.slabs.map((slab, idx) => (
                      <div
                        key={slab.id || idx}
                        className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="sm:col-span-4">
                          <label className="font-semibold text-slate-700 block mb-1">Zone Name</label>
                          <input
                            type="text"
                            value={slab.name}
                            onChange={(e) => updateSlab(idx, { name: e.target.value })}
                            className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="font-semibold text-slate-700 block mb-1">Min km</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={slab.minKm}
                            onChange={(e) => updateSlab(idx, { minKm: Number(e.target.value) || 0 })}
                            className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="font-semibold text-slate-700 block mb-1">Max km</label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={slab.maxKm}
                            onChange={(e) => updateSlab(idx, { maxKm: Number(e.target.value) || 0 })}
                            className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="font-semibold text-slate-700 block mb-1">Charge (₹)</label>
                          <input
                            type="number"
                            min="0"
                            value={slab.price}
                            onChange={(e) => updateSlab(idx, { price: Number(e.target.value) || 0 })}
                            className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeSlab(idx)}
                            disabled={rateSettings.slabs.length <= 1}
                            className="h-9 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {pricingModel === 'fixed' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Fixed Delivery Charge (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={baseCfg.baseCharge}
                      onChange={(e) => updateBaseCfg({ baseCharge: Number(e.target.value) || 0 })}
                      className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.enableFreeDelivery}
                    onChange={(e) => setConfig({ ...config, enableFreeDelivery: e.target.checked })}
                    className="w-4 h-4 accent-[#1A56DB]"
                  />
                  <span>Enable Free Delivery Threshold</span>
                </label>
                {config.enableFreeDelivery && (
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-700">Free Above (₹)</span>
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
                      className="w-32 h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 3. VEHICLE PRICING */}
          {activeSubTab === 'vehicles' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Vehicle Pricing</h3>
                <button
                  type="button"
                  onClick={openNewVehicle}
                  className="h-9 px-3.5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Vehicle</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {vehicles.map((v) => (
                  <div
                    key={v.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      v.isActive ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-slate-900 text-sm">{v.name}</h4>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              v.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {v.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Max {v.maxPayloadWeightKg} kg • {v.cargoLengthCm}×{v.cargoWidthCm}×{v.cargoHeightCm} cm
                        </p>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditVehicle(v)}
                          title="Edit"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-[#1A56DB] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleVehicleActive(v)}
                          title={v.isActive ? 'Deactivate' : 'Activate'}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-amber-700 cursor-pointer"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteVehicle(v)}
                          title="Delete"
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <div>
                        <span className="text-slate-500 block">Base Charge</span>
                        <strong className="text-slate-900">
                          ₹{paiseToRupees(v.baseChargePaise)} ({v.includedDistanceKm} km)
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Rate per km</span>
                        <strong className="text-slate-900">₹{paiseToRupees(v.additionalPerKmPaise)}/km</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Included Weight</span>
                        <strong className="text-slate-900">{v.includedChargeableWeightKg} kg</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Extra Weight</span>
                        <strong className="text-slate-900">₹{paiseToRupees(v.additionalWeightPerKgPaise)}/kg</strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] pt-1">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          v.capacityConfirmedByAdmin ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {v.capacityConfirmedByAdmin ? 'Capacity Confirmed' : 'Confirm Capacity'}
                      </span>
                      {v.roundTripEnabled && (
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1A56DB] font-semibold">
                          Round-Trip ×{v.roundTripMultiplier}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. WEIGHT & SIZE */}
          {activeSubTab === 'rules' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Weight &amp; Size</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Volumetric Divisor</label>
                  <input
                    type="number"
                    min="100"
                    value={config.volumetricDivisor}
                    onChange={(e) => setConfig({ ...config, volumetricDivisor: Number(e.target.value) || 5000 })}
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Packaging Charge (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.packagingChargePaise)}
                    onChange={(e) =>
                      setConfig({ ...config, packagingChargePaise: Math.round((Number(e.target.value) || 0) * 100) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Fragile Handling Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.fragileHandlingChargePaise)}
                    onChange={(e) =>
                      setConfig({ ...config, fragileHandlingChargePaise: Math.round((Number(e.target.value) || 0) * 100) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Special Handling Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.specialHandlingChargePaise)}
                    onChange={(e) =>
                      setConfig({ ...config, specialHandlingChargePaise: Math.round((Number(e.target.value) || 0) * 100) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Oversized Surcharge (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={paiseToRupees(config.explicitSizeSurchargePaise)}
                    onChange={(e) =>
                      setConfig({ ...config, explicitSizeSurchargePaise: Math.round((Number(e.target.value) || 0) * 100) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <strong className="text-slate-900">Missing Shipping Data</strong>
                  <select
                    value={config.missingShippingPolicy}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        missingShippingPolicy: e.target.value === 'admin_fallback' ? 'admin_fallback' : 'block',
                      })
                    }
                    className="h-9 px-3 rounded-xl bg-white border border-slate-300 font-semibold text-slate-900"
                  >
                    <option value="block">Require Product Data</option>
                    <option value="admin_fallback">Use Fallback Dimensions</option>
                  </select>
                </div>

                {config.missingShippingPolicy === 'admin_fallback' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Weight (kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={config.fallbackWeightKg ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackWeightKg: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Length (cm)</label>
                      <input
                        type="number"
                        min="1"
                        value={config.fallbackLengthCm ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackLengthCm: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Width (cm)</label>
                      <input
                        type="number"
                        min="1"
                        value={config.fallbackWidthCm ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackWidthCm: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Height (cm)</label>
                      <input
                        type="number"
                        min="1"
                        value={config.fallbackHeightCm ?? ''}
                        onChange={(e) => setConfig({ ...config, fallbackHeightCm: Number(e.target.value) || null })}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 font-semibold"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                <label className="flex items-center justify-between cursor-pointer">
                  <strong className="text-slate-900">Free Delivery Above Order Value</strong>
                  <input
                    type="checkbox"
                    checked={config.enableFreeDelivery}
                    onChange={(e) => setConfig({ ...config, enableFreeDelivery: e.target.checked })}
                    className="w-4 h-4 accent-[#1A56DB]"
                  />
                </label>
                {config.enableFreeDelivery && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Minimum Order Value (₹)</label>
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
                        className="w-full h-9 px-3 rounded-lg bg-white border border-slate-200 font-semibold"
                      />
                    </div>
                    <label className="flex items-center gap-2 pt-5 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.freeDeliveryRequiresEligibleProduct}
                        onChange={(e) =>
                          setConfig({ ...config, freeDeliveryRequiresEligibleProduct: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#1A56DB]"
                      />
                      <span>Require Eligible Products Only</span>
                    </label>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. PRICING PREVIEW */}
          {activeSubTab === 'calculator' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              <form
                onSubmit={handleRunSimulation}
                className="xl:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4 text-xs"
              >
                <div className="border-b border-slate-100 pb-2.5">
                  <h3 className="text-sm font-bold text-slate-900">Pricing Preview</h3>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.01"
                      value={simWeightKg}
                      onChange={(e) => setSimWeightKg(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Length (cm)</label>
                    <input
                      type="number"
                      min="1"
                      value={simLengthCm}
                      onChange={(e) => setSimLengthCm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Width (cm)</label>
                    <input
                      type="number"
                      min="1"
                      value={simWidthCm}
                      onChange={(e) => setSimWidthCm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Height (cm)</label>
                    <input
                      type="number"
                      min="1"
                      value={simHeightCm}
                      onChange={(e) => setSimHeightCm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Quantity</label>
                    <input
                      type="number"
                      min="1"
                      value={simQty}
                      onChange={(e) => setSimQty(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Distance (km)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={simDistanceKm}
                      onChange={(e) => setSimDistanceKm(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Order Total (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={simCartValue}
                      onChange={(e) => setSimCartValue(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Handling (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={simHandlingRupees}
                      onChange={(e) => setSimHandlingRupees(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Delivery Class</label>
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
                    <label className="font-semibold text-slate-700 block mb-1">Pricing Override</label>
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
                  <span>Fragile Handling</span>
                </label>

                <button
                  type="submit"
                  disabled={simLoading}
                  className="w-full h-10 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Calculator className="w-4 h-4" />
                  <span>{simLoading ? 'Calculating...' : 'Calculate'}</span>
                </button>
              </form>

              <div className="xl:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4 text-xs">
                <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">Estimate</h3>
                  {simResult?.selectedVehicle && (
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1A56DB] font-semibold text-[11px]">
                      {simResult.selectedVehicle.name}
                      {simResult.selectedVehicle.tripCount > 1 ? ` (${simResult.selectedVehicle.tripCount} trips)` : ''}
                    </span>
                  )}
                </div>

                {simError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                    {simError}
                  </div>
                )}

                {simResult && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[11px] text-slate-500 block">Actual Weight</span>
                        <strong className="text-sm font-bold text-slate-900">{simResult.metrics.totalActualWeightKg} kg</strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[11px] text-slate-500 block">Volumetric</span>
                        <strong className="text-sm font-bold text-slate-900">{simResult.metrics.totalVolumetricWeightKg} kg</strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-[11px] text-slate-500 block">Cargo Volume</span>
                        <strong className="text-sm font-bold text-slate-900">
                          {Math.round(simResult.metrics.totalCargoVolumeCm3).toLocaleString()} cm³
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
                        <span className="text-[11px] text-blue-700 font-semibold block">Chargeable</span>
                        <strong className="text-sm font-bold text-[#1A56DB]">{simResult.metrics.chargeableWeightKg} kg</strong>
                      </div>
                    </div>

                    {simResult.requiresManualQuotation ? (
                      <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                        Manual Quotation Required: {simResult.manualQuotationReason}
                      </div>
                    ) : (
                      <div className="space-y-2 p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Distance Charge</span>
                          <strong className="text-slate-900">₹{paiseToRupees(simResult.chargesPaise.distanceChargePaise)}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Weight Charge</span>
                          <strong className="text-slate-900">₹{paiseToRupees(simResult.chargesPaise.weightChargePaise)}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Handling &amp; Packaging</span>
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
                          <span className="font-bold text-slate-900">Delivery Charge</span>
                          <strong className="font-bold text-[#1A56DB]">
                            ₹{paiseToRupees(simResult.chargesPaise.finalDeliveryChargePaise)}
                          </strong>
                        </div>
                        <div className="flex justify-between text-base">
                          <span className="font-bold text-slate-900">Total Payable</span>
                          <strong className="font-bold text-emerald-700">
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

          {/* 6. MANUAL QUOTATIONS */}
          {activeSubTab === 'quotations' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Manual Quotations</h3>
              </div>

              {manualQuotes.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No manual quotations</div>
              ) : (
                <div className="space-y-3">
                  {manualQuotes.map((q) => (
                    <div key={q.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-[#1A56DB]">{q.quoteNumber}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              {q.status}
                            </span>
                          </div>
                          <p className="text-slate-700 font-semibold mt-1">
                            {q.customerName || 'Guest'} • {q.customerPhone || 'N/A'} • {q.deliveryAddress}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {q.roadDistanceKm} km • {q.totalActualWeightKg} kg • {q.manualReason || 'Custom quote'}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-[11px] text-slate-500 block">Subtotal</span>
                          <strong className="text-sm font-bold text-slate-900">
                            ₹{paiseToRupees(q.subtotalPaise).toLocaleString('en-IN')}
                          </strong>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200">
                        <input
                          type="number"
                          min="0"
                          placeholder={`Fee ₹ (${paiseToRupees(q.manualQuotedChargePaise ?? q.finalDeliveryChargePaise)})`}
                          value={quoteAmounts[q.id] ?? ''}
                          onChange={(e) => setQuoteAmounts((p) => ({ ...p, [q.id]: e.target.value }))}
                          className="h-9 px-3 rounded-xl bg-white border border-slate-300 font-semibold w-full sm:w-44"
                        />
                        <input
                          type="text"
                          placeholder="Delivery note"
                          value={quoteNotes[q.id] ?? ''}
                          onChange={(e) => setQuoteNotes((p) => ({ ...p, [q.id]: e.target.value }))}
                          className="h-9 px-3 rounded-xl bg-white border border-slate-300 flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendManualQuote(q.id)}
                          disabled={quotingId === q.id}
                          className="h-9 px-4 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-semibold cursor-pointer shrink-0"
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

          {/* 7. DELIVERY ORDERS */}
          {activeSubTab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-2xs space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">
                  Delivery Orders ({deliveryOrders.length})
                </h3>
              </div>

              {deliveryOrders.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">No orders yet</div>
              ) : (
                <div className="space-y-3">
                  {deliveryOrders.slice(0, 40).map((ord) => {
                    const snap = ord.deliveryBreakdown || null;
                    return (
                      <div key={ord.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-bold text-[#1A56DB]">#{ord.orderId}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                                {ord.orderStatus}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-slate-200 text-slate-700">
                                Delivery: ₹{Number(ord.deliveryFee || 0)}
                              </span>
                            </div>
                            <p className="font-semibold text-slate-900 mt-1">
                              {ord.customerName} ({ord.phone})
                            </p>
                            <p className="text-[11px] text-slate-500">{ord.address}</p>
                            {snap && (
                              <p className="text-[11px] text-slate-600 mt-1">
                                {snap.selectedVehicleName || 'Auto'} • {snap.roadDistanceKm} km • {snap.chargeableWeightKg} kg
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={ord.orderStatus}
                              disabled={updatingOrderId === ord.orderId}
                              onChange={(e) => handleUpdateOrderStatus(ord.orderId, e.target.value)}
                              className="h-9 px-3 rounded-xl bg-white border border-slate-300 font-semibold text-slate-900 cursor-pointer"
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
              <h3 className="text-base font-bold text-slate-900">
                {vehicleForm.id ? 'Edit Vehicle' : 'Add Vehicle'}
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
                  <label className="font-semibold text-slate-700 block mb-1">Vehicle Name</label>
                  <input
                    type="text"
                    required
                    value={vehicleForm.name}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, name: e.target.value })}
                    placeholder="Bike / Auto / Mini Truck"
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Category</label>
                  <select
                    value={vehicleForm.vehicleCategory}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleCategory: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  >
                    <option value="bike">Bike / Scooter</option>
                    <option value="auto">Auto / E-Rickshaw</option>
                    <option value="mini_truck">Mini Truck</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Max Payload (kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    required
                    value={vehicleForm.maxPayloadWeightKg}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, maxPayloadWeightKg: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Usable Cargo Volume (cm³)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={vehicleForm.usableCargoVolumeCm3}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, usableCargoVolumeCm3: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>

                <div className="sm:col-span-2 grid grid-cols-3 gap-2">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Length (cm)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={vehicleForm.cargoLengthCm}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, cargoLengthCm: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Width (cm)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={vehicleForm.cargoWidthCm}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, cargoWidthCm: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Height (cm)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={vehicleForm.cargoHeightCm}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, cargoHeightCm: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Base Charge (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={vehicleForm.baseChargeRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, baseChargeRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Included Distance (km)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={vehicleForm.includedDistanceKm}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, includedDistanceKm: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Rate per km (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    required
                    value={vehicleForm.additionalPerKmRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, additionalPerKmRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Included Weight (kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    required
                    value={vehicleForm.includedChargeableWeightKg}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, includedChargeableWeightKg: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Extra Weight Rate (₹/kg)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.25"
                    required
                    value={vehicleForm.additionalWeightPerKgRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, additionalWeightPerKgRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Handling Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={vehicleForm.vehicleHandlingChargeRupees}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleHandlingChargeRupees: e.target.value })}
                    className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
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
                  <span>Round-Trip Pricing</span>
                </label>
                {vehicleForm.roundTripEnabled && (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Round-Trip Multiplier</label>
                    <input
                      type="number"
                      step="0.1"
                      min="1"
                      value={vehicleForm.roundTripMultiplier}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, roundTripMultiplier: e.target.value })}
                      className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold"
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
                  <span>Confirm safe payload &amp; cargo capacity</span>
                </label>
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vehicleForm.isActive}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, isActive: e.target.checked })}
                    className="w-4 h-4 accent-[#1A56DB]"
                  />
                  <span>Active</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setVehicleModalOpen(false)}
                  className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVehicle}
                  className="h-9 px-5 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-semibold cursor-pointer"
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
