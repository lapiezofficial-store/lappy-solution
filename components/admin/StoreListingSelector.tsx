'use client';

import React from 'react';
import { Store, Check, MapPin } from 'lucide-react';
import { LAPIEZ_STORES } from '../../data/storeData';
import { useStore } from '../../context/StoreContext';

interface StoreListingSelectorProps {
  selectedStores: string[];
  onChange: (stores: string[]) => void;
  label?: string;
  helperText?: string;
}

export const StoreListingSelector: React.FC<StoreListingSelectorProps> = ({
  selectedStores = ['LAPIEZ_GARHWA', 'LAPIEZ_RANCHI', 'LAPIEZ_DELHI'],
  onChange,
  label = 'Store Listing Locations (Kon-kon se store pe listed hai)',
  helperText = 'Select which Lapiez showroom or regional hubs have this product listed and in-stock.'
}) => {
  const { stores } = useStore();
  const activeStores = (stores && stores.length > 0 ? stores : LAPIEZ_STORES).filter(s => s.isActive !== false);
  const allCodes = activeStores.map(s => s.code);

  const toggleStore = (code: string) => {
    if (selectedStores.includes(code)) {
      const next = selectedStores.filter(c => c !== code);
      onChange(next);
    } else {
      onChange([...selectedStores, code]);
    }
  };

  const handleSelectAll = () => {
    onChange([...allCodes]);
  };

  const handlePrimaryOnly = () => {
    const primary = activeStores.find(s => s.isPrimary) || activeStores[0];
    if (primary) onChange([primary.code]);
  };

  return (
    <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Store className="w-3.5 h-3.5 text-[#1A56DB]" />
            <span>{label}</span>
            <span className="ml-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-100 text-[#1A56DB]">
              {selectedStores.length} of {activeStores.length} Selected
            </span>
          </label>
          {helperText && (
            <p className="text-[11px] text-slate-500 mt-0.5">{helperText}</p>
          )}
        </div>

        {/* Quick Presets */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleSelectAll}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 transition-colors shadow-2xs cursor-pointer"
          >
            All {activeStores.length} Stores
          </button>
          <button
            type="button"
            onClick={handlePrimaryOnly}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 transition-colors shadow-2xs cursor-pointer"
          >
            Main Store Only
          </button>
        </div>
      </div>

      {/* Stores Selection Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
        {activeStores.map((store) => {
          const isSelected = selectedStores.includes(store.code);

          return (
            <div
              key={store.id}
              onClick={() => toggleStore(store.code)}
              className={`p-3 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between select-none ${
                isSelected
                  ? 'border-[#1A56DB] bg-white shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 bg-white/60 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className={`text-xs font-black tracking-tight ${isSelected ? 'text-[#1A56DB]' : 'text-slate-800'}`}>
                      {store.code}
                    </span>
                    {store.isPrimary && (
                      <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800">
                        Main
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-[10.5px] text-slate-500 font-medium mt-0.5">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    <span>{store.city}, {store.state}</span>
                  </div>
                </div>

                <div className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center transition-colors flex-shrink-0 ${
                  isSelected
                    ? 'border-[#1A56DB] bg-[#1A56DB] text-white'
                    : 'border-slate-300 bg-white'
                }`}>
                  {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                </div>
              </div>

              <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[9.5px]">
                <span className="text-slate-500 truncate max-w-[140px]">{store.badge}</span>
                <span className={`font-bold ${isSelected ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {isSelected ? 'Listed' : 'Hidden'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
