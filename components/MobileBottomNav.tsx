'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { 
  Home, Search, LayoutGrid, ShoppingCart, User
} from 'lucide-react';
import { useStore } from '../context/StoreContext';

const MobileBottomNavContent: React.FC = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { cart, setIsCartOpen, customer, isCartOpen } = useStore();

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleSearchClick = () => {
    // Check if catalog search input exists on /shop
    const catalogSearch = document.getElementById('catalog-search-input') as HTMLInputElement | null;
    // Check if global mobile header search input exists
    const headerSearch = document.getElementById('mobile-header-search-input') as HTMLInputElement | null;

    if (catalogSearch) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => {
        catalogSearch.focus();
      }, 150);
    } else if (headerSearch) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => {
        headerSearch.focus();
      }, 150);
    } else {
      router.push('/shop?focus=search');
    }
  };

  const catParam = searchParams?.get('cat') || searchParams?.get('category');
  const searchParam = searchParams?.get('search') || searchParams?.get('focus');

  // Exact route detection so the active tab indicator never gets stuck
  const isHomeActive = pathname === '/';
  const isCategoriesActive = pathname.startsWith('/categories') || (pathname.startsWith('/shop') && Boolean(catParam));
  const isSearchActive = !isCategoriesActive && (Boolean(searchParam) || (pathname.startsWith('/shop') && !catParam));
  const isCartActive = Boolean(isCartOpen);
  const isAccountActive = pathname.startsWith('/account');

  // Don't render on checkout page to avoid clutter during sensitive payment flow
  if (pathname === '/checkout') return null;

  return (
    <nav 
      aria-label="Mobile Bottom Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/98 backdrop-blur-md border-t border-[#E5E7EB] px-2 pt-1 flex items-end justify-between shadow-[0_-2px_14px_rgba(0,0,0,0.07)]"
      style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom, 12px))' }}
    >
      {/* 1. Home */}
      <Link
        href="/"
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isHomeActive
            ? 'text-[#EA580C] font-extrabold'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          <Home className={`w-5 h-5 ${isHomeActive ? 'stroke-[2.5] text-[#EA580C]' : 'stroke-[1.8]'}`} />
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isHomeActive ? 'font-bold text-[#EA580C]' : 'font-medium'}`}>
          Home
        </span>
      </Link>

      {/* 2. Categories (Dedicated /categories Explorer page) */}
      <Link
        href="/categories"
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isCategoriesActive
            ? 'text-[#EA580C] font-extrabold'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          <LayoutGrid className={`w-5 h-5 ${isCategoriesActive ? 'stroke-[2.5] text-[#EA580C]' : 'stroke-[1.8]'}`} />
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isCategoriesActive ? 'font-bold text-[#EA580C]' : 'font-medium'}`}>
          Categories
        </span>
      </Link>

      {/* 3. CENTER ELEVATED ROUND SEARCH BUTTON (Matching Reference Image 1) */}
      <div className="flex flex-col items-center justify-center flex-1 -mt-5 pb-0.5 relative z-50">
        <button
          type="button"
          onClick={handleSearchClick}
          aria-label="Search Products"
          className={`relative w-13 h-13 rounded-full flex items-center justify-center cursor-pointer transition-all duration-200 active:scale-90 ${
            isSearchActive
              ? 'bg-[#EA580C] text-white shadow-[0_6px_20px_rgba(234,88,12,0.4)] ring-4 ring-white'
              : 'bg-white text-[#1E293B] shadow-[0_4px_16px_rgba(0,0,0,0.12)] border border-gray-100 ring-4 ring-[#F1F5F9]'
          }`}
        >
          <Search className={`w-6 h-6 ${isSearchActive ? 'stroke-[2.6] text-white' : 'stroke-[2.2] text-[#1E293B]'}`} />
        </button>
      </div>

      {/* 4. Cart */}
      <button
        type="button"
        onClick={() => setIsCartOpen(true)}
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 cursor-pointer ${
          isCartActive
            ? 'text-[#EA580C] font-extrabold'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
        aria-label="View Shopping Cart"
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          <ShoppingCart className={`w-5 h-5 ${isCartActive ? 'stroke-[2.5] text-[#EA580C]' : 'stroke-[1.8]'}`} />
          {cartCount > 0 && (
            <span className="absolute -top-1.5 -right-2 bg-[#EA580C] text-white text-[9px] font-extrabold min-w-4 h-4 px-1 rounded-full flex items-center justify-center shadow-xs">
              {cartCount > 99 ? '99+' : cartCount}
            </span>
          )}
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isCartActive ? 'font-bold text-[#EA580C]' : 'font-medium'}`}>
          Cart
        </span>
      </button>

      {/* 5. Account / Customer */}
      <Link
        href="/account"
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isAccountActive
            ? 'text-[#EA580C] font-extrabold'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          {customer?.user_metadata?.avatar_url ? (
            <img 
              src={customer.user_metadata.avatar_url} 
              alt="Account" 
              className={`w-5 h-5 rounded-full object-cover border ${isAccountActive ? 'border-[#EA580C] ring-2 ring-[#EA580C]/20' : 'border-gray-300'}`} 
            />
          ) : (
            <User className={`w-5 h-5 ${isAccountActive ? 'stroke-[2.5] text-[#EA580C]' : 'stroke-[1.8]'}`} />
          )}
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isAccountActive ? 'font-bold text-[#EA580C]' : 'font-medium'}`}>
          Account
        </span>
      </Link>
    </nav>
  );
};

export const MobileBottomNav: React.FC = () => {
  return (
    <Suspense fallback={null}>
      <MobileBottomNavContent />
    </Suspense>
  );
};
