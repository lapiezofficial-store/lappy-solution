'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  LayoutGrid,
  ShoppingBag,
  Box,
  Boxes,
  Users,
  Bike,
  Truck,
  RotateCcw,
  Wallet,
  BarChart3,
  Receipt,
  Calendar,
  User,
  Bell,
  Clock,
  Menu,
  X,
  Search,
  Check,
  Plus,
  LogOut,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  Trash2,
  Edit2,
  ShieldCheck,
  FileText,
  MessageSquare,
  Globe,
  Phone,
  MapPin,
  Printer,
  Copy,
  Tag,
  CheckCircle2,
  Store,
  Share2,
  Volume2,
  VolumeX,
  Headphones,
} from 'lucide-react';
import { useStore } from '@/context/StoreContext';
import StaffAttendanceRegister from '@/components/admin/StaffAttendanceRegister';
import RidersManager from '@/components/admin/RidersManager';
import WarrantyManager from '@/components/admin/WarrantyManager';
import { ShopSupportOpsPanel } from '@/components/ShopSupportOpsPanel';
import OrderRiderAssignModal from '@/components/admin/OrderRiderAssignModal';
import OrderChatModal from '@/components/OrderChatModal';
import { VisitorInsightsPanel } from '@/components/admin/VisitorInsightsPanel';
import { BRAND_ASSETS } from '@/data/storeData';
import { opsFetch, setOpsToken, removeOpsToken, subscribeToCmsUpdates, broadcastCmsUpdate } from '@/lib/adminApi';
import { supabase } from '@/lib/supabase';
import { playOrderAlertSound, triggerDesktopNotification } from '@/lib/soundAlert';

type ManagerPageId =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'staff'
  | 'riders'
  | 'deliveries'
  | 'returns'
  | 'warranty'
  | 'support'
  | 'blogs'
  | 'leads'
  | 'visitors'
  | 'collections'
  | 'expenses'
  | 'attendance'
  | 'reports'
  | 'profile';

const NAV_ITEMS: Array<{
  id: ManagerPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'products', label: 'Products', icon: Box },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'staff', label: 'Staff', icon: Users },
  { id: 'riders', label: 'Riders', icon: Bike },
  { id: 'deliveries', label: 'Deliveries', icon: Truck },
  { id: 'returns', label: 'Returns', icon: RotateCcw },
  { id: 'warranty', label: 'Warranty', icon: ShieldCheck },
  { id: 'support', label: 'Support & Service', icon: Headphones },
  { id: 'blogs', label: 'Blogs', icon: FileText },
  { id: 'leads', label: 'Leads', icon: MessageSquare },
  { id: 'visitors', label: 'Visitors', icon: Globe },
  { id: 'collections', label: 'Collections', icon: Wallet },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'attendance', label: 'Attendance', icon: Calendar },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export default function ManagerDashboardPage() {
  const { products, syncWithDatabase, showToast } = useStore();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [actorName, setActorName] = useState('Manager');
  const [actorCode, setActorCode] = useState('MANAGER');
  const [actorRole, setActorRole] = useState('MANAGER');
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  // Login form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Navigation
  const [page, setPage] = useState<ManagerPageId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // Data
  const [overview, setOverview] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [riders, setRiders] = useState<any[]>([]);
  const [deliveryAssignments, setDeliveryAssignments] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [codData, setCodData] = useState<any>({ summary: {}, collections: [], settlements: [] });
  const [expenses, setExpenses] = useState<any[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [reportData, setReportData] = useState<any>(null);

  // Notifications (shared operational feed with Admin)
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [notifDropdownOpen, setNotifDropdownOpen] = useState(false);
  const [isSoundAlertEnabled, setIsSoundAlertEnabled] = useState(true);
  const knownNotifIdsRef = useRef<Set<string>>(new Set());
  const initialNotifsLoadedRef = useRef<boolean>(false);

  // Order Admin-Parity Modals
  const [assigningOrder, setAssigningOrder] = useState<any | null>(null);
  const [chatOrder, setChatOrder] = useState<any | null>(null);

  // Blogs & Leads State
  const [blogsList, setBlogsList] = useState<any[]>([]);
  const [blogFormOpen, setBlogFormOpen] = useState(false);
  const [editingBlogId, setEditingBlogId] = useState<string | null>(null);
  const [blogSaving, setBlogSaving] = useState(false);
  const [blogForm, setBlogForm] = useState({
    title: '',
    category: 'Hardware Guide',
    excerpt: '',
    content: '',
    coverImage: 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000',
    author: 'Lapiez Team',
    readTime: '4 min read',
    tags: '',
    status: 'published',
  });
  const [leadsList, setLeadsList] = useState<any[]>([]);
  const [leadFilter, setLeadFilter] = useState<'ALL' | 'NEW' | 'CONTACTED' | 'CLOSED'>('ALL');
  const [leadSearch, setLeadSearch] = useState('');

  // Interactive controls
  const [orderFilter, setOrderFilter] = useState('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState('ALL');
  const [inventoryStatusFilter, setInventoryStatusFilter] = useState<'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'>('ALL');
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [selectedDeliveryOrderId, setSelectedDeliveryOrderId] = useState<string | null>(null);
  const [allowSpecialVehicle, setAllowSpecialVehicle] = useState(false);

  // Forms
  const [taskTitle, setTaskTitle] = useState('');
  const [taskStaffId, setTaskStaffId] = useState('');
  const [taskOrderId, setTaskOrderId] = useState('');
  const [taskPriority, setTaskPriority] = useState('NORMAL');

  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Operations');
  const [expAmount, setExpAmount] = useState('');
  const [expMode, setExpMode] = useState('CASH');

  const [showAddProduct, setShowAddProduct] = useState(false);
  const [newProd, setNewProd] = useState({
    name: '',
    brand: '',
    category: 'Accessories',
    price: '',
    mrp: '',
    stockQuantity: '10',
    weightKg: '0.5',
    lengthCm: '20',
    widthCm: '15',
    heightCm: '10',
  });

  const selectedDeliveryOrderRef = useRef<string | null>(selectedDeliveryOrderId);
  useEffect(() => {
    selectedDeliveryOrderRef.current = selectedDeliveryOrderId;
  }, [selectedDeliveryOrderId]);
  const liveRefreshInFlightRef = useRef<boolean>(false);

  const loadSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await opsFetch('/api/ops/session', { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.authenticated && (d.role === 'MANAGER' || d.role === 'ADMIN')) {
          setAuthenticated(true);
          setActorName(d.actorName || 'Manager');
          setActorCode(d.actorCode || 'MANAGER');
          setActorRole(d.role);
          setPermissions(d.permissions || {});
          return;
        }
      }
      setAuthenticated(false);
    } catch {
      setAuthenticated(false);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      // Wave 1: Core operational tables first so DB pool is never flooded
      const [ovRes, ordRes, ntfRes, ridRes] = await Promise.allSettled([
        opsFetch('/api/ops/overview', { cache: 'no-store' }),
        opsFetch('/api/cms/orders', { cache: 'no-store' }),
        opsFetch('/api/notifications?recipient=MANAGER', { cache: 'no-store' }),
        opsFetch('/api/admin/riders?includeQueue=true', { cache: 'no-store' }),
      ]);

      let fallbackRecentOrders: any[] = [];
      if (ovRes.status === 'fulfilled' && ovRes.value.ok) {
        const ovData = await ovRes.value.json();
        setOverview(ovData);
        if (Array.isArray(ovData?.recentOrders)) {
          fallbackRecentOrders = ovData.recentOrders;
        }
      }
      if (ordRes.status === 'fulfilled' && ordRes.value.ok) {
        const d = await ordRes.value.json();
        if (Array.isArray(d.orders)) {
          setOrders(d.orders);
        }
      } else if (fallbackRecentOrders.length > 0) {
        setOrders((curr) => (curr.length === 0 ? fallbackRecentOrders : curr));
      }
      if (ntfRes.status === 'fulfilled' && ntfRes.value.ok) {
        const d = await ntfRes.value.json();
        const incomingNotifs = Array.isArray(d.notifications) ? d.notifications : [];
        if (initialNotifsLoadedRef.current) {
          const brandNew = incomingNotifs.filter((n: any) => !knownNotifIdsRef.current.has(n.id));
          if (brandNew.length > 0) {
            if (isSoundAlertEnabled) playOrderAlertSound();
            const top = brandNew[0];
            triggerDesktopNotification(top.title || 'New Alert', { body: top.message || '' });
            showToast(top.title || 'New operational notification');
          }
        } else {
          initialNotifsLoadedRef.current = true;
        }
        incomingNotifs.forEach((n: any) => knownNotifIdsRef.current.add(n.id));
        setNotifications(incomingNotifs);
        setUnreadNotifCount(Number(d.unreadCount || 0));
      }
      if (ridRes.status === 'fulfilled' && ridRes.value.ok) {
        const d = await ridRes.value.json();
        setRiders(Array.isArray(d.riders) ? d.riders : Array.isArray(d) ? d : []);
      }

      if (!silent) setLoading(false);

      // Wave 2: Secondary operational feeds
      const [stfRes, tskRes, delRes, retRes, codRes, expRes, lvRes, blgRes, ldsRes] =
        await Promise.allSettled([
          opsFetch('/api/admin/staff', { cache: 'no-store' }),
          opsFetch('/api/ops/tasks', { cache: 'no-store' }),
          opsFetch('/api/ops/deliveries', { cache: 'no-store' }),
          opsFetch('/api/ops/returns', { cache: 'no-store' }),
          opsFetch('/api/ops/cod', { cache: 'no-store' }),
          opsFetch('/api/ops/expenses', { cache: 'no-store' }),
          opsFetch('/api/ops/leaves', { cache: 'no-store' }),
          opsFetch('/api/cms/blogs', { cache: 'no-store' }),
          opsFetch('/api/leads', { cache: 'no-store' }),
        ]);

      if (stfRes.status === 'fulfilled' && stfRes.value.ok) {
        const d = await stfRes.value.json();
        setStaffList(Array.isArray(d) ? d : []);
      }
      if (tskRes.status === 'fulfilled' && tskRes.value.ok) {
        const d = await tskRes.value.json();
        setTasks(Array.isArray(d.tasks) ? d.tasks : []);
      }
      if (delRes.status === 'fulfilled' && delRes.value.ok) {
        const d = await delRes.value.json();
        const list = Array.isArray(d.assignments) ? d.assignments : [];
        setDeliveryAssignments(list);
        if (!selectedDeliveryOrderRef.current && list.length > 0) {
          setSelectedDeliveryOrderId(list[0].orderId);
        }
      }
      if (retRes.status === 'fulfilled' && retRes.value.ok) {
        const d = await retRes.value.json();
        setReturnsList(Array.isArray(d.returns) ? d.returns : []);
      }
      if (codRes.status === 'fulfilled' && codRes.value.ok) {
        setCodData(await codRes.value.json());
      }
      if (expRes.status === 'fulfilled' && expRes.value.ok) {
        const d = await expRes.value.json();
        setExpenses(Array.isArray(d.expenses) ? d.expenses : []);
      }
      if (lvRes.status === 'fulfilled' && lvRes.value.ok) {
        const d = await lvRes.value.json();
        setLeaves(Array.isArray(d.leaves) ? d.leaves : []);
      }
      if (blgRes.status === 'fulfilled' && blgRes.value.ok) {
        const d = await blgRes.value.json();
        setBlogsList(Array.isArray(d.blogs) ? d.blogs : []);
      }
      if (ldsRes.status === 'fulfilled' && ldsRes.value.ok) {
        const d = await ldsRes.value.json();
        setLeadsList(Array.isArray(d.leads) ? d.leads : []);
      }
    } finally {
      setLoading(false);
    }
  }, [isSoundAlertEnabled, showToast]);

  const refreshLiveOpsFeed = useCallback(async () => {
    if (liveRefreshInFlightRef.current) return;
    liveRefreshInFlightRef.current = true;
    try {
      const [ordRes, ntfRes] = await Promise.allSettled([
        opsFetch('/api/cms/orders', { cache: 'no-store' }),
        opsFetch('/api/notifications?recipient=MANAGER', { cache: 'no-store' }),
      ]);
      if (ordRes.status === 'fulfilled' && ordRes.value.ok) {
        const d = await ordRes.value.json();
        if (Array.isArray(d.orders)) {
          setOrders(d.orders);
        }
      }
      if (ntfRes.status === 'fulfilled' && ntfRes.value.ok) {
        const d = await ntfRes.value.json();
        const incomingNotifs = Array.isArray(d.notifications) ? d.notifications : [];
        if (initialNotifsLoadedRef.current) {
          const brandNew = incomingNotifs.filter((n: any) => !knownNotifIdsRef.current.has(n.id));
          if (brandNew.length > 0) {
            if (isSoundAlertEnabled) playOrderAlertSound();
            const top = brandNew[0];
            triggerDesktopNotification(top.title || 'New Alert', { body: top.message || '' });
            showToast(top.title || 'New operational notification');
          }
        } else {
          initialNotifsLoadedRef.current = true;
        }
        incomingNotifs.forEach((n: any) => knownNotifIdsRef.current.add(n.id));
        setNotifications(incomingNotifs);
        setUnreadNotifCount(Number(d.unreadCount || 0));
      }
    } catch {}
    finally {
      liveRefreshInFlightRef.current = false;
    }
  }, [isSoundAlertEnabled, showToast]);

  const loadReports = useCallback(async (period: 'daily' | 'weekly' | 'monthly') => {
    try {
      const res = await opsFetch(`/api/ops/reports?period=${period}`, { cache: 'no-store' });
      if (res.ok) setReportData(await res.json());
    } catch {}
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!authenticated) return;
    loadData();
    const fastPoll = setInterval(() => {
      if (document.visibilityState === 'visible') refreshLiveOpsFeed();
    }, 20000);
    const fullPoll = setInterval(() => {
      if (document.visibilityState === 'visible') loadData(true);
    }, 60000);
    const onFocus = () => refreshLiveOpsFeed();
    window.addEventListener('focus', onFocus);
    const unsub = subscribeToCmsUpdates(() => refreshLiveOpsFeed());

    let rtChannel: any = null;
    try {
      rtChannel = supabase
        .channel('lapiez_notifications')
        .on('broadcast', { event: 'new_order' }, (msg) => {
          if (isSoundAlertEnabled) playOrderAlertSound();
          const p = (msg?.payload || {}) as any;
          triggerDesktopNotification(p.title || 'New Order Received!', { body: p.message || 'Check Manager Orders' });
          showToast(p.title || 'New Order Received!');
          refreshLiveOpsFeed();
        })
        .on('broadcast', { event: 'ops_alert' }, (msg) => {
          if (isSoundAlertEnabled) playOrderAlertSound();
          const p = (msg?.payload || {}) as any;
          triggerDesktopNotification(p.title || 'New Operational Alert', { body: p.message || '' });
          showToast(p.title || 'New Operational Alert');
          refreshLiveOpsFeed();
          loadData(true);
        })
        .on('broadcast', { event: 'order-created' }, () => {
          refreshLiveOpsFeed();
        })
        .on('broadcast', { event: 'order-updated' }, () => {
          refreshLiveOpsFeed();
        })
        .on('broadcast', { event: 'notifications-updated' }, () => {
          refreshLiveOpsFeed();
        })
        .subscribe();
    } catch {}

    return () => {
      clearInterval(fastPoll);
      clearInterval(fullPoll);
      window.removeEventListener('focus', onFocus);
      unsub();
      if (rtChannel) {
        try { supabase.removeChannel(rtChannel); } catch {}
      }
    };
  }, [authenticated, loadData, refreshLiveOpsFeed, isSoundAlertEnabled, showToast]);

  useEffect(() => {
    if (authenticated && page === 'reports') {
      loadReports(reportPeriod);
    }
  }, [authenticated, page, reportPeriod, loadReports]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loggingIn) return;
    setLoggingIn(true);
    setLoginErr('');
    try {
      const res = await opsFetch('/api/ops/session', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const d = await res.json();
      if (res.ok && d.success) {
        if (d.role === 'STAFF') {
          window.location.href = '/staff';
          return;
        }
        if (d.role === 'RIDER') {
          window.location.href = '/rider';
          return;
        }
        if (d.token) setOpsToken(d.token);
        await loadSession();
      } else {
        setLoginErr(d.error || 'Invalid credentials.');
      }
    } catch {
      setLoginErr('Sign in failed.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await opsFetch('/api/ops/session', { method: 'DELETE' });
    removeOpsToken();
    setAuthenticated(false);
    setPassword('');
  };

  const handleOrderStatus = async (orderId: string, orderStatus: string) => {
    const prevOrders = orders;
    setOrders((curr) => curr.map((o) => (o.orderId === orderId ? { ...o, orderStatus } : o)));
    const res = await opsFetch('/api/cms/orders', {
      method: 'PUT',
      body: JSON.stringify({ orderId, orderStatus }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d?.order) {
      setOrders((curr) => curr.map((o) => (o.orderId === orderId ? d.order : o)));
      showToast(`Order #${orderId} updated to ${orderStatus}.`);
      broadcastCmsUpdate('orders');
      refreshLiveOpsFeed();
    } else {
      setOrders(prevOrders);
      showToast(d.error || 'Failed to update order.');
    }
  };

  const handlePaymentStatusUpdate = async (orderId: string, paymentStatus: string) => {
    const targetOrder = orders.find((o) => o.orderId === orderId);
    const isApprovingPaid = paymentStatus === 'Paid';
    const nextOrderStatus = isApprovingPaid && (!targetOrder?.orderStatus || targetOrder.orderStatus === 'Confirmed' || targetOrder.orderStatus === 'Pending')
      ? 'Packed'
      : undefined;
    const approver = isApprovingPaid ? (actorName?.trim() || 'Manager') : undefined;

    const prevOrders = orders;
    setOrders((curr) =>
      curr.map((o) =>
        o.orderId === orderId
          ? {
              ...o,
              paymentStatus,
              ...(nextOrderStatus ? { orderStatus: nextOrderStatus } : {}),
              ...(approver ? { approvedBy: approver } : {}),
            }
          : o
      )
    );

    const res = await opsFetch('/api/cms/orders', {
      method: 'PUT',
      body: JSON.stringify({
        orderId,
        paymentStatus,
        ...(nextOrderStatus ? { orderStatus: nextOrderStatus } : {}),
        ...(approver ? { approvedBy: approver } : {}),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d?.order) {
      setOrders((curr) => curr.map((o) => (o.orderId === orderId ? d.order : o)));
      showToast(
        isApprovingPaid
          ? `Payment verified & approved for #${orderId}! Official GST Bill unlocked.`
          : `Payment status for #${orderId} updated to ${paymentStatus}.`
      );
      broadcastCmsUpdate('orders');
      refreshLiveOpsFeed();
    } else {
      setOrders(prevOrders);
      showToast(d.error || 'Failed to update payment status.');
    }
  };

  const handleEditOrderSerialNumber = async (ord: any, itemIdx: number) => {
    const items = Array.isArray(ord.items) ? [...ord.items] : [];
    const targetItem = items[itemIdx];
    if (!targetItem) return;
    const currentSn = targetItem.serialNumber || '';
    const nextSn = prompt(`Enter Serial Number(s) for ${targetItem.name}:`, currentSn);
    if (nextSn === null) return;
    items[itemIdx] = { ...targetItem, serialNumber: nextSn.trim().toUpperCase() || undefined };
    const res = await opsFetch('/api/cms/orders', {
      method: 'PUT',
      body: JSON.stringify({ orderId: ord.orderId, items }),
    });
    if (res.ok) {
      showToast(`Serial number updated for #${ord.orderId}.`);
      broadcastCmsUpdate('orders');
      loadData(true);
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to update serial number.');
    }
  };

  const handleShareOrderBill = (ord: any) => {
    const cleanPhone = String(ord.phone || '').replace(/\D/g, '').slice(-10);
    const invUrl = `${window.location.origin}/invoice/${encodeURIComponent(ord.orderId)}`;
    const text =
      `*Lapiez Tax Invoice*\nOrder: #${ord.orderId}\nCustomer: ${ord.customerName}\nTotal: ₹${Number(ord.totalAmount || 0).toLocaleString('en-IN')}\nDownload Invoice: ${invUrl}`;
    if (cleanPhone.length === 10) {
      window.open(`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
    } else {
      navigator.clipboard?.writeText(invUrl).then(() => showToast('Invoice link copied!'));
    }
  };

  const handleAssignStaff = async (orderId: string, staffId: string) => {
    const res = await opsFetch('/api/ops/deliveries', {
      method: 'POST',
      body: JSON.stringify({ action: 'confirm_and_assign_staff', orderId, staffId }),
    });
    if (res.ok) {
      showToast(`Assigned to staff.`);
      broadcastCmsUpdate('orders');
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Assignment failed.');
    }
  };

  const handleAssignRider = async (orderId: string, riderId: string) => {
    const res = await opsFetch('/api/ops/deliveries', {
      method: 'POST',
      body: JSON.stringify({
        action: 'assign_rider',
        orderId,
        riderId,
        allowSpecialVehicle,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      showToast(`Rider assigned to #${orderId}.`);
      setAllowSpecialVehicle(false);
      broadcastCmsUpdate('orders');
      loadData();
    } else {
      showToast(d.error || 'Failed to assign rider.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await opsFetch('/api/ops/tasks', {
      method: 'POST',
      body: JSON.stringify({
        title: taskTitle.trim(),
        assignedToId: taskStaffId || null,
        orderId: taskOrderId.trim() || null,
        priority: taskPriority,
      }),
    });
    if (res.ok) {
      setTaskTitle('');
      setTaskOrderId('');
      showToast('Task assigned.');
      loadData();
    }
  };

  const handleUpdateStock = async (product: any) => {
    const qty = Number(stockDrafts[product.id] ?? product.stockQuantity ?? 0);
    if (isNaN(qty) || qty < 0) return;
    const res = await opsFetch('/api/cms/products', {
      method: 'PUT',
      body: JSON.stringify({ id: product.id, stockQuantity: qty, inStock: qty > 0 }),
    });
    if (res.ok) {
      showToast(`Stock updated for ${product.name}.`);
      await syncWithDatabase();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to update stock.');
    }
  };

  const handleToggleProductAvail = async (product: any) => {
    const nextInStock = !product.inStock;
    const res = await opsFetch('/api/cms/products', {
      method: 'PUT',
      body: JSON.stringify({ id: product.id, inStock: nextInStock, stockQuantity: nextInStock ? Math.max(1, Number(product.stockQuantity) || 10) : 0 }),
    });
    if (res.ok) {
      showToast(`${product.name} updated.`);
      await syncWithDatabase();
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await opsFetch('/api/cms/products', {
      method: 'POST',
      body: JSON.stringify({
        ...newProd,
        price: Number(newProd.price) || 0,
        mrp: Number(newProd.mrp) || Number(newProd.price) || 0,
        stockQuantity: Number(newProd.stockQuantity) || 10,
        weightKg: Number(newProd.weightKg) || 0.5,
        lengthCm: Number(newProd.lengthCm) || 20,
        widthCm: Number(newProd.widthCm) || 15,
        heightCm: Number(newProd.heightCm) || 10,
        specs: newProd.brand,
        description: newProd.name,
        image: BRAND_ASSETS.LOGO_ICON_URL,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok && d.success) {
      setShowAddProduct(false);
      setNewProd({
        name: '',
        brand: '',
        category: 'Accessories',
        price: '',
        mrp: '',
        stockQuantity: '10',
        weightKg: '0.5',
        lengthCm: '20',
        widthCm: '15',
        heightCm: '10',
      });
      showToast('Product added.');
      await syncWithDatabase();
    } else {
      showToast(d.error || 'Failed to add product.');
    }
  };

  const handleReturnAction = async (id: string, action: 'approve' | 'reject' | 'exchange') => {
    const res = await opsFetch('/api/ops/returns', {
      method: 'PATCH',
      body: JSON.stringify({ id, action }),
    });
    if (res.ok) {
      showToast(`Return ${action}d.`);
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Action failed.');
    }
  };

  const handleConfirmSettlement = async (settlementId: string) => {
    const res = await opsFetch('/api/ops/cod', {
      method: 'PATCH',
      body: JSON.stringify({ settlementId }),
    });
    if (res.ok) {
      showToast('Settlement confirmed.');
      loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Confirmation failed.');
    }
  };

  const handleReconcileSingleCollection = async (collectionId: string) => {
    const res = await opsFetch('/api/ops/cod', {
      method: 'PATCH',
      body: JSON.stringify({ collectionId }),
    });
    if (res.ok) {
      showToast('Collection settled.');
      loadData();
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expTitle.trim() || !expAmount) return;
    const res = await opsFetch('/api/ops/expenses', {
      method: 'POST',
      body: JSON.stringify({
        title: expTitle.trim(),
        category: expCategory,
        amount: Number(expAmount),
        paymentMode: expMode,
      }),
    });
    if (res.ok) {
      setExpTitle('');
      setExpAmount('');
      showToast('Expense recorded.');
      loadData();
    }
  };

  const handleRiderApproval = async (riderId: string, approvalStatus: 'APPROVED' | 'REJECTED') => {
    const res = await opsFetch(`/api/admin/riders/${encodeURIComponent(riderId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ approvalStatus }),
    });
    if (res.ok) {
      showToast(`Rider ${approvalStatus.toLowerCase()}.`);
      loadData();
    }
  };

  const handleLeaveAction = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    const res = await opsFetch('/api/ops/leaves', {
      method: 'PATCH',
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      showToast(`Leave ${status.toLowerCase()}.`);
      loadData();
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      const res = await opsFetch('/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'mark_all_read', recipient: 'MANAGER' }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        setUnreadNotifCount(0);
        broadcastCmsUpdate('notifications');
      }
    } catch {}
  };

  const handleClearAllNotifications = async () => {
    try {
      const res = await opsFetch('/api/notifications', {
        method: 'PATCH',
        body: JSON.stringify({ action: 'clear_all', recipient: 'MANAGER' }),
      });
      if (res.ok) {
        setNotifications([]);
        setUnreadNotifCount(0);
        showToast('Notifications cleared.');
        broadcastCmsUpdate('notifications');
      }
    } catch {
      showToast('Failed to clear notifications.');
    }
  };

  const handleSaveBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blogForm.title.trim()) return;
    setBlogSaving(true);
    try {
      const method = editingBlogId ? 'PUT' : 'POST';
      const payload = editingBlogId ? { id: editingBlogId, ...blogForm } : blogForm;
      const res = await opsFetch('/api/cms/blogs', {
        method,
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.success) {
        showToast(editingBlogId ? 'Blog post updated.' : 'Blog post published.');
        setBlogFormOpen(false);
        setEditingBlogId(null);
        setBlogForm({
          title: '',
          category: 'Hardware Guide',
          excerpt: '',
          content: '',
          coverImage: 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000',
          author: actorName || 'Lapiez Team',
          readTime: '4 min read',
          tags: '',
          status: 'published',
        });
        loadData(true);
      } else {
        showToast(d.error || 'Failed to save blog.');
      }
    } finally {
      setBlogSaving(false);
    }
  };

  const handleDeleteBlog = async (id: string) => {
    if (!confirm('Delete this blog post permanently?')) return;
    const res = await opsFetch(`/api/cms/blogs?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Blog post deleted.');
      loadData(true);
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to delete blog.');
    }
  };

  const handleUpdateLeadStatus = async (id: string, status: 'NEW' | 'CONTACTED' | 'CLOSED') => {
    const res = await opsFetch('/api/leads', {
      method: 'PATCH',
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      showToast(`Lead marked as ${status}.`);
      setLeadsList((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Failed to update lead.');
    }
  };

  const metrics = overview?.metrics || {};
  const activity = Array.isArray(overview?.orderActivity) ? overview.orderActivity : [];
  const maxBar = Math.max(1, ...activity.map((a: any) => Number(a.count || 0)));
  const recentOrders = Array.isArray(overview?.recentOrders) ? overview.recentOrders : [];

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (orderFilter !== 'ALL' && o.orderStatus !== orderFilter) return false;
      if (orderSearch.trim()) {
        const q = orderSearch.toLowerCase();
        return (
          String(o.orderId || '').toLowerCase().includes(q) ||
          String(o.customerName || '').toLowerCase().includes(q) ||
          String(o.phone || '').includes(q)
        );
      }
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const selectedDelivery = useMemo(() => {
    return (
      deliveryAssignments.find((d) => d.orderId === selectedDeliveryOrderId) ||
      deliveryAssignments[0] ||
      null
    );
  }, [deliveryAssignments, selectedDeliveryOrderId]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-slate-500">
        Loading...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">Manager Panel</h1>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">ID or Phone</label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Manager ID, phone, or admin"
                required
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Password</label>
              <button
              type="button"
              onClick={() => setIsSoundAlertEnabled((v) => !v)}
              className={`p-2 rounded-full cursor-pointer ${
                isSoundAlertEnabled ? 'bg-emerald-50 text-emerald-700' : 'hover:bg-slate-100 text-slate-400'
              }`}
              title={isSoundAlertEnabled ? 'Alert Sound On' : 'Alert Sound Muted'}
            >
              {isSoundAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full h-10 px-3 pr-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:outline-none focus:border-[#2563EB]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {loginErr && <p className="text-rose-600 font-medium">{loginErr}</p>}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full h-10 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {loggingIn ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-100 flex justify-between text-xs text-slate-500">
            <Link href="/staff" className="hover:text-slate-900">Staff Panel</Link>
            <Link href="/rider" className="hover:text-slate-900">Rider App</Link>
            <Link href="/admin" className="text-[#2563EB] font-medium">Admin</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <Box className="w-4 h-4" />
            </div>
            <span className="font-bold text-base text-slate-900">Manager Panel</span>
          </div>

          <div className="flex items-center gap-2.5">
            {actorRole === 'ADMIN' && (
              <Link
                href="/admin"
                className="text-xs font-medium text-[#2563EB] hover:underline px-2 py-1"
              >
                Admin
              </Link>
            )}
            <button
              type="button"
              onClick={() => loadData()}
              className="p-2 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setIsSoundAlertEnabled((v) => !v)}
              className={`p-2 rounded-full cursor-pointer ${
                isSoundAlertEnabled ? 'bg-emerald-50 text-emerald-700' : 'hover:bg-slate-100 text-slate-400'
              }`}
              title={isSoundAlertEnabled ? 'Alert Sound On' : 'Alert Sound Muted'}
            >
              {isSoundAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifDropdownOpen((v) => !v)}
                className="relative p-2 rounded-full hover:bg-slate-100 text-slate-600 cursor-pointer"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 ? (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                  </span>
                ) : Number(metrics.pendingOrders || 0) > 0 ? (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB]" />
                ) : null}
              </button>

              {notifDropdownOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden z-50 text-xs">
                  <div className="bg-slate-50 px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      Notifications {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ''}
                    </span>
                    {notifications.length > 0 && (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={handleMarkAllNotificationsRead}
                          className="text-[11px] text-[#2563EB] font-medium hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                        <button
                          type="button"
                          onClick={handleClearAllNotifications}
                          className="text-[11px] text-rose-600 font-semibold hover:underline cursor-pointer"
                        >
                          Clear Notifications
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-slate-400">
                        <Bell className="w-5 h-5 mx-auto mb-1 opacity-50" />
                        <p className="font-medium text-slate-500">No active notifications</p>
                      </div>
                    ) : (
                      notifications.map((n: any) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifDropdownOpen(false);
                            opsFetch('/api/notifications', {
                              method: 'PATCH',
                              body: JSON.stringify({ id: n.id }),
                            }).catch(() => {});
                            setNotifications((prev) =>
                              prev.map((item) => (item.id === n.id ? { ...item, read: true } : item))
                            );
                            if (!n.read) setUnreadNotifCount((c) => Math.max(0, c - 1));

                            const linkLower = String(n.link || '').toLowerCase();
                            const titleLower = String(n.title || '').toLowerCase();
                            if (titleLower.includes('rider') || linkLower.includes('tab=riders')) setPage('riders');
                            else if (titleLower.includes('warranty') || linkLower.includes('tab=warranty')) setPage('warranty');
                            else if (
                              linkLower.includes('tab=support') ||
                              titleLower.includes('shop inquiry') ||
                              titleLower.includes('shop service') ||
                              titleLower.includes('bench service') ||
                              titleLower.includes('home service') ||
                              titleLower.includes('service payment') ||
                              titleLower.includes('engineer assigned')
                            ) {
                              setPage('support');
                            } else if (
                              titleLower.includes('lead') ||
                              titleLower.includes('inquiry') ||
                              titleLower.includes('support') ||
                              linkLower.includes('tab=leads')
                            ) {
                              setPage('leads');
                            } else {
                              setPage('orders');
                            }
                          }}
                          className={`w-full text-left px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer flex items-start gap-2.5 ${
                            !n.read ? 'bg-blue-50/40' : ''
                          }`}
                        >
                          <span
                            className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                              !n.read ? 'bg-[#2563EB]' : 'bg-slate-300'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-900 truncate">{n.title}</p>
                            <p className="text-slate-600 line-clamp-2 mt-0.5">{n.message}</p>
                            <span className="text-[10px] text-slate-400 mt-0.5 block">
                              {n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : ''}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPage('profile')}
              className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
              title={actorName}
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Sidebar (Desktop) */}
        <aside className="hidden lg:block w-52 shrink-0 bg-white border-r border-slate-200 min-h-[calc(100vh-3.5rem)] p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Mobile Drawer */}
        {mobileNavOpen && (
          <div className="lg:hidden fixed inset-x-0 top-14 z-40 bg-white border-b border-slate-200 p-3 grid grid-cols-2 gap-1.5 shadow-md">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPage(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                    active ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold' : 'text-slate-700 bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 max-w-5xl space-y-5">
          {/* 1. OVERVIEW */}
          {page === 'overview' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-slate-900">Overview</h1>
                <span className="text-xs font-medium text-slate-500">Today</span>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Today&apos;s orders</span>
                    <ShoppingBag className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">{metrics.todayOrders ?? 0}</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Pending orders</span>
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">{metrics.pendingOrders ?? 0}</div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Active deliveries</span>
                    <Truck className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    {String(metrics.activeDeliveries ?? 0).padStart(2, '0')}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Today&apos;s sales</span>
                    <Wallet className="w-3.5 h-3.5 text-slate-400" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900">
                    ₹{Number(metrics.todaySales || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {/* Order Activity Chart */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Order Activity</h2>
                <div className="relative h-44 flex items-end justify-between gap-2 pt-4 border-b border-dashed border-slate-200">
                  {activity.map((bar: any, idx: number) => {
                    const heightPct = Math.max(10, Math.round((Number(bar.count || 0) / maxBar) * 100));
                    return (
                      <div key={idx} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                        <div
                          title={`${bar.label}: ${bar.count} orders`}
                          style={{ height: `${heightPct}%` }}
                          className="w-full max-w-[26px] rounded-t-lg bg-[#2563EB] transition-all"
                        />
                        <span className="text-[10px] text-slate-400 hidden sm:block">{bar.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Orders */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Recent Orders</h2>
                {recentOrders.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4">No orders yet</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {recentOrders.slice(0, 5).map((ord: any) => (
                      <div key={ord.id} className="py-2.5 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">#{ord.orderId}</span>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold text-slate-900">
                            ₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                              ord.orderStatus === 'Delivered'
                                ? 'bg-emerald-50 text-emerald-700'
                                : ord.orderStatus === 'Packed' || ord.orderStatus === 'Ready for Pickup'
                                ? 'bg-slate-100 text-slate-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {ord.orderStatus}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Staff & Riders */}
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Staff &amp; Riders</h2>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-slate-500 block">Staff on duty</span>
                    <strong className="text-lg font-bold text-slate-900 mt-0.5 block">
                      {String(metrics.staffOnDuty ?? 0).padStart(2, '0')}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Riders available</span>
                    <strong className="text-lg font-bold text-slate-900 mt-0.5 block">
                      {String(metrics.ridersAvailable ?? 0).padStart(2, '0')}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. ORDERS */}
          {page === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-slate-900">Orders</h1>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
              type="button"
              onClick={() => setIsSoundAlertEnabled((v) => !v)}
              className={`p-2 rounded-full cursor-pointer ${
                isSoundAlertEnabled ? 'bg-emerald-50 text-emerald-700' : 'hover:bg-slate-100 text-slate-400'
              }`}
              title={isSoundAlertEnabled ? 'Alert Sound On' : 'Alert Sound Muted'}
            >
              {isSoundAlertEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order..."
                      className="h-9 pl-8 pr-3 rounded-xl bg-white border border-slate-200 text-xs"
                    />
                  </div>
                  <select
                    value={orderFilter}
                    onChange={(e) => setOrderFilter(e.target.value)}
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium"
                  >
                    <option value="ALL">All</option>
                    <option value="Pending">Pending</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="Assigned to Staff">Assigned to Staff</option>
                    <option value="Packing">Packing</option>
                    <option value="Packed">Packed</option>
                    <option value="Ready">Ready</option>
                    <option value="Ready for Pickup">Ready for Pickup</option>
                    <option value="Shipped">Dispatched</option>
                    <option value="Out For Delivery">Out For Delivery</option>
                    <option value="Delivered">Delivered</option>
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                {filteredOrders.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-400">
                    No matching orders found
                  </div>
                ) : (
                  filteredOrders.slice(0, 100).map((ord) => {
                    const isPickupOrder =
                      (ord.paymentMethod || '').toLowerCase().includes('pickup') ||
                      (ord.paymentMethod || '').toLowerCase().includes('counter');
                    const isPendingPay =
                      ord.paymentStatus === 'Verification Pending' ||
                      ord.paymentStatus === 'Pending Payment' ||
                      ord.paymentStatus === 'Pending';
                    const isOrderApproved =
                      ord.paymentStatus === 'Paid' ||
                      ord.orderStatus === 'Delivered' ||
                      ord.orderStatus === 'Shipped' ||
                      ord.orderStatus === 'Out For Delivery';
                    const cleanPhone = String(ord.phone || '').replace(/\D/g, '').slice(-10);

                    return (
                      <div key={ord.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 text-xs shadow-2xs">
                        {/* Order Header Row */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-sm text-[#1A56DB]">#{ord.orderId}</span>
                            <span className="text-[11px] text-slate-400">
                              {ord.createdAt ? new Date(ord.createdAt).toLocaleString('en-IN') : ord.date}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                                ord.orderStatus === 'Delivered'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : ord.orderStatus === 'Cancelled'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-blue-50 text-[#1A56DB] border border-blue-200'
                              }`}
                            >
                              {ord.orderStatus}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] ${
                                ord.paymentStatus === 'Paid'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : ord.paymentStatus === 'Rejected'
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {ord.paymentStatus || 'Pending Payment'}
                            </span>
                            {isPickupOrder && (
                              <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 font-bold text-[11px] inline-flex items-center gap-1">
                                <Store className="w-3 h-3" />
                                <span>Store Pickup</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <strong className="text-base font-extrabold text-slate-900 block">
                                ₹{Number(ord.totalAmount || 0).toLocaleString('en-IN')}
                              </strong>
                              {Number(ord.deliveryFee || 0) > 0 && (
                                <span className="text-[11px] font-semibold text-[#1A56DB] block">
                                  Incl. ₹{Number(ord.deliveryFee).toLocaleString('en-IN')} Delivery
                                </span>
                              )}
                            </div>
                            {cleanPhone && (
                              <>
                                <a
                                  href={`tel:${cleanPhone}`}
                                  className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold inline-flex items-center gap-1"
                                  title="Call Customer"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  <span>Call</span>
                                </a>
                                <a
                                  href={`https://wa.me/91${cleanPhone}?text=${encodeURIComponent(
                                    `Hello ${ord.customerName}, update on your Lapiez order #${ord.orderId} (${ord.orderStatus}).`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="h-8 px-2.5 rounded-lg bg-[#25D366] hover:bg-[#1EBE5B] text-white font-bold inline-flex items-center gap-1"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>WhatsApp</span>
                                </a>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Middle 3-Column Layout (Matching Admin Orders) */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                          {/* 1. Customer & Assignment Info */}
                          <div className="lg:col-span-4 bg-slate-50 border border-slate-200/80 rounded-xl p-3 space-y-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                              Customer &amp; Delivery
                            </span>
                            <div className="font-bold text-sm text-slate-900">{ord.customerName}</div>
                            <div className="text-slate-700 flex items-center gap-1.5">
                              <Phone className="w-3.5 h-3.5 text-[#1A56DB]" />
                              <span className="font-mono">{ord.phone}</span>
                            </div>
                            <div className="text-slate-700 flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>{ord.address}</span>
                            </div>
                            <div className="pt-1 text-[11px] text-slate-600">
                              Payment Mode: <strong>{ord.paymentMethod}</strong>
                            </div>
                            {ord.utrNumber && (
                              <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 mt-1">
                                <div>
                                  <span className="text-[10px] text-blue-700 font-bold block">UTR Reference</span>
                                  <span className="font-mono font-extrabold text-blue-950">{ord.utrNumber}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(ord.utrNumber).then(() => showToast('UTR copied!'));
                                  }}
                                  className="p-1.5 rounded bg-white border border-blue-200 text-[#1A56DB] hover:bg-blue-100 cursor-pointer"
                                  title="Copy UTR"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                            {(ord.assignedStaffName || ord.rider?.name) && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {ord.assignedStaffName && (
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold text-[11px]">
                                    Staff: {ord.assignedStaffName}
                                  </span>
                                )}
                                {ord.rider?.name && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                                    Rider: {ord.rider.name}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* 2. Ordered Hardware + Serial Assignment */}
                          <div className="lg:col-span-4 space-y-1.5">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                              Ordered Items ({Array.isArray(ord.items) ? ord.items.length : 0})
                            </span>
                            {(Array.isArray(ord.items) ? ord.items : []).map((item: any, idx: number) => (
                              <div key={idx} className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-2.5 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                                    <p className="text-[11px] text-slate-500">
                                      Qty: {item.quantity || 1} × ₹{Number(item.price || 0).toLocaleString('en-IN')}
                                    </p>
                                  </div>
                                  <strong className="text-slate-900 shrink-0">
                                    ₹{(Number(item.price || 0) * Number(item.quantity || 1)).toLocaleString('en-IN')}
                                  </strong>
                                </div>
                                <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 text-[10.5px]">
                                  {item.serialNumber ? (
                                    <span className="inline-flex items-center gap-1 font-mono font-bold text-[#1A56DB] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded truncate max-w-[180px]">
                                      <Tag className="w-3 h-3 shrink-0" />
                                      <span className="truncate">S/N: {item.serialNumber}</span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">No S/N assigned</span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleEditOrderSerialNumber(ord, idx)}
                                    className="font-bold text-[#1A56DB] hover:underline cursor-pointer shrink-0"
                                  >
                                    {item.serialNumber ? 'Edit S/N' : '+ Assign S/N'}
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* 3. Full Admin Controls Panel */}
                          <div className="lg:col-span-4 bg-blue-50/40 border border-blue-200/80 rounded-xl p-3 space-y-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#1A56DB] block">
                              Order &amp; Payment Controls
                            </span>

                            {isPendingPay && (
                              <button
                                type="button"
                                onClick={() => handlePaymentStatusUpdate(ord.orderId, 'Paid')}
                                className="w-full h-8.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve Payment (Paid)</span>
                              </button>
                            )}

                            {!isPickupOrder && !['Shipped', 'Out For Delivery', 'Out for Delivery', 'Rider Assigned', 'Picked Up', 'Delivered', 'Cancelled'].includes(ord.orderStatus) && (
                              <button
                                type="button"
                                onClick={() => handleOrderStatus(ord.orderId, 'Shipped')}
                                className="w-full h-8.5 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Truck className="w-3.5 h-3.5" />
                                <span>Dispatch Order</span>
                              </button>
                            )}

                            {!isPickupOrder && ['Shipped', 'Out For Delivery', 'Out for Delivery', 'Rider Assigned', 'Picked Up'].includes(ord.orderStatus) && (
                              <button
                                type="button"
                                onClick={() => handleOrderStatus(ord.orderId, 'Delivered')}
                                className="w-full h-8.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Mark Delivered</span>
                              </button>
                            )}

                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={ord.orderStatus}
                                onChange={(e) => handleOrderStatus(ord.orderId, e.target.value)}
                                className="h-8 px-2 rounded-lg bg-white border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                                title="Change Order Status"
                              >
                                {[
                                  'Pending',
                                  'Confirmed',
                                  'Assigned to Staff',
                                  'Packing',
                                  'Packed',
                                  'Ready',
                                  'Ready for Pickup',
                                  'Rider Assigned',
                                  'Shipped',
                                  'Out For Delivery',
                                  'Delivered',
                                  'Cancelled',
                                ].map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>

                              <select
                                value={ord.paymentStatus || 'Pending Payment'}
                                onChange={(e) => handlePaymentStatusUpdate(ord.orderId, e.target.value)}
                                className="h-8 px-2 rounded-lg bg-white border border-slate-200 font-semibold text-slate-800 cursor-pointer"
                                title="Change Payment Status"
                              >
                                {['Pending Payment', 'Verification Pending', 'Paid', 'Rejected'].map((ps) => (
                                  <option key={ps} value={ps}>
                                    {ps}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {['Pending', 'Confirmed'].includes(ord.orderStatus) && (
                              <select
                                defaultValue=""
                                onChange={(e) => {
                                  if (e.target.value) handleAssignStaff(ord.orderId, e.target.value);
                                }}
                                className="w-full h-8 px-2.5 rounded-lg bg-white border border-slate-200 font-medium cursor-pointer"
                              >
                                <option value="">Assign Store Staff...</option>
                                {staffList
                                  .filter((s) => s.role !== 'MANAGER')
                                  .map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name} ({s.staffCode})
                                    </option>
                                  ))}
                              </select>
                            )}

                            {!isPickupOrder && (
                              <button
                                type="button"
                                onClick={() => setAssigningOrder(ord)}
                                className="w-full h-8.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <Bike className="w-3.5 h-3.5" />
                                <span>{ord.riderId ? 'Change / Re-assign Rider' : 'Send to Delivery Rider'}</span>
                              </button>
                            )}

                            <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-blue-200/60">
                              <Link
                                href={`/invoice/${encodeURIComponent(ord.orderId)}`}
                                target="_blank"
                                className={`h-8 rounded-lg font-bold flex items-center justify-center gap-1 ${
                                  isOrderApproved
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                    : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                }`}
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>Bill A4</span>
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleShareOrderBill(ord)}
                                className="h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[#1A56DB] font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                <span>Share</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setChatOrder(ord)}
                                className="h-8 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 font-bold flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Chat</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {assigningOrder && (
                <OrderRiderAssignModal
                  orderId={assigningOrder.orderId}
                  customerName={assigningOrder.customerName}
                  customerPhone={assigningOrder.phone}
                  address={assigningOrder.address}
                  totalAmount={assigningOrder.totalAmount}
                  currentRiderId={assigningOrder.riderId}
                  onClose={() => setAssigningOrder(null)}
                  onSuccess={() => {
                    setAssigningOrder(null);
                    broadcastCmsUpdate('orders');
                    loadData(true);
                  }}
                />
              )}

              {chatOrder && (
                <OrderChatModal
                  orderId={chatOrder.orderId}
                  isOpen={Boolean(chatOrder)}
                  onClose={() => setChatOrder(null)}
                  currentUserType="ADMIN"
                />
              )}
            </div>
          )}

          {/* 3. PRODUCTS */}
          {page === 'products' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h1 className="text-xl font-bold text-slate-900">Products</h1>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Search products..."
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                  />
                  {permissions.add_products !== false && (
                    <button
                      type="button"
                      onClick={() => setShowAddProduct((v) => !v)}
                      className="h-9 px-3.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Product</span>
                    </button>
                  )}
                </div>
              </div>

              {showAddProduct && (
                <form
                  onSubmit={handleCreateProduct}
                  className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
                >
                  <input
                    type="text"
                    required
                    placeholder="Product Name"
                    value={newProd.name}
                    onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Brand"
                    value={newProd.brand}
                    onChange={(e) => setNewProd({ ...newProd, brand: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Category"
                    value={newProd.category}
                    onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="number"
                    required
                    placeholder="Price (₹)"
                    value={newProd.price}
                    onChange={(e) => setNewProd({ ...newProd, price: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="number"
                    placeholder="Stock Qty"
                    value={newProd.stockQuantity}
                    onChange={(e) => setNewProd({ ...newProd, stockQuantity: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Weight (kg)"
                    value={newProd.weightKg}
                    onChange={(e) => setNewProd({ ...newProd, weightKg: e.target.value })}
                    className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddProduct(false)}
                      className="h-9 px-4 rounded-lg bg-slate-100 text-slate-700 font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                    >
                      Save Product
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {products
                  .filter((p) =>
                    !productSearch.trim() ||
                    p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
                    p.brand.toLowerCase().includes(productSearch.toLowerCase()) ||
                    String(p.sku || '').toLowerCase().includes(productSearch.toLowerCase())
                  )
                  .map((p) => (
                    <div key={p.id} className="p-3.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={p.image || BRAND_ASSETS.LOGO_ICON_URL}
                          alt={p.name}
                          className="w-11 h-11 rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0"
                        />
                        <div className="min-w-0">
                          <strong className="text-slate-900 block truncate">{p.name}</strong>
                          <span className="text-slate-500">
                            {p.brand} • {p.category} • SKU: {p.sku} • ₹{Number(p.price).toLocaleString('en-IN')} • Stock: {p.stockQuantity ?? 0}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleProductAvail(p)}
                        className={`h-8 px-3 rounded-lg font-medium cursor-pointer shrink-0 ${
                          p.inStock ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.inStock ? 'In Stock' : 'Out of Stock'}
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* 4. INVENTORY */}
          {page === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Inventory ({products.length})</h1>
                  <p className="text-xs text-slate-500">Search, filter by category/status, and edit live stock across all products.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    placeholder="Search name, brand or SKU..."
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200 min-w-[200px]"
                  />
                  <select
                    value={inventoryCategoryFilter}
                    onChange={(e) => setInventoryCategoryFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-xl bg-white border border-slate-200 font-medium"
                  >
                    <option value="ALL">All Categories</option>
                    {Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort().map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <select
                    value={inventoryStatusFilter}
                    onChange={(e) => setInventoryStatusFilter(e.target.value as any)}
                    className="h-9 px-2.5 rounded-xl bg-white border border-slate-200 font-medium"
                  >
                    <option value="ALL">All Status</option>
                    <option value="IN_STOCK">In Stock</option>
                    <option value="LOW_STOCK">Low Stock (&le;3)</option>
                    <option value="OUT_OF_STOCK">Out of Stock</option>
                  </select>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {(() => {
                  const invItems = products.filter((p) => {
                    const qty = Number(p.stockQuantity ?? 0);
                    if (inventoryCategoryFilter !== 'ALL' && p.category !== inventoryCategoryFilter) return false;
                    if (inventoryStatusFilter === 'IN_STOCK' && (!p.inStock || qty <= 0)) return false;
                    if (inventoryStatusFilter === 'LOW_STOCK' && !(qty > 0 && qty <= 3)) return false;
                    if (inventoryStatusFilter === 'OUT_OF_STOCK' && p.inStock && qty > 0) return false;
                    if (inventorySearch.trim()) {
                      const q = inventorySearch.toLowerCase();
                      return (
                        p.name.toLowerCase().includes(q) ||
                        String(p.sku || '').toLowerCase().includes(q) ||
                        String(p.brand || '').toLowerCase().includes(q)
                      );
                    }
                    return true;
                  });
                  if (invItems.length === 0) {
                    return <div className="p-8 text-center text-xs text-slate-400">No matching products found.</div>;
                  }
                  return invItems.map((p) => {
                    const qty = Number(p.stockQuantity ?? 0);
                    const statusBadge =
                      !p.inStock || qty <= 0
                        ? { label: 'Out of Stock', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
                        : qty <= 3
                        ? { label: 'Low Stock', cls: 'bg-amber-50 text-amber-700 border-amber-200' }
                        : { label: 'In Stock', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
                    return (
                      <div key={p.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={p.image || BRAND_ASSETS.LOGO_ICON_URL}
                            alt={p.name}
                            className="w-12 h-12 rounded-xl object-cover border border-slate-200 bg-slate-50 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-slate-900 truncate max-w-md">{p.name}</strong>
                              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${statusBadge.cls}`}>
                                {statusBadge.label}
                              </span>
                            </div>
                            <span className="text-slate-500 block mt-0.5">
                              SKU: {p.sku} • {p.category} • <strong className="text-slate-800">₹{Number(p.price).toLocaleString('en-IN')}</strong>
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <label className="text-[11px] text-slate-500 font-medium">Stock:</label>
                          <input
                            type="number"
                            min="0"
                            value={stockDrafts[p.id] ?? String(qty)}
                            onChange={(e) => setStockDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                            className="w-20 h-8 px-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-center"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateStock(p)}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* 5. STAFF & TASKS */}
          {page === 'staff' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Staff</h1>

              <form
                onSubmit={handleCreateTask}
                className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Task title (e.g. Pack order #1048)"
                  className="sm:col-span-2 h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <select
                  value={taskStaffId}
                  onChange={(e) => setTaskStaffId(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <option value="">Any Staff</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.staffCode})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={taskOrderId}
                  onChange={(e) => setTaskOrderId(e.target.value)}
                  placeholder="Order # (optional)"
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  Assign Task
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">Team</h2>
                  <div className="divide-y divide-slate-100 text-xs">
                    {staffList.map((s) => (
                      <div key={s.id} className="py-2.5 flex items-center justify-between">
                        <div>
                          <strong className="text-slate-900 block">{s.name}</strong>
                          <span className="text-slate-500">
                            {s.staffCode} • {s.role} • {s.phone}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${
                            s.isBlocked ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {s.isBlocked ? 'Inactive' : 'Active'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">Tasks</h2>
                  <div className="divide-y divide-slate-100 text-xs">
                    {tasks.length === 0 ? (
                      <p className="text-slate-400 py-4">No tasks assigned</p>
                    ) : (
                      tasks.slice(0, 20).map((t) => (
                        <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <strong className="text-slate-900 block">{t.title}</strong>
                            <span className="text-slate-500">
                              {t.assignedToName || 'All Staff'}
                              {t.orderId ? ` • #${t.orderId}` : ''}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full font-medium ${
                              t.status === 'COMPLETED'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6. RIDERS */}
          {page === 'riders' && (
            <div className="space-y-4">
              <RidersManager />
            </div>
          )}

          {/* 6B. WARRANTY CLAIMS */}
          {page === 'warranty' && (
            <div className="space-y-4">
              <WarrantyManager staffName={actorName} />
            </div>
          )}

          {/* 6B-2. SHOP SUPPORT & SERVICE WORKFLOW */}
          {page === 'support' && (
            <div className="space-y-4">
              <ShopSupportOpsPanel forcedDefaultTab="tickets" />
            </div>
          )}

          {/* 6C. BLOGS */}
          {page === 'blogs' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Blog Posts</h1>
                  <p className="text-xs text-slate-500">Create, edit, publish, and remove articles on the storefront.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBlogId(null);
                    setBlogForm({
                      title: '',
                      category: 'Hardware Guide',
                      excerpt: '',
                      content: '',
                      coverImage: 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000',
                      author: actorName || 'Lapiez Team',
                      readTime: '4 min read',
                      tags: '',
                      status: 'published',
                    });
                    setBlogFormOpen((v) => !v);
                  }}
                  className="h-9 px-3.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{blogFormOpen ? 'Close Form' : 'New Post'}</span>
                </button>
              </div>

              {blogFormOpen && (
                <form onSubmit={handleSaveBlog} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Blog Title *"
                      value={blogForm.title}
                      onChange={(e) => setBlogForm({ ...blogForm, title: e.target.value })}
                      className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                    />
                    <input
                      type="text"
                      placeholder="Category (e.g. Hardware Guide)"
                      value={blogForm.category}
                      onChange={(e) => setBlogForm({ ...blogForm, category: e.target.value })}
                      className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                    />
                    <input
                      type="text"
                      placeholder="Cover Image URL"
                      value={blogForm.coverImage}
                      onChange={(e) => setBlogForm({ ...blogForm, coverImage: e.target.value })}
                      className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                    />
                    <select
                      value={blogForm.status}
                      onChange={(e) => setBlogForm({ ...blogForm, status: e.target.value })}
                      className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    placeholder="Short Summary / Excerpt"
                    value={blogForm.excerpt}
                    onChange={(e) => setBlogForm({ ...blogForm, excerpt: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <textarea
                    rows={5}
                    placeholder="Full article content..."
                    value={blogForm.content}
                    onChange={(e) => setBlogForm({ ...blogForm, content: e.target.value })}
                    className="w-full p-3 rounded-lg bg-slate-50 border border-slate-200"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBlogFormOpen(false);
                        setEditingBlogId(null);
                      }}
                      className="h-9 px-3.5 rounded-lg border border-slate-200 text-slate-700 font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={blogSaving}
                      className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {blogSaving ? 'Saving...' : editingBlogId ? 'Update Post' : 'Publish Post'}
                    </button>
                  </div>
                </form>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {blogsList.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">No blog posts yet.</div>
                ) : (
                  blogsList.map((b: any) => (
                    <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={b.coverImage || BRAND_ASSETS.LOGO_ICON_URL}
                          alt={b.title}
                          className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <strong className="text-slate-900 truncate">{b.title}</strong>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                b.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {b.status}
                            </span>
                          </div>
                          <span className="text-slate-500 block mt-0.5 truncate">
                            {b.category} • {b.author || 'Lapiez Team'} • /{b.slug}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBlogId(b.id);
                            setBlogForm({
                              title: b.title || '',
                              category: b.category || 'Hardware Guide',
                              excerpt: b.excerpt || '',
                              content: b.content || '',
                              coverImage: b.coverImage || '',
                              author: b.author || 'Lapiez Team',
                              readTime: b.readTime || '4 min read',
                              tags: b.tags || '',
                              status: b.status || 'published',
                            });
                            setBlogFormOpen(true);
                          }}
                          className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlog(b.id)}
                          className="h-8 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 6D. LEADS */}
          {page === 'leads' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Generated Leads ({leadsList.length})</h1>
                  <p className="text-xs text-slate-500">Customer inquiries submitted from storefront forms.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Search name, phone, interest..."
                    className="h-9 px-3 rounded-xl bg-white border border-slate-200"
                  />
                  <select
                    value={leadFilter}
                    onChange={(e) => setLeadFilter(e.target.value as any)}
                    className="h-9 px-2.5 rounded-xl bg-white border border-slate-200 font-medium"
                  >
                    <option value="ALL">All Status</option>
                    <option value="NEW">New</option>
                    <option value="CONTACTED">Contacted</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {(() => {
                  const filteredLeads = leadsList.filter((l: any) => {
                    if (leadFilter !== 'ALL' && l.status !== leadFilter) return false;
                    if (leadSearch.trim()) {
                      const q = leadSearch.toLowerCase();
                      return (
                        String(l.name || '').toLowerCase().includes(q) ||
                        String(l.phone || '').includes(q) ||
                        String(l.interest || '').toLowerCase().includes(q) ||
                        String(l.notes || '').toLowerCase().includes(q)
                      );
                    }
                    return true;
                  });
                  if (filteredLeads.length === 0) {
                    return <div className="p-8 text-center text-xs text-slate-400">No leads match this filter.</div>;
                  }
                  return filteredLeads.map((l: any) => (
                    <div key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-slate-900">{l.name}</strong>
                          <span className="font-mono text-slate-600">{l.phone}</span>
                          {l.email && <span className="text-slate-500">• {l.email}</span>}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              l.status === 'NEW'
                                ? 'bg-blue-50 text-blue-700'
                                : l.status === 'CONTACTED'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {l.status}
                          </span>
                        </div>
                        <p className="text-slate-700 font-medium">
                          {l.interest || 'General Inquiry'} {l.source ? `(${l.source})` : ''}
                        </p>
                        {l.notes && <p className="text-slate-500">{l.notes}</p>}
                        <span className="text-[10px] text-slate-400 block">
                          {l.createdAt ? new Date(l.createdAt).toLocaleString('en-IN') : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={l.status}
                          onChange={(e) => handleUpdateLeadStatus(l.id, e.target.value as any)}
                          className="h-8 px-2.5 rounded-lg bg-slate-50 border border-slate-200 font-semibold"
                        >
                          <option value="NEW">New</option>
                          <option value="CONTACTED">Contacted</option>
                          <option value="CLOSED">Closed</option>
                        </select>
                      </div>
                    </div>
                  ));
                })()}
              </div>
            </div>
          )}

          {/* 6E. LIVE VISITORS */}
          {page === 'visitors' && (
            <div className="space-y-4">
              <VisitorInsightsPanel />
            </div>
          )}

          {/* 7. DELIVERIES (SMART VEHICLE ELIGIBILITY) */}
          {page === 'deliveries' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Assign Delivery</h1>
              {deliveryAssignments.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-400">
                  No orders ready for delivery
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                    {deliveryAssignments.map((d) => (
                      <button
                        key={d.orderId}
                        type="button"
                        onClick={() => setSelectedDeliveryOrderId(d.orderId)}
                        className={`w-full text-left p-3.5 text-xs flex items-center justify-between cursor-pointer ${
                          selectedDelivery?.orderId === d.orderId ? 'bg-[#EFF6FF]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <strong className="text-slate-900 block">#{d.orderId}</strong>
                          <span className="text-slate-500">
                            {d.cargo.totalActualWeightKg} kg • {d.requiredVehicle}
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {d.orderStatus}
                        </span>
                      </button>
                    ))}
                  </div>

                  {selectedDelivery && (
                    <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                        <h2 className="text-base font-bold text-slate-900">#{selectedDelivery.orderId}</h2>
                        <span className="text-xs font-medium text-slate-500">
                          {selectedDelivery.customerName}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-slate-50">
                          <span className="text-slate-500 block">Distance</span>
                          <strong className="text-sm font-bold text-slate-900">
                            {selectedDelivery.cargo.roadDistanceKm || 0} km
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50">
                          <span className="text-slate-500 block">Actual weight</span>
                          <strong className="text-sm font-bold text-slate-900">
                            {selectedDelivery.cargo.totalActualWeightKg} kg
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50">
                          <span className="text-slate-500 block">Delivery charge</span>
                          <strong className="text-sm font-bold text-slate-900">
                            ₹{Number(selectedDelivery.deliveryFee || 0).toLocaleString('en-IN')}
                          </strong>
                        </div>
                        <div className="p-3 rounded-xl bg-blue-50">
                          <span className="text-[#2563EB] block">Required vehicle</span>
                          <strong className="text-sm font-bold text-slate-900">
                            {selectedDelivery.requiredVehicle}
                          </strong>
                        </div>
                      </div>

                      {selectedDelivery.dimensionMismatchFlagged && (
                        <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-medium">
                          Packed dimensions flagged by staff. Customer charge remains unchanged.
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold text-slate-900">Available Riders</h3>
                          <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={allowSpecialVehicle}
                              onChange={(e) => setAllowSpecialVehicle(e.target.checked)}
                              className="accent-[#2563EB]"
                            />
                            <span>Allow special vehicle override</span>
                          </label>
                        </div>

                        <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                          {selectedDelivery.riders.map((r: any) => {
                            const disabled = !r.eligible && !allowSpecialVehicle;
                            return (
                              <div key={r.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                                <div>
                                  <strong className="text-slate-900 block">{r.name}</strong>
                                  <span className="text-slate-500">
                                    {r.vehicleName} · {r.activeOrders} active orders
                                  </span>
                                  {!r.eligible && (
                                    <span className="block text-rose-600 font-medium mt-0.5">
                                      {r.reason || 'Insufficient capacity'}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => handleAssignRider(selectedDelivery.orderId, r.id)}
                                  className="h-8 px-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  Assign Delivery
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 8. RETURNS */}
          {page === 'returns' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Returns</h1>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {returnsList.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No returns yet</p>
                ) : (
                  returnsList.map((ret) => (
                    <div key={ret.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="flex items-center gap-2">
                          <strong className="text-slate-900">{ret.returnNumber}</strong>
                          <span className="text-slate-500">Order #{ret.orderId}</span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                            {ret.status}
                          </span>
                        </div>
                        <p className="text-slate-700 mt-1">
                          {ret.customerName} ({ret.customerPhone}) • {ret.reason}
                        </p>
                        <p className="text-slate-500">Refund: ₹{Number(ret.refundAmount || 0).toLocaleString('en-IN')}</p>
                      </div>

                      {['REQUESTED', 'RECEIVED_BY_STAFF'].includes(ret.status) && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleReturnAction(ret.id, 'approve')}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                          >
                            Approve Return
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReturnAction(ret.id, 'exchange')}
                            className="h-8 px-3 rounded-lg bg-emerald-50 text-emerald-700 font-medium cursor-pointer"
                          >
                            Exchange
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReturnAction(ret.id, 'reject')}
                            className="h-8 px-3 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 9. COLLECTIONS (COD RECONCILIATION) */}
          {page === 'collections' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Cash Collections</h1>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 block">Total collected</span>
                  <strong className="text-xl font-bold text-slate-900 mt-1 block">
                    ₹{Number(codData.summary?.totalCollected || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 block">Submitted</span>
                  <strong className="text-xl font-bold text-emerald-700 mt-1 block">
                    ₹{Number(codData.summary?.reconciledTotal || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-xs text-slate-500 block">Pending</span>
                  <strong className="text-xl font-bold text-amber-700 mt-1 block">
                    ₹
                    {Number(
                      (codData.summary?.pendingSubmission || 0) +
                        (codData.summary?.submittedAwaitingConfirm || 0)
                    ).toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>

              {(codData.settlements || []).filter((s: any) => s.status === 'SUBMITTED').length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h2 className="text-sm font-bold text-slate-900">Settlement Requests</h2>
                  {codData.settlements
                    .filter((s: any) => s.status === 'SUBMITTED')
                    .map((s: any) => (
                      <div key={s.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                        <div>
                          <strong className="text-slate-900 block">
                            {s.settlementNumber} • {s.riderName}
                          </strong>
                          <span className="text-slate-500">
                            Submitted ₹{Number(s.amountSubmitted || 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleConfirmSettlement(s.id)}
                          className="h-8 px-3.5 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                        >
                          Confirm Cash Received
                        </button>
                      </div>
                    ))}
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {(codData.collections || []).length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No COD collections yet</p>
                ) : (
                  codData.collections.map((c: any) => (
                    <div key={c.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-slate-900 block">#{c.orderId}</strong>
                        <span className="text-slate-500">
                          {c.riderName} • {c.collectionMethod}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <strong className="text-slate-900">
                          ₹{Number(c.collectedAmount || 0).toLocaleString('en-IN')}
                        </strong>
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${
                            c.status === 'RECONCILED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {c.status === 'RECONCILED' ? 'Submitted' : 'Pending'}
                        </span>
                        {c.status !== 'RECONCILED' && (
                          <button
                            type="button"
                            onClick={() => handleReconcileSingleCollection(c.id)}
                            className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium cursor-pointer"
                          >
                            Settle
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 10. EXPENSES */}
          {page === 'expenses' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Expenses</h1>
              <form
                onSubmit={handleAddExpense}
                className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs"
              >
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="Expense title"
                  className="sm:col-span-2 h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="h-9 px-2.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <option value="Fuel">Fuel</option>
                  <option value="Packaging">Packaging</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Utilities">Utilities</option>
                  <option value="Operations">Operations</option>
                </select>
                <input
                  type="number"
                  required
                  min="1"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Amount (₹)"
                  className="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200"
                />
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                >
                  Add Expense
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {expenses.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-400">No expenses recorded</p>
                ) : (
                  expenses.map((ex) => (
                    <div key={ex.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-slate-900 block">{ex.title}</strong>
                        <span className="text-slate-500">
                          {ex.category} • {ex.expenseDate} • {ex.paymentMode}
                        </span>
                      </div>
                      <strong className="text-slate-900">₹{Number(ex.amount || 0).toLocaleString('en-IN')}</strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 11. ATTENDANCE */}
          {page === 'attendance' && (
            <div className="space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Attendance</h1>
              {leaves.filter((l) => l.status === 'PENDING').length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h2 className="text-sm font-bold text-slate-900">Leave Requests</h2>
                  {leaves
                    .filter((l) => l.status === 'PENDING')
                    .map((l) => (
                      <div key={l.id} className="p-3 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                        <div>
                          <strong className="text-slate-900 block">{l.employeeName}</strong>
                          <span className="text-slate-500">
                            {l.fromDate} to {l.toDate} • {l.reason}
                          </span>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleLeaveAction(l.id, 'APPROVED')}
                            className="h-8 px-3 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLeaveAction(l.id, 'REJECTED')}
                            className="h-8 px-3 rounded-lg bg-rose-50 text-rose-700 font-medium cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
              <StaffAttendanceRegister />
            </div>
          )}

          {/* 12. REPORTS */}
          {page === 'reports' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-bold text-slate-900">Reports</h1>
                <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 gap-1 text-xs font-medium">
                  {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setReportPeriod(p)}
                      className={`px-3 py-1 rounded-lg capitalize cursor-pointer ${
                        reportPeriod === p ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-xs">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Orders</span>
                  <strong className="text-xl font-bold text-slate-900 mt-1 block">
                    {reportData?.summary?.totalOrders ?? 0}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Delivered</span>
                  <strong className="text-xl font-bold text-emerald-700 mt-1 block">
                    {reportData?.summary?.deliveredOrders ?? 0}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Gross Sales</span>
                  <strong className="text-xl font-bold text-slate-900 mt-1 block">
                    ₹{Number(reportData?.summary?.grossSales || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <span className="text-slate-500 block">Expenses</span>
                  <strong className="text-xl font-bold text-rose-700 mt-1 block">
                    ₹{Number(reportData?.summary?.totalExpenses || 0).toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* 13. PROFILE */}
          {page === 'profile' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 max-w-md space-y-4 text-xs">
              <h1 className="text-xl font-bold text-slate-900">Profile</h1>
              <div className="space-y-2">
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Name</span>
                  <strong className="text-slate-900">{actorName}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Role</span>
                  <strong className="text-slate-900">{actorRole}</strong>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-500">Code</span>
                  <strong className="text-slate-900">{actorCode}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="h-9 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
