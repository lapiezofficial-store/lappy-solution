'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck, Truck, Store, Check, ArrowLeft,
  ArrowRight, QrCode, CreditCard, Banknote, Smartphone,
  Copy, CheckCircle2, Lock, Building, UploadCloud, AlertCircle, Tag,
  User, UserCheck, LogIn, LogOut, Clock, RotateCcw, Sparkles, ExternalLink, MapPin, Navigation, Loader2
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useStore } from '../../context/StoreContext';
import { STORE_INFO } from '../../data/storeData';
import { subscribeToCmsUpdates } from '../../lib/adminApi';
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

  // Fast Sign-In States (When Visitor is Not Logged In)
  const [fastSignInName, setFastSignInName] = useState('');
  const [fastSignInPhone, setFastSignInPhone] = useState('');
  const [fastSignInEmail, setFastSignInEmail] = useState('');
  const [fastSignInError, setFastSignInError] = useState('');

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

  // Payment State
  const [paymentMethod, setPaymentMethod] = useState<'upi_qr' | 'cod' | 'netbanking' | 'store_pickup'>('upi_qr');
  const [pickupPaymentMode, setPickupPaymentMode] = useState<'cash' | 'online'>('cash');
  const [pickupHandedBy, setPickupHandedBy] = useState('');
  const [staffCodeInput, setStaffCodeInput] = useState('');
  const [isVerifyingStaff, setIsVerifyingStaff] = useState(false);
  const [verifiedStaff, setVerifiedStaff] = useState<{ id: string; name: string; staffCode: string; role: string } | null>(null);
  const [staffVerifyError, setStaffVerifyError] = useState<string | null>(null);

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
    } catch (e: any) {
      setStaffVerifyError('Could not verify staff code. Try again.');
    } finally {
      setIsVerifyingStaff(false);
    }
  };
  const [utrNumber, setUtrNumber] = useState('');
  const [selectedBank, setSelectedBank] = useState('State Bank of India (SBI)');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [tempOrderId, setTempOrderId] = useState('');
  const [inputCouponCode, setInputCouponCode] = useState('');
  const [couponError, setCouponError] = useState('');
  const [upiSession, setUpiSession] = useState<{
    sessionId: string;
    expectedAmount: number;
    upiUri: string;
    apps: Array<{ id: string; name: string; uri: string }>;
    automationActive: boolean;
    microOffsetEnabled: boolean;
  } | null>(null);
  const [upiAutoVerified, setUpiAutoVerified] = useState<{
    utr: string;
    bank: string;
    amount: number;
  } | null>(null);
  const autoSubmitTriggeredRef = React.useRef(false);

  // Fallback if current payment method is disabled by admin in CMS
  useEffect(() => {
    const isUpiActive = paymentMethodsConfig?.enableUPI !== false;
    const isBankActive = paymentMethodsConfig?.enableBankTransfer !== false;
    const isPickupActive = paymentMethodsConfig?.enableStorePickup !== false;
    const isCodActive = paymentMethodsConfig?.enableCOD !== false && paymentSettings?.codEnabled !== false;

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

  // 5-minute (300s) Dynamic Transaction Countdown Timer State
  const [paymentTimerSeconds, setPaymentTimerSeconds] = useState(300);
  const [isTimerExpired, setIsTimerExpired] = useState(false);

  // Generate unique order ID on mount
  useEffect(() => {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    setTempOrderId(`LPZ-${randomDigits}`);
  }, []);

  // 5-minute (300s) Countdown Timer Effect for UPI QR Payment
  useEffect(() => {
    if (step !== 3 || paymentMethod !== 'upi_qr') return;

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
  }, [step, paymentMethod, paymentTimerSeconds]);

  const handleRegenerateUpiSession = () => {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    setTempOrderId(`LPZ-${randomDigits}`);
    setPaymentTimerSeconds(300);
    setIsTimerExpired(false);
    setUtrNumber('');
    setUpiSession(null);
    setUpiAutoVerified(null);
    autoSubmitTriggeredRef.current = false;
    showToast('UPI payment session refreshed! 5-minute timer restarted.');
  };

  const formatTimer = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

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

  // Official Merchant UPI URI from CMS Database + UPILerify Session Override
  const upiId = paymentSettings.upiId || 'lappy.solution@ybl';
  const upiName = paymentSettings.upiName || 'LAPIEZ GARHWA';
  const activePayableAmount = upiSession?.expectedAmount ?? finalTotal;
  const fallbackUpiUri = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(upiName)}&am=${activePayableAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Order ${tempOrderId}`)}`;
  const upiPaymentUri = upiSession?.upiUri || fallbackUpiUri;

  // Initialize UPILerify session when entering Step 3 with Online UPI
  useEffect(() => {
    const isOnlineUpi = paymentMethod === 'upi_qr' || (paymentMethod === 'store_pickup' && pickupPaymentMode === 'online');
    if (step !== 3 || !isOnlineUpi || !tempOrderId || finalTotal <= 0 || isTimerExpired) return;

    let cancelled = false;
    fetch('/api/upilerify/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: tempOrderId, amount: finalTotal }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.success) {
          setUpiSession({
            sessionId: data.sessionId,
            expectedAmount: Number(data.expectedAmount) || finalTotal,
            upiUri: data.upiUri,
            apps: data.apps || [],
            automationActive: Boolean(data.automationActive),
            microOffsetEnabled: Boolean(data.microOffsetEnabled),
          });
        }
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, [step, paymentMethod, pickupPaymentMode, tempOrderId, finalTotal, isTimerExpired]);

  // Poll UPILerify IMAP auto-verification status every 4 seconds
  useEffect(() => {
    const isOnlineUpi = paymentMethod === 'upi_qr' || (paymentMethod === 'store_pickup' && pickupPaymentMode === 'online');
    if (step !== 3 || !isOnlineUpi || !upiSession?.sessionId || upiAutoVerified || isTimerExpired) return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/upilerify/session/${encodeURIComponent(upiSession.sessionId)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.status === 'VERIFIED' && data.verifiedUtr) {
          setUpiAutoVerified({
            utr: data.verifiedUtr,
            bank: data.verifiedBank || 'UPI Bank',
            amount: Number(data.verifiedAmount) || upiSession.expectedAmount,
          });
          setUtrNumber(data.verifiedUtr);
          showToast(`Payment Verified Automatically (${data.verifiedBank || 'Bank'})!`);
          if (paymentMethod === 'upi_qr' && !autoSubmitTriggeredRef.current) {
            autoSubmitTriggeredRef.current = true;
            handleFinalOrderSubmit(true, data.verifiedUtr);
          }
        }
      } catch { }
    }, 4000);

    return () => clearInterval(timer);
  }, [step, paymentMethod, pickupPaymentMode, upiSession, upiAutoVerified, isTimerExpired]);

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
    showToast(`Signed in as ${fastSignInName.trim()}! Please complete delivery details.`);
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
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedToPayment = () => {
    setStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinalOrderSubmit = async (autoVerifiedOverride?: boolean, verifiedUtrOverride?: string) => {
    const isPickup = deliveryType === 'pickup' || paymentMethod === 'store_pickup';

    // Strict mandatory staff verification check for showroom pickup orders
    if (isPickup) {
      if (!verifiedStaff && !pickupHandedBy.trim()) {
        showToast('Store Pickup requires verified Staff Code / PIN to cut bill!');
        const el = document.getElementById('pickup-staff-code');
        if (el) el.focus();
        return;
      }
    }

    const isOnlineUpiFlow =
      paymentMethod === 'upi_qr' || (paymentMethod === 'store_pickup' && pickupPaymentMode === 'online');

    const effectiveUtr = (verifiedUtrOverride || utrNumber).trim();

    if (paymentMethod === 'upi_qr' && isTimerExpired && autoVerifiedOverride !== true) {
      showToast('UPI payment session timed out. Please tap "Regenerate QR & Restart Timer" to proceed.');
      return;
    }

    if (isOnlineUpiFlow && !effectiveUtr) {
      showToast('Please enter the 12-digit UPI UTR / Transaction Reference number after completing payment');
      return;
    }

    setIsSubmitting(true);

    let bankVerifiedNow = autoVerifiedOverride === true || Boolean(upiAutoVerified);

    if (isOnlineUpiFlow && autoVerifiedOverride !== true && !upiAutoVerified) {
      try {
        const claimRes = await fetch('/api/upilerify/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: upiSession?.sessionId,
            orderId: tempOrderId,
            utr: effectiveUtr,
          }),
        });
        const claimData = await claimRes.json().catch(() => null);
        if (claimRes.status === 409 || claimRes.status === 400) {
          setIsSubmitting(false);
          showToast(claimData?.error || 'Please enter a valid unused UPI UTR / Reference number.');
          return;
        }
        if (claimRes.ok && claimData?.success) {
          bankVerifiedNow = Boolean(claimData.verified);
          if (bankVerifiedNow) {
            showToast('UTR verified automatically with Bank Email!');
          }
        }
      } catch {
        // Proceed cleanly to pending verification if network hiccups
      }
    }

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
      customerName,
      phone,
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
      customerLat: isPickup ? null : (customerLocation?.lat ?? null),
      customerLng: isPickup ? null : (customerLocation?.lng ?? null),
      pincode,
      city,
      totalAmount: isOnlineUpiFlow ? activePayableAmount : finalTotal,
      subtotalAmount: subtotal,
      deliveryFee: currentDeliveryFee,
      distanceKm: isPickup ? 0 : (smartQuote?.roadDistanceKm ?? customerLocation?.distanceKm ?? 2),
      distanceSlab: isPickup ? 'Showroom Counter Pickup' : (smartQuote?.selectedVehicle?.name || customerLocation?.distanceSlab || 'Smart Delivery'),
      couponCode: appliedCoupon?.code || null,
      couponDiscount: couponDiscount || 0,
      paymentMethod:
        paymentMethod === 'upi_qr'
          ? 'UPI Dynamic QR (GPay/PhonePe)'
          : paymentMethod === 'cod'
            ? 'Cash on Delivery (COD)'
            : paymentMethod === 'store_pickup'
              ? (pickupPaymentMode === 'online' ? 'Store Pickup (Online UPI QR)' : 'Store Pickup (Cash at Counter)')
              : `NetBanking / Bank Transfer (${selectedBank})`,
      paymentStatus: isOnlineUpiFlow
        ? bankVerifiedNow
          ? 'Paid'
          : 'Verification Pending'
        : paymentMethod === 'netbanking' && Boolean(utrNumber)
          ? 'Verification Pending'
          : 'Pending',
      utrNumber: effectiveUtr || null,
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
      const confirmedTotal = createdInvoice?.grandTotal || newOrder.totalAmount;
      const confirmedDelivery = createdInvoice?.shipping ?? newOrder.deliveryFee ?? 0;

      // Direct WhatsApp order notification to admin 9471152304
      try {
        const waItemsList = (newOrder.items || []).map((it: any) => `• ${it.name} (Qty: ${it.quantity}) - ₹${((it.price || 0) * (it.quantity || 1)).toLocaleString('en-IN')}`).join('\n');
        const waDeliveryText = confirmedDelivery > 0 ? `₹${confirmedDelivery.toLocaleString('en-IN')}` : (isPickup ? 'Counter Pickup (FREE)' : 'FREE');
        const waMessage = `🛍️ *NEW ORDER RECEIVED #${newOrder.orderId}*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👤 *Customer Name:* ${newOrder.customerName}\n` +
          `📞 *Customer Phone:* ${newOrder.phone}\n` +
          `📍 *Delivery Address:* ${newOrder.address}\n` +
          `🚚 *Delivery Charge:* ${waDeliveryText}\n` +
          `💳 *Payment Mode:* ${newOrder.paymentMethod}${newOrder.utrNumber ? `\n🔢 *UPI UTR / Ref:* ${newOrder.utrNumber}` : ''}\n` +
          `💰 *Total Amount:* ₹${Number(confirmedTotal || 0).toLocaleString('en-IN')}\n\n` +
          `📦 *Items Ordered:*\n${waItemsList}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🌐 *Admin Panel:* https://www.lapiez.com/admin\n` +
          `✅ Please confirm and dispatch this order.`;

        const waUrl = `https://wa.me/919471152304?text=${encodeURIComponent(waMessage)}`;
        try {
          window.open(waUrl, '_blank', 'noopener,noreferrer');
        } catch (e) { }
      } catch (waErr) {
        console.warn('WhatsApp auto dispatch note:', waErr);
      }

      router.push(`/order-success/${tempOrderId}?wa=1`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to place the order. Please try again.');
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
    <div className="bg-[#F8FAFC] py-6 sm:py-10 pb-28 sm:pb-16 min-h-[85vh]">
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

        {/* Main 2-Column Checkout Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* Left Column: Form & Payment Systems (7 Cols) */}
          <div className="lg:col-span-7 space-y-6">

            <>

              {/* Verified Customer Status Bar */}
              {customer ? (
                <div className="rounded-2xl bg-white border border-emerald-200 p-4 shadow-2xs flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-sm shadow-xs">
                      {(customer.user_metadata?.full_name || customer.user_metadata?.name || customer.email || 'U')[0].toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-gray-900">
                          {customer.user_metadata?.full_name || customer.user_metadata?.name || 'Verified Customer'}
                        </span>
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Signed In
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        {customer.email && !customer.email.includes('@customer.lapiez.com') ? customer.email : phone ? `Mobile: ${phone}` : 'Active Account'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOutCustomer()}
                    className="text-xs text-slate-500 hover:text-rose-600 font-semibold cursor-pointer transition-colors"
                  >
                    Switch Account
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl bg-gradient-to-r from-blue-50/80 via-indigo-50/50 to-blue-50/80 border border-blue-200/90 p-3.5 sm:p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                      <span>Have a Lapiez Account? Sign in with Google</span>
                    </span>
                    <p className="text-[11px] text-slate-600">
                      Fast-track checkout: auto-fill delivery details and track your order live.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => signInWithGoogle('/checkout')}
                    className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-800 font-bold text-xs rounded-xl border border-slate-300 shadow-xs hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer flex-shrink-0 active:scale-[0.99]"
                  >
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>Continue with Google</span>
                  </button>
                </div>
              )}

              {/* STEP 1: Customer & Delivery Address Form */}
              {step === 1 && (
                <form onSubmit={handleValidateStep1} className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">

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

                    {/* Physical Address Fields if Delivery */}
                    {deliveryType === 'delivery' ? (
                      <div className="space-y-4 pt-2">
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

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-slate-700">Street Address / Mohalla / Village *</label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. Near Bus Stand, Main Market, Ward No. 4"
                            value={streetAddress}
                            onChange={(e) => setStreetAddress(e.target.value)}
                            className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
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
                              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-slate-700">City</label>
                            <input
                              type="text"
                              value={city}
                              onChange={(e) => setCity(e.target.value)}
                              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white"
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
                              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-blue-500 focus:bg-white font-mono"
                            />
                          </div>
                        </div>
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

                  {/* Next Step Button */}
                  <button
                    type="submit"
                    className="w-full h-13 min-h-[50px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-500/25 shrink-0 active:scale-[0.98] cursor-pointer"
                  >
                    <span>Continue to Order Review</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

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

                  <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3 pt-3">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="w-full sm:w-auto h-12 min-h-[48px] px-6 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                    >
                      Back to Address
                    </button>
                    <button
                      type="button"
                      onClick={handleProceedToPayment}
                      className="w-full sm:flex-1 h-13 min-h-[50px] rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-500/25 shrink-0 active:scale-[0.98] cursor-pointer"
                    >
                      <span>Proceed to Payment</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                </div>
              )}

              {/* STEP 3: Integrated Payment Systems (Dynamic QR Code + UPI + COD) */}
              {step === 3 && (
                <div className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm space-y-6">

                  <div>
                    <h3 className="text-base font-bold text-slate-900 pb-2 border-b border-slate-100 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-xs font-bold flex items-center justify-center">3</span>
                      <span>Select Payment Option</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-1">
                      Choose dynamic UPI QR code scanning, Cash on Delivery, or NetBanking.
                    </p>
                  </div>

                  {/* Dynamic Payment Method Selection Tabs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* Option 1: UPI Dynamic QR */}
                    {paymentMethodsConfig?.enableUPI !== false && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('upi_qr')}
                        className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === 'upi_qr'
                          ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <QrCode className="w-6 h-6 text-blue-600" />
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">Fastest</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">UPI Dynamic QR</strong>
                        <span className="text-[10px] text-slate-500">PhonePe, GPay, Paytm</span>
                      </button>
                    )}

                    {/* Option 2: Bank Transfer / IMPS */}
                    {paymentMethodsConfig?.enableBankTransfer !== false && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('netbanking')}
                        className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === 'netbanking'
                          ? 'border-blue-600 bg-blue-50/50 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <Building className="w-6 h-6 text-slate-700" />
                          <span className="text-[10px] font-bold bg-slate-200 text-slate-800 px-2 py-0.5 rounded-full">NEFT/IMPS</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">Bank Transfer</strong>
                        <span className="text-[10px] text-slate-500">Union Bank of India</span>
                      </button>
                    )}

                    {/* Option 3: Pickup from Store */}
                    {paymentMethodsConfig?.enableStorePickup !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('store_pickup');
                          setDeliveryType('pickup');
                        }}
                        className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === 'store_pickup'
                          ? 'border-purple-600 bg-purple-50/50 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <Store className="w-6 h-6 text-purple-600" />
                          <span className="text-[10px] font-bold bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full">Garhwa Counter</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">Pickup from Store</strong>
                        <span className="text-[10px] text-slate-500">Inspect & Pay at Showroom</span>
                      </button>
                    )}

                    {/* Option 4: Cash on Delivery (COD) */}
                    {paymentMethodsConfig?.enableCOD !== false && paymentSettings?.codEnabled !== false && (
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('cod')}
                        className={`p-4 rounded-2xl border-2 text-left transition-all ${paymentMethod === 'cod'
                          ? 'border-amber-600 bg-amber-50/50 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50'
                          }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <Banknote className="w-6 h-6 text-amber-700" />
                          <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">Doorstep</span>
                        </div>
                        <strong className="block text-xs font-bold text-slate-900">Cash on Delivery (COD)</strong>
                        <span className="text-[10px] text-slate-500">Pay when receiving item</span>
                      </button>
                    )}
                  </div>

                  {/* PAYMENT METHOD A: DYNAMIC UPI QR CODE SYSTEM WITH 5-MINUTE TRANSACTION TIMER */}
                  {paymentMethod === 'upi_qr' && (
                    <div className="rounded-2xl border-2 border-blue-500 bg-gradient-to-b from-blue-50/30 to-white p-6 space-y-6">

                      <div className="text-center space-y-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 bg-blue-100 px-3 py-1 rounded-full inline-block">
                          Instant UPI Payment Gateway
                        </span>
                        <h4 className="text-lg font-black text-slate-900">
                          Scan to Pay ₹{finalTotal.toLocaleString('en-IN')}
                        </h4>
                        <p className="text-xs text-slate-500">
                          Use PhonePe, Google Pay, Paytm, BHIM, or any banking UPI app.
                        </p>
                      </div>

                      {/* Sleek Dynamic 5-Minute UPI Security Countdown Bar */}
                      <div className={`p-4 rounded-2xl border transition-all ${isTimerExpired
                        ? 'bg-rose-50 border-rose-300 text-rose-950 shadow-xs'
                        : paymentTimerSeconds <= 60
                          ? 'bg-amber-50 border-amber-300 text-amber-950 shadow-xs'
                          : 'bg-emerald-50/90 border-emerald-300 text-emerald-950 shadow-xs'
                        }`}>
                        {/* Top Header Row: Status on left, Clock countdown on right */}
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

                          {/* Digital Timer Badge */}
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

                        {/* Visual Progress Bar */}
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
                            ? 'This 5-minute payment window has expired for security. Please tap Regenerate QR below to restart.'
                            : 'Scan QR with any UPI app and enter the 12-digit UTR reference below before session closes.'}
                        </p>
                      </div>

                      {/* Dynamic QR Code Card with Direct "Pay Money" Button */}
                      <div className="flex flex-col items-center justify-center p-6 rounded-3xl bg-white border border-slate-200 shadow-md max-w-xs mx-auto text-center relative overflow-hidden">
                        {isTimerExpired ? (
                          <div className="py-4 space-y-4 animate-in fade-in zoom-in-95 duration-200 w-full">
                            <div className="w-16 h-16 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600 mx-auto">
                              <AlertCircle className="w-8 h-8" />
                            </div>
                            <div className="space-y-1">
                              <h5 className="text-sm font-black text-slate-900">QR Code Expired</h5>
                              <p className="text-xs text-slate-500 max-w-[240px] mx-auto">
                                The 5-minute payment window has ended to prevent duplicate or stalled transactions.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handleRegenerateUpiSession}
                              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-95"
                            >
                              <RotateCcw className="w-4 h-4" />
                              <span>Regenerate QR & Restart Timer (5:00)</span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* Merchant Logo Badge */}
                            <div className="flex items-center gap-1.5 mb-2.5 text-xs font-bold text-slate-900">
                              <div className="w-5 h-5 rounded-md bg-blue-600 text-white flex items-center justify-center text-[10px] font-black">LS</div>
                              <span>LAPIEZ GARHWA</span>
                            </div>

                            {/* Live Generated QR Code */}
                            <div className="p-3 bg-white border-2 border-slate-900 rounded-2xl shadow-xs">
                              <QRCodeSVG
                                value={upiPaymentUri}
                                size={180}
                                level="H"
                                includeMargin={false}
                              />
                            </div>

                            <div className="mt-2.5 text-center space-y-0.5">
                              <span className="text-xs font-black text-slate-900 block font-mono">
                                Payable: ₹{activePayableAmount.toLocaleString('en-IN', { minimumFractionDigits: activePayableAmount % 1 !== 0 ? 2 : 0 })}
                              </span>
                              {upiSession?.automationActive && Math.abs(activePayableAmount - finalTotal) > 0.001 && (
                                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full inline-block">
                                  Exact Auto-Verify Amount (includes unique micro-paise)
                                </span>
                              )}
                              <span className="text-[10px] text-slate-500 block">
                                Order Ref: {tempOrderId}
                              </span>
                            </div>

                            {/* Direct "Pay Money" Button Directly Below QR Code */}
                            <a
                              href={upiPaymentUri}
                              target="_top"
                              className="w-full mt-3.5 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/25 transition-all cursor-pointer text-center"
                            >
                              <Smartphone className="w-4 h-4 shrink-0" />
                              <span>Pay Money (₹{activePayableAmount.toLocaleString('en-IN', { minimumFractionDigits: activePayableAmount % 1 !== 0 ? 2 : 0 })})</span>
                            </a>

                            {/* 1-Tap UPI App Deep Links */}
                            {upiSession?.apps && upiSession.apps.length > 0 && (
                              <div className="grid grid-cols-3 gap-1.5 w-full mt-2">
                                {upiSession.apps.map((app) => (
                                  <a
                                    key={app.id}
                                    href={app.uri}
                                    target="_top"
                                    className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 text-[10.5px] font-bold text-slate-800 text-center"
                                  >
                                    {app.name}
                                  </a>
                                ))}
                              </div>
                            )}

                            {/* Live Bank Email Auto-Verification Banner */}
                            {upiAutoVerified ? (
                              <div className="w-full mt-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                                ✓ Payment Confirmed by {upiAutoVerified.bank} (UTR: {upiAutoVerified.utr})
                              </div>
                            ) : upiSession?.automationActive ? (
                              <div className="w-full mt-3 p-2 rounded-xl bg-blue-50 border border-blue-200 text-[#1A56DB] text-[10.5px] font-semibold animate-pulse">
                                Auto-checking Bank Alert every 4s after payment...
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>

                      {/* Copy UPI ID Box */}
                      <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs max-w-md mx-auto">
                        <div>
                          <span className="text-[10px] text-slate-400 block font-semibold uppercase">Official Showroom UPI ID</span>
                          <strong className="text-slate-900 font-mono text-sm">{upiId}</strong>
                        </div>
                        <button
                          onClick={handleCopyUpi}
                          className="py-1.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors"
                        >
                          {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedUpi ? 'Copied' : 'Copy ID'}</span>
                        </button>
                      </div>

                      {/* Verification Step: Enter UTR / Transaction Ref */}
                      <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            <span>Step 2: Enter 12-Digit UPI Transaction ID / UTR Number *</span>
                          </div>
                          {isTimerExpired && (
                            <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                              Session Expired
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          After completing payment in your UPI app, enter the 12-digit UTR / UPI Reference Number shown on your transaction screen:
                        </p>
                        <input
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
                  )}

                  {/* PAYMENT METHOD B: CASH ON DELIVERY (COD) */}
                  {paymentMethod === 'cod' && (
                    <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
                      <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                        <Banknote className="w-5 h-5 text-emerald-600" />
                        <span>Zero Advance Required • Pay When Product Reaches You</span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">
                        You can pay ₹{finalTotal.toLocaleString('en-IN')} by Cash, UPI QR on delivery agent's scanner, or card swipe when your order is delivered to your doorstep in Garhwa.
                      </p>
                      <div className="flex items-center gap-2 text-emerald-700 font-bold pt-1">
                        <Check className="w-4 h-4" />
                        <span>Pay by cash, UPI QR, or card when delivered to your address.</span>
                      </div>
                    </div>
                  )}

                  {/* PAYMENT METHOD C: NETBANKING / DIRECT IMPS */}
                  {paymentMethod === 'netbanking' && (
                    <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 text-xs">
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

                      {(() => {
                        const activeBank = bankAccounts?.find((b: any) => b.isPrimary) || bankAccounts?.[0] || {
                          accountHolderName: invoiceSettings?.accountHolderName || 'lappy solutions',
                          bankName: invoiceSettings?.bankName || 'Union Bank of India',
                          branch: invoiceSettings?.branch || 'GARHWA',
                          accountNumber: invoiceSettings?.accountNumber || '638301010050261',
                          ifscCode: invoiceSettings?.ifscCode || 'UBIN0563838',
                          accountType: 'Current'
                        };
                        return (
                          <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2 text-[11px] text-slate-600">
                            <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                              <strong className="text-slate-900 text-xs">Official Bank Account Details (IMPS / RTGS / NEFT):</strong>
                              <button
                                type="button"
                                onClick={() => {
                                  const details = `BANK DETAILS\nName: ${activeBank.accountHolderName}\nBank: ${activeBank.bankName}${activeBank.branch ? `, ${activeBank.branch}` : ''}\nAccount No: ${activeBank.accountNumber}\nIFSC Code: ${activeBank.ifscCode}`;
                                  navigator.clipboard?.writeText(details);
                                  alert('Bank details copied to clipboard!');
                                }}
                                className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition-colors cursor-pointer"
                              >
                                Copy Details
                              </button>
                            </div>
                            <p>Account Name: <strong className="text-slate-900 font-semibold">{activeBank.accountHolderName}</strong></p>
                            <p>Bank: <strong className="text-slate-900 font-semibold">{activeBank.bankName}{activeBank.branch ? `, ${activeBank.branch}` : ''}</strong></p>
                            <p>Account No: <strong className="text-slate-900 font-mono font-bold tracking-wider">{activeBank.accountNumber}</strong></p>
                            <p>IFSC Code: <strong className="text-slate-900 font-mono font-bold">{activeBank.ifscCode}</strong></p>
                            {activeBank.accountType && <p>Account Type: <strong className="text-slate-900 font-semibold">{activeBank.accountType} Account</strong></p>}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* PAYMENT METHOD D: PICKUP FROM STORE (COUNTER CASH OR ONLINE UPI) */}
                  {paymentMethod === 'store_pickup' && (
                    <div className="p-6 rounded-2xl bg-purple-50/40 border-2 border-purple-300 space-y-5 text-xs">
                      <div className="flex items-center justify-between pb-3 border-b border-purple-200">
                        <div className="flex items-center gap-2">
                          <Store className="w-5 h-5 text-purple-700" />
                          <div>
                            <strong className="text-sm font-black text-slate-900 block">
                              Pickup from Showroom (Chiniya Road, Garhwa)
                            </strong>
                            <span className="text-[11px] text-slate-500">
                              Collect at store counter with official invoice.
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2.5 py-1 bg-purple-100 text-purple-900 rounded-full flex-shrink-0">
                          Ready for Handover
                        </span>
                      </div>

                      {/* Choose Payment Mode: Cash vs Online */}
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-900 block uppercase tracking-wider">
                          Choose Counter Payment Mode
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => setPickupPaymentMode('cash')}
                            className={`p-3.5 rounded-xl border-2 text-left flex items-start gap-2.5 transition-all cursor-pointer ${pickupPaymentMode === 'cash'
                              ? 'border-emerald-600 bg-emerald-50/80 shadow-xs ring-2 ring-emerald-200'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                          >
                            <Banknote className={`w-5 h-5 flex-shrink-0 mt-0.5 ${pickupPaymentMode === 'cash' ? 'text-emerald-700' : 'text-slate-400'}`} />
                            <div>
                              <strong className="block text-xs font-extrabold text-slate-900">Cash at Counter</strong>
                              <span className="text-[10.5px] text-slate-500">Pay cash upon item inspection</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPickupPaymentMode('online')}
                            className={`p-3.5 rounded-xl border-2 text-left flex items-start gap-2.5 transition-all cursor-pointer ${pickupPaymentMode === 'online'
                              ? 'border-blue-600 bg-blue-50/80 shadow-xs ring-2 ring-blue-200'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                          >
                            <QrCode className={`w-5 h-5 flex-shrink-0 mt-0.5 ${pickupPaymentMode === 'online' ? 'text-blue-700' : 'text-slate-400'}`} />
                            <div>
                              <strong className="block text-xs font-extrabold text-slate-900">Online UPI QR</strong>
                              <span className="text-[10.5px] text-slate-500">GPay, PhonePe, Paytm, BHIM</span>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* If Online is selected: Show QR Code & Direct Pay Money button */}
                      {pickupPaymentMode === 'online' && (
                        <div className="p-5 rounded-2xl bg-white border border-blue-200 space-y-4 animate-in fade-in">
                          <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                            <span className="font-extrabold text-xs text-blue-900 flex items-center gap-1.5">
                              <Smartphone className="w-4 h-4 text-blue-600" />
                              <span>Showroom Online UPI Payment</span>
                            </span>
                            <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">Zero Convenience Fee</span>
                          </div>

                          {/* Centered QR code with Pay Money button below */}
                          <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-slate-50 border border-slate-200 max-w-xs mx-auto text-center w-full">
                            <div className="p-3 bg-white border-2 border-slate-900 rounded-2xl shadow-xs mb-2">
                              <QRCodeSVG
                                value={upiPaymentUri}
                                size={160}
                                level="H"
                              />
                            </div>

                            <span className="text-xs font-black text-slate-900 block font-mono mb-3">
                              ₹{activePayableAmount.toLocaleString('en-IN', { minimumFractionDigits: activePayableAmount % 1 !== 0 ? 2 : 0 })}
                            </span>

                            <a
                              href={upiPaymentUri}
                              target="_top"
                              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer text-center"
                            >
                              <Smartphone className="w-4 h-4" />
                              <span>Pay Money (₹{activePayableAmount.toLocaleString('en-IN', { minimumFractionDigits: activePayableAmount % 1 !== 0 ? 2 : 0 })})</span>
                            </a>
                          </div>

                          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs max-w-sm mx-auto w-full">
                            <div>
                              <span className="text-[10px] text-gray-500 block">UPI ID</span>
                              <span className="font-mono font-bold text-gray-900">{paymentSettings?.upiId || 'lappy.solution@ybl'}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(paymentSettings?.upiId || 'lappy.solution@ybl');
                                setCopiedUpi(true);
                                setTimeout(() => setCopiedUpi(false), 2000);
                              }}
                              className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold text-[10px] cursor-pointer"
                            >
                              {copiedUpi ? 'Copied!' : 'Copy'}
                            </button>
                          </div>

                          <div className="max-w-sm mx-auto w-full">
                            <label className="text-[11px] font-bold text-slate-800 block mb-1">
                              Enter UPI Transaction Reference (UTR Number) *
                            </label>
                            <input
                              type="text"
                              placeholder="12-digit UTR from GPay / PhonePe / Paytm"
                              value={utrNumber}
                              onChange={(e) => setUtrNumber(e.target.value.trim())}
                              className="w-full bg-[#F8FAFC] border border-gray-300 rounded-lg px-3 py-2 text-xs font-mono text-gray-900 focus:bg-white focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        </div>
                      )}

                      {/* Handed Over By / Staff Passcode Verification (STRICTLY MANDATORY) */}
                      <div className="p-4 rounded-xl bg-white border border-purple-200 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <UserCheck className="w-4 h-4 text-purple-700 flex-shrink-0" />
                            <label htmlFor="pickup-staff-code" className="text-xs font-black text-slate-900">
                              Staff Verification / Passcode <span className="text-rose-600">*</span>
                            </label>
                          </div>
                          <span className="text-[10px] font-black uppercase tracking-wider bg-purple-700 text-white px-2 py-0.5 rounded-full">
                            STAFF PIN REQUIRED
                          </span>
                        </div>

                        {verifiedStaff ? (
                          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                                <Check className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="text-xs font-extrabold text-emerald-900">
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
                              className="text-xs font-bold text-slate-500 hover:text-rose-600 underline cursor-pointer"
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
                                placeholder="Enter Staff Code / Password / PIN (e.g. STF-01)"
                                className="flex-1 bg-[#F8FAFC] border border-gray-300 rounded-lg px-3 py-2 text-xs text-gray-900 focus:bg-white focus:border-purple-600 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleVerifyStaff()}
                                disabled={isVerifyingStaff || !staffCodeInput.trim()}
                                className="h-9 px-4 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                              >
                                {isVerifyingStaff ? 'Verifying...' : 'Verify Staff'}
                              </button>
                            </div>
                            {staffVerifyError && (
                              <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                                <span>{staffVerifyError}</span>
                              </p>
                            )}
                            <p className="text-[10.5px] text-slate-500">
                              Only authorized showroom staff with valid PIN can finalize counter pickup orders &amp; print tax invoice.
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Showroom Details */}
                      <div className="p-3.5 rounded-xl bg-white/80 border border-purple-100 space-y-1.5 text-slate-700 text-[11.5px]">
                        <div className="flex items-start gap-2">
                          <span className="font-bold text-slate-900 min-w-[110px]">Showroom Address:</span>
                          <span>{siteSettings?.address || `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`}</span>
                        </div>
                        <div className="flex items-start gap-2">
                          <span className="font-bold text-slate-900 min-w-[110px]">Store Timings:</span>
                          <span>{siteSettings?.timings || STORE_INFO.timings}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <div className="flex items-center gap-1.5 text-emerald-700 font-bold">
                          <Check className="w-4 h-4" />
                          <span>Pre-flight hardware diagnostic &amp; 18% GST bill ready upon arrival</span>
                        </div>
                        <a
                          href={siteSettings?.googleMapsUrl || siteSettings?.twitterUrl || STORE_INFO.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-purple-700 hover:text-purple-900 underline inline-flex items-center gap-1"
                        >
                          <span>Open Showroom in Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  )}

                  {/* Final Order Confirmation CTA */}
                  <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="w-full sm:w-auto h-12 min-h-[48px] px-6 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                    >
                      ← Back to Review
                    </button>

                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => handleFinalOrderSubmit()}
                      className="w-full sm:flex-1 h-13 sm:h-14 min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-600/25 shrink-0 active:scale-[0.98] cursor-pointer"
                    >
                      {isSubmitting ? (
                        <span>Verifying & Placing Order...</span>
                      ) : (
                        <>
                          <ShieldCheck className="w-5 h-5 shrink-0" />
                          <span>Place Order #{tempOrderId} (₹{finalTotal.toLocaleString('en-IN')})</span>
                        </>
                      )}
                    </button>
                  </div>

                </div>
              )}
            </>

          </div>

          {/* Right Column: Order Bill Summary (5 Cols Sticky) */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6">
            <div className="rounded-3xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm space-y-5">

              <div className="p-3 bg-blue-50/80 border border-blue-200/80 rounded-2xl text-xs text-blue-900 font-semibold flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-blue-600 flex-shrink-0" />
                <span>Official 18% GST Tax Invoice Included</span>
              </div>

              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-base font-black text-slate-900">
                  Order Summary
                </h3>
                <span className="text-xs font-mono text-blue-600 font-bold">
                  {tempOrderId}
                </span>
              </div>

              {/* Items List */}
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {cart.map((item) => (
                  <div key={item.product.id} className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img src={item.product.image} alt={item.product.name} className="w-10 h-10 object-contain rounded-lg border border-slate-100 p-1 flex-shrink-0" />
                      <div className="truncate">
                        <span className="font-bold text-slate-900 block truncate">{item.product.name}</span>
                        <span className="text-slate-400 font-mono text-[10px]">Qty: {item.quantity}</span>
                      </div>
                    </div>
                    <span className="font-bold text-slate-900 font-mono flex-shrink-0">
                      ₹{(item.product.price * item.quantity).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>

              {/* Coupon Code Section */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-blue-600" />
                    <span>Have a Coupon Code?</span>
                  </span>
                  {appliedCoupon && (
                    <button
                      type="button"
                      onClick={removeCoupon}
                      className="text-[11px] text-red-600 hover:text-red-700 font-semibold"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {!appliedCoupon ? (
                  <div className="space-y-1.5">
                    <form onSubmit={(e) => handleApplyCouponCode(e)} className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Enter Promo / Coupon Code"
                        value={inputCouponCode}
                        onChange={(e) => setInputCouponCode(e.target.value.toUpperCase())}
                        className="flex-1 h-9 px-3 rounded-lg bg-slate-50 border border-slate-300 text-xs font-mono uppercase focus:bg-white focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors cursor-pointer"
                      >
                        Apply
                      </button>
                    </form>

                    {couponError && (
                      <p className="text-[11px] text-red-600 font-medium">{couponError}</p>
                    )}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                      <div>
                        <span className="font-mono font-bold text-emerald-900">{appliedCoupon.code}</span>
                        <span className="text-[10px] text-emerald-700 block">{appliedCoupon.title} Applied</span>
                      </div>
                    </div>
                    <span className="font-bold text-emerald-700">
                      -₹{couponDiscount.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              {/* Cost Calculations */}
              <div className="space-y-2.5 pt-3 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Product Subtotal</span>
                  <span className="text-slate-900 font-semibold">₹{subtotal.toLocaleString('en-IN')}</span>
                </div>
                {appliedCoupon && couponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Coupon Discount ({appliedCoupon.code})</span>
                    <span>-₹{couponDiscount.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {!isPickupOrder && smartQuote && (
                  <div className="flex justify-between">
                    <span>Actual Road Distance</span>
                    <span className="text-slate-900 font-semibold">{smartQuote.roadDistanceKm} km</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span>
                    {isPickupOrder ? 'Showroom Pickup' : 'Delivery Charge'}
                  </span>
                  {!isPickupOrder && smartQuote?.requiresManualQuotation && smartQuote.status !== 'CONFIRMED' ? (
                    <span className="text-amber-700 font-bold">
                      {smartQuote.status === 'MANUAL_QUOTED' ? `₹${currentDeliveryFee} (Confirm Required)` : 'Quote Pending'}
                    </span>
                  ) : currentDeliveryFee === 0 ? (
                    <span className="text-emerald-700 font-bold">FREE</span>
                  ) : (
                    <span className="text-slate-900 font-bold">₹{currentDeliveryFee.toLocaleString('en-IN')}</span>
                  )}
                </div>

                {!isPickupOrder && smartQuote && smartQuote.chargesRupees.weightCharge > 0 && (
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>• Weight Surcharge</span>
                    <span>₹{smartQuote.chargesRupees.weightCharge.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {!isPickupOrder && smartQuote && smartQuote.chargesRupees.handlingCharge > 0 && (
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>• Handling Charge</span>
                    <span>₹{smartQuote.chargesRupees.handlingCharge.toLocaleString('en-IN')}</span>
                  </div>
                )}
                {!isPickupOrder && smartQuote && smartQuote.chargesRupees.packagingCharge > 0 && (
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span>• Packaging Charge</span>
                    <span>₹{smartQuote.chargesRupees.packagingCharge.toLocaleString('en-IN')}</span>
                  </div>
                )}

                {!isPickupOrder && smartQuote && smartQuote.breakdownLines.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setIsBreakdownOpen(!isBreakdownOpen)}
                      className="text-[11px] font-bold text-[#1A56DB] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isBreakdownOpen ? 'Hide' : 'View'} Delivery Charge Breakdown</span>
                      {isBreakdownOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {isBreakdownOpen && (
                      <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
                        {smartQuote.selectedVehicle && (
                          <div className="flex justify-between text-slate-700 font-semibold border-b border-slate-200 pb-1">
                            <span>Assigned Vehicle</span>
                            <span>
                              {smartQuote.selectedVehicle.name}
                              {smartQuote.selectedVehicle.tripCount > 1 ? ` (${smartQuote.selectedVehicle.tripCount} trips)` : ''}
                            </span>
                          </div>
                        )}
                        {smartQuote.metrics && (
                          <div className="flex justify-between text-slate-500">
                            <span>Payload / Chargeable Weight</span>
                            <span>
                              {smartQuote.metrics.totalActualWeightKg} kg / {smartQuote.metrics.chargeableWeightKg} kg
                            </span>
                          </div>
                        )}
                        {smartQuote.breakdownLines.map((line) => (
                          <div key={line.key} className="flex justify-between text-slate-700">
                            <span className="pr-2">{line.label}</span>
                            <span className="font-mono font-bold shrink-0">₹{(line.amountPaise / 100).toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-between">
                  <span>GST Invoice (18%)</span>
                  <span className="text-slate-900 font-medium">Included</span>
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                  <span className="text-sm font-bold text-slate-900">Total Payable</span>
                  <span className="text-2xl font-black text-slate-900">
                    ₹{finalTotal.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Order Assurance */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-[11px] text-slate-600">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <span>Manufacturer Brand Warranty</span>
                </div>
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-blue-600 flex-shrink-0" />
                  <span>Lapiez Showroom, Chiniya Road, Garhwa</span>
                </div>
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>Local Delivery &amp; Counter Pickup</span>
                </div>
              </div>

            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
