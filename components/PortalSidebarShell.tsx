'use client';

import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { BRAND_ASSETS } from '@/data/storeData';

export interface PortalNavItem {
  id: string;
  label: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number | string;
}

interface PortalSidebarShellProps {
  brandTitle: string;
  brandSubtitle: string;
  badgeText?: string;
  logoUrl?: string;
  navItems: PortalNavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  headerActions?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
}

export const PortalSidebarShell: React.FC<PortalSidebarShellProps> = ({
  brandTitle,
  brandSubtitle,
  badgeText,
  logoUrl = BRAND_ASSETS.LOGO_ICON_URL,
  navItems,
  activeNavId,
  onSelectNav,
  headerActions,
  sidebarFooter,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 font-sans">
      {/* Crisp White Executive Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-2xs">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              aria-label="Toggle Navigation Sidebar"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <div className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden shadow-2xs">
              <img src={logoUrl} alt="Lapiez" className="w-full h-full object-cover" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-black text-sm sm:text-base text-slate-900 tracking-tight truncate">
                  {brandTitle}
                </span>
                {badgeText && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#1A56DB] border border-blue-200 text-[10px] font-mono font-bold shrink-0">
                    {badgeText}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">{brandSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
        </div>
      </header>

      {/* Main White Sidebar + Workspace Layout */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col lg:flex-row gap-5 items-start">
        {/* Desktop White Left Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs sticky top-20 space-y-1.5">
          <div className="px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
            Navigation
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 transition-all cursor-pointer border ${
                  active
                    ? 'bg-blue-50 text-[#1A56DB] border-blue-200 shadow-2xs'
                    : 'bg-white text-slate-700 border-transparent hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#1A56DB] text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-extrabold truncate">{item.label}</span>
                    {item.subtitle && (
                      <span className="block text-[10.5px] text-slate-500 truncate">{item.subtitle}</span>
                    )}
                  </div>
                </div>
                {item.badge !== undefined && Number(item.badge) > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      active ? 'bg-[#1A56DB] text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}

          {sidebarFooter && (
            <div className="pt-3 mt-2 border-t border-slate-100">{sidebarFooter}</div>
          )}
        </aside>

        {/* Mobile Drawer / Strip */}
        <div className="lg:hidden w-full space-y-2">
          {mobileMenuOpen && (
            <div className="bg-white border border-slate-200 rounded-2xl p-2.5 shadow-sm space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNavId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs font-bold cursor-pointer ${
                      active ? 'bg-blue-50 text-[#1A56DB] border border-blue-200' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && Number(item.badge) > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 text-[10px] font-black">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Compact White Scrollable Nav Bar on Mobile */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNav(item.id)}
                  className={`px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1A56DB] text-white border-[#1A56DB]'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && Number(item.badge) > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Content Canvas */}
        <main className="flex-1 min-w-0 w-full space-y-5">{children}</main>
      </div>
    </div>
  );
};
