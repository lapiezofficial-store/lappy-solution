import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { isSameOriginRequest, csrfForbiddenResponse } from '@/lib/security';
import { triggerPusherEvent } from '@/lib/pusher';
import { broadcastOrderLifecycleEvent, notifyCustomerOnOrderUpdate } from '@/lib/notificationService';
import {
  getFleetOpsState,
  saveFleetOpsState,
  appendFleetEvent,
  resolveOrderCoordinates,
  SHOWROOM_HUBS,
  FleetVehicle,
  FleetServiceZone,
} from '@/lib/fleetOps';

export const dynamic = 'force-dynamic';

const VALID_STAGES = new Set([
  'Confirmed',
  'Packed',
  'Ready',
  'Out For Delivery',
  'Delivered',
  'Cancelled',
]);

export async function GET(req: NextRequest) {
  if (!hasManagerOrAdminSession(req).authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const [orders, riders, state] = await Promise.all([
      prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 120,
        include: {
          rider: {
            select: {
              id: true,
              riderCode: true,
              name: true,
              phone: true,
              vehicleType: true,
              vehicleNumber: true,
              currentLat: true,
              currentLng: true,
              isOnline: true,
            },
          },
        },
      }),
      prisma.rider.findMany({
        orderBy: [{ isOnline: 'desc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          riderCode: true,
          name: true,
          phone: true,
          vehicleType: true,
          vehicleNumber: true,
          city: true,
          approvalStatus: true,
          isOnline: true,
          isBlocked: true,
          currentLat: true,
          currentLng: true,
          lastLocationText: true,
          lastActiveAt: true,
          _count: {
            select: {
              orders: true,
            },
          },
        },
      }),
      getFleetOpsState(),
    ]);

    const enrichedOrders = await Promise.all(
      orders.map(async (o) => {
        const coords = await resolveOrderCoordinates(o.address);
        let itemCount = 1;
        try {
          const parsed = JSON.parse(o.itemsJson);
          if (Array.isArray(parsed)) {
            itemCount = parsed.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
          }
        } catch {
          // ignore
        }
        return {
          id: o.id,
          orderId: o.orderId,
          customerName: o.customerName,
          phone: o.phone,
          address: o.address,
          totalAmount: o.totalAmount,
          paymentMethod: o.paymentMethod,
          paymentStatus: o.paymentStatus,
          orderStatus: o.orderStatus,
          riderId: o.riderId,
          rider: o.rider,
          itemCount,
          destLat: coords.lat,
          destLng: coords.lng,
          matchedLocality: coords.matchedLocality,
          createdAt: o.createdAt,
          deliveredAt: o.deliveredAt,
        };
      })
    );

    const activeDeliveriesByRider: Record<string, number> = {};
    for (const ord of enrichedOrders) {
      if (ord.riderId && ord.orderStatus !== 'Delivered' && ord.orderStatus !== 'Cancelled') {
        activeDeliveriesByRider[ord.riderId] = (activeDeliveriesByRider[ord.riderId] || 0) + 1;
      }
    }

    const enrichedRiders = riders.map((r) => ({
      ...r,
      activeOrderCount: activeDeliveriesByRider[r.id] || 0,
    }));

    const todayStr = new Date().toISOString().split('T')[0];
    const metrics = {
      totalActiveOrders: enrichedOrders.filter(
        (o) => o.orderStatus !== 'Delivered' && o.orderStatus !== 'Cancelled'
      ).length,
      unassignedOrders: enrichedOrders.filter(
        (o) => !o.riderId && o.orderStatus !== 'Delivered' && o.orderStatus !== 'Cancelled'
      ).length,
      outForDelivery: enrichedOrders.filter((o) => o.orderStatus === 'Out For Delivery').length,
      deliveredToday: enrichedOrders.filter(
        (o) =>
          o.orderStatus === 'Delivered' &&
          o.deliveredAt &&
          new Date(o.deliveredAt).toISOString().startsWith(todayStr)
      ).length,
      onlineRiders: enrichedRiders.filter((r) => r.isOnline && !r.isBlocked).length,
      totalRiders: enrichedRiders.length,
      activeVehicles: state.vehicles.filter((v) => v.status === 'ACTIVE').length,
    };

    return NextResponse.json({
      success: true,
      orders: enrichedOrders,
      riders: enrichedRiders,
      vehicles: state.vehicles,
      zones: state.zones,
      events: state.events,
      hubs: SHOWROOM_HUBS,
      metrics,
    });
  } catch (error) {
    console.error('Error loading Fleet-Ops board:', error);
    return NextResponse.json({ error: 'Failed to load Fleet-Ops board' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return csrfForbiddenResponse();
  }
  const auth = hasManagerOrAdminSession(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const state = await getFleetOpsState();

    if (action === 'move_stage') {
      const orderId = String(body.orderId || '');
      const nextStatus = String(body.orderStatus || '');
      if (!orderId || !VALID_STAGES.has(nextStatus)) {
        return NextResponse.json({ error: 'Valid orderId and orderStatus required' }, { status: 400 });
      }

      const existing = await prisma.order.findFirst({
        where: { OR: [{ id: orderId }, { orderId }] },
      });
      if (!existing) {
        return NextResponse.json({ error: 'Order not found' }, { status: 404 });
      }

      const updated = await prisma.order.update({
        where: { id: existing.id },
        data: {
          orderStatus: nextStatus,
          ...(nextStatus === 'Delivered' ? { deliveredAt: new Date() } : {}),
        },
      });

      await appendFleetEvent({
        orderId: updated.orderId,
        action: 'STAGE_CHANGED',
        note: `Moved from ${existing.orderStatus} → ${nextStatus} by ${auth.role || 'Admin'}`,
      });

      await Promise.allSettled([
        triggerPusherEvent('private-admin-channel', 'fleet-order-updated', {
          orderId: updated.orderId,
          orderStatus: nextStatus,
        }),
        broadcastOrderLifecycleEvent('order-updated', {
          orderId: updated.orderId,
          orderStatus: nextStatus,
        }),
        notifyCustomerOnOrderUpdate({
          orderId: updated.orderId,
          customerName: updated.customerName,
          phone: updated.phone,
          customerEmail: updated.customerEmail,
          orderStatus: nextStatus,
        }),
      ]);

      return NextResponse.json({ success: true, order: updated });
    }

    if (action === 'save_vehicle') {
      const v = body.vehicle || {};
      const plateNumber = String(v.plateNumber || '').trim().toUpperCase();
      const modelName = String(v.modelName || '').trim();
      if (!plateNumber || !modelName) {
        return NextResponse.json({ error: 'Plate number and model name required' }, { status: 400 });
      }

      const vehicle: FleetVehicle = {
        id: v.id ? String(v.id) : `veh-${Date.now()}`,
        plateNumber,
        modelName,
        vehicleType: (['BIKE', 'SCOOTY', 'VAN', 'TRUCK', 'EV'].includes(v.vehicleType)
          ? v.vehicleType
          : 'BIKE') as FleetVehicle['vehicleType'],
        assignedRiderId: v.assignedRiderId ? String(v.assignedRiderId) : null,
        status: (['ACTIVE', 'MAINTENANCE', 'IDLE'].includes(v.status)
          ? v.status
          : 'ACTIVE') as FleetVehicle['status'],
        hubName: String(v.hubName || 'Lapiez Garhwa Flagship'),
        fuelOrBatteryPct: typeof v.fuelOrBatteryPct === 'number' ? Math.max(0, Math.min(100, v.fuelOrBatteryPct)) : 100,
        notes: v.notes ? String(v.notes).slice(0, 120) : '',
        updatedAt: new Date().toISOString(),
      };

      const idx = state.vehicles.findIndex((item) => item.id === vehicle.id);
      const nextVehicles = [...state.vehicles];
      if (idx >= 0) nextVehicles[idx] = vehicle;
      else nextVehicles.unshift(vehicle);

      await saveFleetOpsState({ ...state, vehicles: nextVehicles });
      return NextResponse.json({ success: true, vehicle, vehicles: nextVehicles });
    }

    if (action === 'delete_vehicle') {
      const id = String(body.id || '');
      const nextVehicles = state.vehicles.filter((v) => v.id !== id);
      await saveFleetOpsState({ ...state, vehicles: nextVehicles });
      return NextResponse.json({ success: true, vehicles: nextVehicles });
    }

    if (action === 'save_zone') {
      const z = body.zone || {};
      const name = String(z.name || '').trim();
      if (!name) {
        return NextResponse.json({ error: 'Zone name required' }, { status: 400 });
      }

      const zone: FleetServiceZone = {
        id: z.id ? String(z.id) : `zone-${Date.now()}`,
        name,
        hubName: String(z.hubName || 'Lapiez Garhwa Flagship'),
        centerLat: Number(z.centerLat) || 24.1611,
        centerLng: Number(z.centerLng) || 83.8055,
        radiusKm: Math.max(1, Math.min(200, Number(z.radiusKm) || 10)),
        color: String(z.color || '#1A56DB'),
        slaMinutes: Math.max(15, Number(z.slaMinutes) || 60),
        active: z.active !== false,
      };

      const idx = state.zones.findIndex((item) => item.id === zone.id);
      const nextZones = [...state.zones];
      if (idx >= 0) nextZones[idx] = zone;
      else nextZones.push(zone);

      await saveFleetOpsState({ ...state, zones: nextZones });
      return NextResponse.json({ success: true, zone, zones: nextZones });
    }

    if (action === 'delete_zone') {
      const id = String(body.id || '');
      const nextZones = state.zones.filter((z) => z.id !== id);
      await saveFleetOpsState({ ...state, zones: nextZones });
      return NextResponse.json({ success: true, zones: nextZones });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (error) {
    console.error('Error in Fleet-Ops POST:', error);
    return NextResponse.json({ error: 'Failed to update Fleet-Ops' }, { status: 500 });
  }
}
