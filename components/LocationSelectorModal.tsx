'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import {
  MapPin, X, Navigation, AlertCircle, Lock, ShieldCheck
} from 'lucide-react';
import { useStore } from '../context/StoreContext';

// Showroom coordinates: Chiniya Road, Garhwa, Jharkhand
const STORE_LAT = 24.1611;
const STORE_LNG = 83.8055;

export const GARHWA_LOCALITIES = [
  { name: 'Chiniya Road / Showroom', km: 0.5, pin: '822114' },
  { name: 'Garhwa Main Market', km: 1.2, pin: '822114' },
  { name: 'Garhwa Bus Stand', km: 1.5, pin: '822114' },
  { name: 'Sahijana', km: 2.0, pin: '822114' },
  { name: 'Tandwa', km: 2.5, pin: '822114' },
  { name: 'Dipauwa / Kachahri', km: 3.0, pin: '822114' },
  { name: 'Meral Block', km: 8.0, pin: '822133' },
  { name: 'Bishunpur', km: 9.0, pin: '822114' },
  { name: 'Pipra Kalan', km: 11.0, pin: '822114' },
  { name: 'Kalyanpur', km: 13.0, pin: '822114' },
  { name: 'Majhiaon', km: 18.0, pin: '822114' },
  { name: 'Ranka Block', km: 22.0, pin: '822125' },
  { name: 'Rehla / Bishrampur', km: 25.0, pin: '822124' },
  { name: 'Nagar Untari (Banshidhar)', km: 38.0, pin: '822121' },
  { name: 'Daltonganj (Medininagar)', km: 45.0, pin: '822101' },
];

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export const LocationSelectorModal: React.FC = () => {
  const pathname = usePathname();
  const {
    isLocationModalOpen,
    setIsLocationModalOpen,
    customerLocation,
    setCustomerDeliveryLocation,
    deliverySettings,
    showToast,
  } = useStore();

  const [isDetecting, setIsDetecting] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [permissionBlocked, setPermissionBlocked] = useState(false);
  const [manualArea, setManualArea] = useState('');

  const isPortalRoute = Boolean(
    pathname?.startsWith('/admin') ||
      pathname?.startsWith('/manager') ||
      pathname?.startsWith('/staff') ||
      pathname?.startsWith('/rider') ||
      pathname?.startsWith('/portal-access') ||
      pathname?.startsWith('/invoice')
  );

  const hasVerifiedGps = Boolean(
    customerLocation &&
      typeof customerLocation.lat === 'number' &&
      typeof customerLocation.lng === 'number' &&
      !permissionBlocked
  );

  const isGateLocked = !isPortalRoute && !hasVerifiedGps;
  const shouldRender = !isPortalRoute && (isLocationModalOpen || isGateLocked);

  const slabs = deliverySettings?.slabs || [
    { id: 's1', name: 'Garhwa Town Core', minKm: 0, maxKm: 5, price: 0, estimatedTime: '30-60 mins' },
    { id: 's2', name: 'Garhwa Outskirts & Rural', minKm: 5, maxKm: 15, price: 60, estimatedTime: '2-4 hours' },
    { id: 's3', name: 'Nearby Block HQs', minKm: 15, maxKm: 35, price: 120, estimatedTime: 'Same-Day' },
    { id: 's4', name: 'Palamu & Outer Districts', minKm: 35, maxKm: 100, price: 200, estimatedTime: 'Next-Day' },
  ];

  const getFeeForDistance = useCallback(
    (distKm: number) => {
      const sorted = [...slabs].sort((a: any, b: any) => (Number(a.minKm) || 0) - (Number(b.minKm) || 0));
      const matched =
        sorted.find((s: any) => distKm >= Number(s.minKm || 0) && distKm <= Number(s.maxKm || 0)) ||
        sorted.find((s: any) => distKm < Number(s.maxKm || 0)) ||
        sorted[sorted.length - 1];
      return { fee: Number(matched?.price || 0), slabName: matched?.name || 'Standard Delivery' };
    },
    [slabs]
  );

  // 1-Click Live GPS Detection (Required before customer can interact with storefront)
  const handleDetectLiveLocation = useCallback(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGpsError('Aapka browser GPS location support nahi karta. Kripya Chrome ya Lapiez Official App me open karein.');
      setPermissionBlocked(true);
      return;
    }

    setIsDetecting(true);
    setGpsError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const distKm = calculateDistanceKm(STORE_LAT, STORE_LNG, latitude, longitude);
          const { fee, slabName } = getFeeForDistance(distKm);

          let localityName = 'Current GPS Location';
          let cityName = 'Garhwa';
          let detectedPincode = '822114';
          try {
            const res = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
            );
            if (res.ok) {
              const data = await res.json();
              localityName = data.locality || data.city || data.principalSubdivision || 'Verified Location';
              if (data.city || data.principalSubdivision) {
                cityName = data.city || data.principalSubdivision;
              }
              if (data.postcode) detectedPincode = data.postcode;
            }
          } catch {
            localityName = distKm <= 5 ? 'Garhwa Town' : distKm <= 20 ? 'Garhwa Outskirts' : 'Regional Location';
          }

          const locData = {
            area: localityName,
            city: cityName,
            pincode: detectedPincode,
            distanceKm: distKm,
            lat: latitude,
            lng: longitude,
            distanceSlab: slabName,
            deliveryFee: fee,
            fullAddress: `${localityName}, ${cityName} - ${detectedPincode}`,
            updatedAt: new Date().toISOString(),
            isConfirmed: true,
          };

          setPermissionBlocked(false);
          setCustomerDeliveryLocation(locData);
          if (typeof window !== 'undefined') {
            localStorage.setItem('lapiez_loc_confirmed', 'true');
          }
          setIsLocationModalOpen(false);
          showToast(`Location verified: ${localityName}`);
        } catch {
          setGpsError('Location process nahi ho paya. Kripya dobara "Enable Live GPS" dabayein.');
        } finally {
          setIsDetecting(false);
        }
      },
      (err) => {
        setIsDetecting(false);
        setPermissionBlocked(true);
        if (err.code === 1) {
          setGpsError('Location permission block/deny hai! Bina location ON kiye aap aage nahi badh sakte.');
        } else if (err.code === 2) {
          setGpsError('Phone ka GPS / Location service OFF hai. Please device Location ON karein aur Retry karein.');
        } else {
          setGpsError('Location timeout ho gaya. Kripya GPS ON karke Retry karein.');
        }
      },
      { timeout: 12000, enableHighAccuracy: true }
    );
  }, [getFeeForDistance, setCustomerDeliveryLocation, setIsLocationModalOpen, showToast]);

  // Monitor permission state & lock body scroll when mandatory gate is active
  useEffect(() => {
    if (!shouldRender) return;
    if (isGateLocked) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [shouldRender, isGateLocked]);

  // Auto-request GPS immediately when gate opens without verified coordinates
  useEffect(() => {
    if (shouldRender && !hasVerifiedGps && !isDetecting && !gpsError) {
      handleDetectLiveLocation();
    }
  }, [shouldRender, hasVerifiedGps, isDetecting, gpsError, handleDetectLiveLocation]);

  const handleSelectPresetArea = (loc: { name: string; km: number; pin: string }) => {
    if (!hasVerifiedGps) return;
    const { fee, slabName } = getFeeForDistance(loc.km);
    const locData = {
      area: loc.name,
      city: 'Garhwa',
      pincode: loc.pin,
      distanceKm: loc.km,
      lat: customerLocation?.lat,
      lng: customerLocation?.lng,
      distanceSlab: slabName,
      deliveryFee: fee,
      fullAddress: `${loc.name}, Garhwa - ${loc.pin}`,
      updatedAt: new Date().toISOString(),
      isConfirmed: true,
    };

    setCustomerDeliveryLocation(locData);
    setIsLocationModalOpen(false);
    showToast(`Delivery location updated to ${loc.name} (${loc.km} km)`);
  };

  const handleConfirmManualArea = () => {
    if (!hasVerifiedGps) return;
    if (!manualArea.trim()) {
      showToast('Please enter your area or colony name.');
      return;
    }

    const trimmed = manualArea.trim();
    const distKm = customerLocation?.distanceKm ?? 3;
    const { fee, slabName } = getFeeForDistance(distKm);

    const locData = {
      area: trimmed,
      city: customerLocation?.city || 'Garhwa',
      pincode: customerLocation?.pincode || '822114',
      distanceKm: distKm,
      lat: customerLocation?.lat,
      lng: customerLocation?.lng,
      distanceSlab: slabName,
      deliveryFee: fee,
      fullAddress: `${trimmed}, ${customerLocation?.city || 'Garhwa'} - ${customerLocation?.pincode || '822114'}`,
      updatedAt: new Date().toISOString(),
      isConfirmed: true,
    };

    setCustomerDeliveryLocation(locData);
    setIsLocationModalOpen(false);
    showToast(`Delivery location updated to ${trimmed}`);
  };

  if (!shouldRender) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
      {/* Backdrop: non-dismissible when GPS gate is locked */}
      <div
        className={`fixed inset-0 transition-opacity animate-in fade-in duration-200 ${
          isGateLocked ? 'bg-slate-950/90 backdrop-blur-md' : 'bg-black/60 backdrop-blur-xs'
        }`}
        onClick={() => {
          if (!isGateLocked) setIsLocationModalOpen(false);
        }}
      />

      {/* Modal Card */}
      <div className="relative w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl z-10 overflow-hidden flex flex-col max-h-[92vh] animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 sm:p-6 text-center space-y-2 relative border-b border-slate-100">
          {!isGateLocked && (
            <button
              type="button"
              onClick={() => setIsLocationModalOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto shadow-inner relative ${
              isGateLocked ? 'bg-blue-50 text-[#1A56DB] border border-blue-200' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {isGateLocked ? (
              <MapPin className="w-7 h-7 relative z-10 stroke-[2.2] animate-bounce" />
            ) : (
              <ShieldCheck className="w-7 h-7 relative z-10 stroke-[2.2]" />
            )}
          </div>

          <div className="space-y-1">
            {isGateLocked && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-black uppercase tracking-wider">
                <Lock className="w-3 h-3" />
                Mandatory GPS Verification
              </span>
            )}
            <h3 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
              {isGateLocked ? 'Apna GPS Location ON Karein' : 'Update Delivery Location'}
            </h3>
            <p className="text-[11.5px] text-slate-500 max-w-xs mx-auto leading-relaxed">
              {isGateLocked
                ? 'Lapiez Store open karne ke liye apna live GPS location allow karna zaroori hai. Bina location diye store access nahi hoga.'
                : 'Live GPS refresh karein ya apna delivery locality select karein.'}
            </p>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto max-h-[calc(90vh-140px)]">
          {/* Primary Live GPS Button */}
          <button
            type="button"
            onClick={handleDetectLiveLocation}
            disabled={isDetecting}
            className="w-full h-12 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-500/25 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-75"
          >
            <Navigation className={`w-4 h-4 ${isDetecting ? 'animate-spin' : ''}`} />
            <span>
              {isDetecting
                ? 'Detecting Live GPS Location...'
                : gpsError
                ? 'Retry & Turn On Live GPS'
                : 'Allow & Verify Live GPS Location'}
            </span>
          </button>

          {gpsError && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
              <div className="flex items-start gap-2 font-bold">
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span>{gpsError}</span>
              </div>
              <div className="pl-6 text-[11px] text-rose-800 space-y-1 leading-relaxed">
                <p className="font-bold">Location ON karne ka tarika:</p>
                <p>1. Phone ke notification bar se <strong>Location / GPS</strong> ON karein.</p>
                <p>2. Address bar ke Lock / Settings icon pe click karke <strong>Location → Allow</strong> karein.</p>
                <p>3. Upar diye gaye blue <strong>&quot;Retry &amp; Turn On Live GPS&quot;</strong> button par click karein.</p>
              </div>
            </div>
          )}

          {/* Presets and custom landmark area are ONLY accessible AFTER live GPS has been verified */}
          {!isGateLocked && (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                  <span>Popular Garhwa Localities:</span>
                  <span className="text-[10px] text-blue-600">Tap to adjust landmark</span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {GARHWA_LOCALITIES.map((loc) => {
                    const isSelected = customerLocation?.area === loc.name;
                    const { fee } = getFeeForDistance(loc.km);
                    return (
                      <button
                        key={loc.name}
                        type="button"
                        onClick={() => handleSelectPresetArea(loc)}
                        className={`p-2 rounded-xl text-left border transition-all text-xs flex flex-col justify-between cursor-pointer ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-bold shadow-2xs'
                            : 'border-slate-200 bg-slate-50 hover:bg-white hover:border-slate-300 text-slate-800'
                        }`}
                      >
                        <span className="truncate block font-semibold text-[11.5px]">{loc.name}</span>
                        <div className="flex items-center justify-between mt-1 text-[10px] text-slate-500 font-mono">
                          <span>{loc.km} km</span>
                          <span className={fee === 0 ? 'text-emerald-700 font-bold' : 'text-slate-700 font-bold'}>
                            {fee === 0 ? 'FREE' : `₹${fee}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <label className="text-[11px] font-bold text-slate-700 block">
                  Refine Area / Landmark Name:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="e.g. Sahijana, Dipauwa, Ranka Road"
                    value={manualArea}
                    onChange={(e) => setManualArea(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleConfirmManualArea()}
                    className="flex-1 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-[#1A56DB] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleConfirmManualArea}
                    className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold transition-all cursor-pointer shrink-0"
                  >
                    Set Area
                  </button>
                </div>
              </div>
            </>
          )}

          {customerLocation?.area && hasVerifiedGps && (
            <div className="pt-2 text-center border-t border-slate-100">
              <span className="text-[11px] text-slate-500">
                Verified GPS Location: <strong className="text-slate-900 font-bold">{customerLocation.area}</strong> ({customerLocation.distanceKm ?? 0} km)
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
