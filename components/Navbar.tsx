'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search, ShoppingCart, Heart, User,
  Phone, Menu, X, ArrowRight, MapPin,
  ShieldCheck, MessageSquare, ChevronDown, ChevronUp, ChevronRight,
  ShoppingBag, ExternalLink, Laptop, Printer,
  HelpCircle, Layers, CheckCircle2, Award,
  Bell, Smartphone, Download, Package, Truck, Sparkles, CreditCard
} from 'lucide-react';
import { STORE_INFO, getCleanWhatsAppNumber } from '../data/storeData';
import { useStore, DEFAULT_CMS_CATEGORIES, CMSCategory } from '../context/StoreContext';
import { WhatsAppIcon } from './WhatsAppIcon';
import { GooglePlayIcon } from './GooglePlayIcon';
import { formatEnterpriseNotification } from '../lib/notificationService';

interface NavbarProps {
  onOpenAccount?: () => void;
  onOpenWishlist?: () => void;
}

// Fallback mega menu hierarchy
const FALLBACK_MEGA_MENU_COLUMNS = [
  {
    groups: [
      {
        title: 'Computer Peripherals',
        href: '/shop?cat=Computer%20Peripherals',
        items: [
          { label: 'Mouse & Keyboard', href: '/shop?cat=Computer%20Peripherals&sub=Mouse%20%26%20Keyboard' },
          { label: 'Monitors & Displays', href: '/shop?cat=Computer%20Peripherals&sub=Monitors%20%26%20Displays' },
          { label: 'Cable & Connector (HDMI/VGA)', href: '/shop?cat=Computer%20Peripherals&sub=Cable%20%26%20Connector%20(HDMI%2FVGA%2FPower)' },
        ],
      },
      {
        title: 'Printers & All-In-Ones',
        href: '/shop?cat=Printers',
        items: [
          { label: 'HP Laser & Smart Tank', href: '/shop?cat=Printers' },
          { label: 'Canon & Brother Printers', href: '/shop?cat=Printers' },
          { label: 'Multifunction Printers', href: '/shop?cat=Printers' },
        ],
      },
    ],
  },
  {
    groups: [
      {
        title: 'Toner & Inks',
        href: '/shop?cat=Toner%20%26%20ink',
        items: [
          { label: 'Toner Cartridges', href: '/shop?cat=Toner%20%26%20ink' },
          { label: 'Ink Bottles & Refills', href: '/shop?cat=Toner%20%26%20ink' },
          { label: 'Laser Cartridge 12A / 88A', href: '/shop?cat=Toner%20%26%20ink' },
        ],
      },
      {
        title: 'Storage & Memory',
        href: '/shop?cat=Storage%20%26%20Memory',
        items: [
          { label: 'NVMe & SATA SSD', href: '/shop?cat=Storage%20%26%20Memory' },
          { label: 'Pen Drive & USB 3.2', href: '/shop?cat=Storage%20%26%20Memory' },
        ],
      },
    ],
  },
  {
    groups: [
      {
        title: 'CCTV & Security',
        href: '/shop?cat=CCTV%20%26%20Security',
        items: [
          { label: 'CP Plus IP Bullet & Dome Cameras', href: '/shop?cat=CCTV%20%26%20Security' },
          { label: 'CAT6 Network Cables (305M)', href: '/shop?cat=CCTV%20%26%20Security' },
          { label: 'BNC Wire & DC Connectors', href: '/shop?cat=CCTV%20%26%20Security' },
        ],
      },
    ],
  },
];

export const Navbar: React.FC<NavbarProps> = () => {
  const pathname = usePathname();
  const isShopPage = pathname === '/shop';
  const isCategoriesPage = pathname === '/categories';
  const router = useRouter();
  const {
    cart,
    wishlistIds,
    setIsCartOpen,
    products,
    setSelectedProduct,
    siteSettings,
    customer,
    categories,
    setIsAppModalOpen,
    signInWithGoogle,
    isApp,
    customerLocation,
    setIsLocationModalOpen,
    customerNotifications,
    unreadCustomerNotifCount,
    markCustomerNotificationAsRead,
    markAllCustomerNotificationsAsRead,
  } = useStore();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileShopOpen, setMobileShopOpen] = useState(false);
  const [mobileRefurbishedOpen, setMobileRefurbishedOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);

  type ActiveNavMenu = 'shop' | 'refurbished' | 'more' | null;
  const [activeNavMenu, setActiveNavMenu] = useState<ActiveNavMenu>(null);

  const isShopMenuOpen = activeNavMenu === 'shop';
  const isRefurbishedMenuOpen = activeNavMenu === 'refurbished';
  const isMoreMenuOpen = activeNavMenu === 'more';

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setLogoError(false);
  }, [siteSettings?.logo]);

  const headerRef = useRef<HTMLElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setActiveNavMenu(null);
        setIsNotificationOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdowns on route change
  useEffect(() => {
    setActiveNavMenu(null);
    setIsSearchOpen(false);
    setIsNotificationOpen(false);
    setMobileMenuOpen(false);
    setMobileShopOpen(false);
    setMobileRefurbishedOpen(false);
  }, [pathname]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/shop?search=${encodeURIComponent(searchQuery.trim())}`);
      setIsSearchFocused(false);
      setIsSearchOpen(false);
    }
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // Main Parent categories (excluding child subcategories & inactive)
  const parentCategories = useMemo(() => {
    const rawList = (categories || []).filter((c) => c.status !== 'inactive' && !c.parentId);
    const list = rawList.length > 0 ? rawList : DEFAULT_CMS_CATEGORIES;

    return [...list]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((cat) => {
        if (!Array.isArray(cat.subcategories) || cat.subcategories.length === 0) {
          return cat;
        }
        // Deduplicate subcategories by normalized name and exclude inactive ones
        const seenSubs = new Set<string>();
        const uniqueSubs = cat.subcategories.filter((sub) => {
          if (sub.status === 'inactive') return false;
          const key = (sub.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
          if (!key || seenSubs.has(key)) return false;
          seenSubs.add(key);
          return true;
        });
        return { ...cat, subcategories: uniqueSubs };
      });
  }, [categories]);

  const [selectedNavCategoryId, setSelectedNavCategoryId] = useState<string | null>(null);
  const [mobileExpandedCatId, setMobileExpandedCatId] = useState<string | null>(null);

  // Always resolve the live category object by ID so newly synced subcategories appear immediately
  const selectedNavCategory = useMemo(() => {
    if (parentCategories.length === 0) return null;
    if (selectedNavCategoryId) {
      const matched = parentCategories.find((c) => c.id === selectedNavCategoryId);
      if (matched) return matched;
    }
    return parentCategories[0];
  }, [parentCategories, selectedNavCategoryId]);

  // Instant Search Suggestions
  const searchResults = searchQuery.trim().length > 1
    ? products.filter(p =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.brand.toLowerCase().includes(searchQuery.toLowerCase())
    ).slice(0, 6)
    : [];

  return (
    <header ref={headerRef} className={`sticky top-0 z-50 w-full bg-white shadow-xs ${isCategoriesPage ? 'hidden lg:block' : ''}`}>

      {/* ========================================================= */}
      {/* MOBILE HEADER (lg:hidden) - Completely removed on /categories */}
      {/* ========================================================= */}
      {!isCategoriesPage && (
      <div className="lg:hidden bg-white border-b border-gray-200 shadow-2xs">
        {/* LINE 1: Top Micro Announcement Strip - Clean Delivery Location Pill */}
        <div
          onClick={() => setIsLocationModalOpen(true)}
          className="bg-[#1A56DB] text-white text-[10.5px] py-1.5 px-3 flex items-center justify-between cursor-pointer hover:bg-[#1545B0] transition-colors"
        >
          <div className="flex items-center gap-1.5 truncate">
            <MapPin className="w-3.5 h-3.5 text-[#FEF08A] flex-shrink-0 animate-pulse" />
            <span className="text-blue-100 font-medium">Deliver to:</span>
            <span className="font-bold text-white truncate max-w-[170px] sm:max-w-xs">
              {customerLocation?.area || 'Garhwa Town (822114)'}
            </span>
          </div>
          <div className="flex items-center gap-1 text-[10px] font-bold text-yellow-200 bg-blue-700/60 px-2 py-0.5 rounded-full border border-blue-400/40 flex-shrink-0">
            <span>{customerLocation?.area ? 'Change' : 'Set Location'}</span>
            <ChevronDown className="w-3 h-3 text-yellow-200" />
          </div>
        </div>

        {/* LINE 2: Brand Logo (Left) + Notification Bell & Hamburger Menu (Right) */}
        <div className="px-3.5 py-2.5 flex items-center justify-between">
          {/* Left: Brand Logo */}
          <Link href="/" className="flex items-center gap-2 group">
            {!logoError ? (
              <div className="flex items-center gap-2">
                <img
                  src={siteSettings?.logo && siteSettings.logo.trim() !== '' ? siteSettings.logo : '/images/logo.png'}
                  alt={siteSettings?.siteName || "Lapiez"}
                  onError={() => setLogoError(true)}
                  className={
                    !siteSettings?.logo || siteSettings.logo.trim() === '' || siteSettings.logo.includes('/images/logo.png')
                      ? 'h-8 sm:h-9 w-auto max-w-[155px] object-contain'
                      : 'h-8 w-8 sm:h-9 sm:w-9 object-contain rounded-xl shadow-2xs'
                  }
                />
                {siteSettings?.logo && siteSettings.logo.trim() !== '' && !siteSettings.logo.includes('/images/logo.png') && (
                  <span className="text-[20px] font-black tracking-tight text-[#111827] leading-none">
                    LAP<span className="text-[#1A56DB]">IEZ</span>
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#1A56DB] to-[#0A2560] text-white flex items-center justify-center shadow-xs">
                  <ShoppingCart className="w-4 h-4 text-white" />
                </div>
                <span className="text-[20px] font-black tracking-tight text-[#111827] leading-none">
                  LAP<span className="text-[#1A56DB]">IEZ</span>
                </span>
              </div>
            )}
          </Link>

          {/* Right: Bell Icon / WhatsApp + Hamburger Menu */}
          <div className="flex items-center gap-1.5">
            {/* Customer Notification Bell (Mobile) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsNotificationOpen(!isNotificationOpen)}
                className="relative p-2 rounded-full text-gray-700 hover:text-[#1A56DB] hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Order Notifications"
                title="Order Notifications & Updates"
              >
                <Bell className="w-5 h-5 text-gray-700 stroke-[1.8]" />
                {unreadCustomerNotifCount > 0 ? (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4.5 w-4.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-4.5 w-4.5 bg-rose-600 text-white text-[9px] font-black items-center justify-center ring-2 ring-white shadow-xs">
                      {unreadCustomerNotifCount > 9 ? '9+' : unreadCustomerNotifCount}
                    </span>
                  </span>
                ) : (
                  <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500 ring-2 ring-white"></span>
                  </span>
                )}
              </button>

              {/* Mobile Notification Popover */}
              {isNotificationOpen && (
                <div className="fixed inset-x-2 top-16 bg-white border border-gray-200 rounded-2xl shadow-2xl overflow-hidden z-50 text-gray-900 animate-in fade-in slide-in-from-top-2 duration-150 max-w-sm mx-auto">
                  {/* Header */}
                  <div className="bg-white border-b border-slate-200/90 px-3.5 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-[#1A56DB]">
                        <Bell className="w-3.5 h-3.5 stroke-[2]" />
                      </div>
                      <span className="font-extrabold text-xs text-slate-900 tracking-tight">Notifications</span>
                      {unreadCustomerNotifCount > 0 && (
                        <span className="bg-[#1A56DB] text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">
                          {unreadCustomerNotifCount} New
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {customerNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => markAllCustomerNotificationsAsRead()}
                          className="text-[11px] text-[#1A56DB] hover:text-[#1E40AF] font-bold hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsNotificationOpen(false)}
                        className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Body: Notifications List */}
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {customerNotifications.length === 0 ? (
                      <div className="p-5 text-center text-slate-500">
                        <div className="w-10 h-10 rounded-full bg-slate-50 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-1.5">
                          <Bell className="w-5 h-5 stroke-[1.5]" />
                        </div>
                        <p className="text-xs font-bold text-slate-700">No new notifications</p>
                        <p className="text-[10.5px] text-slate-400 mt-0.5">
                          Order confirmation, packing, and dispatch alerts will appear here.
                        </p>
                      </div>
                    ) : (
                      customerNotifications.map((notif: any) => {
                        const isUnread = !notif.read;
                        const { title: cleanTitle, message: cleanMessage } = formatEnterpriseNotification(notif.title, notif.message);

                        const isPayment = cleanTitle.toLowerCase().includes('payment') || cleanTitle.toLowerCase().includes('paid');
                        const isDeliver = cleanTitle.toLowerCase().includes('deliver');
                        const isShipped = cleanTitle.toLowerCase().includes('out') || cleanTitle.toLowerCase().includes('shipped');
                        const isPacked = cleanTitle.toLowerCase().includes('pack');

                        return (
                          <div
                            key={notif.id}
                            onClick={() => {
                              markCustomerNotificationAsRead(notif.id);
                              if (notif.link) {
                                router.push(notif.link);
                                setIsNotificationOpen(false);
                              }
                            }}
                            className={`p-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-start gap-2.5 ${isUnread ? 'bg-blue-50/30' : ''
                              }`}
                          >
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 border ${isPayment ? 'bg-amber-50 border-amber-200 text-amber-700' :
                                isDeliver ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                                  isShipped ? 'bg-indigo-50 border-indigo-200 text-indigo-700' :
                                    isPacked ? 'bg-blue-50 border-blue-200 text-blue-700' :
                                      'bg-slate-50 border-slate-200 text-slate-700'
                              }`}>
                              {isPayment ? <CreditCard className="w-3.5 h-3.5" /> :
                                isDeliver ? <CheckCircle2 className="w-3.5 h-3.5" /> :
                                  isShipped ? <Truck className="w-3.5 h-3.5" /> :
                                    isPacked ? <Package className="w-3.5 h-3.5" /> :
                                      <Bell className="w-3.5 h-3.5" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-1">
                                <span className={`text-[11.5px] block truncate ${isUnread ? 'font-black text-slate-900' : 'font-semibold text-slate-700'}`}>
                                  {cleanTitle}
                                </span>
                                {isUnread && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#1A56DB] flex-shrink-0" />
                                )}
                              </div>
                              <p className="text-[10.5px] text-slate-600 line-clamp-2 mt-0.5 leading-tight">
                                {cleanMessage}
                              </p>
                              <div className="flex items-center justify-between mt-1 text-[9.5px] text-slate-400">
                                <span>{new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                <span className="text-[#1A56DB] font-extrabold hover:underline">Track Order &rarr;</span>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Footer */}
                  <div className="p-2.5 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between text-[11px]">
                    <Link
                      href="/account?tab=orders"
                      onClick={() => setIsNotificationOpen(false)}
                      className="text-[#1A56DB] font-extrabold hover:underline flex items-center gap-1"
                    >
                      <ShoppingBag className="w-3 h-3" />
                      <span>View All in My Orders &rarr;</span>
                    </Link>
                    <span className="text-[10px] text-slate-400 font-medium">Lapiez Garhwa</span>
                  </div>
                </div>
              )}
            </div>

            {/* Hamburger Menu Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-gray-800 hover:text-[#1A56DB] hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6 stroke-[2]" /> : <Menu className="w-6 h-6 stroke-[2]" />}
            </button>
          </div>
        </div>

        {/* LINE 3: Full-Width Curved Search Bar (Try search here.. 🔍) - Hidden on /shop to prevent duplicate search bars */}
        {!isShopPage && (
          <div className="px-3 pb-2.5 pt-0.5 relative">
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              <input
                id="mobile-header-search-input"
                type="text"
                placeholder="Try search here.."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 250)}
                className="w-full h-10 pl-4 pr-10 rounded-2xl bg-[#F8FAFC] border border-[#CBD5E1] text-[13px] text-gray-900 placeholder-gray-400 focus:bg-white focus:border-[#1A56DB] focus:outline-none shadow-2xs transition-all"
              />
              <button
                type="submit"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#1A56DB] p-1 cursor-pointer transition-colors"
                aria-label="Submit Search"
              >
                <Search className="w-4 h-4 stroke-[2]" />
              </button>
            </form>

            {/* Instant Search Suggestions Dropdown on Mobile */}
            {isSearchFocused && searchResults.length > 0 && (
              <div className="absolute left-3 right-3 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl p-2 z-50 divide-y divide-gray-50 max-h-80 overflow-y-auto">
                {searchResults.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => {
                      setIsSearchFocused(false);
                      setSearchQuery('');
                      setSelectedProduct(null);
                      router.push(`/product/${encodeURIComponent(p.id)}`);
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    className="p-2 hover:bg-blue-50/60 rounded-lg cursor-pointer flex items-center justify-between transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <div className="w-9 h-9 bg-gray-50 rounded-lg border border-gray-100 p-1 flex-shrink-0 flex items-center justify-center">
                        <img
                          src={p.image || '/images/product-placeholder.svg'}
                          alt={p.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-gray-900 group-hover:text-[#1A56DB] truncate">{p.name}</div>
                        <div className="text-[10px] text-gray-500 font-semibold truncate">{p.category} • {p.brand}</div>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-[#1A56DB] flex-shrink-0">
                      ₹{Number(p.price || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* ========================================================= */}
      {/* DESKTOP HEADER (hidden lg:block)                           */}
      {/* ========================================================= */}
      <div className="hidden lg:block">
        {/* 1. Top Announcement Bar */}
        <div className="bg-[#1A56DB] text-white text-[11px] sm:text-[12px] py-1 px-3 sm:px-6">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setIsLocationModalOpen(true)}
              className="flex items-center gap-1.5 text-[11px] sm:text-xs text-white hover:text-yellow-200 transition-colors cursor-pointer group"
            >
              <MapPin className="w-3.5 h-3.5 text-[#FEF08A] flex-shrink-0 animate-pulse" />
              <span className="text-blue-100">Deliver to:</span>
              <strong className="text-white font-semibold underline decoration-blue-300 underline-offset-2 group-hover:text-yellow-200">
                {customerLocation?.area ? customerLocation.area : 'Garhwa & Palamu (Select Location)'}
              </strong>
              <ChevronDown className="w-3 h-3 text-yellow-200" />
            </button>

            <div className="flex items-center gap-3 sm:gap-4 text-[11px] sm:text-xs">
              {!isApp && (
                <button
                  type="button"
                  onClick={() => setIsAppModalOpen(true)}
                  className="flex items-center gap-1.5 text-white hover:text-yellow-200 font-semibold transition-colors cursor-pointer"
                  title="Download Android App"
                >
                  <GooglePlayIcon className="w-3.5 h-3.5" />
                  <span>Download App</span>
                </button>
              )}
              <span className="hidden sm:inline text-blue-300">|</span>
              <Link
                href="/account"
                className="hidden sm:inline-block text-white hover:text-yellow-200 font-medium transition-colors"
              >
                Track Order
              </Link>
            </div>
          </div>
        </div>

        {/* 2. Main E-Commerce Header Bar */}
        <div className="border-b border-[#E5E7EB] bg-white px-4 sm:px-8 py-3">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 xl:gap-8">

            {/* LEFT: Dynamic Site Logo */}
            <div className="flex items-center flex-shrink-0">
              <Link href="/" className="flex items-center gap-2 group">
                {!logoError ? (
                  <div className="flex items-center gap-2.5 py-0.5">
                    <img
                      src={siteSettings?.logo && siteSettings.logo.trim() !== '' ? siteSettings.logo : '/images/logo.png'}
                      alt={siteSettings?.siteName || "Lapiez"}
                      onError={() => setLogoError(true)}
                      className={
                        !siteSettings?.logo || siteSettings.logo.trim() === '' || siteSettings.logo.includes('/images/logo.png')
                          ? 'h-9 sm:h-10 w-auto max-w-[180px] object-contain group-hover:scale-[1.03] transition-transform'
                          : 'h-9 w-9 object-contain rounded-xl shadow-2xs group-hover:scale-[1.04] transition-transform'
                      }
                    />
                    {siteSettings?.logo && siteSettings.logo.trim() !== '' && !siteSettings.logo.includes('/images/logo.png') && (
                      <span className="text-[20px] sm:text-[22px] font-black tracking-tight text-[#111827] leading-none">
                        {siteSettings?.siteName ? (
                          siteSettings.siteName.toLowerCase().includes('lapiez') ? (
                            <>LAP<span className="text-[#1A56DB]">IEZ</span></>
                          ) : (
                            <span className="text-[#111827]">{siteSettings.siteName}</span>
                          )
                        ) : (
                          <>LAP<span className="text-[#1A56DB]">IEZ</span></>
                        )}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="relative flex items-center justify-center">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#1A56DB] to-[#0A2560] text-white flex items-center justify-center shadow-xs transform group-hover:scale-105 transition-transform">
                        <ShoppingCart className="w-5 h-5 text-white" />
                      </div>
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                    </div>

                    <span className="text-[20px] sm:text-[22px] font-black tracking-tight text-[#111827] leading-none">
                      {siteSettings?.siteName ? (
                        siteSettings.siteName.toLowerCase().includes('lapiez') ? (
                          <>LAP<span className="text-[#1A56DB]">IEZ</span></>
                        ) : (
                          <span className="text-[#111827]">{siteSettings.siteName}</span>
                        )
                      ) : (
                        <>LAP<span className="text-[#1A56DB]">IEZ</span></>
                      )}
                    </span>
                  </div>
                )}
              </Link>
            </div>

            {/* MIDDLE: Primary Nav Links (Home, Categories, Refurbished, Support, More) */}
            <nav className="hidden lg:flex items-center gap-6 xl:gap-8 text-[14.5px] font-semibold text-[#1E3A8A]">

              {/* Home Link */}
              <Link
                href="/"
                className={`hover:text-[#2563EB] transition-colors ${pathname === '/' ? 'text-[#2563EB] font-bold' : ''}`}
              >
                Home
              </Link>

              {/* Categories Flyout (Header -> Category -> Subcategory) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveNavMenu(activeNavMenu === 'shop' ? null : 'shop')}
                  className={`flex items-center gap-1.5 hover:text-[#2563EB] transition-colors py-1 cursor-pointer ${isShopMenuOpen ? 'text-[#2563EB] font-bold' : ''
                    }`}
                >
                  <span>Categories</span>
                  {isShopMenuOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#2563EB] stroke-[2.5]" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-gray-500 stroke-[2.5]" />
                  )}
                </button>
              </div>

              {/* Refurbished Dropdown (Laptops & Others) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveNavMenu(activeNavMenu === 'refurbished' ? null : 'refurbished')}
                  className={`flex items-center gap-1.5 hover:text-[#2563EB] transition-colors py-1 cursor-pointer ${isRefurbishedMenuOpen || pathname.includes('refurbished') ? 'text-[#2563EB] font-bold' : ''
                    }`}
                >
                  <span>Refurbished</span>
                  {isRefurbishedMenuOpen ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#2563EB] stroke-[2.5]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-gray-500 stroke-[2.5]" />
                  )}
                </button>

                {isRefurbishedMenuOpen && (
                  <div className="absolute top-full left-0 mt-1 w-72 bg-white border border-gray-200 rounded-2xl shadow-2xl p-2.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                    <div className="space-y-1">
                      {/* Item 1: Laptops */}
                      <Link
                        href="/shop?cat=Computer%20%26%20Laptops"
                        onClick={() => setActiveNavMenu(null)}
                        className="group flex items-start gap-3 p-2.5 rounded-xl hover:bg-blue-50/80 transition-colors border border-transparent hover:border-blue-200"
                      >
                        <div className="w-9 h-9 rounded-lg bg-blue-100 text-[#1A56DB] flex items-center justify-center flex-shrink-0 mt-0.5">
                          <Laptop className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="font-extrabold text-[13.5px] text-gray-900 group-hover:text-[#1A56DB] block">
                            Refurbished Laptops
                          </span>
                          <span className="text-[11px] text-gray-500 block leading-tight mt-0.5">
                            HP, Dell, Lenovo Business Series (6-Month Warranty)
                          </span>
                        </div>
                      </Link>

                      {/* Item 2: Others */}
                      <Link
                        href="/shop?cat=Printers%20%26%20Accessories"
                        onClick={() => setActiveNavMenu(null)}
                        className="group flex items-start gap-3 p-2.5 rounded-xl hover:bg-amber-50/80 transition-colors border border-transparent hover:border-amber-200"
                      >
                        <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center flex-shrink-0 mt-0.5">
                          <Printer className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="font-extrabold text-[13.5px] text-gray-900 group-hover:text-amber-800 block">
                            Others (Printers & Desktops)
                          </span>
                          <span className="text-[11px] text-gray-500 block leading-tight mt-0.5">
                            LaserJet Printers, Monitors & Custom Desktop Rigs
                          </span>
                        </div>
                      </Link>
                    </div>

                    {/* Quality Assurance Footer */}
                    <div className="mt-2 pt-2 border-t border-gray-100 px-2 flex items-center justify-between text-[10.5px] text-emerald-700 font-bold">
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                        24-Point Tested
                      </span>
                      <span>•</span>
                      <span>Showroom Warranty</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Support Link */}
              <Link
                href="/contact"
                className="hover:text-[#2563EB] transition-colors"
              >
                Support
              </Link>

              {/* More with dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setActiveNavMenu(activeNavMenu === 'more' ? null : 'more')}
                  className="flex items-center gap-1 hover:text-[#2563EB] transition-colors py-1 cursor-pointer"
                >
                  <span>More</span>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-500" />
                </button>

                {isMoreMenuOpen && (
                  <div className="absolute top-full left-0 mt-1 w-56 bg-white border border-gray-200 rounded-xl shadow-xl py-2 z-50 text-xs">
                    <Link
                      href="/blogs"
                      className="block px-4 py-2 hover:bg-blue-50 text-gray-700 hover:text-[#1A56DB] font-medium"
                    >
                      Tech Guides & Tutorials
                    </Link>
                    <Link
                      href="/faq"
                      className="block px-4 py-2 hover:bg-blue-50 text-gray-700 hover:text-[#1A56DB] font-medium"
                    >
                      Showroom FAQ & Helpdesk
                    </Link>
                    <Link
                      href="/contact"
                      className="block px-4 py-2 hover:bg-blue-50 text-gray-700 hover:text-[#1A56DB] font-medium"
                    >
                      Showroom Location & Counter
                    </Link>
                    <Link
                      href="/account?tab=gst"
                      className="block px-4 py-2 hover:bg-blue-50 text-gray-700 hover:text-[#1A56DB] font-medium"
                    >
                      18% GST Invoicing & ITC
                    </Link>
                    <Link
                      href="/warranty"
                      className="block px-4 py-2 hover:bg-emerald-50 text-emerald-800 hover:text-emerald-900 font-semibold"
                    >
                      Warranty Claim & Testing
                    </Link>
                    <Link
                      href="/pages/terms-and-conditions"
                      className="block px-4 py-2 hover:bg-blue-50 text-gray-700 hover:text-[#1A56DB] font-medium"
                    >
                      Terms & Conditions
                    </Link>
                    <Link
                      href="/pages/privacy-policy"
                      className="block px-4 py-2 hover:bg-blue-50 text-gray-700 hover:text-[#1A56DB] font-medium"
                    >
                      Privacy Policy
                    </Link>
                  </div>
                )}
              </div>

            </nav>

            {/* RIGHT: Action Icons (Search, User, WhatsApp, Cart) */}
            <div className="flex items-center gap-2 sm:gap-3.5 flex-shrink-0">

              {/* Search Toggle Button */}
              <button
                type="button"
                onClick={() => setIsSearchOpen(!isSearchOpen)}
                className="p-2 rounded-full text-gray-600 hover:text-[#1A56DB] hover:bg-gray-100 transition-colors cursor-pointer"
                title="Search store"
                aria-label="Search"
              >
                <Search className="w-5 h-5" />
              </button>

              {/* Customer Account Button */}
              <Link
                href="/account"
                className="p-2 rounded-full text-gray-700 hover:text-[#1A56DB] hover:bg-gray-100 transition-colors flex items-center justify-center cursor-pointer group"
                title={customer ? `Signed in as ${customer.user_metadata?.full_name || customer.email}` : "Customer Account & Orders"}
                aria-label="Customer Account"
              >
                {customer?.user_metadata?.avatar_url ? (
                  <img
                    src={customer.user_metadata.avatar_url}
                    alt="Account"
                    className="w-5 h-5 rounded-full object-cover border border-blue-400 group-hover:scale-105 transition-transform"
                  />
                ) : (
                  <User className="w-5 h-5 text-gray-700 group-hover:text-[#1A56DB] transition-colors" />
                )}
              </Link>

              {/* WhatsApp Support Button (Visible on tablet/desktop, docked on mobile bottom bar) */}
              <a
                href={`https://wa.me/${getCleanWhatsAppNumber(siteSettings?.whatsapp)}?text=${encodeURIComponent(`Hello ${siteSettings?.siteName || 'Lapiez'}, I want to inquire about products.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-full hover:bg-emerald-50 transition-colors hidden sm:flex items-center justify-center"
                title="Chat on WhatsApp"
              >
                <WhatsAppIcon className="w-6 h-6" />
              </a>

              {/* Customer Order Notification Center (Desktop) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsNotificationOpen(!isNotificationOpen)}
                  className="relative p-2 rounded-full text-gray-700 hover:text-[#1A56DB] hover:bg-blue-50 transition-colors cursor-pointer group"
                  title="Customer Order Notifications & Updates"
                  aria-label="Order Notifications"
                >
                  <Bell className="w-5 h-5 text-gray-700 group-hover:text-[#1A56DB] transition-colors" />
                  {unreadCustomerNotifCount > 0 ? (
                    <span className="absolute -top-0.5 -right-0.5 flex h-4.5 w-4.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-4.5 w-4.5 bg-rose-600 text-white text-[9px] font-black items-center justify-center ring-2 ring-white shadow-xs">
                        {unreadCustomerNotifCount > 9 ? '9+' : unreadCustomerNotifCount}
                      </span>
                    </span>
                  ) : (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white" />
                  )}
                </button>

                {/* Desktop Notification Dropdown */}
                {isNotificationOpen && (
                  <div className="absolute right-0 top-full mt-2 w-88 bg-white border border-slate-200/90 rounded-2xl shadow-2xl overflow-hidden z-50 text-slate-900 animate-in fade-in slide-in-from-top-2 duration-150">
                    {/* Header */}
                    <div className="bg-white border-b border-slate-200/90 px-4 py-3.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-[#1A56DB]">
                          <Bell className="w-4 h-4 stroke-[2]" />
                        </div>
                        <span className="font-extrabold text-xs text-slate-900 uppercase tracking-wider">Notifications</span>
                        {unreadCustomerNotifCount > 0 && (
                          <span className="bg-[#1A56DB] text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow-xs">
                            {unreadCustomerNotifCount} New
                          </span>
                        )}
                      </div>
                      {customerNotifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => markAllCustomerNotificationsAsRead()}
                          className="text-[11.5px] font-bold text-[#1A56DB] hover:text-[#1E40AF] hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>

                    {/* Body: Notifications List */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {customerNotifications.length === 0 ? (
                        <div className="p-6 text-center text-slate-500">
                          <div className="w-12 h-12 rounded-full bg-slate-50 border border-slate-200 text-slate-400 flex items-center justify-center mx-auto mb-2">
                            <Bell className="w-6 h-6 stroke-[1.5]" />
                          </div>
                          <p className="text-xs font-bold text-slate-800">No new notifications</p>
                          <p className="text-[11px] text-slate-400 mt-1 max-w-[240px] mx-auto leading-relaxed">
                            Order confirmation, packaging, and dispatch alerts will appear here in real-time.
                          </p>
                        </div>
                      ) : (
                        customerNotifications.map((notif: any) => {
                          const isUnread = !notif.read;
                          const { title: cleanTitle, message: cleanMessage } = formatEnterpriseNotification(notif.title, notif.message);

                          const isPayment = cleanTitle.toLowerCase().includes('payment') || cleanTitle.toLowerCase().includes('paid');
                          const isDeliver = cleanTitle.toLowerCase().includes('deliver');
                          const isShipped = cleanTitle.toLowerCase().includes('out') || cleanTitle.toLowerCase().includes('shipped');
                          const isPacked = cleanTitle.toLowerCase().includes('pack');

                          return (
                            <div
                              key={notif.id}
                              onClick={() => {
                                markCustomerNotificationAsRead(notif.id);
                                if (notif.link) {
                                  router.push(notif.link);
                                  setIsNotificationOpen(false);
                                }
                              }}
                              className={`p-3.5 hover:bg-slate-50 transition-colors cursor-pointer flex items-start gap-3 ${isUnread ? 'bg-blue-50/30' : ''
                                }`}
                            >
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 mt-0.5 border ${isPayment ? 'bg-amber-50 border-amber-200 text-amber-700' :
                                  isDeliver ? 'bg-emerald-50 border-emerald-200 text-emerald-700' :
                                    isShipped ? 'bg-indigo-50 border-indigo-200 text-indigo-700' :
                                      isPacked ? 'bg-blue-50 border-blue-200 text-blue-700' :
                                        'bg-slate-50 border-slate-200 text-slate-700'
                                }`}>
                                {isPayment ? <CreditCard className="w-4 h-4" /> :
                                  isDeliver ? <CheckCircle2 className="w-4 h-4" /> :
                                    isShipped ? <Truck className="w-4 h-4" /> :
                                      isPacked ? <Package className="w-4 h-4" /> :
                                        <Bell className="w-4 h-4" />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-1">
                                  <span className={`text-xs block truncate ${isUnread ? 'font-black text-slate-900' : 'font-semibold text-slate-700'}`}>
                                    {cleanTitle}
                                  </span>
                                  {isUnread && (
                                    <span className="w-2 h-2 rounded-full bg-[#1A56DB] flex-shrink-0" />
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5 leading-tight">
                                  {cleanMessage}
                                </p>
                                <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                                  <span>{new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                  <span className="text-[#1A56DB] font-extrabold hover:underline flex items-center gap-0.5">
                                    Track Order &rarr;
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Footer */}
                    <div className="p-3 bg-slate-50/80 border-t border-slate-200/80 flex items-center justify-between text-xs">
                      <Link
                        href="/account?tab=orders"
                        onClick={() => setIsNotificationOpen(false)}
                        className="text-[#1A56DB] font-extrabold hover:underline flex items-center gap-1.5"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>View All in My Orders &rarr;</span>
                      </Link>
                      <span className="text-[10.5px] text-slate-400 font-medium">Lapiez Garhwa</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Wishlist Button */}
              <Link
                href="/account?tab=wishlist"
                className="relative p-2 rounded-full text-gray-600 hover:text-[#DC2626] hover:bg-red-50 transition-colors hidden sm:flex"
                title="Wishlist"
              >
                <Heart className="w-5 h-5" />
                {wishlistIds.length > 0 && (
                  <span className="absolute top-0.5 right-0.5 bg-[#DC2626] text-white text-[9.5px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                    {wishlistIds.length}
                  </span>
                )}
              </Link>

              {/* Shopping Cart Button */}
              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="relative p-2 rounded-full text-gray-800 hover:text-[#1A56DB] hover:bg-gray-100 transition-colors cursor-pointer"
                title="Shopping Cart"
              >
                <ShoppingBag className="w-5 h-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 bg-[#FB641B] text-white text-[10px] font-bold w-4.5 h-4.5 rounded-full flex items-center justify-center shadow-xs">
                    {cartCount}
                  </span>
                )}
              </button>

              {/* Mobile Drawer Hamburger Button */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 text-gray-600 hover:text-gray-900 rounded-lg"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>

            </div>

          </div>

          {/* Search Bar Flyout */}
          {isSearchOpen && (
            <div className="max-w-2xl mx-auto mt-3 pt-3 border-t border-gray-100">
              <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                <input
                  type="text"
                  autoFocus
                  placeholder="Search genuine laptops, SSDs, CP-PLUS CCTV, keyboards..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setIsSearchFocused(true)}
                  onBlur={() => setTimeout(() => setIsSearchFocused(false), 250)}
                  className="w-full h-11 pl-4 pr-12 rounded-xl bg-gray-50 border border-gray-300 text-sm text-gray-900 placeholder-gray-400 focus:bg-white focus:border-[#1A56DB] focus:outline-none shadow-xs"
                />
                <button
                  type="submit"
                  className="absolute right-2 h-8 px-3 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-xs font-bold transition-colors"
                >
                  Search
                </button>
              </form>

              {/* Instant Search Suggestions */}
              {isSearchFocused && searchResults.length > 0 && (
                <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-xl p-2 z-50 divide-y divide-gray-50">
                  {searchResults.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => {
                        setIsSearchFocused(false);
                        setIsSearchOpen(false);
                        setSearchQuery('');
                        setSelectedProduct(null);
                        router.push(`/product/${encodeURIComponent(p.id)}`);
                      }}
                      onMouseDown={(e) => {
                        e.preventDefault();
                      }}
                      className="p-2.5 hover:bg-blue-50/60 rounded-lg cursor-pointer flex items-center justify-between transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-2">
                        <div className="w-10 h-10 bg-gray-50 rounded-lg border border-gray-100 p-1 flex-shrink-0 flex items-center justify-center">
                          <img
                            src={p.image || '/images/product-placeholder.svg'}
                            alt={p.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-gray-900 group-hover:text-[#1A56DB] transition-colors truncate">{p.name}</div>
                          <div className="text-[10px] text-gray-500 font-semibold truncate">{p.category} • {p.brand}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-xs font-extrabold text-[#1A56DB]">
                          ₹{Number(p.price || 0).toLocaleString('en-IN')}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            setIsSearchFocused(false);
                            setIsSearchOpen(false);
                            setSelectedProduct(p);
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                          }}
                          className="hidden sm:inline-flex text-[10px] font-bold text-gray-500 hover:text-blue-700 bg-gray-100 hover:bg-blue-100 px-2 py-1 rounded transition-colors"
                          title="Quick View"
                        >
                          Quick View
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. MEGA DROPDOWN MENU (LIVE CMS CATEGORIES) */}
          {isShopMenuOpen && (
            <div
              className="hidden lg:block absolute top-full left-0 right-0 bg-white border-b border-gray-200 shadow-2xl z-50 transition-all animate-in fade-in slide-in-from-top-1 duration-150"
            >
              <div className="max-w-7xl mx-auto px-6 py-6">

                {/* 2-STAGE HIERARCHICAL PANEL: Header -> Category -> Subcategory */}
                <div className="flex bg-gray-50/50 rounded-2xl border border-gray-200/80 overflow-hidden shadow-xs min-h-[420px]">

                  {/* 1. LEFT COLUMN: Categories List */}
                  <div className="w-80 bg-white border-r border-gray-200/80 p-3.5 flex flex-col justify-between flex-shrink-0">
                    <div className="space-y-1">
                      <div className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-gray-400 flex items-center justify-between">
                        <span>Select Category</span>
                        <span className="text-[10px] bg-blue-50 text-[#1A56DB] px-1.5 py-0.5 rounded-full font-bold">
                          {parentCategories.length} Categories
                        </span>
                      </div>

                      <div className="space-y-0.5 max-h-[360px] overflow-y-auto pr-1">
                        {parentCategories.map((cat) => {
                          const isSelected = (selectedNavCategory?.id || parentCategories[0]?.id) === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setSelectedNavCategoryId(cat.id)}
                              onMouseEnter={() => setSelectedNavCategoryId(cat.id)}
                              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer ${isSelected
                                ? 'bg-[#1A56DB] text-white font-bold shadow-xs'
                                : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900 font-semibold'
                                }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${isSelected ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                                  }`}>
                                  {cat.image || cat.imageUrl ? (
                                    <img src={cat.image || cat.imageUrl} alt="" className="w-6 h-6 object-contain" />
                                  ) : (
                                    <Layers className="w-4 h-4" />
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-[13px] truncate">{cat.name}</div>
                                  {cat.startingPrice && (
                                    <div className={`text-[10px] truncate ${isSelected ? 'text-blue-100' : 'text-emerald-700 font-bold'}`}>
                                      {cat.startingPrice}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <ChevronRight className={`w-4 h-4 flex-shrink-0 transition-transform ${isSelected ? 'text-white translate-x-0.5' : 'text-gray-400'
                                }`} />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* View All Categories Link */}
                    <div className="pt-2 border-t border-gray-100 px-2 mt-2 space-y-1">
                      <Link
                        href="/categories"
                        onClick={() => setActiveNavMenu(null)}
                        className="text-xs font-bold text-[#1A56DB] hover:text-[#1E40AF] flex items-center justify-between py-1"
                      >
                        <span>Browse All Categories Grid</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                      <Link
                        href="/shop"
                        onClick={() => setActiveNavMenu(null)}
                        className="text-xs font-medium text-gray-500 hover:text-gray-800 flex items-center justify-between py-0.5"
                      >
                        <span>Explore Full Inventory</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* 2. RIGHT PANEL: Subcategories of the Selected Category */}
                  <div className="flex-1 bg-white p-6 flex flex-col justify-between min-w-0">
                    {selectedNavCategory ? (
                      <div>
                        {/* Category Header */}
                        <div className="flex items-center justify-between pb-4 mb-4 border-b border-gray-100">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 rounded-xl bg-blue-50 border border-blue-100 p-1 flex items-center justify-center flex-shrink-0">
                              <img
                                src={selectedNavCategory.image || selectedNavCategory.imageUrl || '/images/categories/laptop-adapters.png'}
                                alt={selectedNavCategory.name}
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-black text-lg text-gray-900 tracking-tight">
                                  {selectedNavCategory.name}
                                </h3>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  {selectedNavCategory.subcategories?.length || 0} Subcategories
                                </span>
                              </div>
                              <p className="text-xs text-gray-500 mt-0.5 line-clamp-1">
                                {selectedNavCategory.shortDesc || `Browse certified ${selectedNavCategory.name} with showroom warranty & GST bill.`}
                              </p>
                            </div>
                          </div>

                          <Link
                            href={selectedNavCategory.href || `/shop?cat=${encodeURIComponent(selectedNavCategory.name)}`}
                            onClick={() => setActiveNavMenu(null)}
                            className="px-3.5 py-1.5 rounded-xl bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs flex-shrink-0"
                          >
                            <span>View All {selectedNavCategory.name}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </div>

                        {/* Subcategories Grid */}
                        {selectedNavCategory.subcategories && selectedNavCategory.subcategories.length > 0 ? (
                          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 max-h-[290px] overflow-y-auto pr-1">
                            {selectedNavCategory.subcategories.map((sub) => (
                              <Link
                                key={sub.id || sub.slug}
                                href={`/shop?cat=${encodeURIComponent(selectedNavCategory.name)}&sub=${encodeURIComponent(sub.name)}`}
                                onClick={() => setActiveNavMenu(null)}
                                className="group flex items-center justify-between p-3 rounded-xl border border-gray-100 hover:border-blue-300 hover:bg-blue-50/40 transition-all shadow-2xs"
                              >
                                <div className="min-w-0 pr-2">
                                  <span className="font-bold text-xs text-gray-800 group-hover:text-[#1A56DB] block truncate transition-colors">
                                    {sub.name}
                                  </span>
                                  {sub.startingPrice ? (
                                    <span className="text-[10.5px] font-bold text-emerald-600 block mt-0.5">
                                      {sub.startingPrice}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-gray-400 block mt-0.5">
                                      Showroom Stock
                                    </span>
                                  )}
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-gray-400 group-hover:text-[#1A56DB] group-hover:translate-x-0.5 transition-all flex-shrink-0" />
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <div className="p-8 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200 space-y-3">
                            <Layers className="w-8 h-8 text-gray-400 mx-auto" />
                            <div>
                              <p className="text-sm font-bold text-gray-700">Browse {selectedNavCategory.name}</p>
                              <p className="text-xs text-gray-400 mt-1">Directly view all available products and models in this category.</p>
                            </div>
                            <Link
                              href={`/shop?cat=${encodeURIComponent(selectedNavCategory.name)}`}
                              onClick={() => setActiveNavMenu(null)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1A56DB] text-white text-xs font-bold hover:bg-[#1E40AF]"
                            >
                              <span>Open {selectedNavCategory.name} Catalog</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
                        Select a category on the left to view subcategories.
                      </div>
                    )}

                    {/* Showroom Footer */}
                    <div className="pt-3 mt-4 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500">
                      <div className="flex items-center gap-1.5 font-medium">
                        <MapPin className="w-3.5 h-3.5 text-[#1A56DB]" />
                        <span>Opp G P Plaza, Chiniya Road, Garhwa • 18% GST Invoice</span>
                      </div>
                      <Link
                        href="/shop"
                        onClick={() => setActiveNavMenu(null)}
                        className="font-bold text-[#1A56DB] hover:underline"
                      >
                        All Products &rarr;
                      </Link>
                    </div>
                  </div>

                </div>

              </div>
            </div>
          )}

        </div>
      </div>

      {/* 4. Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-b border-gray-200 p-5 space-y-4 max-h-[85vh] overflow-y-auto">

          <div className="space-y-2">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-bold text-gray-800 hover:text-[#1A56DB]"
            >
              Home
            </Link>

            {/* Mobile Categories Accordion (Header -> Category -> Subcategory) */}
            <div>
              <button
                type="button"
                onClick={() => {
                  setMobileShopOpen(!mobileShopOpen);
                  if (!mobileShopOpen) setMobileRefurbishedOpen(false);
                }}
                className="w-full flex items-center justify-between py-2 text-sm font-bold text-[#1A56DB]"
              >
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#1A56DB]" />
                  <span>Categories</span>
                </div>
                {mobileShopOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {mobileShopOpen && (
                <div className="pl-2 py-2 space-y-2 border-l-2 border-blue-200 mt-1">
                  <Link
                    href="/categories"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-blue-50 text-xs font-bold text-[#1A56DB] hover:bg-blue-100 transition-colors mb-1"
                  >
                    <span>Browse All Categories Grid</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  {parentCategories.map((cat) => {
                    const isExpanded = mobileExpandedCatId === cat.id;
                    const hasSubs = cat.subcategories && cat.subcategories.length > 0;
                    return (
                      <div key={cat.id} className="space-y-1">
                        <div className="flex items-center justify-between py-1 px-2 rounded-lg hover:bg-blue-50/50">
                          <Link
                            href={cat.href || `/shop?cat=${encodeURIComponent(cat.name)}`}
                            onClick={() => setMobileMenuOpen(false)}
                            className="font-bold text-xs text-gray-900 hover:text-[#1A56DB] flex items-center gap-2"
                          >
                            <span>{cat.name}</span>
                            {cat.startingPrice && (
                              <span className="text-[10px] text-emerald-700 font-bold">
                                ({cat.startingPrice})
                              </span>
                            )}
                          </Link>
                          {hasSubs && (
                            <button
                              type="button"
                              onClick={() => setMobileExpandedCatId(isExpanded ? null : cat.id)}
                              className="p-1 text-gray-400 hover:text-blue-600 cursor-pointer"
                              aria-label="Toggle subcategories"
                            >
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          )}
                        </div>

                        {/* Indented Subcategories */}
                        {isExpanded && hasSubs && (
                          <div className="pl-4 py-1 space-y-1 border-l border-gray-200 ml-2">
                            {(cat.subcategories || []).map((sub) => (
                              <Link
                                key={sub.id || sub.slug}
                                href={`/shop?cat=${encodeURIComponent(cat.name)}&sub=${encodeURIComponent(sub.name)}`}
                                onClick={() => setMobileMenuOpen(false)}
                                className="block py-1 text-xs text-[#2563EB] hover:text-[#1D4ED8] font-semibold"
                              >
                                &bull; {sub.name}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Direct link to dedicated Category Explorer */}
                  <div className="pt-2 border-t border-blue-100 mt-2">
                    <Link
                      href="/categories"
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center justify-between text-xs font-bold text-[#1A56DB] py-2 px-2.5 bg-blue-50/80 rounded-xl hover:bg-blue-100 transition-colors"
                    >
                      <span>Explore Category Grid View</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Refurbished Accordion */}
            <div>
              <button
                type="button"
                onClick={() => {
                  setMobileRefurbishedOpen(!mobileRefurbishedOpen);
                  if (!mobileRefurbishedOpen) setMobileShopOpen(false);
                }}
                className="w-full flex items-center justify-between py-2 text-sm font-bold text-amber-700"
              >
                <span>Refurbished</span>
                {mobileRefurbishedOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {mobileRefurbishedOpen && (
                <div className="pl-3 py-2 space-y-2 border-l-2 border-amber-300 mt-1 text-xs font-semibold">
                  <Link
                    href="/shop?cat=Computer%20%26%20Laptops"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block py-1 text-gray-800 hover:text-[#1A56DB]"
                  >
                    Refurbished Laptops (HP, Dell, ThinkPad)
                  </Link>
                  <Link
                    href="/shop?cat=Printers%20%26%20Accessories"
                    onClick={() => setMobileMenuOpen(false)}
                    className="block py-1 text-gray-800 hover:text-amber-800"
                  >
                    Others (Printers, Desktops, Displays)
                  </Link>
                </div>
              )}
            </div>

            {/* Mobile FAQ Link */}
            <Link
              href="/faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-bold text-gray-800 hover:text-[#1A56DB] flex items-center gap-1.5"
            >
              <HelpCircle className="w-4 h-4 text-[#1A56DB]" />
              <span>FAQ & Helpdesk</span>
            </Link>

            <Link
              href="/contact"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-bold text-gray-800 hover:text-[#1A56DB]"
            >
              About Us
            </Link>

            <Link
              href="/contact"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-bold text-gray-800 hover:text-[#1A56DB]"
            >
              Support & Contact
            </Link>

            <Link
              href="/blogs"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-bold text-gray-800 hover:text-[#1A56DB]"
            >
              Tech Blogs & Tutorials
            </Link>

            {!customer ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  signInWithGoogle('/account');
                }}
                className="w-full flex items-center justify-between p-2.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 text-xs font-bold text-gray-800 hover:text-[#1A56DB] transition-all cursor-pointer shadow-2xs"
              >
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Sign in with Google</span>
                </div>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                  Login
                </span>
              </button>
            ) : null}

            <Link
              href="/account"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2 text-sm font-bold text-gray-800 hover:text-[#1A56DB] flex items-center justify-between"
            >
              <span>{customer ? 'My Account & Orders' : 'My Account & Guest Access'}</span>
            </Link>
          </div>

          <div className="pt-4 border-t border-gray-100 flex flex-col gap-2.5">
            {!isApp && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setIsAppModalOpen(true);
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#1A56DB] hover:bg-[#1545B0] text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
              >
                <Smartphone className="w-4 h-4" />
                <span>Download Our App (APK)</span>
              </button>
            )}

            <a
              href={`https://wa.me/${getCleanWhatsAppNumber(siteSettings?.whatsapp)}?text=${encodeURIComponent(`Hello ${siteSettings?.siteName || 'Lapiez'}, I need quick support.`)}`}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#25D366] text-white font-bold text-xs shadow-xs"
            >
              <WhatsAppIcon variant="monochrome" className="w-4 h-4" />
              <span>WhatsApp Support</span>
            </a>
            <a
              href={`tel:${siteSettings?.phone || STORE_INFO.phone}`}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gray-100 text-gray-800 font-bold text-xs"
            >
              <Phone className="w-4 h-4" />
              <span>Call ({siteSettings?.phone || STORE_INFO.phone})</span>
            </a>
          </div>

        </div>
      )}

    </header>
  );
};
