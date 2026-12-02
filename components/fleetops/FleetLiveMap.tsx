'use client';

import React, { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

export interface MapHub {
  id: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  address: string;
}

export interface MapZone {
  id: string;
  name: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  color: string;
  slaMinutes: number;
  active: boolean;
}

export interface MapRider {
  id: string;
  riderCode?: string | null;
  name: string;
  vehicleType?: string;
  vehicleNumber?: string | null;
  isOnline: boolean;
  currentLat?: number | null;
  currentLng?: number | null;
  lastLocationText?: string | null;
  activeOrderCount?: number;
}

export interface MapOrder {
  id: string;
  orderId: string;
  customerName: string;
  address: string;
  orderStatus: string;
  totalAmount: number;
  destLat: number;
  destLng: number;
  matchedLocality?: string;
  riderId?: string | null;
}

interface FleetLiveMapProps {
  hubs?: MapHub[];
  zones?: MapZone[];
  riders?: MapRider[];
  orders?: MapOrder[];
  routeGeometry?: Array<[number, number]>;
  selectedOrderId?: string | null;
  focusCoords?: [number, number] | null;
  heightClass?: string;
  onSelectOrder?: (order: MapOrder) => void;
}

export const FleetLiveMap: React.FC<FleetLiveMapProps> = ({
  hubs = [],
  zones = [],
  riders = [],
  orders = [],
  routeGeometry = [],
  selectedOrderId,
  focusCoords,
  heightClass = 'h-[430px] sm:h-[520px]',
  onSelectOrder,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const layerGroupRef = useRef<any>(null);

  useEffect(() => {
    let mounted = true;
    let mapInstance: any = null;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import('leaflet')).default;
      if (!mounted || !containerRef.current) return;

      const defaultCenter: [number, number] = focusCoords || [24.1611, 83.8055];
      mapInstance = L.map(containerRef.current, {
        center: defaultCenter,
        zoom: 12,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(mapInstance);

      const group = L.layerGroup().addTo(mapInstance);
      mapRef.current = mapInstance;
      layerGroupRef.current = group;
    }

    initMap();

    return () => {
      mounted = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function renderLayers() {
      const map = mapRef.current;
      const group = layerGroupRef.current;
      if (!map || !group) return;

      const L = (await import('leaflet')).default;
      if (!active) return;

      group.clearLayers();
      const points: Array<[number, number]> = [];

      // 1. Service Zones / Geofences
      for (const z of zones) {
        if (!z.active) continue;
        L.circle([z.centerLat, z.centerLng], {
          radius: z.radiusKm * 1000,
          color: z.color || '#1A56DB',
          weight: 1.5,
          fillColor: z.color || '#1A56DB',
          fillOpacity: 0.08,
        })
          .bindPopup(
            `<div style="font-size:12px"><strong>${z.name}</strong><br/>Radius: ${z.radiusKm} km • SLA: ${z.slaMinutes} min</div>`
          )
          .addTo(group);
      }

      // 2. Showroom Hubs
      for (const hub of hubs) {
        const icon = L.divIcon({
          className: '',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          html: `<div style="width:28px;height:28px;border-radius:9px;background:#0F172A;border:2px solid #FBBF24;color:#fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:900;box-shadow:0 3px 10px rgba(0,0,0,0.35);">H</div>`,
        });
        L.marker([hub.lat, hub.lng], { icon })
          .bindPopup(
            `<div style="font-size:12px"><strong>${hub.name}</strong><br/><span style="color:#475569">${hub.address}</span></div>`
          )
          .addTo(group);
        points.push([hub.lat, hub.lng]);
      }

      // 3. Active Order Drop Pins
      for (const ord of orders) {
        const isSelected = ord.orderId === selectedOrderId;
        const bg =
          ord.orderStatus === 'Delivered'
            ? '#10B981'
            : ord.orderStatus === 'Out For Delivery'
            ? '#1A56DB'
            : '#F59E0B';
        const icon = L.divIcon({
          className: '',
          iconSize: [isSelected ? 30 : 24, isSelected ? 30 : 24],
          iconAnchor: [isSelected ? 15 : 12, isSelected ? 15 : 12],
          html: `<div style="width:${isSelected ? 30 : 24}px;height:${
            isSelected ? 30 : 24
          }px;border-radius:9999px;background:${bg};border:${
            isSelected ? '3px solid #0F172A' : '2px solid #fff'
          };color:#fff;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;box-shadow:0 2px 8px rgba(0,0,0,0.3);">📦</div>`,
        });
        const marker = L.marker([ord.destLat, ord.destLng], { icon }).bindPopup(
          `<div style="font-size:12px;min-width:160px">
            <strong>#${ord.orderId}</strong> (${ord.orderStatus})<br/>
            <span>${ord.customerName} • ₹${Number(ord.totalAmount || 0).toLocaleString('en-IN')}</span><br/>
            <span style="color:#64748B">${ord.matchedLocality || ord.address}</span>
          </div>`
        );
        if (onSelectOrder) {
          marker.on('click', () => onSelectOrder(ord));
        }
        marker.addTo(group);
        points.push([ord.destLat, ord.destLng]);
      }

      // 4. Rider Live GPS Pins
      for (const r of riders) {
        const rLat = r.currentLat ?? 24.1611;
        const rLng = r.currentLng ?? 83.8055;
        const ringColor = r.isOnline ? '#10B981' : '#64748B';
        const icon = L.divIcon({
          className: '',
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          html: `<div style="position:relative;width:32px;height:32px;border-radius:9999px;background:#fff;border:3px solid ${ringColor};display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,0.28);">🏍️</div>`,
        });
        L.marker([rLat, rLng], { icon })
          .bindPopup(
            `<div style="font-size:12px">
              <strong>${r.name}</strong> (${r.riderCode || 'RIDER'})<br/>
              <span style="color:${ringColor};font-weight:700">${r.isOnline ? '● LIVE ONLINE' : '○ Offline'}</span><br/>
              <span>${r.vehicleType || 'BIKE'} ${r.vehicleNumber || ''} • ${r.activeOrderCount || 0} active drop(s)</span><br/>
              <span style="color:#64748B">${r.lastLocationText || 'Showroom Standby'}</span>
            </div>`
          )
          .addTo(group);
        points.push([rLat, rLng]);
      }

      // 5. OSRM Driving Route Polyline
      if (routeGeometry && routeGeometry.length >= 2) {
        const line = L.polyline(routeGeometry, {
          color: '#1A56DB',
          weight: 5,
          opacity: 0.85,
          dashArray: '8, 6',
        }).addTo(group);
        map.fitBounds(line.getBounds(), { padding: [45, 45], maxZoom: 15 });
      } else if (focusCoords) {
        map.setView(focusCoords, 13);
      } else if (points.length >= 2) {
        const bounds = L.latLngBounds(points);
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
      }
    }

    const timer = setTimeout(renderLayers, 120);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [hubs, zones, riders, orders, routeGeometry, selectedOrderId, focusCoords, onSelectOrder]);

  return (
    <div className={`relative w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 ${heightClass}`}>
      <div ref={containerRef} className="w-full h-full z-10" />
      <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-xs border border-slate-200 rounded-xl px-3 py-1.5 text-[10.5px] font-semibold text-slate-700 flex flex-wrap items-center gap-3 shadow-sm">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-900 border border-amber-400 inline-block" /> Hub</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Online Rider</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Unassigned</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#1A56DB] inline-block" /> In Transit</span>
      </div>
    </div>
  );
};
