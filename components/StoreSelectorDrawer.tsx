'use client';

import React, { useState, useEffect } from 'react';
import { X, Check, Store, MapPin, Phone, ShieldCheck, ChevronRight } from 'lucide-react';
import { LAPIEZ_STORES, StoreLocation } from '../data/storeData';

interface StoreSelectorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  selectedStoreId?: string;
  onSelectStore?: (store: StoreLocation) => void;
}

export const StoreSelectorDrawer: React.FC<StoreSelectorDrawerProps> = ({
  isOpen,
  onClose,
  selectedStoreId,
  onSelectStore
}) => {
  const [activeStoreId, setActiveStoreId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ls_selected_store');
      if (saved) return saved;
    }
    return selectedStoreId || 'garhwa';
  });

  useEffect(() => {
    if (selectedStoreId) {
      setActiveStoreId(selectedStoreId);
    }
  }, [selectedStoreId]);

  if (!isOpen) return null;

  const handleChoose = (store: StoreLocation) => {
    setActiveStoreId(store.id);
    if (typeof window !== 'undefined') {
      localStorage.setItem('ls_selected_store', store.id);
    }
    if (onSelectStore) {
      onSelectStore(store);
    }
    setTimeout(() => {
      onClose();
    }, 150);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
        onClick={onClose}
      />

      {/* Slide-in Drawer from Right (Matching Odrr Reference Image 2) */}
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col border-l border-gray-200 animate-in slide-in-from-right duration-250">
          
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-gray-200 flex items-center justify-between bg-[#F8FAFC]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-[#1A56DB]">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-black text-gray-900 tracking-tight leading-tight">
                  Select Store
                </h2>
                <p className="text-[11px] text-gray-500 font-medium">
                  Choose your nearest fulfillment showroom & warehouse
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Store Options List (Garhwa, Ranchi, Delhi) */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
            {LAPIEZ_STORES.map((store) => {
              const isSelected = activeStoreId === store.id;

              return (
                <div
                  key={store.id}
                  onClick={() => handleChoose(store)}
                  className={`relative p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#1A56DB] bg-blue-50/40 shadow-sm'
                      : 'border-gray-200 hover:border-gray-300 bg-white hover:bg-gray-50/50 shadow-2xs'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      {/* Store Code (Bold Uppercase matching Odrr reference) */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[14.5px] font-black tracking-tight ${
                          isSelected ? 'text-[#1A56DB]' : 'text-gray-900'
                        }`}>
                          {store.code}
                        </span>
                        {store.isPrimary && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            Primary Hub
                          </span>
                        )}
                      </div>

                      {/* City Name */}
                      <p className="text-xs font-bold text-gray-700 mt-1">
                        {store.city}, {store.state}
                      </p>

                      {/* Address */}
                      <p className="text-[11.5px] text-gray-500 mt-0.5 leading-relaxed">
                        {store.address}
                      </p>

                      {/* Highlights */}
                      <div className="mt-2.5 pt-2 border-t border-gray-100 flex items-center gap-1.5 text-[10.5px] text-emerald-700 font-semibold">
                        <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
                        <span>{store.badge}</span>
                      </div>
                    </div>

                    {/* Radio / Selection Indicator */}
                    <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors ${
                      isSelected 
                        ? 'border-[#1A56DB] bg-[#1A56DB] text-white' 
                        : 'border-gray-300 bg-white'
                    }`}>
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Assistance */}
          <div className="p-4 border-t border-gray-200 bg-[#F8FAFC] text-center text-xs text-gray-500">
            <span>Orders are dispatched from your chosen store with official 18% GST Invoice & Manufacturer Warranty.</span>
          </div>

        </div>
      </div>
    </div>
  );
};

// Inline "Sold by: [Store] & 2 OTHERS" badge component
export const SoldByStoreBadge: React.FC<{
  className?: string;
  onOpenStoreSelector?: () => void;
}> = ({ className = '', onOpenStoreSelector }) => {
  const [selectedStore, setSelectedStore] = useState<StoreLocation>(LAPIEZ_STORES[0]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('ls_selected_store');
      if (saved) {
        const found = LAPIEZ_STORES.find(s => s.id === saved);
        if (found) setSelectedStore(found);
      }
    }
  }, []);

  const handleOpen = () => {
    if (onOpenStoreSelector) {
      onOpenStoreSelector();
    } else {
      setDrawerOpen(true);
    }
  };

  const handleSelect = (store: StoreLocation) => {
    setSelectedStore(store);
  };

  return (
    <>
      <div className={`flex items-center gap-1.5 text-xs ${className}`}>
        <span className="text-gray-500 font-medium">Sold by:</span>
        <button
          type="button"
          onClick={handleOpen}
          className="font-bold text-[#1A56DB] hover:text-[#1E40AF] underline underline-offset-2 hover:underline-offset-4 transition-all flex items-center gap-0.5 cursor-pointer group"
          title="Click to view & select store location"
        >
          <span>{selectedStore.code} & 2 OTHERS</span>
          <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>

      <StoreSelectorDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        selectedStoreId={selectedStore.id}
        onSelectStore={handleSelect}
      />
    </>
  );
};
