'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck, Truck, Store, Check, ArrowLeft,
  ArrowRight, Banknote, Building, Smartphone, UserCheck, ExternalLink,
  Copy, CheckCircle2, AlertCircle, Tag, Sparkles,
  MapPin, Navigation, Loader2,
  Plus, Pencil, Trash2, UserPlus, User
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { STORE_INFO } from '../../data/storeData';
import { subscribeToCmsUpdates } from '../../lib/adminApi';
import { resolveUpiMerchant } from '../../lib/upiPayment';
import { ChevronDown, ChevronUp } from 'lucide-react';

export default function CheckoutPage() {
  const router = useRouter();
  const {
    cart,
    placeOrder,
    showToast,
    siteSettings,
    paymentSettings,
    paymentMethodsConfig,
    bankAccounts,
    invoiceSettings,
    coupons,
    appliedCoupon,
    couponDiscount,
    applyCoupon,
    removeCoupon,
    customer,
    customerLocation,
    setCustomerDeliveryLocation,
    deliverySettings,
    deliveryFee,
    deliveryQuote,
    isCustomerLoading,
    signInWithGoogle,
    loginCustomerManually,
    signOutCustomer
  } = useStore();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Fast Sign-In / Create New ID & Profile Edit States
  const [fastSignInName, setFastSignInName] = useState('');
  const [fastSignInPhone, setFastSignInPhone] = useState('');
  const [fastSignInEmail, setFastSignInEmail] = useState('');
  const [fastSignInError, setFastSignInError] = useState('');
  const [isCreatingNewId, setIsCreatingNewId] = useState(false);

  // Saved Delivery Addresses State (Add / Select / Edit)
  interface SavedCheckoutAddress {
    id: string;
    label: 'Home' | 'Work' | 'Other';
    name: string;
    phone: string;
    streetAddress: string;
    landmark: string;
    city: string;
    pincode: string;
  }
  const [savedAddresses, setSavedAddresses] = useState<SavedCheckoutAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);
  const [isAddressFormOpen, setIsAddressFormOpen] = useState<boolean>(true);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressLabel, setAddressLabel] = useState<'Home' | 'Work' | 'Other'>('Home');

  const persistSavedAddresses = (list: SavedCheckoutAddress[]) => {
    setSavedAddresses(list);
    try {
      localStorage.setItem('ls_checkout_addresses', JSON.stringify(list));
    } catch { }
  };

  const handleSelectSavedAddress = (addr: SavedCheckoutAddress) => {
    setSelectedAddressId(addr.id);
    setEditingAddressId(null);
    setIsAddressFormOpen(false);
    setPinnedCoords(null);
    setTrackedLocationLabel('');
    setCustomerName(addr.name);
    setPhone(addr.phone);
    setStreetAddress(addr.streetAddress);
    setLandmark(addr.landmark || '');
    setCity(addr.city || 'Garhwa');
    setPincode(addr.pincode || '822114');
    setAddressLabel(addr.label || 'Home');
    setDistanceError(null);
  };

  const handleOpenAddNewAddress = () => {
    setEditingAddressId(null);
    setIsAddressFormOpen(true);
    setStreetAddress('');
    setLandmark('');
    setCity('Garhwa');
    setPincode('822114');
    setAddressLabel('Home');
  };

  const handleEditSavedAddress = (addr: SavedCheckoutAddress) => {
    setEditingAddressId(addr.id);
    setIsAddressFormOpen(true);
    setCustomerName(addr.name);
    setPhone(addr.phone);
    setStreetAddress(addr.streetAddress);
    setLandmark(addr.landmark || '');
    setCity(addr.city || 'Garhwa');
    setPincode(addr.pincode || '822114');
    setAddressLabel(addr.label || 'Home');
  };

  const handleDeleteSavedAddress = (id: string) => {
    const remaining = savedAddresses.filter((a) => a.id !== id);
    persistSavedAddresses(remaining);
    if (selectedAddressId === id) {
      if (remaining.length > 0) {
        handleSelectSavedAddress(remaining[0]);
      } else {
        setSelectedAddressId(null);
        setIsAddressFormOpen(true);
      }
    }
    showToast('Address removed.');
  };

  const handleSaveAddressCard = () => {
    if (!customerName.trim() || !phone.trim() || !streetAddress.trim() || !pincode.trim()) {
      showToast('Please enter Name, Mobile, Street Address, and Pincode to save address.');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      showToast('Please enter a valid 10-digit Indian mobile number (starting with 6-9).');
      return;
    }
    setPhone(cleanPhone);
    const addrId = editingAddressId || `addr-${Date.now()}`;
    const newEntry: SavedCheckoutAddress = {
      id: addrId,
      label: addressLabel,
      name: customerName.trim(),
      phone: cleanPhone,
      streetAddress: streetAddress.trim(),
      landmark: landmark.trim(),
      city: city.trim() || 'Garhwa',
      pincode: pincode.trim() || '822114',
    };
    const nextList = editingAddressId
      ? savedAddresses.map((a) => (a.id === editingAddressId ? newEntry : a))
      : [newEntry, ...savedAddresses];
    persistSavedAddresses(nextList);
    setSelectedAddressId(addrId);
    setEditingAddressId(null);
    setIsAddressFormOpen(false);
    showToast(editingAddressId ? 'Address updated!' : 'New address saved!');
  };

  // Customer & Shipping State
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>('delivery');
  const [streetAddress, setStreetAddress] = useState(() => customerLocation?.area || '');
  const [landmark, setLandmark] = useState(() => customerLocation?.landmark || '');
  const [city, setCity] = useState('Garhwa');
  const [pincode, setPincode] = useState(() => customerLocation?.pincode || '822114');
  const [orderNotes, setOrderNotes] = useState('');
  const [isCalculatingDistance, setIsCalculatingDistance] = useState(false);
  const [distanceCalcSource, setDistanceCalcSource] = useState<string | null>(null);
  const [distanceError, setDistanceError] = useState<string | null>(null);
  const [distanceDurationMin, setDistanceDurationMin] = useState<number | null>(null);
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);
  const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [trackedLocationLabel, setTrackedLocationLabel] = useState<string>('');
  const [osmSuggestions, setOsmSuggestions] = useState<Array<{
    lat: number;
    lng: number;
    matchedLabel: string;
    streetAddress: string;
    city: string;
    pincode: string;
    source: string;
  }>>([]);
  const [showOsmSuggestions, setShowOsmSuggestions] = useState(false);
  const [isSearchingOsm, setIsSearchingOsm] = useState(false);
  const skipNextAutoGeocodeRef = React.useRef(false);
  const [smartQuote, setSmartQuote] = useState<{
    quoteId: string;
    quoteNumber: string;
    status: string;
    expiresAt: string;
    roadDistanceKm: number;
    durationMin: number;
    distanceSource: string;
    resolvedLabel?: string;
    requiresManualQuotation: boolean;
    manualQuotationReason?: string | null;
    adminNotes?: string | null;
    isFreeDelivery: boolean;
    selectedVehicle?: { id: string; code: string; name: string; tripCount: number } | null;
    metrics?: {
      totalActualWeightKg: number;
      totalVolumetricWeightKg: number;
      totalCargoVolumeCm3: number;
      chargeableWeightKg: number;
    };
    chargesRupees: {
      subtotal: number;
      distanceCharge: number;
      weightCharge: number;
      handlingCharge: number;
      packagingCharge: number;
      sizeSurcharge: number;
      overrideAdjustment: number;
      finalDeliveryCharge: number;
      totalPayable: number;
    };
    breakdownLines: Array<{ key: string; label: string; amountPaise: number }>;
  } | null>(null);
  const [quoteActionBusy, setQuoteActionBusy] = useState(false);

  // GST Invoice & Purchase Order
  const [needGst, setNeedGst] = useState(false);
  const [gstin, setGstin] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [poNumber, setPoNumber] = useState('');

  // Payment & Counter Pickup State (no QR code, no expiry timer)
  const [paymentMethod, setPaymentMethod] = useState<'upi_qr' | 'cod' | 'netbanking' | 'store_pickup'>('upi_qr');
  const [pickupPaymentMode, setPickupPaymentMode] = useState<'cash' | 'online'>('cash');
  const [pickupHandedBy, setPickupHandedBy] = useState('');
  const [staffCodeInput, setStaffCodeInput] = useState('');
  const [isVerifyingStaff, setIsVerifyingStaff] = useState(false);
  const [verifiedStaff, setVerifiedStaff] = useState<{ id: string; name: string; staffCode: string; role: string } | null>(null);
  const [staffVerifyError, setStaffVerifyError] = useState<string | null>(null);
  const [selectedBank, setSelectedBank] = useState('State Bank of India (SBI)');
  const [utrNumber, setUtrNumber] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingOrder = React.useRef(false);
  const hasRestoredDraftRef = React.useRef(false);
  const [tempOrderId, setTempOrderId] = useState('');
  const [inputCouponCode, setInputCouponCode] = useState('');
  const [couponError, setCouponError] = useState('');

  const handleVerifyStaff = async (codeToVerify?: string) => {
    const code = (codeToVerify ?? staffCodeInput).trim();
    if (!code) {
      setStaffVerifyError('Please enter Staff Code, ID, or PIN.');
      return;
    }
    setIsVerifyingStaff(true);
    setStaffVerifyError(null);
    try {
      const res = await fetch('/api/staff/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (res.ok && data.valid && data.staff) {
        setVerifiedStaff(data.staff);
        setPickupHandedBy(`${data.staff.name} (${data.staff.staffCode})`);
        setStaffVerifyError(null);
        showToast(`Staff Verified: ${data.staff.name} (${data.staff.staffCode})`);
      } else {
        setVerifiedStaff(null);
        setPickupHandedBy('');
        setStaffVerifyError(data.error || 'Invalid Staff Code or PIN.');
      }
    } catch {
      setStaffVerifyError('Could not verify staff code. Try again.');
    } finally {
      setIsVerifyingStaff(false);
    }
  };

  // Fallback if current payment method is disabled by admin in CMS
  useEffect(() => {
    const isUpiActive = paymentMethodsConfig?.enableUPI !== false;
    const isCodActive = paymentMethodsConfig?.enableCOD !== false && paymentSettings?.codEnabled !== false;
    const isBankActive = paymentMethodsConfig?.enableBankTransfer !== false;
    const isPickupActive = paymentMethodsConfig?.enableStorePickup !== false;

    if (paymentMethod === 'upi_qr' && !isUpiActive) {
      if (isCodActive) setPaymentMethod('cod');
      else if (isBankActive) setPaymentMethod('netbanking');
      else if (isPickupActive) setPaymentMethod('store_pickup');
    } else if (paymentMethod === 'cod' && !isCodActive) {
      if (isUpiActive) setPaymentMethod('upi_qr');
      else if (isBankActive) setPaymentMethod('netbanking');
      else if (isPickupActive) setPaymentMethod('store_pickup');
    } else if (paymentMethod === 'netbanking' && !isBankActive) {
      if (isUpiActive) setPaymentMethod('upi_qr');
      else if (isCodActive) setPaymentMethod('cod');
      else if (isPickupActive) setPaymentMethod('store_pickup');
    } else if (paymentMethod === 'store_pickup' && !isPickupActive) {
      if (isUpiActive) setPaymentMethod('upi_qr');
      else if (isCodActive) setPaymentMethod('cod');
      else if (isBankActive) setPaymentMethod('netbanking');
    }
  }, [paymentMethodsConfig, paymentSettings, paymentMethod]);

  // Restore saved addresses & persisted checkout draft (preserves state when switching to UPI app)
  useEffect(() => {
    let parsedAddresses: SavedCheckoutAddress[] = [];
    try {
      const rawAddr = localStorage.getItem('ls_checkout_addresses');
      if (rawAddr) {
        const parsed = JSON.parse(rawAddr);
        if (Array.isArray(parsed) && parsed.length > 0) {
          parsedAddresses = parsed;
          setSavedAddresses(parsedAddresses);
        }
      }
    } catch { }

    let restoredDraft = false;
    try {
      const rawDraft = localStorage.getItem('ls_checkout_draft') || sessionStorage.getItem('ls_checkout_draft');
      if (rawDraft) {
        const draft = JSON.parse(rawDraft);
        if (draft && typeof draft === 'object') {
          restoredDraft = true;
          if (draft.step === 1 || draft.step === 2 || draft.step === 3) setStep(draft.step);
          if (typeof draft.customerName === 'string' && draft.customerName) setCustomerName(draft.customerName);
          if (typeof draft.phone === 'string' && draft.phone) setPhone(draft.phone);
          if (typeof draft.email === 'string') setEmail(draft.email);
          if (draft.deliveryType === 'delivery' || draft.deliveryType === 'pickup') setDeliveryType(draft.deliveryType);
          if (draft.paymentMethod === 'upi_qr' || draft.paymentMethod === 'cod' || draft.paymentMethod === 'netbanking' || draft.paymentMethod === 'store_pickup') {
            setPaymentMethod(draft.paymentMethod);
          }
          if (draft.pickupPaymentMode === 'cash' || draft.pickupPaymentMode === 'online') {
            setPickupPaymentMode(draft.pickupPaymentMode);
          }
          if (typeof draft.selectedBank === 'string' && draft.selectedBank) setSelectedBank(draft.selectedBank);
          if (typeof draft.streetAddress === 'string' && draft.streetAddress) setStreetAddress(draft.streetAddress);
          if (typeof draft.landmark === 'string') setLandmark(draft.landmark);
          if (typeof draft.city === 'string' && draft.city) setCity(draft.city);
          if (typeof draft.pincode === 'string' && draft.pincode) setPincode(draft.pincode);
          if (typeof draft.orderNotes === 'string') setOrderNotes(draft.orderNotes);
          if (typeof draft.needGst === 'boolean') setNeedGst(draft.needGst);
          if (typeof draft.gstin === 'string') setGstin(draft.gstin);
          if (typeof draft.businessName === 'string') setBusinessName(draft.businessName);
          if (typeof draft.poNumber === 'string') setPoNumber(draft.poNumber);
          if (typeof draft.utrNumber === 'string') setUtrNumber(draft.utrNumber);
          if (typeof draft.selectedAddressId === 'string') {
            setSelectedAddressId(draft.selectedAddressId);
            setIsAddressFormOpen(false);
          }
          if (typeof draft.tempOrderId === 'string' && draft.tempOrderId) {
            setTempOrderId(draft.tempOrderId);
          } else {
            const randomDigits = Math.floor(10000 + Math.random() * 90000);
            setTempOrderId(`LPZ-${randomDigits}`);
          }
        }
      }
    } catch { }

    if (!restoredDraft) {
      const randomDigits = Math.floor(10000 + Math.random() * 90000);
      setTempOrderId(`LPZ-${randomDigits}`);
      if (parsedAddresses.length > 0) {
        const first = parsedAddresses[0];
        setSelectedAddressId(first.id);
        setStreetAddress((prev) => prev || first.streetAddress || '');
        setLandmark((prev) => prev || first.landmark || '');
        setCity((prev) => prev || first.city || 'Garhwa');
        setPincode((prev) => prev || first.pincode || '822114');
        setCustomerName((prev) => prev || first.name || '');
        setPhone((prev) => prev || first.phone || '');
        setIsAddressFormOpen(false);
      }
    }

    hasRestoredDraftRef.current = true;
  }, []);

  // Auto-persist checkout draft so switching to PhonePe/GPay/Paytm & back never wipes form or UTR
  useEffect(() => {
    if (!hasRestoredDraftRef.current) return;
    const saveDraft = () => {
      try {
        const payload = JSON.stringify({
          step,
          customerName,
          phone,
          email,
          deliveryType,
          paymentMethod,
          pickupPaymentMode,
          selectedBank,
          streetAddress,
          landmark,
          city,
          pincode,
          orderNotes,
          needGst,
          gstin,
          businessName,
          poNumber,
          utrNumber,
          tempOrderId,
          selectedAddressId,
          updatedAt: Date.now(),
        });
        localStorage.setItem('ls_checkout_draft', payload);
        sessionStorage.setItem('ls_checkout_draft', payload);
      } catch { }
    };
    saveDraft();
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') saveDraft();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', saveDraft);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', saveDraft);
    };
  }, [
    step, customerName, phone, email, deliveryType, paymentMethod, pickupPaymentMode, selectedBank,
    streetAddress, landmark, city, pincode, orderNotes, needGst, gstin, businessName,
    poNumber, utrNumber, tempOrderId, selectedAddressId,
  ]);

  const isPickupOrder = deliveryType === 'pickup' || paymentMethod === 'store_pickup';
  const currentDeliveryFee = isPickupOrder
    ? 0
    : smartQuote
      ? smartQuote.chargesRupees.finalDeliveryCharge
      : typeof deliveryFee === 'number'
        ? deliveryFee
        : 0;
  const subtotal = cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);
  const finalTotal = Math.max(0, subtotal - (couponDiscount || 0) + currentDeliveryFee);

  const { upiId, upiName } = resolveUpiMerchant(
    paymentSettings?.upiId,
    paymentSettings?.upiName,
    finalTotal,
    tempOrderId ? `Order ${tempOrderId}` : 'Lapiez Order'
  );
  const formattedUpiAmount = finalTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 });

  const handleApplyCouponCode = (e?: React.FormEvent, codeToApply?: string) => {
    if (e) e.preventDefault();
    const code = (codeToApply || inputCouponCode).trim().toUpperCase();
    if (!code) {
      setCouponError('Please enter a coupon code');
      return;
    }
    setCouponError('');
    const res = applyCoupon(code, subtotal);
    if (!res.success) {
      setCouponError(res.message);
    } else {
      setInputCouponCode('');
    }
  };

  const handleCopyUpi = () => {
    navigator.clipboard.writeText(upiId);
    setCopiedUpi(true);
    showToast('UPI ID copied to clipboard!');
    setTimeout(() => setCopiedUpi(false), 2500);
  };

  // Pre-fill shipping form when customer is logged in
  useEffect(() => {
    if (customer) {
      const fullName = (customer.user_metadata?.full_name || customer.user_metadata?.name || '').trim();
      if (fullName && !customerName) {
        setCustomerName(fullName);
      }
      if (customer.email && !email && !customer.email.includes('@customer.lapiez.com') && !customer.email.includes('@guest.')) {
        setEmail(customer.email);
      }
      const custPhone = customer.phone || customer.user_metadata?.phone;
      if (custPhone && !phone) {
        setPhone(custPhone);
      }
    }
  }, [customer]);

  // Google GSI removed for direct frictionless checkout

  const handleFastCustomerSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setFastSignInError('');
    if (!fastSignInName.trim() || !fastSignInPhone.trim()) {
      setFastSignInError('Please enter your full name and 10-digit mobile number');
      return;
    }
    const cleanPhone = fastSignInPhone.trim().replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setFastSignInError('Please enter a valid 10-digit Indian mobile number (starting with 6, 7, 8 or 9)');
      return;
    }
    const emailToUse = fastSignInEmail.trim() || `${cleanPhone}@customer.lapiez.com`;
    loginCustomerManually({
      id: `usr-${Date.now()}`,
      name: fastSignInName.trim(),
      email: emailToUse,
      phone: cleanPhone,
    });
    setCustomerName(fastSignInName.trim());
    setPhone(cleanPhone);
    if (fastSignInEmail.trim()) setEmail(fastSignInEmail.trim());
    setFastSignInName('');
    setFastSignInPhone('');
    setFastSignInEmail('');
    setIsCreatingNewId(false);
    showToast(`New Customer ID created for ${fastSignInName.trim()}!`);
  };

  const cartQuoteSignature = cart
    .map((c) => `${c.product.id}:${c.variantId || ''}:${c.quantity}`)
    .join('|');

  const calculateRoadDeliveryCharge = async (
    coords?: { lat: number; lng: number },
    silent = false,
    autoFillFromGps = false,
    overrideLabel?: string
  ) => {
    if (cart.length === 0) return;
    try {
      setIsCalculatingDistance(true);
      setDistanceError(null);
      const effectiveCoords = coords || pinnedCoords;

      const res = await fetch('/api/delivery/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((item) => ({
            productId: item.product.id,
            variantId: item.variantId || null,
            quantity: item.quantity,
          })),
          customerLat: effectiveCoords?.lat,
          customerLng: effectiveCoords?.lng,
          preferResolvedLabel: autoFillFromGps,
          addressText: overrideLabel || `${streetAddress} ${landmark}`.trim(),
          city,
          pincode,
          customerName,
          customerPhone: phone,
          customerEmail: email,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setSmartQuote(null);
        const rawErr = String(data?.error || '');
        const cleanErr = /prisma|emaxconn|max client connections|connector|invocation|p20\d{2}/i.test(rawErr)
          ? 'Delivery calculation is temporarily busy. Please try again.'
          : (rawErr || 'Unable to calculate delivery charge right now.');
        setDistanceError(cleanErr);
        return;
      }

      const resolvedAreaLabel = String(
        overrideLabel || data.resolvedLabel || data.resolvedAddress?.matchedLabel || ''
      ).trim();

      if (autoFillFromGps && data.resolvedAddress) {
        skipNextAutoGeocodeRef.current = true;
        if (coords) setPinnedCoords(coords);
        if (data.resolvedAddress.streetAddress) {
          setStreetAddress(data.resolvedAddress.streetAddress);
        }
        if (data.resolvedAddress.city) {
          setCity(data.resolvedAddress.city);
        }
        if (data.resolvedAddress.pincode) {
          setPincode(data.resolvedAddress.pincode);
        }
        setShowOsmSuggestions(false);
      }

      if (resolvedAreaLabel) {
        setTrackedLocationLabel(resolvedAreaLabel);
      }

      setSmartQuote({
        quoteId: data.quoteId,
        quoteNumber: data.quoteNumber,
        status: data.status,
        expiresAt: data.expiresAt,
        roadDistanceKm: data.roadDistanceKm,
        durationMin: data.durationMin,
        distanceSource: data.distanceSource,
        resolvedLabel: resolvedAreaLabel,
        requiresManualQuotation: Boolean(data.requiresManualQuotation),
        manualQuotationReason: data.manualQuotationReason,
        isFreeDelivery: Boolean(data.isFreeDelivery),
        selectedVehicle: data.selectedVehicle || null,
        metrics: data.metrics,
        chargesRupees: data.chargesRupees,
        breakdownLines: Array.isArray(data.breakdownLines) ? data.breakdownLines : [],
      });

      setDistanceCalcSource(data.distanceSource || 'osrm');
      setDistanceDurationMin(data.durationMin || null);

      const finalArea = autoFillFromGps
        ? (data.resolvedAddress?.streetAddress || resolvedAreaLabel || streetAddress.trim() || 'Pinned GPS Location')
        : (streetAddress.trim() || resolvedAreaLabel || 'Garhwa Town');
      const finalCity = autoFillFromGps
        ? (data.resolvedAddress?.city || city.trim() || 'Garhwa')
        : (city.trim() || 'Garhwa');
      const finalPin = autoFillFromGps
        ? (data.resolvedAddress?.pincode || pincode.trim() || '822114')
        : (pincode.trim() || '822114');

      setCustomerDeliveryLocation({
        area: finalArea,
        city: finalCity,
        pincode: finalPin,
        landmark: landmark.trim() || undefined,
        distanceKm: data.roadDistanceKm,
        distanceSlab: data.selectedVehicle?.name || `${data.roadDistanceKm} km Road Distance`,
        lat: data.customerCoords?.lat,
        lng: data.customerCoords?.lng,
      });

      if (!silent) {
        if (data.requiresManualQuotation) {
          showToast('Special cargo load detected — request a manual delivery quotation below.');
        } else {
          showToast(
            `${autoFillFromGps ? 'GPS Address Autofetched' : 'Location Tracked'}: ${data.roadDistanceKm} km • ${
              data.chargesRupees.finalDeliveryCharge === 0 ? 'FREE' : `₹${data.chargesRupees.finalDeliveryCharge}`
            }`
          );
        }
      }
    } catch {
      setDistanceError('Network error calculating delivery quote.');
    } finally {
      setIsCalculatingDistance(false);
    }
  };

  // Free OpenStreetMap Address Suggestions while typing Street Address / Village / Mohalla
  useEffect(() => {
    if (!isAddressFormOpen || deliveryType !== 'delivery') return;
    const query = streetAddress.trim();
    if (query.length < 3 || skipNextAutoGeocodeRef.current) {
      setOsmSuggestions([]);
      return;
    }
    const searchTimer = setTimeout(async () => {
      try {
        setIsSearchingOsm(true);
        const searchQ = [query, city.trim()].filter(Boolean).join(', ');
        const res = await fetch(`/api/delivery/geocode?q=${encodeURIComponent(searchQ)}`);
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && Array.isArray(data.results)) {
          setOsmSuggestions(data.results);
        }
      } catch {
      } finally {
        setIsSearchingOsm(false);
      }
    }, 450);
    return () => clearTimeout(searchTimer);
  }, [streetAddress, city, isAddressFormOpen, deliveryType]);

  // Auto-track real location & recalculate road distance whenever address details change
  useEffect(() => {
    if (deliveryType !== 'delivery' || cart.length === 0) return;
    if (skipNextAutoGeocodeRef.current) {
      skipNextAutoGeocodeRef.current = false;
      return;
    }
    // Preserve active manual quote flow unless cart contents change
    if (
      smartQuote?.requiresManualQuotation &&
      (smartQuote.status === 'MANUAL_REQUESTED' || smartQuote.status === 'MANUAL_QUOTED' || smartQuote.status === 'CONFIRMED')
    ) {
      return;
    }
    const hasLocationInput =
      Boolean(pinnedCoords) ||
      streetAddress.trim().length >= 3 ||
      pincode.trim().length >= 6;
    if (!hasLocationInput) return;

    const timer = setTimeout(() => {
      calculateRoadDeliveryCharge(pinnedCoords || undefined, true);
    }, 700);

    return () => clearTimeout(timer);
  }, [deliveryType, cartQuoteSignature, streetAddress, landmark, city, pincode]);

  // Recalculate automatically if delivery settings update in another tab or quote expires
  useEffect(() => {
    const unsub = subscribeToCmsUpdates(() => {
      if (deliveryType === 'delivery' && cart.length > 0) {
        calculateRoadDeliveryCharge(undefined, true);
      }
    });
    const expiryCheck = setInterval(() => {
      if (
        deliveryType === 'delivery' &&
        smartQuote &&
        !smartQuote.requiresManualQuotation &&
        new Date(smartQuote.expiresAt).getTime() <= Date.now()
      ) {
        calculateRoadDeliveryCharge(undefined, true);
      }
    }, 30000);
    return () => {
      unsub();
      clearInterval(expiryCheck);
    };
  }, [deliveryType, smartQuote?.expiresAt, smartQuote?.requiresManualQuotation, cartQuoteSignature]);

  const handleRequestManualQuote = async () => {
    if (!smartQuote?.quoteId) return;
    setQuoteActionBusy(true);
    try {
      const res = await fetch('/api/delivery/quote', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quoteId: smartQuote.quoteId,
          action: 'request_manual',
          customerName,
          customerPhone: phone,
          customerEmail: email,
          deliveryAddress: `${streetAddress}, ${city} - ${pincode}`.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSmartQuote((prev) => (prev ? { ...prev, status: 'MANUAL_REQUESTED' } : prev));
        showToast(`Manual quotation #${smartQuote.quoteNumber} requested! Our team will update your quote shortly.`);
      }
    } finally {
      setQuoteActionBusy(false);
    }
  };

  const handleRefreshQuoteStatus = async () => {
    if (!smartQuote?.quoteId) return;
    setQuoteActionBusy(true);
    try {
      const res = await fetch(`/api/delivery/quote?id=${encodeURIComponent(smartQuote.quoteId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (res.ok && data.quote) {
        const q = data.quote;
        const finalFeeRupees = Math.round(Number(q.finalDeliveryChargePaise || 0)) / 100;
        const subtotalRupees = Math.round(Number(q.subtotalPaise || 0)) / 100;
        setSmartQuote((prev) =>
          prev
            ? {
              ...prev,
              status: q.status,
              adminNotes: q.adminNotes,
              expiresAt: q.expiresAt,
              chargesRupees: {
                ...prev.chargesRupees,
                finalDeliveryCharge: finalFeeRupees,
                totalPayable: subtotalRupees + finalFeeRupees,
              },
            }
            : prev
        );
        if (q.status === 'MANUAL_QUOTED') {
          showToast(`Admin quoted ₹${finalFeeRupees} for delivery! Please confirm below.`);
        }
      }
    } finally {
      setQuoteActionBusy(false);
    }
  };

  const handleConfirmManualQuote = async () => {
    if (!smartQuote?.quoteId) return;
    setQuoteActionBusy(true);
    try {
      const res = await fetch('/api/delivery/quote', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quoteId: smartQuote.quoteId, action: 'confirm_manual' }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSmartQuote((prev) => (prev ? { ...prev, status: 'CONFIRMED' } : prev));
        showToast('Quoted delivery amount confirmed! You can now proceed to payment.');
      } else {
        showToast(data.error || 'Could not confirm quote.');
      }
    } finally {
      setQuoteActionBusy(false);
    }
  };

  const handlePinCurrentGpsLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setDistanceError('Your browser does not support GPS location. Please enter your Street Address and tap "Check from Address".');
      return;
    }
    setIsCalculatingDistance(true);
    setDistanceError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPinnedCoords(coords);
        calculateRoadDeliveryCharge(coords, false, true);
      },
      (err) => {
        if (err && (err.code === err.TIMEOUT || err.code === err.POSITION_UNAVAILABLE)) {
          // Retry with standard network/WiFi location if high-accuracy GPS timed out indoors
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
              setPinnedCoords(coords);
              calculateRoadDeliveryCharge(coords, false, true);
            },
            () => {
              setIsCalculatingDistance(false);
              setDistanceError('GPS signal weak or permission denied. Enter your Street Address below to track via OpenStreetMap.');
            },
            { enableHighAccuracy: false, timeout: 12000, maximumAge: 120000 }
          );
          return;
        }
        setIsCalculatingDistance(false);
        setDistanceError('GPS permission denied. Enter your Street Address and Pincode below to track via OpenStreetMap.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleValidateStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !phone.trim()) {
      showToast('Please enter your full name and 10-digit mobile number');
      return;
    }
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      showToast('Please enter a valid 10-digit Indian mobile number (starting with 6-9)');
      return;
    }
    if (cleanPhone !== phone) setPhone(cleanPhone);
    if (deliveryType === 'delivery') {
      if (!streetAddress.trim() || !pincode.trim()) {
        showToast('Please enter your delivery street address and pincode');
        return;
      }
      if (distanceError && !smartQuote) {
        showToast(distanceError);
        return;
      }
      if (smartQuote?.requiresManualQuotation && smartQuote.status !== 'CONFIRMED') {
        showToast('Manual delivery quotation requires customer confirmation before proceeding to payment.');
        return;
      }
      // Auto-save current entered address into savedAddresses if not matching an existing saved card
      const cleanStreet = streetAddress.trim();
      const alreadySaved = savedAddresses.some(
        (a) =>
          a.streetAddress.toLowerCase() === cleanStreet.toLowerCase() &&
          a.pincode === pincode.trim() &&
          a.name.toLowerCase() === customerName.trim().toLowerCase()
      );
      if (!alreadySaved) {
        const autoId = editingAddressId || `addr-${Date.now()}`;
        const entry: SavedCheckoutAddress = {
          id: autoId,
          label: addressLabel,
          name: customerName.trim(),
          phone: phone.trim(),
          streetAddress: cleanStreet,
          landmark: landmark.trim(),
          city: city.trim() || 'Garhwa',
          pincode: pincode.trim() || '822114',
        };
        const updated = editingAddressId
          ? savedAddresses.map((a) => (a.id === editingAddressId ? entry : a))
          : [entry, ...savedAddresses];
        persistSavedAddresses(updated);
        setSelectedAddressId(autoId);
      }
      setIsAddressFormOpen(false);
      setEditingAddressId(null);
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedToPayment = () => {
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinalOrderSubmit = async () => {
    if (submittingOrder.current) return;
    const isPickup = deliveryType === 'pickup' || paymentMethod === 'store_pickup';
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    if (!customerName.trim() || !/^[6-9]\d{9}$/.test(cleanPhone)) {
      showToast('Please enter your Name and valid 10-digit mobile number in Step 1.');
      setStep(1);
      setIsAddressFormOpen(true);
      return;
    }
    if (!isPickup && (!streetAddress.trim() || !pincode.trim())) {
      showToast('Please enter your delivery address and pincode in Step 1.');
      setStep(1);
      setIsAddressFormOpen(true);
      return;
    }

    // Strict mandatory staff verification check for showroom counter pickup orders
    if (isPickup && !verifiedStaff && !pickupHandedBy.trim()) {
      showToast('Store Pickup requires verified Staff Code / PIN to cut bill!');
      const el = document.getElementById('pickup-staff-code');
      if (el) {
        el.focus();
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
      }
      return;
    }

    const isOnlineUpiFlow =
      paymentMethod === 'upi_qr' || (paymentMethod === 'store_pickup' && pickupPaymentMode === 'online');
    const effectiveUtr = utrNumber.trim();

    if (isOnlineUpiFlow && (!effectiveUtr || !/^[A-Za-z0-9-]{6,40}$/.test(effectiveUtr))) {
      showToast('Please enter your 12-digit UPI Transaction Reference (UTR) after completing payment.');
      const targetId = paymentMethod === 'store_pickup' ? 'pickup-upi-utr' : 'delivery-upi-utr';
      const el = document.getElementById(targetId);
      if (el) {
        el.focus();
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
      }
      return;
    }

    submittingOrder.current = true;
    setIsSubmitting(true);

    const showroomAddr = siteSettings?.address || `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`;
    const pickupStaffText = pickupHandedBy.trim() ? ` • Handed Over By: ${pickupHandedBy.trim()}` : '';
    const fullAddress = isPickup
      ? `Showroom Counter Pickup (${showroomAddr})${pickupStaffText}`
      : `${streetAddress}${landmark ? `, Near ${landmark}` : ''}, ${city}, Jharkhand - ${pincode}`;

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    const billedAt = `${dateStr}, ${timeStr}`;

    const newOrder = {
      orderId: tempOrderId,
      customerId: customer?.id || `cust-${Date.now()}`,
      customerName: customerName.trim(),
      phone: cleanPhone,
      email: email || customer?.email || 'customer@lapiez.com',
      address: fullAddress,
      deliveryType: isPickup ? 'pickup' : 'delivery',
      pickupHandedBy: pickupHandedBy.trim() || null,
      staffCode: verifiedStaff?.staffCode || null,
      staffId: verifiedStaff?.id || null,
      billedAt,
      billedDate: dateStr,
      billedTime: timeStr,
      items: cart.map(item => ({
        id: item.product.id,
        productId: item.product.id,
        variantId: item.variantId || null,
        variantName: item.variantName || null,
        name: item.variantName ? `${item.product.name} (${item.variantName})` : item.product.name,
        price: item.product.price,
        quantity: item.quantity,
        image: item.product.image,
        category: item.product.category,
        sku: item.product.sku || item.product.id
      })),
      deliveryQuoteId: isPickup ? null : (smartQuote?.quoteId || null),
      customerLat: isPickup ? null : (pinnedCoords?.lat ?? customerLocation?.lat ?? null),
      customerLng: isPickup ? null : (pinnedCoords?.lng ?? customerLocation?.lng ?? null),
      pincode,
      city,
      totalAmount: finalTotal,
      subtotalAmount: subtotal,
      deliveryFee: currentDeliveryFee,
      distanceKm: isPickup ? 0 : (smartQuote?.roadDistanceKm ?? customerLocation?.distanceKm ?? 2),
      distanceSlab: isPickup ? 'Showroom Counter Pickup' : (smartQuote?.selectedVehicle?.name || customerLocation?.distanceSlab || 'Smart Delivery'),
      couponCode: appliedCoupon?.code || null,
      couponDiscount: couponDiscount || 0,
      paymentMethod:
        paymentMethod === 'upi_qr'
          ? 'UPI ID (GPay / PhonePe / Paytm)'
          : paymentMethod === 'cod'
            ? 'Cash on Delivery (COD)'
            : paymentMethod === 'store_pickup'
              ? (pickupPaymentMode === 'online' ? 'Store Pickup (Online UPI)' : 'Store Pickup (Cash at Counter)')
              : `NetBanking / Bank Transfer (${selectedBank})`,
      utrNumber: isOnlineUpiFlow ? effectiveUtr : (effectiveUtr || null),
      orderDate: billedAt,
      date: dateStr,
      gstin: needGst ? gstin : null,
      businessName: needGst ? businessName : null,
      poNumber: poNumber.trim() || null,
      notes: appliedCoupon
        ? `${orderNotes ? orderNotes + ' | ' : ''}Coupon Applied: ${appliedCoupon.code} (₹${couponDiscount} OFF)`
        : orderNotes || null,
      trackingSteps: [
        { step: 'Order Placed', time: 'Just now', done: true },
        { step: 'Showroom Verification', time: 'Next 15 mins', done: true },
        { step: 'Hardware Testing & Pack', time: 'Pending', done: false },
        { step: 'Out for Delivery / Ready', time: 'Same-day', done: false },
        { step: 'Delivered / Handed Over', time: 'Today', done: false }
      ]
    };

    try {
      const createdInvoice = await placeOrder(newOrder);
      try {
        localStorage.removeItem('ls_checkout_draft');
        sessionStorage.removeItem('ls_checkout_draft');
      } catch { }
      const confirmedOrderId = createdInvoice?.orderId || tempOrderId;
      router.push(`/order-success/${encodeURIComponent(confirmedOrderId)}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to place the order. Please try again.');
      submittingOrder.current = false;
      setIsSubmitting(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center bg-[#F1F3F6]">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-[#1A56DB] mb-4">
          <Truck className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-black text-gray-900 mb-2">Checkout is Empty</h1>
        <p className="text-sm text-gray-500 max-w-md mb-6">
          You don't have any items in your checkout session. Select products from our catalog to begin checkout.
        </p>
        <Link
          href="/shop"
          className="h-11 px-6 rounded-xl bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-semibold text-sm flex items-center gap-2 transition-colors shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Browse Catalog</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] pb-64 sm:pb-32 min-h-screen">
      {/* Flipkart-Style Sticky Checkout Header */}
      <div className="sticky top-0 z-40 bg-white border-b border-slate-200 px-3 sm:px-6 py-2.5 shadow-2xs">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (step > 1) setStep((step - 1) as 1 | 2);
                else router.push('/cart');
              }}
              className="p-1.5 -ml-1 rounded-full hover:bg-slate-100 text-slate-800 cursor-pointer shrink-0"
              aria-label="Go Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 truncate leading-tight">
                {step === 1 ? 'Delivery Address' : step === 2 ? 'Order Summary' : 'Payments'}
              </h1>
              <span className="text-[10.5px] text-slate-500 font-medium block">
                Step {step} of 3 • Ref #{tempOrderId}
              </span>
            </div>
          </div>

          <span className="text-xs font-extrabold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg font-mono shrink-0">
            ₹{formattedUpiAmount}
          </span>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-2.5 sm:px-6 pt-3 sm:pt-6">

        {/* Compact Mobile-Friendly 3-Step Stepper */}
        <div className="flex items-center justify-between max-w-md mx-auto mb-4 sm:mb-6 px-2">
          {([
            { num: 1 as const, label: 'Delivery Details' },
            { num: 2 as const, label: 'Order Review' },
            { num: 3 as const, label: 'Payment & Confirm' }
          ] as const).map((s, idx, arr) => {
            const isCompleted = step > s.num;
            const isCurrent = step === s.num;
            return (
              <React.Fragment key={s.num}>
                <div className="flex flex-col items-center text-center cursor-pointer" onClick={() => { if (step > s.num) setStep(s.num); }}>
                  <div
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm mb-1.5 transition-all ${isCurrent
                      ? 'bg-blue-600 text-white ring-4 ring-blue-100 shadow-md'
                      : isCompleted
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-slate-200 text-slate-500'
                      }`}
                  >
                    {isCompleted ? <Check className="w-4 h-4 stroke-[3]" /> : s.num}
                  </div>
                  <span className={`text-[11px] sm:text-xs font-bold ${isCurrent ? 'text-blue-600' : isCompleted ? 'text-slate-900' : 'text-slate-400'}`}>
                    {s.label}
                  </span>
                </div>
                {idx < arr.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-2 sm:mx-4 mb-4 transition-colors ${step > s.num ? 'bg-emerald-500' : 'bg-slate-200'}`} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Single-Column Flipkart-Style Checkout Layout */}
        <div className="max-w-3xl mx-auto space-y-6">

          {/* Main Form & Payment Systems */}
          <div className="space-y-6">

            <>

              {/* Customer Account Bar: Active Profile / Create New ID / Google Sign-In */}
              {!isCustomerLoading && (
                <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-2xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm shrink-0 ${customer ? 'bg-emerald-600 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
                        {customer
                          ? (customer.user_metadata?.full_name || customer.user_metadata?.name || customer.email || 'U')[0].toUpperCase()
                          : <User className="w-4 h-4" />
                        }
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {customerName || customer?.user_metadata?.full_name || customer?.user_metadata?.name || 'Guest Customer'}
                          </span>
                          {customer && (
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              Active ID
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {phone ? `Mobile: ${phone}` : 'Enter details below'}{' '}
                          {email && !email.includes('@customer.lapiez.com') ? `• ${email}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setIsCreatingNewId((prev) => !prev)}
                        className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{isCreatingNewId ? 'Close' : 'Create New ID'}</span>
                      </button>

                      {customer ? (
                        <button
                          type="button"
                          onClick={() => {
                            signOutCustomer();
                            setIsCreatingNewId(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-bold cursor-pointer transition-colors"
                        >
                          Switch ID
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => signInWithGoogle('/checkout')}
                          className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs rounded-xl border border-slate-300 shadow-2xs flex items-center gap-1.5 cursor-pointer"
                        >
                          <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                          </svg>
                          <span>Google Login</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Create New Customer ID Form */}
                  {isCreatingNewId && (
                    <form onSubmit={handleFastCustomerSignIn} className="pt-3 border-t border-slate-100 space-y-3">
                      <div className="text-xs font-bold text-slate-800">Create New Customer ID</div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          required
                          placeholder="Full Name *"
                          value={fastSignInName}
                          onChange={(e) => setFastSignInName(e.target.value)}
                          className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                        <input
                          type="tel"
                          required
                          placeholder="10-Digit Mobile *"
                          value={fastSignInPhone}
                          onChange={(e) => setFastSignInPhone(e.target.value)}
                          className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                        <input
                          type="email"
                          placeholder="Email (Optional)"
                          value={fastSignInEmail}
                          onChange={(e) => setFastSignInEmail(e.target.value)}
                          className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                      </div>
                      {fastSignInError && (
                        <p className="text-[11px] font-semibold text-rose-600">{fastSignInError}</p>
                      )}
                      <button
                        type="submit"
                        className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                      >
                        Create &amp; Use This ID
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* STEP 1: Customer & Delivery Address Form */}
              {step === 1 && (
                <form id="checkout-step1-form" onSubmit={handleValidateStep1} className="rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 shadow-xs space-y-5">

                  {/* Contact Information */}
                  <div>
                    <h3 className="text-base font-bold text-slate-900 mb-4 pb-2 border-b border-slate-100 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">1</span>
                      <span>Customer Contact Information</span>
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700">Full Name *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Rajesh Kumar"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700">Mobile / WhatsApp Number *</label>
                        <input
                          type="tel"
                          required
                          placeholder="e.g. 9876543210"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-xs font-semibold text-slate-700">Email Address (for Digital GST Bill)</label>
                        <input
                          type="email"
                          placeholder="e.g. rajesh@example.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Delivery Preference */}
                  <div className="pt-2">
                    <h3 className="text-base font-bold text-slate-900 mb-4 pb-2 border-b border-slate-100 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">2</span>
                      <span>Choose Delivery Method</span>
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryType('delivery');
                          if (paymentMethod === 'store_pickup') setPaymentMethod('upi_qr');
                        }}
                        className={`p-4 rounded-2xl text-left border-2 transition-all flex items-start gap-3 ${deliveryType === 'delivery'
                          ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                          }`}
                      >
                        <Truck className={`w-5 h-5 flex-shrink-0 mt-0.5 ${deliveryType === 'delivery' ? 'text-blue-600' : 'text-slate-400'}`} />
                        <div>
                          <strong className="block text-xs font-bold text-slate-900">Same-Day Local Delivery</strong>
                          <span className="text-[11px] text-slate-500">Free door-to-door delivery in Garhwa & nearby villages.</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setDeliveryType('pickup');
                          setPaymentMethod('store_pickup');
                        }}
                        className={`p-4 rounded-2xl text-left border-2 transition-all flex items-start gap-3 ${deliveryType === 'pickup'
                          ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                          : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                          }`}
                      >
                        <Store className={`w-5 h-5 flex-shrink-0 mt-0.5 ${deliveryType === 'pickup' ? 'text-blue-600' : 'text-slate-400'}`} />
                        <div>
                          <strong className="block text-xs font-bold text-slate-900">Showroom Pickup (30 Mins)</strong>
                          <span className="text-[11px] text-slate-500">Opposite G P Plaza, Chiniya Road. Test before taking home.</span>
                        </div>
                      </button>
                    </div>

                    {/* Saved Addresses & Add/Edit Address Section */}
                    {deliveryType === 'delivery' ? (
                      <div className="space-y-4 pt-2">
                        {/* Saved Address Cards (Flipkart Style) */}
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-800">
                              Saved Delivery Addresses ({savedAddresses.length})
                            </span>
                            <button
                              type="button"
                              onClick={handleOpenAddNewAddress}
                              className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add a new address</span>
                            </button>
                          </div>

                          {savedAddresses.length > 0 && (
                            <div className="space-y-2">
                              {savedAddresses.map((addr) => {
                                const isSelected = selectedAddressId === addr.id && !isAddressFormOpen;
                                return (
                                  <div
                                    key={addr.id}
                                    onClick={() => handleSelectSavedAddress(addr)}
                                    className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all flex items-start justify-between gap-3 ${
                                      isSelected
                                        ? 'border-blue-600 bg-blue-50/40 shadow-2xs'
                                        : 'border-slate-200 bg-white hover:border-slate-300'
                                    }`}
                                  >
                                    <div className="space-y-1 text-xs min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-extrabold text-slate-900">{addr.name}</span>
                                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] uppercase">
                                          {addr.label}
                                        </span>
                                        {isSelected && (
                                          <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white font-bold text-[10px]">
                                            Deliver Here
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-slate-600 leading-snug">
                                        {addr.streetAddress}
                                        {addr.landmark ? `, Near ${addr.landmark}` : ''}, {addr.city} - {addr.pincode}
                                      </p>
                                      <p className="text-slate-700 font-mono font-semibold text-[11px]">{addr.phone}</p>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        onClick={() => handleEditSavedAddress(addr)}
                                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteSavedAddress(addr.id)}
                                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 cursor-pointer"
                                        title="Remove Address"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Smart Product-Based Delivery & Road Distance Card */}
                        <div className={`p-3.5 rounded-2xl border text-xs space-y-2.5 ${smartQuote?.requiresManualQuotation && smartQuote.status !== 'CONFIRMED'
                          ? 'bg-amber-50 border-amber-200 text-amber-950'
                          : smartQuote
                            ? 'bg-emerald-50/70 border-emerald-200 text-slate-900'
                            : 'bg-blue-50/70 border-blue-200 text-slate-900'
                          }`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-start gap-2">
                              <Navigation className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
                              <div>
                                <strong className="font-bold block text-slate-900">
                                  Delivery Charge
                                </strong>
                                {(trackedLocationLabel || smartQuote?.resolvedLabel) && (
                                  <span className="text-[11px] font-bold text-blue-700 block truncate max-w-[260px] sm:max-w-md">
                                    Tracked: {smartQuote?.resolvedLabel || trackedLocationLabel}
                                  </span>
                                )}
                                <span className="text-[11px] text-slate-600">
                                  {smartQuote
                                    ? `Road Distance: ${smartQuote.roadDistanceKm} km${distanceDurationMin ? ` (~${distanceDurationMin} min)` : ''}${smartQuote.selectedVehicle
                                      ? ` • Vehicle: ${smartQuote.selectedVehicle.name}${smartQuote.selectedVehicle.tripCount > 1 ? ` (${smartQuote.selectedVehicle.tripCount} trips)` : ''}`
                                      : ''
                                    } • Fee: ${smartQuote.requiresManualQuotation && smartQuote.status === 'CALCULATED'
                                      ? 'Manual Quote Required'
                                      : currentDeliveryFee === 0
                                        ? 'FREE'
                                        : `₹${currentDeliveryFee}`
                                    }`
                                    : isCalculatingDistance
                                      ? 'Tracking real location via OpenStreetMap...'
                                      : 'Pin your live GPS or enter your address to track real distance'}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <button
                                type="button"
                                onClick={handlePinCurrentGpsLocation}
                                disabled={isCalculatingDistance}
                                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] flex items-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                              >
                                {isCalculatingDistance ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <MapPin className="w-3.5 h-3.5" />
                                )}
                                <span>Pin Live GPS</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setPinnedCoords(null);
                                  calculateRoadDeliveryCharge(undefined, false);
                                }}
                                disabled={isCalculatingDistance}
                                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <span>Check from Address</span>
                              </button>
                            </div>
                          </div>

                          {smartQuote?.requiresManualQuotation && (
                            <div className="p-3 rounded-xl bg-white border border-amber-300 space-y-2">
                              <p className="font-bold text-amber-900">
                                {smartQuote.manualQuotationReason || 'Custom delivery quotation needed for this order.'}
                              </p>
                              {smartQuote.status === 'CALCULATED' && (
                                <button
                                  type="button"
                                  disabled={quoteActionBusy}
                                  onClick={handleRequestManualQuote}
                                  className="px-3.5 py-2 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs cursor-pointer"
                                >
                                  {quoteActionBusy ? 'Submitting...' : 'Request Manual Delivery Quotation'}
                                </button>
                              )}
                              {smartQuote.status === 'MANUAL_REQUESTED' && (
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span className="text-amber-800 font-semibold">
                                    Quote #{smartQuote.quoteNumber} submitted! Waiting for Showroom Admin quote.
                                  </span>
                                  <button
                                    type="button"
                                    disabled={quoteActionBusy}
                                    onClick={handleRefreshQuoteStatus}
                                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                                  >
                                    Check Quote Status
                                  </button>
                                </div>
                              )}
                              {smartQuote.status === 'MANUAL_QUOTED' && (
                                <div className="space-y-2">
                                  <p className="font-bold text-emerald-800">
                                    Showroom Quoted Delivery Fee: ₹{currentDeliveryFee.toLocaleString('en-IN')}
                                    {smartQuote.adminNotes ? ` (${smartQuote.adminNotes})` : ''}
                                  </p>
                                  <button
                                    type="button"
                                    disabled={quoteActionBusy}
                                    onClick={handleConfirmManualQuote}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                  >
                                    Confirm Quoted Delivery Amount (₹{currentDeliveryFee})
                                  </button>
                                </div>
                              )}
                              {smartQuote.status === 'CONFIRMED' && (
                                <p className="font-bold text-emerald-700 flex items-center gap-1.5">
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>Quoted delivery fee (₹{currentDeliveryFee}) confirmed!</span>
                                </p>
                              )}
                            </div>
                          )}

                          {distanceError && (
                            <div className="text-[11px] font-semibold text-rose-700 bg-white/90 border border-rose-200 px-3 py-2 rounded-xl flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{distanceError}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => calculateRoadDeliveryCharge()}
                                disabled={isCalculatingDistance}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold shrink-0 cursor-pointer"
                              >
                                Retry
                              </button>
                            </div>
                          )}
                        </div>

                        {(isAddressFormOpen || savedAddresses.length === 0) && (
                          <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900">
                                {editingAddressId ? 'Edit Delivery Address' : 'Enter Delivery Address'}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {(['Home', 'Work', 'Other'] as const).map((lbl) => (
                                  <button
                                    key={lbl}
                                    type="button"
                                    onClick={() => setAddressLabel(lbl)}
                                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                                      addressLabel === lbl
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-white text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    {lbl}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-1 relative">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-semibold text-slate-700">Street Address / Mohalla / Village *</label>
                                {isSearchingOsm && (
                                  <span className="text-[10px] text-blue-600 font-semibold flex items-center gap-1">
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    Searching OpenStreetMap...
                                  </span>
                                )}
                              </div>
                              <input
                                type="text"
                                required
                                placeholder="e.g. Near Bus Stand, Main Market, Ward No. 4"
                                value={streetAddress}
                                onFocus={() => {
                                  if (osmSuggestions.length > 0) setShowOsmSuggestions(true);
                                }}
                                onBlur={() => {
                                  setTimeout(() => setShowOsmSuggestions(false), 180);
                                }}
                                onChange={(e) => {
                                  setPinnedCoords(null);
                                  setStreetAddress(e.target.value);
                                  setShowOsmSuggestions(true);
                                }}
                                className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                              />
                              {showOsmSuggestions && osmSuggestions.length > 0 && (
                                <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto divide-y divide-slate-100">
                                  {osmSuggestions.map((s, idx) => (
                                    <button
                                      key={`${s.lat}-${s.lng}-${idx}`}
                                      type="button"
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        skipNextAutoGeocodeRef.current = true;
                                        const coords = { lat: s.lat, lng: s.lng };
                                        setPinnedCoords(coords);
                                        setStreetAddress(s.streetAddress || s.matchedLabel);
                                        if (s.city) setCity(s.city);
                                        if (s.pincode) setPincode(s.pincode);
                                        setTrackedLocationLabel(s.matchedLabel);
                                        setShowOsmSuggestions(false);
                                        calculateRoadDeliveryCharge(coords, false, false, s.matchedLabel);
                                      }}
                                      className="w-full text-left px-3 py-2 hover:bg-blue-50 transition-colors flex items-start gap-2 cursor-pointer"
                                    >
                                      <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                                      <div className="min-w-0">
                                        <span className="text-xs font-bold text-slate-900 block truncate">
                                          {s.streetAddress || s.matchedLabel}
                                        </span>
                                        <span className="text-[10.5px] text-slate-500 block truncate">
                                          {s.matchedLabel}
                                        </span>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-700">Landmark</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Near Shiv Mandir"
                                  value={landmark}
                                  onChange={(e) => {
                                    setPinnedCoords(null);
                                    setLandmark(e.target.value);
                                  }}
                                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-700">City</label>
                                <input
                                  type="text"
                                  value={city}
                                  onChange={(e) => {
                                    setPinnedCoords(null);
                                    setCity(e.target.value);
                                  }}
                                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-700">Pincode *</label>
                                <input
                                  type="text"
                                  required
                                  placeholder="822114"
                                  value={pincode}
                                  onChange={(e) => {
                                    setPinnedCoords(null);
                                    setPincode(e.target.value);
                                  }}
                                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 font-mono"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1">
                              {savedAddresses.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsAddressFormOpen(false);
                                    setEditingAddressId(null);
                                  }}
                                  className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={handleSaveAddressCard}
                                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                              >
                                {editingAddressId ? 'Update Address' : 'Save Address'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                        <strong className="block font-bold">Showroom Address for Counter Collection:</strong>
                        <p>Lapiez, In front of G P Plaza, Chiniya Road, Garhwa, Jharkhand - 822114</p>
                        <p className="text-[11px] text-amber-800 pt-1">
                          Timings: Monday to Saturday (10:00 AM - 8:30 PM). Your items will be packaged and ready with test certificates.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Optional GST Invoicing Box */}
                  <div className="pt-2 border-t border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={needGst}
                        onChange={(e) => setNeedGst(e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300"
                      />
                      <span className="text-xs font-bold text-slate-900">
                        I require an official Business GST Tax Invoice (for ITC input credit)
                      </span>
                    </label>

                    {needGst && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-700">Company / Firm Name *</label>
                          <input
                            type="text"
                            required={needGst}
                            placeholder="e.g. Maa Tara Enterprises"
                            value={businessName}
                            onChange={(e) => setBusinessName(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-700">15-Digit GSTIN Number *</label>
                          <input
                            type="text"
                            required={needGst}
                            placeholder="20AAAAA0000A1Z5"
                            value={gstin}
                            onChange={(e) => setGstin(e.target.value.toUpperCase())}
                            className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 font-mono uppercase"
                          />
                        </div>
                        <div className="sm:col-span-2 space-y-1 pt-1">
                          <label className="text-xs font-semibold text-slate-700">Corporate Purchase Order (P.O.) Number (Optional)</label>
                          <input
                            type="text"
                            placeholder="e.g. PO-GARHWA-2026-042"
                            value={poNumber}
                            onChange={(e) => setPoNumber(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Delivery Notes */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-700">Order Notes (Optional instructions)</label>
                    <input
                      type="text"
                      placeholder="e.g. Call before coming, please install Windows 11 updates"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      className="w-full h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900"
                    />
                  </div>

                </form>
              )}

              {/* STEP 2: Order Review & Confirmation */}
              {step === 2 && (
                <div className="rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <h3 className="text-base font-bold text-slate-900">
                      Review Your Order & Delivery Details
                    </h3>
                    <button
                      onClick={() => setStep(1)}
                      className="text-xs font-bold text-blue-600 hover:text-blue-700"
                    >
                      Edit Details
                    </button>
                  </div>

                  {/* Customer Details Snapshot */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                    <div className="flex justify-between text-slate-600">
                      <span>Customer:</span>
                      <strong className="text-slate-900">{customerName} ({phone})</strong>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Email:</span>
                      <strong className="text-slate-900">{email || 'N/A'}</strong>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Delivery Mode:</span>
                      <strong className="text-blue-700 uppercase">
                        {deliveryType === 'delivery' ? 'Home Delivery in Garhwa' : 'Showroom Pickup (Chiniya Road)'}
                      </strong>
                    </div>
                    {deliveryType === 'delivery' && (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>Address:</span>
                          <strong className="text-slate-900 text-right max-w-xs">
                            {streetAddress}, {city} - {pincode}
                          </strong>
                        </div>
                        <div className="flex justify-between items-center text-slate-600 pt-1 border-t border-slate-200/80">
                          <span>Delivery Charge:</span>
                          <div className="flex items-center gap-2">
                            <span className={`font-bold ${currentDeliveryFee === 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                              {currentDeliveryFee === 0 ? 'FREE' : `₹${currentDeliveryFee}`}
                            </span>
                          </div>
                        </div>
                      </>
                    )}
                    {needGst && (
                      <div className="flex justify-between text-slate-600 pt-2 border-t border-slate-200">
                        <span>GST Invoicing:</span>
                        <strong className="text-slate-900">{businessName} ({gstin})</strong>
                      </div>
                    )}
                  </div>

                  {/* Items in Order */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Items in This Package ({cart.length})
                    </h4>
                    <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                      {cart.map((item) => (
                        <div key={item.product.id} className="p-3 bg-white flex items-center justify-between gap-3 text-xs">
                          <div className="flex items-center gap-3 min-w-0">
                            <img src={item.product.image} alt={item.product.name} className="w-12 h-12 object-contain rounded-lg border border-slate-100 p-1 flex-shrink-0" />
                            <div className="truncate">
                              <span className="font-bold text-slate-900 block truncate">{item.product.name}</span>
                              <span className="text-slate-500 font-mono text-[11px]">Qty: {item.quantity} × ₹{item.product.price.toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                          <span className="font-black text-slate-900 font-mono">
                            ₹{(item.product.price * item.quantity).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Coupon & Clean Price Details inside Step 2 Order Review */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-blue-600" />
                        <span>Apply Coupon Code</span>
                      </span>
                      {appliedCoupon && (
                        <button
                          type="button"
                          onClick={removeCoupon}
                          className="text-[11px] text-red-600 hover:text-red-700 font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    {!appliedCoupon ? (
                      <form onSubmit={(e) => handleApplyCouponCode(e)} className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Enter Promo / Coupon Code"
                          value={inputCouponCode}
                          onChange={(e) => setInputCouponCode(e.target.value.toUpperCase())}
                          className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-300 text-xs font-mono uppercase focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors cursor-pointer"
                        >
                          Apply
                        </button>
                      </form>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-emerald-900">{appliedCoupon.code} Applied</span>
                        <span className="font-bold text-emerald-700">-₹{couponDiscount.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    {couponError && <p className="text-[11px] text-red-600 font-medium">{couponError}</p>}

                    <div className="space-y-1.5 pt-2 border-t border-slate-200 text-slate-600">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span className="text-slate-900 font-semibold">₹{subtotal.toLocaleString('en-IN')}</span>
                      </div>
                      {appliedCoupon && couponDiscount > 0 && (
                        <div className="flex justify-between text-emerald-700 font-semibold">
                          <span>Coupon ({appliedCoupon.code})</span>
                          <span>-₹{couponDiscount.toLocaleString('en-IN')}</span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span>{isPickupOrder ? 'Showroom Pickup' : 'Delivery Charge'}</span>
                        <span className="font-bold text-slate-900">{currentDeliveryFee === 0 ? 'FREE' : `₹${currentDeliveryFee.toLocaleString('en-IN')}`}</span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                        <span className="text-sm font-bold text-slate-900">Total Payable</span>
                        <span className="text-lg font-black text-slate-900 font-mono">₹{finalTotal.toLocaleString('en-IN')}</span>
                      </div>
                    </div>
                  </div>

                </div>
              )}

              {/* STEP 3: COUNTER PICKUP, UPI ID, COD & BANK TRANSFER (NO QR CODE) */}
              {step === 3 && (
                <div className="rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-6 shadow-xs space-y-4">

                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                        Select Payment Option
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Choose Official UPI ID, Pickup from Store Counter, COD, or Bank Transfer.
                      </p>
                    </div>
                    <span className="text-[10.5px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full shrink-0 whitespace-nowrap">
                      Pay ₹{formattedUpiAmount}
                    </span>
                  </div>

                  {/* Payment Method Selection Tabs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {paymentMethodsConfig?.enableUPI !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('upi_qr');
                          if (deliveryType === 'pickup') setDeliveryType('delivery');
                        }}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${paymentMethod === 'upi_qr'
                          ? 'border-blue-600 bg-blue-50/60 shadow-2xs'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <Smartphone className="w-5 h-5 text-blue-600" />
                          <span className="text-[9.5px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-full">Fastest</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">UPI ID Pay</strong>
                        <span className="text-[10px] text-slate-500">PhonePe, GPay, Paytm</span>
                      </button>
                    )}

                    {paymentMethodsConfig?.enableStorePickup !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('store_pickup');
                          setDeliveryType('pickup');
                        }}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${paymentMethod === 'store_pickup'
                          ? 'border-purple-600 bg-purple-50/60 shadow-2xs'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <Store className="w-5 h-5 text-purple-600" />
                          <span className="text-[9.5px] font-bold bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded-full">Counter</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">Pickup from Store</strong>
                        <span className="text-[10px] text-slate-500">Pay at Garhwa Counter</span>
                      </button>
                    )}

                    {paymentMethodsConfig?.enableCOD !== false && paymentSettings?.codEnabled !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('cod');
                          if (deliveryType === 'pickup') setDeliveryType('delivery');
                        }}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${paymentMethod === 'cod'
                          ? 'border-amber-600 bg-amber-50/60 shadow-2xs'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <Banknote className="w-5 h-5 text-amber-700" />
                          <span className="text-[9.5px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">Doorstep</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">Cash on Delivery</strong>
                        <span className="text-[10px] text-slate-500">Pay on receiving item</span>
                      </button>
                    )}

                    {paymentMethodsConfig?.enableBankTransfer !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('netbanking');
                          if (deliveryType === 'pickup') setDeliveryType('delivery');
                        }}
                        className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${paymentMethod === 'netbanking'
                          ? 'border-blue-600 bg-blue-50/60 shadow-2xs'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <Building className="w-5 h-5 text-slate-700" />
                          <span className="text-[9.5px] font-bold bg-slate-200 text-slate-800 px-1.5 py-0.5 rounded-full">NEFT</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">Bank Transfer</strong>
                        <span className="text-[10px] text-slate-500">IMPS / Account Pay</span>
                      </button>
                    )}
                  </div>

                  {/* OPTION A: DIRECT UPI ID PAYMENT (NO QR CODE, NO TIMER) */}
                  {paymentMethod === 'upi_qr' && (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300 flex items-center justify-between gap-2.5">
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">
                            Official UPI ID ({upiName})
                          </span>
                          <strong className="text-[14px] sm:text-base font-black text-slate-900 font-mono select-all whitespace-nowrap block mt-0.5">
                            {upiId}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyUpi}
                          className="shrink-0 h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUpi ? 'Copied' : 'Copy ID'}</span>
                        </button>
                      </div>

                      <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-2.5">
                        <span className="text-xs text-blue-800 font-bold uppercase tracking-wide">
                          Exact Payable Amount
                        </span>
                        <strong className="text-base sm:text-lg font-black text-slate-900 font-mono">
                          ₹{formattedUpiAmount}
                        </strong>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 scroll-mt-24">
                        <label htmlFor="delivery-upi-utr" className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>UTR / UPI Reference No. (12 Digits) *</span>
                        </label>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          Copy UPI ID above, pay ₹{formattedUpiAmount} from any UPI app, and enter the 12-digit UTR below.
                        </p>
                        <input
                          id="delivery-upi-utr"
                          type="text"
                          required
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="e.g. 428172918273"
                          value={utrNumber}
                          onFocus={(e) => {
                            const el = e.currentTarget;
                            setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
                          }}
                          onChange={(e) => setUtrNumber(e.target.value.replace(/\s+/g, ''))}
                          className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm font-mono tracking-wider text-slate-900 focus:outline-none focus:border-blue-600 scroll-mt-24"
                        />
                      </div>
                    </div>
                  )}

                  {/* OPTION B: SHOWROOM COUNTER PICKUP & PURCHASE (RESTORED WITHOUT QR CODE) */}
                  {paymentMethod === 'store_pickup' && (
                    <div className="p-4 sm:p-5 rounded-2xl bg-purple-50/60 border border-purple-200 space-y-4 text-xs">
                      <div className="flex items-start sm:items-center justify-between gap-2 pb-3 border-b border-purple-200/80">
                        <div className="flex items-start sm:items-center gap-2.5">
                          <Store className="w-5 h-5 text-purple-700 shrink-0 mt-0.5 sm:mt-0" />
                          <div>
                            <strong className="block text-sm font-extrabold text-slate-900">
                              Showroom Pickup &amp; Counter Purchase
                            </strong>
                            <span className="text-[11px] text-slate-500">
                              Collect at store counter with official GST invoice.
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2.5 py-1 bg-purple-100 text-purple-900 rounded-full shrink-0 whitespace-nowrap">
                          Ready for Handover
                        </span>
                      </div>

                      {/* Choose Counter Payment Mode: Cash vs Online UPI ID */}
                      <div className="space-y-2">
                        <label className="text-[11px] font-bold text-slate-900 block uppercase tracking-wider">
                          Choose Counter Payment Mode
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPickupPaymentMode('cash')}
                            className={`p-3 rounded-xl border-2 text-left flex items-start gap-2.5 transition-all cursor-pointer ${pickupPaymentMode === 'cash'
                              ? 'border-emerald-600 bg-emerald-50/80 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                          >
                            <Banknote className={`w-5 h-5 shrink-0 mt-0.5 ${pickupPaymentMode === 'cash' ? 'text-emerald-700' : 'text-slate-400'}`} />
                            <div>
                              <strong className="block text-xs font-extrabold text-slate-900">Cash at Counter</strong>
                              <span className="text-[10.5px] text-slate-500">Pay cash upon item inspection</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPickupPaymentMode('online')}
                            className={`p-3 rounded-xl border-2 text-left flex items-start gap-2.5 transition-all cursor-pointer ${pickupPaymentMode === 'online'
                              ? 'border-blue-600 bg-blue-50/80 shadow-xs'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                          >
                            <Smartphone className={`w-5 h-5 shrink-0 mt-0.5 ${pickupPaymentMode === 'online' ? 'text-blue-700' : 'text-slate-400'}`} />
                            <div>
                              <strong className="block text-xs font-extrabold text-slate-900">Online UPI ID</strong>
                              <span className="text-[10.5px] text-slate-500">Pay via Official UPI ID at Counter</span>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Counter Online UPI ID (NO QR CODE, NO APP-OPEN BUTTON) */}
                      {pickupPaymentMode === 'online' && (
                        <div className="p-3.5 sm:p-4 rounded-xl bg-white border border-blue-200 space-y-3">
                          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                            <span className="font-extrabold text-xs text-blue-900 flex items-center gap-1.5">
                              <Smartphone className="w-4 h-4 text-blue-600" />
                              <span>Showroom Counter UPI Payment</span>
                            </span>
                            <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                              Pay ₹{formattedUpiAmount}
                            </span>
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-300 flex items-center justify-between gap-2.5">
                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-500 font-bold uppercase block">
                                Official UPI ID ({upiName})
                              </span>
                              <strong className="text-[14px] sm:text-base font-black text-slate-900 font-mono select-all whitespace-nowrap block mt-0.5">
                                {upiId}
                              </strong>
                            </div>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className="shrink-0 h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                            >
                              {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedUpi ? 'Copied' : 'Copy ID'}</span>
                            </button>
                          </div>

                          <div className="space-y-1.5 scroll-mt-24">
                            <label htmlFor="pickup-upi-utr" className="text-xs font-bold text-slate-900 block">
                              UTR / UPI Reference No. (12 Digits) *
                            </label>
                            <input
                              id="pickup-upi-utr"
                              type="text"
                              required
                              autoComplete="off"
                              spellCheck={false}
                              placeholder="e.g. 428172918273"
                              value={utrNumber}
                              onFocus={(e) => {
                                const el = e.currentTarget;
                                setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
                              }}
                              onChange={(e) => setUtrNumber(e.target.value.replace(/\s+/g, ''))}
                              className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm font-mono tracking-wider text-slate-900 focus:outline-none focus:border-blue-600 scroll-mt-24"
                            />
                          </div>
                        </div>
                      )}

                      {/* Mandatory Counter Staff Verification */}
                      <div className="p-3.5 sm:p-4 rounded-xl bg-white border border-purple-200 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <UserCheck className="w-4 h-4 text-purple-700 shrink-0" />
                            <label htmlFor="pickup-staff-code" className="text-xs font-black text-slate-900 truncate">
                              Staff Verification / Passcode <span className="text-rose-600">*</span>
                            </label>
                          </div>
                          <span className="text-[9.5px] font-black uppercase tracking-wider bg-purple-700 text-white px-2 py-0.5 rounded-full shrink-0">
                            STAFF PIN REQUIRED
                          </span>
                        </div>

                        {verifiedStaff ? (
                          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                                <Check className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-emerald-900 truncate">
                                  {verifiedStaff.name} <span className="text-emerald-700 font-mono">({verifiedStaff.staffCode})</span>
                                </div>
                                <div className="text-[10px] text-emerald-700 font-medium">
                                  Role: {verifiedStaff.role} • Authorized Counter Bill
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setVerifiedStaff(null);
                                setPickupHandedBy('');
                                setStaffCodeInput('');
                              }}
                              className="text-xs font-bold text-slate-500 hover:text-rose-600 underline cursor-pointer shrink-0"
                            >
                              Change
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <input
                                id="pickup-staff-code"
                                type="password"
                                autoComplete="off"
                                value={staffCodeInput}
                                onFocus={(e) => {
                                  const el = e.currentTarget;
                                  setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
                                }}
                                onChange={(e) => {
                                  setStaffCodeInput(e.target.value);
                                  if (staffVerifyError) setStaffVerifyError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleVerifyStaff();
                                  }
                                }}
                                placeholder="Enter Staff Code / PIN (e.g. STF-01)"
                                className="flex-1 min-w-0 bg-[#F8FAFC] border border-gray-300 rounded-lg px-3 py-2.5 text-base sm:text-xs text-gray-900 focus:bg-white focus:border-purple-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleVerifyStaff()}
                                disabled={isVerifyingStaff || !staffCodeInput.trim()}
                                className="h-10 px-3.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
                              >
                                {isVerifyingStaff ? 'Verifying...' : 'Verify Staff'}
                              </button>
                            </div>
                            {staffVerifyError && (
                              <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{staffVerifyError}</span>
                              </p>
                            )}
                            <p className="text-[10.5px] text-slate-500 leading-snug">
                              Only authorized showroom staff with valid PIN can finalize counter pickup orders &amp; print tax invoice.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Showroom Address & Map */}
                      <div className="p-3 rounded-xl bg-white/80 border border-purple-100 space-y-1 text-slate-700 text-[11px]">
                        <div>
                          <strong className="text-slate-900">Showroom Address: </strong>
                          <span>{siteSettings?.address || `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`}</span>
                        </div>
                        <div>
                          <strong className="text-slate-900">Store Timings: </strong>
                          <span>{siteSettings?.timings || STORE_INFO.timings}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
                          <Check className="w-4 h-4 shrink-0" />
                          <span>18% GST bill ready at showroom counter</span>
                        </div>
                        <a
                          href={siteSettings?.googleMapsUrl || siteSettings?.twitterUrl || STORE_INFO.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-purple-700 hover:text-purple-900 underline inline-flex items-center gap-1"
                        >
                          <span>Open in Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  {/* OPTION C: CASH ON DELIVERY */}
                  {paymentMethod === 'cod' && (
                    <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                      <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                        <Banknote className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>Zero Advance • Pay Upon Delivery</span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        Pay ₹{formattedUpiAmount} by Cash, UPI, or card when your order reaches your doorstep.
                      </p>
                      <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
                        <Check className="w-4 h-4 shrink-0" />
                        <span>Confirmed on arrival in Garhwa &amp; nearby areas.</span>
                      </div>
                    </div>
                  )}

                  {/* OPTION D: BANK TRANSFER / NEFT / IMPS */}
                  {paymentMethod === 'netbanking' && (() => {
                    const activeBank = bankAccounts?.find((b: any) => b.isPrimary) || bankAccounts?.[0] || {
                      accountHolderName: invoiceSettings?.accountHolderName || 'lappy solutions',
                      bankName: invoiceSettings?.bankName || 'Union Bank of India',
                      branch: invoiceSettings?.branch || 'GARHWA',
                      accountNumber: invoiceSettings?.accountNumber || '638301010050261',
                      ifscCode: invoiceSettings?.ifscCode || 'UBIN0563838',
                    };
                    return (
                      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                        <div className="space-y-1">
                          <label className="font-bold text-slate-900 block">Select Your Bank</label>
                          <select
                            value={selectedBank}
                            onChange={(e) => setSelectedBank(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-900 font-medium"
                          >
                            <option>State Bank of India (SBI)</option>
                            <option>HDFC Bank</option>
                            <option>ICICI Bank</option>
                            <option>Bank of India (Garhwa Main Branch)</option>
                            <option>Punjab National Bank</option>
                            <option>Axis Bank</option>
                          </select>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-1.5 text-[11px] text-slate-700">
                          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                            <strong className="text-slate-900 text-xs">Official Bank Account (IMPS / NEFT)</strong>
                            <button
                              type="button"
                              onClick={() => {
                                const details = `BANK DETAILS\nName: ${activeBank.accountHolderName}\nBank: ${activeBank.bankName}${activeBank.branch ? `, ${activeBank.branch}` : ''}\nAccount No: ${activeBank.accountNumber}\nIFSC Code: ${activeBank.ifscCode}`;
                                navigator.clipboard?.writeText(details);
                                showToast('Bank details copied to clipboard!');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[10.5px] cursor-pointer"
                            >
                              Copy Details
                            </button>
                          </div>
                          <div><strong>A/c Name:</strong> {activeBank.accountHolderName}</div>
                          <div><strong>Bank:</strong> {activeBank.bankName}{activeBank.branch ? ` (${activeBank.branch})` : ''}</div>
                          <div><strong>A/c No:</strong> <span className="font-mono font-bold">{activeBank.accountNumber}</span></div>
                          <div><strong>IFSC:</strong> <span className="font-mono font-bold">{activeBank.ifscCode}</span></div>
                        </div>
                      </div>
                    );
                  })()}

                </div>
              )}
            </>

          </div>

        </div>

      </div>

      {/* Flipkart-Style Fixed Bottom Checkout Action Bar (No Back button clutter) */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
        style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom, 10px))' }}
      >
        <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-2.5 flex items-center justify-between gap-2.5">
          {step === 1 && (
            <>
              <div>
                <span className="text-[10px] font-semibold text-slate-500 block leading-none mb-0.5">Total Payable</span>
                <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">
                  ₹{finalTotal.toLocaleString('en-IN')}
                </span>
              </div>
              <button
                type="submit"
                form="checkout-step1-form"
                className="h-12 px-8 sm:px-10 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div>
                <span className="text-[10px] font-semibold text-slate-500 block leading-none mb-0.5">Total Payable</span>
                <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">
                  ₹{finalTotal.toLocaleString('en-IN')}
                </span>
              </div>
              <button
                type="button"
                onClick={handleProceedToPayment}
                className="h-12 px-8 sm:px-10 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 3 && (
            <>
              <div>
                <span className="text-[10px] font-semibold text-slate-500 block leading-none mb-0.5">Total Payable</span>
                <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">
                  ₹{formattedUpiAmount}
                </span>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleFinalOrderSubmit}
                className="h-12 px-5 sm:px-8 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-base flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap"
              >
                {isSubmitting ? (
                  <span>Placing Order...</span>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Confirm Order (₹{formattedUpiAmount})</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
