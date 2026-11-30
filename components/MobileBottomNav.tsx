'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  Home, Search, LayoutGrid, ShoppingCart, User
} from 'lucide-react';
import { useStore } from '../context/StoreContext';

const MobileBottomNavContent: React.FC = () => {
  const pathname = usePathname();
  const { cart, setIsCartOpen, customer, isCartOpen } = useStore();

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // Exact 1:1 route detection so each tab reliably lights up in vibrant orange
  const isHomeActive = pathname === '/';
  const isCategoriesActive = pathname.startsWith('/categories');
  const isSearchActive = pathname.startsWith('/shop') || pathname.startsWith('/product');
  const isCartActive = pathname.startsWith('/cart') || Boolean(isCartOpen);
  const isAccountActive = pathname.startsWith('/account') || pathname.startsWith('/portal-access') || pathname.startsWith('/auth');

  // Don't render on checkout page to avoid clutter during sensitive payment flow
  if (pathname === '/checkout') return null;

  return (
    <nav 
      aria-label="Mobile Bottom Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/98 backdrop-blur-md border-t border-[#E5E7EB] px-2 pt-1 flex items-end justify-between shadow-[0_-2px_14px_rgba(0,0,0,0.07)]"
      style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom, 10px))' }}
    >
      {/* 1. Home */}
      <Link
        href="/"
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isHomeActive
            ? 'text-[#EA580C]'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          <Home className={`w-5 h-5 ${isHomeActive ? 'stroke-[2.6] text-[#EA580C]' : 'stroke-[1.8]'}`} />
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isHomeActive ? 'font-black text-[#EA580C]' : 'font-medium'}`}>
          Home
        </span>
      </Link>

      {/* 2. Categories */}
      <Link
        href="/categories"
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isCategoriesActive
            ? 'text-[#EA580C]'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          <LayoutGrid className={`w-5 h-5 ${isCategoriesActive ? 'stroke-[2.6] text-[#EA580C]' : 'stroke-[1.8]'}`} />
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isCategoriesActive ? 'font-black text-[#EA580C]' : 'font-medium'}`}>
          Categories
        </span>
      </Link>

      {/* 3. CENTER ELEVATED ROUND SEARCH BUTTON */}
      <Link
        href="/shop"
        className="flex flex-col items-center justify-center flex-1 -mt-4 pb-0.5 relative z-50 group"
        aria-label="Search Catalog"
      >
        <div
          className={`relative w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 active:scale-90 ${
            isSearchActive
              ? 'bg-[#EA580C] text-white shadow-[0_6px_20px_rgba(234,88,12,0.4)] ring-4 ring-white'
              : 'bg-white text-[#1E293B] shadow-[0_4px_16px_rgba(0,0,0,0.12)] border border-gray-100 ring-4 ring-[#F1F5F9]'
          }`}
        >
          <Search className={`w-5.5 h-5.5 ${isSearchActive ? 'stroke-[2.8] text-white' : 'stroke-[2.2] text-[#1E293B]'}`} />
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isSearchActive ? 'font-black text-[#EA580C]' : 'font-medium text-[#64748B]'}`}>
          Search
        </span>
      </Link>

      {/* 4. Cart */}
      <Link
        href="/cart"
        onClick={() => setIsCartOpen(false)}
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isCartActive
            ? 'text-[#EA580C]'
            : 'text-[#64748B] hover:text-[#0F172A]'
        }`}
        aria-label="View Shopping Cart"
      >
        <div className="relative w-6 h-6 flex items-center justify-center">
          <ShoppingCart className={`w-5 h-5 ${isCartActive ? 'stroke-[2.6] text-[#EA580C]' : 'stroke-[1.8]'}`} />
          {cartCount > 0 && (
            <span className="absolute -top-1.5 -right-2 bg-[#EA580C] text-white text-[9px] font-extrabold min-w-4 h-4 px-1 rounded-full flex items-center justify-center shadow-xs">
              {cartCount > 99 ? '99+' : cartCount}
            </span>
          )}
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isCartActive ? 'font-black text-[#EA580C]' : 'font-medium'}`}>
          Cart
        </span>
      </Link>

      {/* 5. Login / Account */}
      <Link
        href="/account"
        className={`flex flex-col items-center justify-center flex-1 py-1 text-center transition-all active:scale-95 ${
          isAccountActive
            ? 'text-[#EA580C]'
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
            <User className={`w-5 h-5 ${isAccountActive ? 'stroke-[2.6] text-[#EA580C]' : 'stroke-[1.8]'}`} />
          )}
        </div>
        <span className={`text-[10px] mt-0.5 tracking-tight ${isAccountActive ? 'font-black text-[#EA580C]' : 'font-medium'}`}>
          {customer ? 'Account' : 'Login'}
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
