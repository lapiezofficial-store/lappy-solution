'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck, Truck, Store, Check, ArrowLeft,
  ArrowRight, Smartphone,
  Copy, CheckCircle2, AlertCircle, Tag, Sparkles,
  MapPin, Navigation, Loader2, Clock, RotateCcw,
  Plus, Pencil, Trash2, UserPlus, User
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { STORE_INFO } from '../../data/storeData';
import { subscribeToCmsUpdates } from '../../lib/adminApi';
import {
  resolveUpiMerchant,
  buildUpiAppLinks,
} from '../../lib/upiPayment';
import { ChevronDown, ChevronUp } from 'lucide-react';

export default function CheckoutPage() {
  const router = useRouter();
  const {
    cart,
    placeOrder,
    showToast,
    siteSettings,
    paymentSettings,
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

  useEffect(() => {
    try {
      const raw = localStorage.getItem('ls_checkout_addresses');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSavedAddresses(parsed);
          const first = parsed[0];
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
    } catch { }
  }, []);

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
    const addrId = editingAddressId || `addr-${Date.now()}`;
    const newEntry: SavedCheckoutAddress = {
      id: addrId,
      label: addressLabel,
      name: customerName.trim(),
      phone: phone.trim(),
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
  const [smartQuote, setSmartQuote] = useState<{
    quoteId: string;
    quoteNumber: string;
    status: string;
    expiresAt: string;
    roadDistanceKm: number;
    durationMin: number;
    distanceSource: string;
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

  // Fresh UPI ID Payment + 5-Minute Security Timer State
  const [utrNumber, setUtrNumber] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAmount, setCopiedAmount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingOrder = React.useRef(false);
  const [tempOrderId, setTempOrderId] = useState('');
  const [inputCouponCode, setInputCouponCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [paymentTimerSeconds, setPaymentTimerSeconds] = useState(300);
  const [isTimerExpired, setIsTimerExpired] = useState(false);

  // Generate unique order ID on mount
  useEffect(() => {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    setTempOrderId(`LPZ-${randomDigits}`);
  }, []);

  // 5-minute (300s) Countdown Timer Effect for UPI QR Payment
  useEffect(() => {
    if (step !== 3) return;
    if (paymentTimerSeconds <= 0) {
      setIsTimerExpired(true);
      return;
    }

    const interval = setInterval(() => {
      setPaymentTimerSeconds((prev) => {
        if (prev <= 1) {
          setIsTimerExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [step, paymentTimerSeconds]);

  const handleRegenerateUpiQr = () => {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    setTempOrderId(`LPZ-${randomDigits}`);
    setPaymentTimerSeconds(300);
    setIsTimerExpired(false);
    setUtrNumber('');
    showToast('Payment session refreshed. The 5-minute timer has restarted.');
  };

  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const isPickupOrder = deliveryType === 'pickup';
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
  const upiLinks = buildUpiAppLinks(
    upiId,
    upiName,
    finalTotal,
    tempOrderId ? `Order ${tempOrderId}` : 'Lapiez Order'
  );
  const formattedUpiAmount = finalTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 });

  const handleCopyAmount = () => {
    navigator.clipboard?.writeText(String(Math.round(finalTotal * 100) / 100));
    setCopiedAmount(true);
    showToast(`Amount ₹${formattedUpiAmount} copied!`);
    setTimeout(() => setCopiedAmount(false), 2000);
  };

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

  const calculateRoadDeliveryCharge = async (coords?: { lat: number; lng: number }, silent = false) => {
    if (cart.length === 0) return;
    try {
      setIsCalculatingDistance(true);
      setDistanceError(null);
      const latToUse = coords?.lat ?? customerLocation?.lat;
      const lngToUse = coords?.lng ?? customerLocation?.lng;

      const res = await fetch('/api/delivery/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((item) => ({
            productId: item.product.id,
            variantId: item.variantId || null,
            quantity: item.quantity,
          })),
          customerLat: !coords && streetAddress.trim() ? undefined : latToUse,
          customerLng: !coords && streetAddress.trim() ? undefined : lngToUse,
          addressText: `${streetAddress} ${landmark}`.trim(),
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

      setSmartQuote({
        quoteId: data.quoteId,
        quoteNumber: data.quoteNumber,
        status: data.status,
        expiresAt: data.expiresAt,
        roadDistanceKm: data.roadDistanceKm,
        durationMin: data.durationMin,
        distanceSource: data.distanceSource,
        requiresManualQuotation: Boolean(data.requiresManualQuotation),
        manualQuotationReason: data.manualQuotationReason,
        isFreeDelivery: Boolean(data.isFreeDelivery),
        selectedVehicle: data.selectedVehicle || null,
        metrics: data.metrics,
        chargesRupees: data.chargesRupees,
        breakdownLines: Array.isArray(data.breakdownLines) ? data.breakdownLines : [],
      });

      setDistanceCalcSource(data.distanceSource || 'ors');
      setDistanceDurationMin(data.durationMin || null);

      setCustomerDeliveryLocation({
        area: streetAddress.trim() || data.resolvedLabel || 'Garhwa Town',
        city: city.trim() || 'Garhwa',
        pincode: pincode.trim() || '822114',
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
            `✓ ${data.roadDistanceKm} km • ${data.selectedVehicle?.name || 'Auto'} • Delivery: ${data.chargesRupees.finalDeliveryCharge === 0 ? 'FREE' : `₹${data.chargesRupees.finalDeliveryCharge}`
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

  // Auto-recalculate when cart items, variants, quantities, address, or delivery pricing rules change
  useEffect(() => {
    if (deliveryType !== 'delivery' || cart.length === 0) return;
    // Preserve active manual quote flow unless cart contents change
    if (
      smartQuote?.requiresManualQuotation &&
      (smartQuote.status === 'MANUAL_REQUESTED' || smartQuote.status === 'MANUAL_QUOTED' || smartQuote.status === 'CONFIRMED')
    ) {
      return;
    }
    const hasLocationInput =
      Boolean(customerLocation?.lat && customerLocation?.lng) ||
      streetAddress.trim().length >= 3 ||
      pincode.trim().length >= 6;
    if (!hasLocationInput) return;

    const timer = setTimeout(() => {
      calculateRoadDeliveryCharge(
        customerLocation?.lat && customerLocation?.lng && !streetAddress.trim()
          ? { lat: customerLocation.lat, lng: customerLocation.lng }
          : undefined,
        true
      );
    }, 550);

    return () => clearTimeout(timer);
  }, [deliveryType, cartQuoteSignature, streetAddress, city, pincode]);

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
      setDistanceError('Your browser does not support GPS location. Please calculate using your Address and Pincode.');
      return;
    }
    setIsCalculatingDistance(true);
    setDistanceError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        calculateRoadDeliveryCharge({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        setIsCalculatingDistance(false);
        setDistanceError('GPS permission denied. Please enter your Street Address and Pincode below and click "Check from Address".');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleValidateStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !phone.trim()) {
      showToast('Please enter your full name and phone number');
      return;
    }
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
    setPaymentTimerSeconds(300);
    setIsTimerExpired(false);
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinalOrderSubmit = async () => {
    if (submittingOrder.current) return;
    if (isTimerExpired) {
      showToast('UPI payment session timed out. Please tap "Refresh Session & Restart Timer" to proceed.');
      return;
    }
    const isPickup = deliveryType === 'pickup';
    const effectiveUtr = utrNumber.trim();

    if (!effectiveUtr || !/^[A-Za-z0-9-]{6,40}$/.test(effectiveUtr)) {
      showToast('Please enter your 12-digit UPI Transaction Reference (UTR) after completing payment.');
      const el = document.getElementById('delivery-upi-utr');
      if (el) el.focus();
      return;
    }

    submittingOrder.current = true;
    setIsSubmitting(true);

    const showroomAddr = siteSettings?.address || `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`;
    const fullAddress = isPickup
      ? `Showroom Counter Pickup (${showroomAddr})`
      : `${streetAddress}${landmark ? `, Near ${landmark}` : ''}, ${city}, Jharkhand - ${pincode}`;

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    const billedAt = `${dateStr}, ${timeStr}`;

    const newOrder = {
      orderId: tempOrderId,
      customerId: customer?.id || `cust-${Date.now()}`,
      customerName,
      phone,
      email: email || customer?.email || 'customer@lapiez.com',
      address: fullAddress,
      deliveryType: isPickup ? 'pickup' : 'delivery',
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
      customerLat: isPickup ? null : (customerLocation?.lat ?? null),
      customerLng: isPickup ? null : (customerLocation?.lng ?? null),
      pincode,
      city,
      totalAmount: finalTotal,
      subtotalAmount: subtotal,
      deliveryFee: currentDeliveryFee,
      distanceKm: isPickup ? 0 : (smartQuote?.roadDistanceKm ?? customerLocation?.distanceKm ?? 2),
      distanceSlab: isPickup ? 'Showroom Counter Pickup' : (smartQuote?.selectedVehicle?.name || customerLocation?.distanceSlab || 'Smart Delivery'),
      couponCode: appliedCoupon?.code || null,
      couponDiscount: couponDiscount || 0,
      paymentMethod: isPickup ? 'Store Pickup (Online UPI QR)' : 'UPI QR (GPay / PhonePe / Paytm)',
      utrNumber: effectiveUtr,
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
    <div className="bg-[#F8FAFC] py-6 sm:py-8 pb-28 min-h-screen">
      <div className="max-w-7xl mx-auto px-3 sm:px-6">

        {/* Header Breadcrumbs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 pb-4 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Checkout
            </h1>
          </div>

          <Link
            href="/cart"
            className="text-xs font-semibold text-slate-600 hover:text-blue-600 flex items-center gap-1.5 w-fit"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Cart</span>
          </Link>
        </div>

        {/* Modern 3-Step Checkout Stepper */}
        <div className="flex items-center justify-between max-w-lg mx-auto mb-8 pb-2 px-2">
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
                <form id="checkout-step1-form" onSubmit={handleValidateStep1} className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">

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
                        onClick={() => setDeliveryType('delivery')}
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
                        onClick={() => setDeliveryType('pickup')}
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
                                    : 'Pin your location or enter your address to calculate delivery charge'}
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
                                onClick={() => calculateRoadDeliveryCharge()}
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

                            <div className="space-y-1">
                              <label className="text-xs font-semibold text-slate-700">Street Address / Mohalla / Village *</label>
                              <input
                                type="text"
                                required
                                placeholder="e.g. Near Bus Stand, Main Market, Ward No. 4"
                                value={streetAddress}
                                onChange={(e) => setStreetAddress(e.target.value)}
                                className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                              />
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-700">Landmark</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Near Shiv Mandir"
                                  value={landmark}
                                  onChange={(e) => setLandmark(e.target.value)}
                                  className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                                />
                              </div>

                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-700">City</label>
                                <input
                                  type="text"
                                  value={city}
                                  onChange={(e) => setCity(e.target.value)}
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
                                  onChange={(e) => setPincode(e.target.value)}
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
                <div className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">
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

              {/* STEP 3: UPI ID PAYMENT ONLY */}
              {step === 3 && (
                <div className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">

                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">3</span>
                        <span>Pay via Official UPI ID</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        Works smoothly with PhonePe, Google Pay, Paytm, BHIM &amp; all banking UPI apps.
                      </p>
                    </div>
                    <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-3 py-1 rounded-full">
                      Verified Merchant UPI ID
                    </span>
                  </div>

                  <div className="rounded-2xl border-2 border-blue-500 bg-gradient-to-b from-blue-50/40 to-white p-5 sm:p-6 space-y-5">
                    <div className="text-center space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 bg-blue-100 px-3 py-1 rounded-full inline-block">
                        Pay ₹{formattedUpiAmount}
                      </span>
                      <h4 className="text-lg sm:text-xl font-black text-slate-900">
                        Pay to Official Showroom UPI ID
                      </h4>
                      <p className="text-xs text-slate-600">
                        Copy the UPI ID below or tap Open UPI App — exact bill amount <strong className="text-slate-900">₹{formattedUpiAmount}</strong> will auto-fill.
                      </p>
                    </div>

                    {/* Dynamic 5-Minute UPI Security Countdown Bar */}
                    <div className={`p-4 rounded-2xl border transition-all ${isTimerExpired
                      ? 'bg-rose-50 border-rose-300 text-rose-950 shadow-xs'
                      : paymentTimerSeconds <= 60
                        ? 'bg-amber-50 border-amber-300 text-amber-950 shadow-xs'
                        : 'bg-emerald-50/90 border-emerald-300 text-emerald-950 shadow-xs'
                      }`}>
                      <div className="flex items-center justify-between gap-3 mb-2.5">
                        <div className="flex items-center gap-2">
                          <span className={`relative flex h-2.5 w-2.5 ${isTimerExpired ? 'hidden' : ''}`}>
                            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${paymentTimerSeconds <= 60 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}></span>
                            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${paymentTimerSeconds <= 60 ? 'bg-amber-600' : 'bg-emerald-600'
                              }`}></span>
                          </span>
                          <span className="text-xs font-black tracking-tight">
                            {isTimerExpired ? 'Payment Session Expired' : 'UPI Security Window'}
                          </span>
                        </div>

                        <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full font-mono font-black text-xs sm:text-sm tracking-wider shadow-inner ${isTimerExpired
                          ? 'bg-rose-950 text-rose-300'
                          : paymentTimerSeconds <= 60
                            ? 'bg-amber-950 text-amber-300 animate-pulse'
                            : 'bg-emerald-950 text-emerald-300'
                          }`}>
                          <Clock className="w-3.5 h-3.5" />
                          <span>{formatTimer(paymentTimerSeconds)}</span>
                        </div>
                      </div>

                      <div className="w-full h-1.5 bg-black/10 rounded-full overflow-hidden mb-2">
                        <div
                          className={`h-full transition-all duration-1000 ease-linear rounded-full ${isTimerExpired
                            ? 'w-0'
                            : paymentTimerSeconds <= 60
                              ? 'bg-amber-500'
                              : 'bg-emerald-600'
                            }`}
                          style={{
                            width: `${Math.max(0, Math.min(100, (paymentTimerSeconds / 300) * 100))}%`
                          }}
                        />
                      </div>

                      <p className="text-[11px] opacity-85 leading-relaxed">
                        {isTimerExpired
                          ? 'This 5-minute payment window has expired for security. Please tap Refresh Session below to restart.'
                          : 'Complete your UPI payment within 5 minutes and enter your UTR number below.'}
                      </p>
                    </div>

                    {/* Official UPI ID Payment Card (No QR Code) */}
                    <div className="flex flex-col items-center justify-center p-6 rounded-3xl bg-white border border-slate-200 shadow-md max-w-md mx-auto text-center">
                      {isTimerExpired ? (
                        <div className="py-4 space-y-4 w-full">
                          <div className="w-16 h-16 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
                            <AlertCircle className="w-8 h-8" />
                          </div>
                          <div className="space-y-1">
                            <h5 className="text-sm font-black text-slate-900">Payment Session Expired</h5>
                            <p className="text-xs text-slate-500 max-w-[260px] mx-auto">
                              The 5-minute payment window has ended. Restart timer to proceed safely.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={handleRegenerateUpiQr}
                            className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-95"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>Refresh Session &amp; Restart Timer (5:00)</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2 mb-3 text-xs font-extrabold text-slate-900">
                            <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center text-[11px] font-black">LS</div>
                            <span>{upiName}</span>
                          </div>

                          {/* Official UPI ID Box */}
                          <div className="w-full p-4 rounded-2xl bg-slate-50 border-2 border-slate-900 flex items-center justify-between gap-3 text-left">
                            <div className="min-w-0">
                              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider block">
                                Official Showroom UPI ID
                              </span>
                              <strong className="text-base sm:text-lg font-black text-slate-900 font-mono select-all break-all">
                                {upiId}
                              </strong>
                            </div>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className="shrink-0 py-2 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{copiedUpi ? 'Copied!' : 'Copy UPI ID'}</span>
                            </button>
                          </div>

                          <div className="mt-3 w-full space-y-2">
                            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 text-xs">
                              <div className="text-left">
                                <span className="text-[10px] text-blue-700 font-bold uppercase block">Exact Payable Amount</span>
                                <strong className="text-base font-black text-slate-900 font-mono">
                                  ₹{formattedUpiAmount}
                                </strong>
                              </div>
                              <button
                                type="button"
                                onClick={handleCopyAmount}
                                className="py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                {copiedAmount ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedAmount ? 'Copied' : 'Copy Amt'}</span>
                              </button>
                            </div>

                            <span className="text-[10.5px] text-slate-500 block">
                              Order Reference: <strong className="font-mono text-slate-700">{tempOrderId}</strong>
                            </span>
                          </div>

                          {/* Open UPI App CTA */}
                          <a
                            href={upiLinks.upi}
                            target="_top"
                            className="w-full mt-3 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/25 transition-all cursor-pointer text-center"
                          >
                            <Smartphone className="w-4 h-4 shrink-0" />
                            <span>Open UPI App to Pay (₹{formattedUpiAmount})</span>
                          </a>

                          {/* Direct App Shortcuts (Mobile) */}
                          <div className="grid grid-cols-3 gap-1.5 w-full mt-2">
                            <a
                              href={upiLinks.phonepe}
                              target="_top"
                              className="py-2 px-2 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-800 font-bold text-[11px] text-center transition-colors"
                            >
                              PhonePe
                            </a>
                            <a
                              href={upiLinks.gpay}
                              target="_top"
                              className="py-2 px-2 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 font-bold text-[11px] text-center transition-colors"
                            >
                              Google Pay
                            </a>
                            <a
                              href={upiLinks.paytm}
                              target="_top"
                              className="py-2 px-2 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-bold text-[11px] text-center transition-colors"
                            >
                              Paytm
                            </a>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Verification Step: Enter UTR / Transaction Ref */}
                    <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3 max-w-md mx-auto">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="delivery-upi-utr" className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          <span>UPI Transaction Reference / UTR (12 Digits) *</span>
                        </label>
                        {isTimerExpired && (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                            Session Expired
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        After paying ₹{formattedUpiAmount} in GPay / PhonePe / Paytm, enter the UTR / UPI Ref ID shown in your app receipt.
                      </p>
                      <input
                        id="delivery-upi-utr"
                        type="text"
                        required
                        disabled={isTimerExpired}
                        placeholder="e.g. 428172918273"
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value.trim())}
                        className={`w-full h-11 px-3.5 rounded-xl border text-xs sm:text-sm font-mono tracking-wider focus:outline-none ${isTimerExpired
                          ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                          : 'bg-slate-50 border-slate-300 text-slate-900 focus:border-blue-600 focus:bg-white'
                          }`}
                      />
                    </div>
                  </div>

                </div>
              )}
            </>

          </div>

        </div>

      </div>

      {/* Flipkart-Style Fixed Bottom Checkout Action Bar */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
        style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom, 10px))' }}
      >
        <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-2.5 flex items-center justify-between gap-3">
          {step === 1 && (
            <>
              <div>
                <span className="text-[10.5px] font-semibold text-slate-500 block leading-none mb-0.5">Total Payable</span>
                <span className="text-lg sm:text-xl font-black text-slate-900 font-mono">
                  ₹{finalTotal.toLocaleString('en-IN')}
                </span>
              </div>
              <button
                type="submit"
                form="checkout-step1-form"
                className="h-12 px-8 sm:px-10 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer active:scale-[0.98]"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 2 && (
            <>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm cursor-pointer"
                >
                  Back
                </button>
                <div>
                  <span className="text-[10.5px] font-semibold text-slate-500 block leading-none mb-0.5">Total Payable</span>
                  <span className="text-base sm:text-xl font-black text-slate-900 font-mono">
                    ₹{finalTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleProceedToPayment}
                className="h-12 px-8 sm:px-10 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer active:scale-[0.98]"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {step === 3 && (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="h-11 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer shrink-0"
                >
                  Back
                </button>
                <a
                  href={upiLinks.upi}
                  target="_top"
                  className="h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-xs shrink-0"
                >
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>Pay Now</span>
                </a>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleFinalOrderSubmit}
                className="flex-1 sm:flex-none sm:px-8 h-12 rounded-xl bg-[#FFC200] hover:bg-[#F5B800] disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-base flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer active:scale-[0.98]"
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
