'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Bike,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  RefreshCw,
  Route,
  Truck,
  AlertCircle,
} from 'lucide-react';
import { FleetLiveMap } from '@/components/fleetops/FleetLiveMap';
import { supabase } from '@/lib/supabase';
import { getOrderTrackingStage } from '@/lib/orderStatus';

const STAGES = ['Confirmed', 'Packed', 'Ready', 'Out For Delivery', 'Delivered'];

export default function LiveOrderTrackPage() {
  const params = useParams();
  const orderId = String(params?.orderId || '');
  const [tracking, setTracking] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTracking = useCallback(async (silent = false) => {
    if (!orderId) return;
    if (!silent) setLoading(true);
    try {
      let orderToken = '';
      if (typeof window !== 'undefined') {
        orderToken = new URLSearchParams(window.location.search).get('token') || '';
        if (!orderToken) {
          try {
            const tokMap = JSON.parse(localStorage.getItem('ls_order_tokens') || '{}');
            orderToken = tokMap?.[orderId] || '';
          } catch {}
        }
      }
      const res = await fetch(`/api/fleetops/track/${encodeURIComponent(orderId)}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: orderToken ? { 'x-order-token': orderToken } : undefined,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTracking(data.tracking);
        setError('');
      } else {
        setError(data.error || 'Order tracking not found.');
      }
    } catch {
      setError('Network error while loading live tracking.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    fetchTracking();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') fetchTracking(true);
    }, 12000);

    let rtChannel: any = null;
    try {
      rtChannel = supabase
        .channel('lapiez_notifications')
        .on('broadcast', { event: 'order-updated' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchTracking(true);
        })
        .on('broadcast', { event: 'customer_order_update' }, (msg: any) => {
          const p = msg?.payload;
          if (!p?.orderId || p.orderId === orderId) fetchTracking(true);
        })
        .subscribe();
    } catch {}

    return () => {
      clearInterval(id);
      if (rtChannel) try { supabase.removeChannel(rtChannel); } catch {}
    };
  }, [fetchTracking, orderId]);

  if (loading && !tracking) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 shadow-xs">
          <RefreshCw className="w-7 h-7 text-[#1A56DB] animate-spin mx-auto" />
          <p className="text-xs font-bold text-slate-600">Loading live Fleet-Ops telemetry...</p>
        </div>
      </div>
    );
  }

  if (error && !tracking) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] py-12 px-4">
        <div className="max-w-lg mx-auto bg-white border border-rose-200 rounded-3xl p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h1 className="text-lg font-black text-slate-900">Tracking Not Found</h1>
          <p className="text-xs text-slate-600">{error}</p>
          <Link
            href="/track"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1A56DB] text-white text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Try Another Order ID
          </Link>
        </div>
      </div>
    );
  }

  const currentStageIndex = getOrderTrackingStage(tracking?.orderStatus);

  return (
    <div className="min-h-screen bg-[#F8FAFC] py-6 sm:py-10 px-4">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/track"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1A56DB] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Track Another Order
          </Link>
          <button
            type="button"
            onClick={() => fetchTracking()}
            className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#1A56DB]" />
            Refresh Live GPS
          </button>
        </div>

        {/* Summary Header + Stage Pipeline */}
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-lg sm:text-xl font-black text-slate-900">
                  #{tracking.orderId}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-100 text-[#1A56DB]">
                  {tracking.orderStatus}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Recipient: <strong className="text-slate-800">{tracking.customerMaskedName}</strong> • Destination:{' '}
                <strong className="text-slate-800">{tracking.destinationArea}</strong>
              </p>
            </div>

            {tracking.route && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-2.5 flex items-center gap-3">
                <Route className="w-5 h-5 text-emerald-600" />
                <div>
                  <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                    Live Road ETA
                  </span>
                  <span className="text-sm font-black text-slate-900">
                    {tracking.orderStatus === 'Delivered'
                      ? 'Delivered'
                      : `${tracking.route.durationMin} mins (${tracking.route.distanceKm} km)`}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 5-Stage Progress Bar */}
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {STAGES.map((stage, idx) => {
              const done = idx <= currentStageIndex;
              return (
                <div key={stage} className="space-y-1.5">
                  <div
                    className={`h-2 rounded-full transition-colors ${
                      done ? 'bg-[#1A56DB]' : 'bg-slate-200'
                    }`}
                  />
                  <span
                    className={`text-[10px] sm:text-[11px] font-bold block text-center ${
                      done ? 'text-slate-900' : 'text-slate-400'
                    }`}
                  >
                    {stage}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Map + Rider / Timeline Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-8">
            <FleetLiveMap
              hubs={[
                {
                  id: 'hub-1',
                  name: tracking.hub.name,
                  city: 'Garhwa',
                  lat: tracking.hub.lat,
                  lng: tracking.hub.lng,
                  address: tracking.hub.address,
                },
              ]}
              riders={
                tracking.rider
                  ? [
                      {
                        id: 'assigned-rider',
                        riderCode: tracking.rider.riderCode,
                        name: tracking.rider.firstName,
                        vehicleType: tracking.rider.vehicleType,
                        vehicleNumber: tracking.rider.vehicleNumber,
                        isOnline: tracking.rider.isOnline,
                        currentLat: tracking.rider.lat,
                        currentLng: tracking.rider.lng,
                        lastLocationText: tracking.rider.lastLocationText,
                      },
                    ]
                  : []
              }
              orders={[
                {
                  id: tracking.orderId,
                  orderId: tracking.orderId,
                  customerName: tracking.customerMaskedName,
                  address: tracking.destinationArea,
                  orderStatus: tracking.orderStatus,
                  totalAmount: tracking.totalAmount,
                  destLat: tracking.destination.lat,
                  destLng: tracking.destination.lng,
                  matchedLocality: tracking.destinationArea,
                },
              ]}
              routeGeometry={tracking.route?.geometry || []}
              selectedOrderId={tracking.orderId}
              heightClass="h-[380px] sm:h-[460px]"
            />
          </div>

          <div className="lg:col-span-4 space-y-4">
            {/* Assigned Partner */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs">
              <h3 className="font-black text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Bike className="w-4 h-4 text-[#1A56DB]" />
                Delivery Partner
              </h3>
              {tracking.rider ? (
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-slate-900">
                    {tracking.rider.firstName} ({tracking.rider.riderCode || 'Partner'})
                  </div>
                  <div className="text-slate-600">
                    Vehicle: {tracking.rider.vehicleType} {tracking.rider.vehicleNumber || ''}
                  </div>
                  <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{tracking.rider.lastLocationText || 'En route from Showroom'}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Order is being prepared at the showroom; rider details will appear here once dispatched.
                </p>
              )}
            </div>

            {/* Items */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-2xs">
              <h3 className="font-black text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#1A56DB]" />
                Shipment Items
              </h3>
              <ul className="space-y-1 text-xs text-slate-700">
                {(tracking.items || []).map((it: any, idx: number) => (
                  <li key={idx} className="flex justify-between gap-2">
                    <span className="truncate">{it.name}</span>
                    <strong className="flex-shrink-0">×{it.quantity}</strong>
                  </li>
                ))}
              </ul>
            </div>

            {/* Activity Feed */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-2xs">
              <h3 className="font-black text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#1A56DB]" />
                Dispatch Timeline
              </h3>
              {tracking.activities?.length ? (
                <div className="space-y-2 text-xs">
                  {tracking.activities.map((a: any) => (
                    <div key={a.id} className="border-l-2 border-blue-200 pl-2.5 space-y-0.5">
                      <div className="font-bold text-slate-800">{a.title}</div>
                      <div className="text-[10.5px] text-slate-500">{a.description}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Truck className="w-4 h-4 text-slate-400" />
                  <span>Order confirmed at {tracking.hub.name}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
