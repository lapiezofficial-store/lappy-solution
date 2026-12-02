'use client';

import React, { useState, useEffect } from 'react';
import { 
  MapPin, SlidersHorizontal, Truck, Clock, ShieldCheck, 
  Save, RefreshCw, CheckCircle2, AlertCircle, Users, 
  ExternalLink, ArrowRight, DollarSign, Navigation, Plus, Trash2 
} from 'lucide-react';
import {
  DeliverySettings,
  DeliverySlab,
  CustomerLocationRecord,
  DeliveryPricingModel,
  BasePerKmConfig,
  DEFAULT_BASE_PER_KM_CONFIG,
  computeDeliveryFeeFromSettings,
} from '@/lib/deliveryCalculator';
import { adminFetch, broadcastCmsUpdate } from '@/lib/adminApi';
import { useStore } from '@/context/StoreContext';

export const DeliveryManager: React.FC = () => {
  const { updateDeliverySettingsInStore, showToast } = useStore();
  const [settings, setSettings] = useState<DeliverySettings | null>(null);
  const [pricingModel, setPricingModel] = useState<DeliveryPricingModel>('base_per_km');
  const [baseConfig, setBaseConfig] = useState<BasePerKmConfig>({ ...DEFAULT_BASE_PER_KM_CONFIG });
  const [storeLat, setStoreLat] = useState<string>('24.1611');
  const [storeLng, setStoreLng] = useState<string>('83.8055');
  const [storeAddr, setStoreAddr] = useState<string>('Chiniya Road, Garhwa, Jharkhand - 822114');
  const [slabs, setSlabs] = useState<any[]>([]);
  const [enableFreeDelivery, setEnableFreeDelivery] = useState<boolean>(false);
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState<number | string>(0);
  const [locations, setLocations] = useState<CustomerLocationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Live Simulator State
  const [simKm, setSimKm] = useState('4.5');
  const [simOrderTotal, setSimOrderTotal] = useState('350');

  // Fetch settings & recent customer locations
  const fetchData = async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [ratesRes, locsRes] = await Promise.all([
        adminFetch('/api/delivery/rates'),
        adminFetch('/api/customer/location'),
      ]);

      if (ratesRes.ok) {
        const ratesData = await ratesRes.json();
        if (ratesData?.settings) {
          const s = ratesData.settings;
          setSettings(s);
          setPricingModel(s.pricingModel === 'slabs' ? 'slabs' : 'base_per_km');
          setBaseConfig({ ...DEFAULT_BASE_PER_KM_CONFIG, ...(s.basePerKmConfig || {}) });
          if (s.storeCoordinates) {
            setStoreLat(String(s.storeCoordinates.lat ?? '24.1611'));
            setStoreLng(String(s.storeCoordinates.lng ?? '83.8055'));
            setStoreAddr(s.storeCoordinates.address || 'Chiniya Road, Garhwa, Jharkhand - 822114');
          }
          setSlabs(s.slabs || []);
          setEnableFreeDelivery(Boolean(s.enableFreeDelivery));
          setFreeDeliveryAbove(s.freeDeliveryAbove ?? 0);
        }
      }

      if (locsRes.ok) {
        const locsData = await locsRes.json();
        if (Array.isArray(locsData?.locations)) {
          setLocations(locsData.locations);
        }
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Failed to load delivery settings');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // Only poll customer live locations every 20s; never auto-wipe distance slabs while admin is editing
    const interval = setInterval(async () => {
      try {
        const locsRes = await adminFetch('/api/customer/location');
        if (locsRes.ok) {
          const locsData = await locsRes.json();
          if (Array.isArray(locsData?.locations)) {
            setLocations(locsData.locations);
          }
        }
      } catch {}
    }, 20000);
    return () => clearInterval(interval);
  }, []);

  const handleSlabChange = (index: number, field: keyof DeliverySlab, value: any) => {
    const updated = [...slabs];
    updated[index] = { ...updated[index], [field]: value };
    setSlabs(updated);
  };

  const handleAddSlab = () => {
    const lastSlab = slabs[slabs.length - 1];
    const newMin = lastSlab ? (Number(lastSlab.maxKm) || 0) : 0;
    const newMax = newMin + 15;
    const newSlab: DeliverySlab = {
      id: `slab-${Date.now()}`,
      name: `Tier ${slabs.length + 1} (${newMin}-${newMax} km)`,
      minKm: newMin,
      maxKm: newMax,
      price: 100,
      estimatedTime: 'Same-Day Delivery',
      description: `Delivery between ${newMin} km and ${newMax} km`,
      popularAreas: [],
    };
    setSlabs([...slabs, newSlab]);
  };

  const handleDeleteSlab = (index: number) => {
    if (slabs.length <= 1) {
      alert('At least one delivery distance slab is required.');
      return;
    }
    const updated = slabs.filter((_, i) => i !== index);
    setSlabs(updated);
  };

  const handleSaveSettings = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    setErrorMessage('');

    try {
      const cleanSlabs: DeliverySlab[] = slabs.map((s, idx) => {
        const minVal = s.minKm === '' ? 0 : Math.max(0, Number(s.minKm) || 0);
        const rawMax = s.maxKm === '' ? minVal + 5 : Number(s.maxKm);
        const maxVal = Math.max(minVal, isNaN(rawMax) ? minVal + 5 : rawMax);
        const priceVal = s.price === '' ? 0 : Math.max(0, Number(s.price) || 0);
        return {
          ...s,
          minKm: minVal,
          maxKm: maxVal,
          price: priceVal,
          name: s.name?.trim() || `Tier ${idx + 1} (${minVal}-${maxVal} km)`,
        };
      });

      const cleanFreeAbove = enableFreeDelivery
        ? (freeDeliveryAbove === '' ? 10000 : Math.max(0, Number(freeDeliveryAbove) || 0))
        : 0;

      const cleanBaseConfig: BasePerKmConfig = {
        baseKm: Math.max(0, Number(baseConfig.baseKm) || 0),
        baseCharge: Math.max(0, Number(baseConfig.baseCharge) || 0),
        perKmRate: Math.max(0, Number(baseConfig.perKmRate) || 0),
        maxRadiusKm: Math.max(1, Number(baseConfig.maxRadiusKm) || 12),
        highOrderMinAmount: Math.max(0, Number(baseConfig.highOrderMinAmount) || 0),
        highOrderDiscount: Math.max(0, Number(baseConfig.highOrderDiscount) || 0),
      };

      const payload = {
        enabled: true,
        pricingModel,
        basePerKmConfig: cleanBaseConfig,
        storeCoordinates: {
          lat: Number(storeLat) || 24.1611,
          lng: Number(storeLng) || 83.8055,
          address: storeAddr.trim() || 'Chiniya Road, Garhwa, Jharkhand - 822114',
        },
        enableFreeDelivery: Boolean(enableFreeDelivery),
        freeDeliveryAbove: cleanFreeAbove,
        slabs: cleanSlabs,
      };

      const res = await adminFetch('/api/delivery/rates', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setSaveSuccess(true);
        if (data.settings) {
          const ds = data.settings;
          setSettings(ds);
          setPricingModel(ds.pricingModel === 'slabs' ? 'slabs' : 'base_per_km');
          setBaseConfig({ ...DEFAULT_BASE_PER_KM_CONFIG, ...(ds.basePerKmConfig || {}) });
          if (ds.storeCoordinates) {
            setStoreLat(String(ds.storeCoordinates.lat ?? '24.1611'));
            setStoreLng(String(ds.storeCoordinates.lng ?? '83.8055'));
            setStoreAddr(ds.storeCoordinates.address || 'Chiniya Road, Garhwa, Jharkhand - 822114');
          }
          setSlabs(ds.slabs || []);
          setEnableFreeDelivery(Boolean(ds.enableFreeDelivery));
          setFreeDeliveryAbove(ds.freeDeliveryAbove ?? 0);
        }
        if (updateDeliverySettingsInStore) {
          await updateDeliverySettingsInStore(payload);
        }
        broadcastCmsUpdate('delivery');
        broadcastCmsUpdate('settings');
        if (showToast) {
          showToast('Delivery rates saved & live updated!');
        }
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        setErrorMessage(data.error || 'Failed to save delivery rates');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'Failed to save settings');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner / Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Store Radius &amp; Delivery Rates
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
              Live Radius Active
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-xl">
            Customer distance is automatically computed via GPS from Garhwa Showroom (Chiniya Rd). Delivery fees are charged automatically per your radius chart below.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={fetchData}
            disabled={isLoading}
            className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={isSaving}
            className="h-9 px-4 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save Live Rates</span>
              </>
            )}
          </button>
        </div>
      </div>

      {saveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span>Delivery radius chart saved successfully! New rates are now active.</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Grid: 2 Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Pricing Model, Base/Per-Km, Slabs & Radius Controls (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Pricing Model Selector & Formula Card */}
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                  OSRM Road Distance Pricing Model
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Checkout par customer coordinates se road distance nikal kar automatic delivery fee calculate hoti hai
                </p>
              </div>
              <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold shrink-0">
                <button
                  type="button"
                  onClick={() => setPricingModel('base_per_km')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    pricingModel === 'base_per_km'
                      ? 'bg-[#1A56DB] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Model A: Base + Per Km
                </button>
                <button
                  type="button"
                  onClick={() => setPricingModel('slabs')}
                  className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                    pricingModel === 'slabs'
                      ? 'bg-[#1A56DB] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Model B: Distance Slabs
                </button>
              </div>
            </div>

            {/* Store Coordinates & Max Delivery Radius */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                  Max Radius Limit (km)
                </label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={baseConfig.maxRadiusKm}
                  onChange={(e) => setBaseConfig({ ...baseConfig, maxRadiusKm: Number(e.target.value) || 0 })}
                  className="w-full h-9 px-2.5 rounded-xl bg-amber-50/70 border border-amber-200 font-extrabold text-slate-900 focus:outline-none focus:border-[#1A56DB]"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                  Store Latitude
                </label>
                <input
                  type="text"
                  value={storeLat}
                  onChange={(e) => setStoreLat(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-800 focus:outline-none focus:border-[#1A56DB]"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                  Store Longitude
                </label>
                <input
                  type="text"
                  value={storeLng}
                  onChange={(e) => setStoreLng(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-800 focus:outline-none focus:border-[#1A56DB]"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                  Large Order Discount
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min="0"
                    value={baseConfig.highOrderDiscount}
                    onChange={(e) => setBaseConfig({ ...baseConfig, highOrderDiscount: Number(e.target.value) || 0 })}
                    className="w-1/2 h-9 px-2 rounded-xl bg-emerald-50/60 border border-emerald-200 font-bold text-emerald-900"
                    title="Discount in Rs"
                  />
                  <input
                    type="number"
                    min="0"
                    value={baseConfig.highOrderMinAmount}
                    onChange={(e) => setBaseConfig({ ...baseConfig, highOrderMinAmount: Number(e.target.value) || 0 })}
                    className="w-1/2 h-9 px-2 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-800"
                    title="Min order subtotal Rs"
                  />
                </div>
              </div>
            </div>

            {pricingModel === 'base_per_km' && (
              <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="text-[10px] font-bold text-blue-900 uppercase tracking-wide block mb-1">
                    Base Distance (km)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={baseConfig.baseKm}
                    onChange={(e) => setBaseConfig({ ...baseConfig, baseKm: Number(e.target.value) || 0 })}
                    className="w-full h-9 px-3 rounded-xl bg-white border border-blue-200 font-black text-slate-900"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-blue-900 uppercase tracking-wide block mb-1">
                    Base Charge (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={baseConfig.baseCharge}
                    onChange={(e) => setBaseConfig({ ...baseConfig, baseCharge: Number(e.target.value) || 0 })}
                    className="w-full h-9 px-3 rounded-xl bg-white border border-blue-200 font-black text-slate-900"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-blue-900 uppercase tracking-wide block mb-1">
                    Extra Per Km Rate (₹/km)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={baseConfig.perKmRate}
                    onChange={(e) => setBaseConfig({ ...baseConfig, perKmRate: Number(e.target.value) || 0 })}
                    className="w-full h-9 px-3 rounded-xl bg-white border border-blue-200 font-black text-slate-900"
                  />
                </div>
              </div>
            )}

            {/* Instant Formula Test Simulator */}
            {(() => {
              const preview = computeDeliveryFeeFromSettings(
                Number(simKm) || 0,
                Number(simOrderTotal) || 0,
                {
                  enabled: true,
                  pricingModel,
                  basePerKmConfig: baseConfig,
                  enableFreeDelivery,
                  freeDeliveryAbove: Number(freeDeliveryAbove) || 0,
                  slabs,
                }
              );
              return (
                <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] uppercase tracking-wider font-extrabold text-amber-300">Live Preview:</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={simKm}
                      onChange={(e) => setSimKm(e.target.value)}
                      className="w-16 px-2 py-1 rounded-lg bg-white/10 border border-white/20 text-white font-mono text-xs"
                    />
                    <span className="text-slate-300">km, Order ₹</span>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={simOrderTotal}
                      onChange={(e) => setSimOrderTotal(e.target.value)}
                      className="w-20 px-2 py-1 rounded-lg bg-white/10 border border-white/20 text-white font-mono text-xs"
                    />
                  </div>
                  <div className="text-right">
                    {preview.available ? (
                      <span className="font-black text-emerald-300 text-sm">
                        Charge: {preview.fee === 0 ? 'FREE' : `₹${preview.fee}`}
                        <span className="block text-[10px] font-normal text-slate-300">{preview.breakdown}</span>
                      </span>
                    ) : (
                      <span className="font-bold text-rose-300 text-xs">Out of Delivery Zone (&gt;{baseConfig.maxRadiusKm} km)</span>
                    )}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                  Model B: Store Radius Delivery Slabs
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Set fixed delivery charge (₹) per distance slab (Zomato/Swiggy style)
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddSlab}
                className="h-8 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1A56DB] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-blue-200"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Range</span>
              </button>
            </div>

            {/* Radius Tiers List */}
            <div className="space-y-3">
              {slabs.map((slab, index) => (
                <div
                  key={slab.id || index}
                  className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-3 hover:border-slate-300 transition-all"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <span className="w-5 h-5 rounded-md bg-slate-200 text-slate-700 font-black text-[11px] flex items-center justify-center flex-shrink-0">
                        {index + 1}
                      </span>
                      <input
                        type="text"
                        value={slab.name}
                        onChange={(e) => handleSlabChange(index, 'name', e.target.value)}
                        className="font-bold text-xs text-slate-900 bg-white border border-slate-200 rounded-lg px-2.5 py-1 flex-1 focus:outline-none focus:border-[#1A56DB]"
                        placeholder="Radius Range Name"
                      />
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto">
                      <div className="flex items-center bg-white border border-slate-200 rounded-lg px-2.5 py-1 shadow-2xs">
                        <span className="text-xs font-bold text-slate-400 mr-1">Fee: ₹</span>
                        <input
                          type="number"
                          min="0"
                          step="10"
                          value={slab.price}
                          onChange={(e) => handleSlabChange(index, 'price', e.target.value)}
                          onBlur={() => {
                            if (slab.price === '') handleSlabChange(index, 'price', 0);
                          }}
                          className="w-16 text-xs font-black text-slate-900 text-right focus:outline-none"
                        />
                      </div>
                      {(slab.price === 0 || slab.price === '0') ? (
                        <span className="text-[10px] font-black bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-200">
                          FREE
                        </span>
                      ) : null}
                      {slabs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSlab(index)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete this range"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Range Inputs & Delivery Speed */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200/60 text-xs">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        From Distance
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={slab.minKm}
                          onChange={(e) => handleSlabChange(index, 'minKm', e.target.value)}
                          onBlur={() => {
                            if (slab.minKm === '') handleSlabChange(index, 'minKm', 0);
                          }}
                          className="w-full h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1A56DB]"
                        />
                        <span className="text-[11px] text-slate-400 font-semibold">km</span>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Up To Distance
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={slab.maxKm}
                          onChange={(e) => handleSlabChange(index, 'maxKm', e.target.value)}
                          onBlur={() => {
                            if (slab.maxKm === '') handleSlabChange(index, 'maxKm', Math.max(1, Number(slab.minKm) || 1));
                          }}
                          className="w-full h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1A56DB]"
                        />
                        <span className="text-[11px] text-slate-400 font-semibold">km</span>
                      </div>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide block mb-1">
                        Est. Delivery Time
                      </label>
                      <input
                        type="text"
                        value={slab.estimatedTime}
                        onChange={(e) => handleSlabChange(index, 'estimatedTime', e.target.value)}
                        placeholder="e.g. 30-60 mins"
                        className="w-full h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#1A56DB]"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Free Delivery Threshold Card with ON/OFF Switch */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-xs font-bold text-slate-900">
                      Free Delivery on High-Value Orders
                    </strong>
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      enableFreeDelivery
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-200 text-slate-600'
                    }`}>
                      {enableFreeDelivery ? 'ENABLED' : 'DISABLED (Always Charge Fee)'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {enableFreeDelivery 
                      ? 'Orders above the threshold get 100% free delivery.' 
                      : 'Delivery charge will be added to ALL orders based on your distance chart.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setEnableFreeDelivery(!enableFreeDelivery)}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                    enableFreeDelivery ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform transform mt-1 ml-1 ${
                      enableFreeDelivery ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {enableFreeDelivery && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-xs">
                  <span className="font-semibold text-slate-700 text-xs">
                    Free Delivery if Order Subtotal is Above:
                  </span>
                  <div className="flex items-center bg-white border border-slate-300 rounded-lg px-2.5 py-1">
                    <span className="font-bold text-slate-400 mr-1">₹</span>
                    <input
                      type="number"
                      min="1000"
                      step="500"
                      value={freeDeliveryAbove}
                      onChange={(e) => setFreeDeliveryAbove(e.target.value)}
                      placeholder="e.g. 10000"
                      className="w-24 font-bold text-slate-900 text-right focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

          </div>
        </div>

        {/* Right Column: Live Customer GPS Distances Feed (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#1A56DB] flex items-center justify-center">
                  <Navigation className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                    Customer Distances (Live GPS)
                  </h3>
                  <span className="text-[10.5px] text-slate-500">
                    Realtime distances computed from your showroom
                  </span>
                </div>
              </div>

              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {locations.length} Visits
              </span>
            </div>

            {/* Locations List */}
            {locations.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-1.5">
                <Navigation className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-xs font-bold text-slate-600">No Location Records Yet</p>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                  When customers visit or checkout, their GPS distance from Garhwa showroom appears here live.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1 divide-y divide-slate-100">
                {locations.map((loc) => (
                  <div key={loc.id} className="pt-2.5 first:pt-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-blue-600 flex-shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <strong className="text-xs font-bold text-slate-800 block leading-tight truncate">
                            {loc.area}
                          </strong>
                          <span className="text-[10.5px] text-slate-500 truncate block">
                            {loc.city} • {loc.pincode}
                          </span>
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <span className="text-xs font-black text-slate-900 block font-mono">
                          {loc.distanceKm} km
                        </span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                          loc.deliveryFee === 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {loc.deliveryFee === 0 ? 'FREE' : `₹${loc.deliveryFee}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400 pl-5 pt-0.5">
                      <span>Tier: {loc.distanceSlab}</span>
                      <span>
                        {new Date(loc.timestamp).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

          </div>
        </div>

      </div>

    </div>
  );
};

