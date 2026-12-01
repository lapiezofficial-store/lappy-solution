'use client';

import React, { useState } from 'react';
import {
  Store,
  Plus,
  Edit2,
  Trash2,
  MapPin,
  Phone,
  Clock,
  ShieldCheck,
  CheckCircle2,
  RotateCcw,
  Star,
  X,
  Package,
  MessageSquare,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { StoreLocation, getCleanWhatsAppNumber } from '../../data/storeData';

export const StoresManager: React.FC = () => {
  const { stores, products, addStore, updateStore, deleteStore, resetStoresToDefault } = useStore();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreLocation | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [timings, setTimings] = useState('Mon - Sat: 10:00 AM - 8:30 PM');
  const [badge, setBadge] = useState('Authorized Store & Fulfillment Center');
  const [mapsUrl, setMapsUrl] = useState('');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const openAddModal = () => {
    setEditingStore(null);
    setName('');
    setCode('');
    setCity('');
    setStateName('');
    setPincode('');
    setAddress('');
    setPhone('+91 9471152304');
    setWhatsapp('919471152304');
    setTimings('Mon - Sat: 10:00 AM - 8:30 PM');
    setBadge('Authorized Store & Fulfillment Center');
    setMapsUrl('');
    setIsPrimary(false);
    setIsActive(true);
    setIsModalOpen(true);
  };

  const openEditModal = (store: StoreLocation) => {
    setEditingStore(store);
    setName(store.name || '');
    setCode(store.code || '');
    setCity(store.city || '');
    setStateName(store.state || '');
    setPincode(store.pincode || '');
    setAddress(store.address || '');
    setPhone(store.phone || '');
    setWhatsapp(store.whatsapp || '919471152304');
    setTimings(store.timings || 'Mon - Sat: 10:00 AM - 8:30 PM');
    setBadge(store.badge || '');
    setMapsUrl(store.mapsUrl || '');
    setIsPrimary(Boolean(store.isPrimary));
    setIsActive(store.isActive !== false);
    setIsModalOpen(true);
  };

  const handleCityChange = (val: string) => {
    setCity(val);
    if (!editingStore) {
      const clean = val.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (clean) {
        setCode(`LAPIEZ_${clean}`);
        if (!name || name.startsWith('Lapiez ')) {
          setName(`Lapiez ${val.trim()}`);
        }
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!city.trim() || !name.trim()) return;
    setIsSaving(true);
    try {
      const payload: Partial<StoreLocation> = {
        name: name.trim(),
        code: code.trim() || undefined,
        city: city.trim(),
        state: stateName.trim() || 'India',
        pincode: pincode.trim(),
        address: address.trim() || `${city.trim()} Showroom`,
        phone: phone.trim() || '+91 9471152304',
        whatsapp: getCleanWhatsAppNumber(whatsapp.trim() || phone.trim()),
        timings: timings.trim() || 'Mon - Sat: 10:00 AM - 8:30 PM',
        badge: badge.trim() || 'Authorized Store & Fulfillment Center',
        mapsUrl: mapsUrl.trim(),
        isPrimary,
        isActive,
      };

      if (editingStore) {
        await updateStore(editingStore.id, payload);
      } else {
        await addStore(payload);
      }
      setIsModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (store: StoreLocation) => {
    if (stores.length <= 1) {
      alert('At least 1 store branch must remain active.');
      return;
    }
    if (window.confirm(`Remove store "${store.name}" (${store.city})? Products will remain safe.`)) {
      await deleteStore(store.id);
    }
  };

  const countProductsInStore = (store: StoreLocation) => {
    return products.filter((p) => {
      const rawStores = (p as any).stores;
      const pStores: string[] = Array.isArray(rawStores)
        ? rawStores
        : typeof rawStores === 'string'
        ? rawStores.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];
      if (pStores.length === 0) return true;
      return pStores.some(
        (s: string) =>
          s === store.code ||
          s === store.id ||
          s.toLowerCase() === store.city.toLowerCase()
      );
    }).length;
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-base text-[#111827] flex flex-wrap items-center gap-2">
            <Store className="w-5 h-5 text-[#1A56DB]" />
            <span>Store Branches & Showrooms ({stores.length})</span>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
              {stores.filter((s) => s.isActive !== false).length} Active
            </span>
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Add, edit, or remove store locations (Garhwa, Ranchi, Delhi, etc.). These stores automatically appear on Product In-Stock labels, Admin product forms, and Store Selector drawer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Reset store branches to default 3 locations (Garhwa, Ranchi, Delhi)?')) {
                resetStoresToDefault();
              }
            }}
            className="px-3 py-2 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 rounded-xl bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Store</span>
          </button>
        </div>
      </div>

      {/* Store Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {stores.map((store) => {
          const productCount = countProductsInStore(store);
          const active = store.isActive !== false;

          return (
            <div
              key={store.id}
              className={`bg-white border-2 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all shadow-2xs ${
                store.isPrimary
                  ? 'border-[#1A56DB]/50 ring-1 ring-blue-100'
                  : active
                  ? 'border-gray-200 hover:border-gray-300'
                  : 'border-dashed border-gray-200 opacity-70 bg-gray-50'
              }`}
            >
              <div className="space-y-3">
                {/* Top badges */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span className="font-mono text-[10.5px] font-black px-2 py-0.5 rounded bg-blue-50 text-[#1A56DB] border border-blue-200">
                        {store.code}
                      </span>
                      {store.isPrimary && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1">
                          <Star className="w-2.5 h-2.5 fill-amber-600 text-amber-600" />
                          Primary Hub
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-gray-100 text-gray-500 border border-gray-200'
                        }`}
                      >
                        {active ? 'Active' : 'Hidden'}
                      </span>
                    </div>

                    <h4 className="font-extrabold text-sm text-gray-900 leading-snug">
                      {store.name}
                    </h4>
                  </div>
                </div>

                {/* Details */}
                <div className="space-y-1.5 text-xs text-gray-600 bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#1A56DB] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-gray-900">
                        {store.city}, {store.state} {store.pincode ? `- ${store.pincode}` : ''}
                      </span>
                      <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                        {store.address}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-semibold text-gray-800">{store.phone}</span>
                  </div>

                  {store.whatsapp && (
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                      <span className="text-[11px] text-gray-600">WhatsApp: +{store.whatsapp}</span>
                    </div>
                  )}

                  {store.timings && (
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="text-[11px] text-gray-600">{store.timings}</span>
                    </div>
                  )}
                </div>

                {/* Highlights */}
                <div className="flex items-center justify-between gap-2 text-[11px] pt-0.5">
                  <span className="text-emerald-700 font-semibold flex items-center gap-1 truncate">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{store.badge}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 font-bold flex items-center gap-1 shrink-0">
                    <Package className="w-3 h-3" />
                    {productCount} Listed
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(store)}
                    className="h-8 px-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#1A56DB] border border-blue-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit Details</span>
                  </button>

                  {!store.isPrimary && (
                    <button
                      type="button"
                      onClick={() => updateStore(store.id, { isPrimary: true })}
                      className="h-8 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title="Make Primary Store"
                    >
                      Set Main
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateStore(store.id, { isActive: !active })}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-gray-50 hover:bg-amber-50 text-gray-600 border-gray-200'
                        : 'bg-emerald-600 text-white border-emerald-600'
                    }`}
                  >
                    {active ? 'Hide' : 'Enable'}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(store)}
                    disabled={stores.length <= 1}
                    className="h-8 w-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer"
                    title="Delete Store"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Store Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70 shrink-0">
              <div>
                <h3 className="font-extrabold text-base text-gray-900 flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#1A56DB]" />
                  <span>{editingStore ? `Edit Store: ${editingStore.city}` : 'Add New Store Branch'}</span>
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Configure showroom address, contact details, and regional hub tag.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-200/80 flex items-center justify-center text-gray-500 hover:text-gray-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">City / Short Display Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ranchi, Delhi, Patna, Garhwa"
                    value={city}
                    onChange={(e) => handleCityChange(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                  <span className="text-[10px] text-gray-400">Shown in Product &quot;In Stock • City&quot; label</span>
                </div>

                <div>
                  <label className="font-bold text-gray-700 block mb-1">Store Code (Unique ID)</label>
                  <input
                    type="text"
                    placeholder="e.g. LAPIEZ_PATNA"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 font-mono text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Full Store / Showroom Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Lapiez Patna (Regional Hub & Showroom)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">State / Region</label>
                  <input
                    type="text"
                    placeholder="e.g. Jharkhand, Bihar, Delhi NCR"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Pincode</label>
                  <input
                    type="text"
                    placeholder="e.g. 822114"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Full Address</label>
                <textarea
                  rows={2}
                  placeholder="Shop address, landmark, floor, road name..."
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-lg p-2.5 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Contact Phone</label>
                  <input
                    type="text"
                    placeholder="e.g. +91 9471152304"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">WhatsApp Number</label>
                  <input
                    type="text"
                    placeholder="e.g. 919471152304"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Opening Timings</label>
                  <input
                    type="text"
                    placeholder="Mon - Sat: 10:00 AM - 8:30 PM"
                    value={timings}
                    onChange={(e) => setTimings(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Badge / Hub Tagline</label>
                  <input
                    type="text"
                    placeholder="e.g. Regional Fulfillment Center"
                    value={badge}
                    onChange={(e) => setBadge(e.target.value)}
                    className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-gray-700 block mb-1">Google Maps Link (Optional)</label>
                <input
                  type="url"
                  placeholder="https://maps.google.com/..."
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                  className="w-full h-9 bg-gray-50 border border-gray-200 rounded-lg px-3 text-gray-900 focus:outline-none focus:border-[#1A56DB]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isPrimary}
                    onChange={(e) => setIsPrimary(e.target.checked)}
                    className="w-4 h-4 accent-[#1A56DB] rounded"
                  />
                  <span className="font-bold text-gray-700">Set as Primary Hub</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="font-bold text-gray-700">Store Active & Visible</span>
                </label>
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold shadow-xs disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSaving ? 'Saving...' : editingStore ? 'Save Store Changes' : 'Add Store'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
