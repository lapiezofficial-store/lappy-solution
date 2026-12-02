'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, Home, ShoppingBag, AlertTriangle, Shield } from 'lucide-react';
import { WhatsAppIcon } from '../components/WhatsAppIcon';
import { STORE_INFO, getCleanWhatsAppNumber } from '../data/storeData';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [pathname, setPathname] = useState('');

  useEffect(() => {
    console.error('App Router Caught Error:', error);
    if (typeof window !== 'undefined') {
      setPathname(window.location.pathname || '');
    }
  }, [error]);

  const isOpsPortal =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/manager') ||
    pathname.startsWith('/staff') ||
    pathname.startsWith('/rider');

  const opsHomeHref = pathname.startsWith('/admin')
    ? '/admin'
    : pathname.startsWith('/manager')
    ? '/manager'
    : pathname.startsWith('/staff')
    ? '/staff'
    : pathname.startsWith('/rider')
    ? '/rider'
    : '/';

  const handleWhatsApp = () => {
    const waNumber = getCleanWhatsAppNumber(STORE_INFO.whatsapp);
    const text = `Hello Lapiez Support, I encountered a temporary error on ${pathname || 'the store'}:\n"${error?.message || 'Error loading page'}"\nPlease assist.`;
    window.open(`https://wa.me/${waNumber}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center p-4 bg-[#F8FAFC]">
      <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl shadow-xl p-6 sm:p-8 text-center animate-in fade-in duration-200">
        {/* Warning Icon Badge */}
        <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto mb-5 shadow-xs">
          <AlertTriangle className="w-8 h-8 stroke-[2.2]" />
        </div>

        <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight mb-2">
          Something went wrong
        </h2>

        <p className="text-xs sm:text-sm text-gray-500 mb-4 leading-relaxed">
          {isOpsPortal
            ? 'This console section encountered a temporary runtime glitch. Reload the view or return to your portal dashboard.'
            : 'The requested product or catalog view encountered a temporary glitch. You can reload this view or return to our live showroom inventory.'}
        </p>

        {error?.message && (
          <div className="mb-5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-600 break-all">
            {error.message}
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-2.5">
          <button
            onClick={() => reset()}
            className="w-full h-11 rounded-xl bg-[#1A56DB] hover:bg-[#1E40AF] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Reload This Page</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            {isOpsPortal ? (
              <a
                href={opsHomeHref}
                className="h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Reload Portal</span>
              </a>
            ) : (
              <Link
                href="/"
                className="h-10 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Back Home</span>
              </Link>
            )}

            <Link
              href={isOpsPortal ? '/' : '/shop'}
              className="h-10 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#1A56DB] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors border border-blue-200"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{isOpsPortal ? 'Open Store' : 'Browse Shop'}</span>
            </Link>
          </div>

          <button
            onClick={handleWhatsApp}
            className="w-full h-9 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <WhatsAppIcon className="w-4 h-4" />
            <span>Contact Garhwa Helpdesk</span>
          </button>
        </div>

        {error?.digest && (
          <p className="mt-4 text-[10px] font-mono text-gray-400">
            Error Ref: {error.digest}
          </p>
        )}
      </div>
    </div>
  );
}
