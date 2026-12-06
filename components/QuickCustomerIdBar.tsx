'use client';

import React, { useEffect, useState } from 'react';
import {
  User,
  UserPlus,
  CheckCircle2,
  X,
  ArrowRightLeft,
  MapPin,
  Phone,
  Sparkles,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';

export interface SavedCustomerProfile {
  id: string;
  name: string;
  phone: string;
  address: string;
  pincode: string;
  city: string;
  createdAt?: number;
}

const SAVED_IDS_KEY = 'ls_saved_customer_ids';
const CHECKOUT_ADDR_KEY = 'ls_checkout_addresses';
const DRAFT_KEY = 'ls_checkout_draft';
const USED_UTRS_KEY = 'ls_used_utrs';

export function clearCheckoutPaymentDraftState() {
  if (typeof window === 'undefined') return;
  try {
    for (const store of [window.localStorage, window.sessionStorage]) {
      const raw = store.getItem(DRAFT_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        delete parsed.utrNumber;
        parsed.step = 1;
        parsed.tempOrderId = '';
        parsed.cartSignature = '';
        store.setItem(DRAFT_KEY, JSON.stringify(parsed));
      }
    }
  } catch {}
}

export function markUtrAsUsed(utr: string) {
  if (typeof window === 'undefined' || !utr) return;
  try {
    const clean = utr.trim().toUpperCase();
    if (!clean) return;
    const raw = window.localStorage.getItem(USED_UTRS_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const next = [clean, ...list.filter((u) => u !== clean)].slice(0, 30);
    window.localStorage.setItem(USED_UTRS_KEY, JSON.stringify(next));
  } catch {}
}

export function isUtrPreviouslyUsed(utr: string): boolean {
  if (typeof window === 'undefined' || !utr) return false;
  try {
    const clean = utr.trim().toUpperCase();
    const raw = window.localStorage.getItem(USED_UTRS_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) && list.includes(clean);
  } catch {
    return false;
  }
}

export function loadSavedCustomerIds(): SavedCustomerProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_IDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomerProfileToStorage(profile: SavedCustomerProfile) {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadSavedCustomerIds();
    const next = [
      profile,
      ...existing.filter((p) => p.phone !== profile.phone && p.id !== profile.id),
    ].slice(0, 10);
    window.localStorage.setItem(SAVED_IDS_KEY, JSON.stringify(next));

    // Also prepend to checkout saved addresses so Checkout Step 1 auto-uses it cleanly
    const rawAddrs = window.localStorage.getItem(CHECKOUT_ADDR_KEY);
    const addrs = rawAddrs ? JSON.parse(rawAddrs) : [];
    const cleanList = Array.isArray(addrs) ? addrs : [];
    const newAddr = {
      id: `addr-${profile.id}`,
      label: 'Home',
      name: profile.name,
      phone: profile.phone,
      streetAddress: profile.address,
      landmark: '',
      city: profile.city || 'Garhwa',
      pincode: profile.pincode || '822114',
    };
    const mergedAddrs = [
      newAddr,
      ...cleanList.filter(
        (a: any) =>
          !(
            a?.phone === profile.phone &&
            String(a?.streetAddress || '').toLowerCase() === profile.address.toLowerCase()
          )
      ),
    ].slice(0, 10);
    window.localStorage.setItem(CHECKOUT_ADDR_KEY, JSON.stringify(mergedAddrs));
  } catch {}
}

interface QuickAccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  onComplete?: (profile: SavedCustomerProfile) => void;
  title?: string;
}

export function QuickAccountModal({
  isOpen,
  onClose,
  onComplete,
  title = 'Create Customer ID',
}: QuickAccountModalProps) {
  const { customer, loginCustomerManually, setCustomerDeliveryLocation, showToast } = useStore();
  const [savedIds, setSavedIds] = useState<SavedCustomerProfile[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('');
  const [city, setCity] = useState('Garhwa');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSavedIds(loadSavedCustomerIds());
    setError('');
  }, [isOpen]);

  // Background auto-fetch City when 6-digit Pincode is entered
  useEffect(() => {
    if (!isOpen) return;
    const cleanPin = pincode.replace(/\D/g, '');
    if (cleanPin.length !== 6) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/delivery/geocode?pincode=${cleanPin}`);
        const data = await res.json().catch(() => null);
        if (active && res.ok && data?.success && data?.pincodeInfo?.city) {
          setCity(data.pincodeInfo.city);
        }
      } catch {}
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [pincode, isOpen]);

  if (!isOpen) return null;

  const activateProfile = (prof: SavedCustomerProfile) => {
    clearCheckoutPaymentDraftState();
    loginCustomerManually({
      id: prof.id,
      name: prof.name,
      email: `${prof.phone}@customer.lapiez.com`,
      phone: prof.phone,
    });
    setCustomerDeliveryLocation({
      area: prof.address,
      city: prof.city || 'Garhwa',
      pincode: prof.pincode || '822114',
      distanceKm: 2,
      distanceSlab: 'Calculated at checkout',
    });
    saveCustomerProfileToStorage(prof);
    onComplete?.(prof);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanAddr = address.trim();
    const cleanPin = pincode.replace(/\D/g, '').slice(0, 6);
    const cleanCity = city.trim() || 'Garhwa';

    if (cleanName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (cleanAddr.length < 3) {
      setError('Please enter your delivery address / village / street.');
      return;
    }
    if (cleanPin.length !== 6) {
      setError('Please enter a valid 6-digit pincode.');
      return;
    }

    const newProfile: SavedCustomerProfile = {
      id: `LPZ-ID-${cleanPhone.slice(-4)}-${Date.now().toString().slice(-3)}`,
      name: cleanName,
      phone: cleanPhone,
      address: cleanAddr,
      pincode: cleanPin,
      city: cleanCity,
      createdAt: Date.now(),
    };
    activateProfile(newProfile);
    showToast(`Customer ID ready for ${cleanName}!`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 leading-tight">{title}</h3>
              <p className="text-[11px] text-slate-500">Quick 10-second setup for bill &amp; delivery</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Existing Saved IDs for 1-Tap Switch */}
          {savedIds.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                Switch Saved Customer ID
              </span>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {savedIds.map((item) => {
                  const isActive =
                    customer &&
                    (customer.id === item.id ||
                      String(customer.phone || '').replace(/\D/g, '').slice(-10) === item.phone);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        activateProfile(item);
                        showToast(`Switched ID to ${item.name}`);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer ${
                        isActive
                          ? 'border-emerald-500 bg-emerald-50/70'
                          : 'border-slate-200 hover:border-blue-400 bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <strong className="text-xs font-bold text-slate-900 truncate">
                            {item.name}
                          </strong>
                          <span className="text-[10px] font-mono text-slate-500">
                            {item.phone}
                          </span>
                        </div>
                        <span className="text-[10.5px] text-slate-500 block truncate">
                          {item.address}, {item.city} - {item.pincode}
                        </span>
                      </div>
                      {isActive ? (
                        <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-full shrink-0">
                          Active
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-bold text-blue-600 shrink-0">Use</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="relative flex items-center justify-center py-1">
                <div className="border-t border-slate-200 w-full" />
                <span className="bg-white px-2 text-[10px] uppercase font-bold text-slate-400 absolute">
                  or create new id
                </span>
              </div>
            </div>
          )}

          {/* Short 5-Field Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Full Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Rahul Kumar"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Mobile Number *</label>
              <input
                type="tel"
                required
                placeholder="10-digit mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-xs text-slate-900 font-mono focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">Address *</label>
              <input
                type="text"
                required
                placeholder="Mohalla / Street / Village"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Pincode *</label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  placeholder="822114"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">City *</label>
                <input
                  type="text"
                  required
                  placeholder="Garhwa"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>

            {error && (
              <p className="text-[11px] font-bold text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Save ID &amp; Continue</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

interface QuickCustomerIdBarProps {
  autoPromptIfMissing?: boolean;
  onProfileApplied?: (profile: SavedCustomerProfile) => void;
}

export function QuickCustomerIdBar({
  autoPromptIfMissing = false,
  onProfileApplied,
}: QuickCustomerIdBarProps) {
  const { customer, isCustomerLoading } = useStore();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [autoPromptedOnce, setAutoPromptedOnce] = useState(false);

  const activeName =
    customer?.user_metadata?.full_name || customer?.user_metadata?.name || '';
  const activePhone =
    (customer?.phone || customer?.user_metadata?.phone || '')
      .replace(/\D/g, '')
      .slice(-10);
  const savedMatch = loadSavedCustomerIds().find(
    (p) => p.id === customer?.id || (activePhone && p.phone === activePhone)
  );
  const displayId = customer?.id || savedMatch?.id || '';

  useEffect(() => {
    if (autoPromptIfMissing && !isCustomerLoading && !customer && !autoPromptedOnce) {
      setAutoPromptedOnce(true);
      setIsModalOpen(true);
    }
  }, [autoPromptIfMissing, isCustomerLoading, customer, autoPromptedOnce]);

  if (isCustomerLoading) return null;

  return (
    <>
      <div className="rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-4 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${
              customer
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            {customer && activeName ? activeName[0].toUpperCase() : <User className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <strong className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                {customer ? activeName || 'Customer' : 'No Customer ID Created'}
              </strong>
              {customer ? (
                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>ID: {displayId.slice(0, 14)}</span>
                </span>
              ) : (
                <span className="bg-amber-100 text-amber-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  Setup Required
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
              {activePhone && (
                <span className="inline-flex items-center gap-1 font-mono text-slate-700 font-semibold">
                  <Phone className="w-3 h-3 text-slate-400" />
                  {activePhone}
                </span>
              )}
              {savedMatch?.address && (
                <span className="inline-flex items-center gap-1 truncate max-w-[230px] sm:max-w-md">
                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="truncate">
                    {savedMatch.address}, {savedMatch.city} - {savedMatch.pincode}
                  </span>
                </span>
              )}
              {!customer && (
                <span>Create a short ID (Name, Phone, Address, Pincode, City)</span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className={`h-9 px-3.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors ${
            customer
              ? 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200'
              : 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
          }`}
        >
          {customer ? <ArrowRightLeft className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
          <span>{customer ? 'Change ID' : 'Create ID'}</span>
        </button>
      </div>

      <QuickAccountModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onComplete={onProfileApplied}
        title={customer ? 'Switch or Create Customer ID' : 'Create Customer ID'}
      />
    </>
  );
}
