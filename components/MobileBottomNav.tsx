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

  // Hide bottom tab bar on checkout, cart, and product detail pages where fixed action bars live
  if (pathname === '/checkout' || pathname === '/cart' || pathname.startsWith('/product/')) return null;

  return (
    <nav 
      aria-label="Mobile Bottom Navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-2 pt-1.5 grid grid-cols-5"
      style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom, 10px))' }}
    >
      <Link
        href="/"
        className={`flex flex-col items-center justify-center py-1 text-center transition-colors ${
          isHomeActive ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        <Home className="w-4.5 h-4.5" />
        <span className="text-[10.5px] mt-0.5 font-medium">Home</span>
      </Link>

      <Link
        href="/categories"
        className={`flex flex-col items-center justify-center py-1 text-center transition-colors ${
          isCategoriesActive ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        <LayoutGrid className="w-4.5 h-4.5" />
        <span className="text-[10.5px] mt-0.5 font-medium">Categories</span>
      </Link>

      <Link
        href="/shop"
        className={`flex flex-col items-center justify-center py-1 text-center transition-colors ${
          isSearchActive ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-900'
        }`}
        aria-label="Shop Catalog"
      >
        <Search className="w-4.5 h-4.5" />
        <span className="text-[10.5px] mt-0.5 font-medium">Shop</span>
      </Link>

      <Link
        href="/cart"
        onClick={() => setIsCartOpen(false)}
        className={`flex flex-col items-center justify-center py-1 text-center transition-colors ${
          isCartActive ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-900'
        }`}
        aria-label="Cart"
      >
        <div className="relative">
          <ShoppingCart className="w-4.5 h-4.5" />
          {cartCount > 0 && (
            <span className="absolute -top-1.5 -right-2 bg-[#2563EB] text-white text-[9px] font-bold min-w-4 h-4 px-1 rounded-full flex items-center justify-center">
              {cartCount > 99 ? '99+' : cartCount}
            </span>
          )}
        </div>
        <span className="text-[10.5px] mt-0.5 font-medium">Cart</span>
      </Link>

      <Link
        href="/account"
        className={`flex flex-col items-center justify-center py-1 text-center transition-colors ${
          isAccountActive ? 'text-[#2563EB]' : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        {customer?.user_metadata?.avatar_url ? (
          <img 
            src={customer.user_metadata.avatar_url} 
            alt="Account" 
            className="w-4.5 h-4.5 rounded-full object-cover border border-slate-200" 
          />
        ) : (
          <User className="w-4.5 h-4.5" />
        )}
        <span className="text-[10.5px] mt-0.5 font-medium">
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
