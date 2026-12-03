'use client';

import React, { useEffect, useState } from 'react';
import { Package, Plus, Trash2, Truck, AlertTriangle } from 'lucide-react';
import type { ProductVariant } from '@/data/products';

export interface ProductShippingState {
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  deliveryClass: string;
  requiredVehicleId: string;
  isFragile: boolean;
  specialHandling: boolean;
  additionalHandlingChargeRupees: string;
  deliveryPricingOverride: string;
  fixedDeliveryChargeRupees: string;
  freeDeliveryEligible: boolean;
  manualQuotationRequired: boolean;
  variants: ProductVariant[];
}

export const DEFAULT_PRODUCT_SHIPPING: ProductShippingState = {
  weightKg: '',
  lengthCm: '',
  widthCm: '',
  heightCm: '',
  deliveryClass: 'automatic',
  requiredVehicleId: 'automatic',
  isFragile: false,
  specialHandling: false,
  additionalHandlingChargeRupees: '0',
  deliveryPricingOverride: 'automatic',
  fixedDeliveryChargeRupees: '0',
  freeDeliveryEligible: false,
  manualQuotationRequired: false,
  variants: [],
};

interface Props {
  value: ProductShippingState;
  onChange: (next: ProductShippingState) => void;
}

export const ProductShippingSection: React.FC<Props> = ({ value, onChange }) => {
  const [vehicles, setVehicles] = useState<Array<{ id: string; code: string; name: string }>>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/delivery/vehicles?activeOnly=false')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && Array.isArray(d?.vehicles)) {
          setVehicles(d.vehicles);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const hasMissingDims =
    !(Number(value.weightKg) > 0) ||
    !(Number(value.lengthCm) > 0) ||
    !(Number(value.widthCm) > 0) ||
    !(Number(value.heightCm) > 0);

  const addVariant = () => {
    const newVar: ProductVariant = {
      id: `var-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      sku: '',
      price: null,
      stockQuantity: 10,
      inStock: true,
      weightKg: Number(value.weightKg) || null,
      lengthCm: Number(value.lengthCm) || null,
      widthCm: Number(value.widthCm) || null,
      heightCm: Number(value.heightCm) || null,
      deliveryClass: value.deliveryClass,
      requiredVehicleId: value.requiredVehicleId === 'automatic' ? null : value.requiredVehicleId,
      isFragile: value.isFragile,
      specialHandling: value.specialHandling,
      deliveryPricingOverride: value.deliveryPricingOverride,
    };
    onChange({ ...value, variants: [...value.variants, newVar] });
  };

  const updateVariant = (idx: number, patch: Partial<ProductVariant>) => {
    const next = [...value.variants];
    next[idx] = { ...next[idx], ...patch };
    onChange({ ...value, variants: next });
  };

  const removeVariant = (idx: number) => {
    onChange({ ...value, variants: value.variants.filter((_, i) => i !== idx) });
  };

  return (
    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#1A56DB]" />
          <div>
            <span className="font-bold text-slate-900 block">Shipping &amp; Delivery Details</span>
            <span className="text-[11px] text-slate-500">
              Packed weight, dimensions, vehicle override &amp; variant shipping rules
            </span>
          </div>
        </div>
        {hasMissingDims && (
          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold inline-flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            <span>Weight / L×W×H Missing</span>
          </span>
        )}
      </div>

      {/* Dimensions & Weight */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Packed Weight (kg)</label>
          <input
            type="number"
            min="0"
            step="0.05"
            placeholder="e.g. 2.4"
            value={value.weightKg}
            onChange={(e) => onChange({ ...value, weightKg: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 text-slate-900 font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Length (cm)</label>
          <input
            type="number"
            min="0"
            step="0.5"
            placeholder="e.g. 42"
            value={value.lengthCm}
            onChange={(e) => onChange({ ...value, lengthCm: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 text-slate-900 font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Width (cm)</label>
          <input
            type="number"
            min="0"
            step="0.5"
            placeholder="e.g. 32"
            value={value.widthCm}
            onChange={(e) => onChange({ ...value, widthCm: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 text-slate-900 font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Height (cm)</label>
          <input
            type="number"
            min="0"
            step="0.5"
            placeholder="e.g. 12"
            value={value.heightCm}
            onChange={(e) => onChange({ ...value, heightCm: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 text-slate-900 font-bold"
          />
        </div>
      </div>

      {/* Class, Required Vehicle, Override */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Delivery Class</label>
          <select
            value={value.deliveryClass}
            onChange={(e) => onChange({ ...value, deliveryClass: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 font-semibold"
          >
            <option value="automatic">Automatic</option>
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="heavy">Heavy</option>
            <option value="oversized">Oversized</option>
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Required Vehicle</label>
          <select
            value={value.requiredVehicleId}
            onChange={(e) => onChange({ ...value, requiredVehicleId: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 font-semibold"
          >
            <option value="automatic">Automatic (Lowest Cost Fit)</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.code}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Pricing Override</label>
          <select
            value={value.deliveryPricingOverride}
            onChange={(e) => onChange({ ...value, deliveryPricingOverride: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 font-semibold"
          >
            <option value="automatic">Automatic Formula</option>
            <option value="fixed_additional">Fixed Additional Charge (+₹)</option>
            <option value="free_delivery">Free Delivery Override</option>
            <option value="manual_quotation">Manual Quotation Required</option>
          </select>
        </div>
      </div>

      {/* Handling & Flags */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Additional Handling Fee (₹)</label>
          <input
            type="number"
            min="0"
            value={value.additionalHandlingChargeRupees}
            onChange={(e) => onChange({ ...value, additionalHandlingChargeRupees: e.target.value })}
            className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 font-bold"
          />
        </div>
        {value.deliveryPricingOverride === 'fixed_additional' && (
          <div>
            <label className="font-bold text-slate-700 block mb-1">Fixed Delivery Surcharge (₹/unit)</label>
            <input
              type="number"
              min="0"
              value={value.fixedDeliveryChargeRupees}
              onChange={(e) => onChange({ ...value, fixedDeliveryChargeRupees: e.target.value })}
              className="w-full h-8 bg-white border border-slate-200 rounded-lg px-2 font-bold"
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 pt-1">
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={value.isFragile}
            onChange={(e) => onChange({ ...value, isFragile: e.target.checked })}
            className="accent-[#1A56DB]"
          />
          <span>Fragile Product</span>
        </label>
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={value.specialHandling}
            onChange={(e) => onChange({ ...value, specialHandling: e.target.checked })}
            className="accent-[#1A56DB]"
          />
          <span>Special Handling</span>
        </label>
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={value.freeDeliveryEligible}
            onChange={(e) => onChange({ ...value, freeDeliveryEligible: e.target.checked })}
            className="accent-emerald-600"
          />
          <span>Free Delivery Eligible</span>
        </label>
        <label className="inline-flex items-center gap-1.5 font-semibold text-amber-800 cursor-pointer">
          <input
            type="checkbox"
            checked={value.manualQuotationRequired}
            onChange={(e) => onChange({ ...value, manualQuotationRequired: e.target.checked })}
            className="accent-amber-600"
          />
          <span>Manual Quotation Required</span>
        </label>
      </div>

      {/* Product Variants (with Variant-Specific Weight & Dimensions) */}
      <div className="pt-2 border-t border-slate-200 space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-slate-600" />
            <span>Variants &amp; Per-Variant Shipping ({value.variants.length})</span>
          </span>
          <button
            type="button"
            onClick={addVariant}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 text-[#1A56DB] border border-blue-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add Variant</span>
          </button>
        </div>

        {value.variants.map((v, idx) => (
          <div key={v.id || idx} className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Variant Name (e.g. 24-inch Heavy Stand)"
                value={v.name}
                onChange={(e) => updateVariant(idx, { name: e.target.value })}
                className="flex-1 h-7 px-2 rounded-md border border-slate-200 font-bold text-[11px]"
              />
              <input
                type="number"
                placeholder="Price ₹"
                value={v.price ?? ''}
                onChange={(e) => updateVariant(idx, { price: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-24 h-7 px-2 rounded-md border border-slate-200 font-bold text-[11px]"
              />
              <button
                type="button"
                onClick={() => removeVariant(idx)}
                className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                title="Remove Variant"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <input
                type="number"
                step="0.05"
                placeholder="Weight kg"
                value={v.weightKg ?? ''}
                onChange={(e) => updateVariant(idx, { weightKg: e.target.value === '' ? null : Number(e.target.value) })}
                className="h-7 px-2 rounded-md border border-slate-200 text-[11px]"
              />
              <input
                type="number"
                placeholder="L cm"
                value={v.lengthCm ?? ''}
                onChange={(e) => updateVariant(idx, { lengthCm: e.target.value === '' ? null : Number(e.target.value) })}
                className="h-7 px-2 rounded-md border border-slate-200 text-[11px]"
              />
              <input
                type="number"
                placeholder="W cm"
                value={v.widthCm ?? ''}
                onChange={(e) => updateVariant(idx, { widthCm: e.target.value === '' ? null : Number(e.target.value) })}
                className="h-7 px-2 rounded-md border border-slate-200 text-[11px]"
              />
              <input
                type="number"
                placeholder="H cm"
                value={v.heightCm ?? ''}
                onChange={(e) => updateVariant(idx, { heightCm: e.target.value === '' ? null : Number(e.target.value) })}
                className="h-7 px-2 rounded-md border border-slate-200 text-[11px]"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
