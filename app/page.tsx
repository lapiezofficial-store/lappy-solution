'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { TopBannerSlider } from '../components/TopBannerSlider';
import { CategoryGrid } from '../components/CategoryGrid';
import { ProductCard } from '../components/ProductCard';
import { BrandShowcase } from '../components/BrandShowcase';
import { useStore, CMSSection, isDemoProduct } from '../context/StoreContext';
import { Product } from '../data/products';

export default function Home() {
  const { products, homepageSections } = useStore();

  // Curated collections from live showroom database
  const trendingMonitors = useMemo(() => {
    return products.filter(p => p.name.toLowerCase().includes('monitor'));
  }, [products]);

  const trendingPrinters = useMemo(() => {
    return products.filter(p => (p.category || '').toLowerCase().includes('printer'));
  }, [products]);

  const trendingMemory = useMemo(() => {
    return products.filter(p => p.name.toLowerCase().includes('ram') || (p.category || '').toLowerCase().includes('storage') || (p.category || '').toLowerCase().includes('memory'));
  }, [products]);

  const trendingLaptops = useMemo(() => {
    return products.filter(p => (p.category || '').toLowerCase().includes('laptop'));
  }, [products]);

  const trendingCctv = useMemo(() => {
    return products.filter(p => (p.category || '').toLowerCase().includes('cctv') || (p.category || '').toLowerCase().includes('security'));
  }, [products]);

  // Mixed Trending showcasing Frontech Displays + Printers + RAM & Memory
  const defaultTrendingProducts = useMemo(() => {
    const monitors = trendingMonitors.slice(0, 3);
    const printers = trendingPrinters.slice(0, 3);
    const memory = trendingMemory.slice(0, 2);
    const combined = [...monitors, ...printers, ...memory];
    return combined.length > 0 ? combined.slice(0, 8) : products.slice(0, 8);
  }, [trendingMonitors, trendingPrinters, trendingMemory, products]);

  // Sorted list of active homepage sections
  const sortedSections = useMemo(() => {
    const getPriority = (key: string, originalPos: number) => {
      if (key === 'banners') return -30;
      if (key === 'categories') return -20;
      if (key === 'brands') return -10;
      return originalPos;
    };

    if (homepageSections && homepageSections.length > 0) {
      return [...homepageSections]
        .filter((s) => s.isVisible)
        .sort((a, b) => getPriority(a.sectionKey, a.position) - getPriority(b.sectionKey, b.position));
    }

    return [
      { sectionKey: 'banners', title: 'Banner Slider', position: 1, isVisible: true },
      { sectionKey: 'categories', title: 'Categories', position: 2, isVisible: true },
      { sectionKey: 'brands', title: 'Brands Showcase', position: 3, isVisible: true },
      { sectionKey: 'trending', title: 'Trending Products', position: 4, isVisible: true },
      { sectionKey: 'bestsellers', title: 'Best Sellers', position: 5, isVisible: true },
      { sectionKey: 'premium', title: 'Premium Segment', position: 6, isVisible: true },
      { sectionKey: 'refurbished_laptops', title: 'Refurbished Laptops & Printers', position: 7, isVisible: true },
      { sectionKey: 'cctv_spotlight', title: 'CCTV & Security Surveillance', position: 8, isVisible: true },
    ] as CMSSection[];
  }, [homepageSections]);

  // Helper to extract products assigned to a section or provide fallback
  const getSectionProducts = (sec: CMSSection, defaultFallback: Product[]): Product[] => {
    let ids: string[] = [];
    if (sec.productIds) {
      if (Array.isArray(sec.productIds)) {
        ids = sec.productIds;
      } else if (typeof sec.productIds === 'string') {
        try {
          ids = JSON.parse(sec.productIds);
        } catch {
          ids = [];
        }
      }
    }

    if (ids.length > 0) {
      const selected = ids
        .map((id) => products.find((p) => p.id === id && !isDemoProduct(p)))
        .filter(Boolean) as Product[];
      if (selected.length > 0) return selected;
    }
    return defaultFallback.filter(p => !isDemoProduct(p));
  };

  const renderSection = (sec: CMSSection) => {
    const key = sec.sectionKey;

    switch (key) {
      case 'banners':
        return <TopBannerSlider key="banners" />;

      case 'categories':
        return <CategoryGrid key="categories" />;

      // 1. TRENDING PRODUCTS SECTION
      case 'trending':
      case 'featured': {
        const trendingItems = getSectionProducts(sec, defaultTrendingProducts).filter(p => !isDemoProduct(p));
        if (trendingItems.length === 0) return null;
        return (
          <div key={sec.id || 'trending'} className="max-w-7xl mx-auto px-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4.5">
              <h2 className="text-[20px] sm:text-[26px] font-extrabold text-[#111827] tracking-tight">
                {sec.title || 'Trending Products'}
              </h2>

              <Link
                href="/shop"
                className="h-8.5 sm:h-9.5 px-4 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-[11.5px] sm:text-[12.5px] font-bold flex items-center gap-1.5 transition-colors w-fit shadow-xs flex-shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* Product Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {trendingItems.slice(0, 16).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        );
      }

      case 'bestsellers': {
        const bestSellerFiltered = products.filter(p => !isDemoProduct(p) && ((p.rating && p.rating >= 4.4) || p.featured)).slice(0, 8);
        const bestSellerFallback = bestSellerFiltered.length > 0 ? bestSellerFiltered : products.slice(0, 8);
        const bestsellerItems = getSectionProducts(sec, bestSellerFallback).filter(p => !isDemoProduct(p));
        if (bestsellerItems.length === 0) return null;
        return (
          <div key={sec.id || 'bestsellers'} className="max-w-7xl mx-auto px-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4.5">
              <h2 className="text-[20px] sm:text-[26px] font-extrabold text-[#111827] tracking-tight">
                {sec.title || 'Best Sellers'}
              </h2>

              <Link
                href="/shop?sort=bestseller"
                className="h-8.5 sm:h-9.5 px-4 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-[11.5px] sm:text-[12.5px] font-bold flex items-center gap-1.5 transition-colors w-fit shadow-xs flex-shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {bestsellerItems.slice(0, 16).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        );
      }

      // 3. PREMIUM SEGMENT SECTION
      case 'premium': {
        const premiumFiltered = products.filter(p => 
          !isDemoProduct(p) && (
            p.price >= 14000 || 
            p.name.toLowerCase().includes('200hz') || 
            p.name.toLowerCase().includes('165hz') ||
            p.name.toLowerCase().includes('gaming') ||
            p.name.toLowerCase().includes('curved')
          )
        ).slice(0, 8);
        const premiumFallback = premiumFiltered.length > 0 ? premiumFiltered : [...products].sort((a, b) => b.price - a.price).slice(0, 8);
        const premiumItems = getSectionProducts(sec, premiumFallback).filter(p => !isDemoProduct(p));
        if (premiumItems.length === 0) return null;
        return (
          <div key={sec.id || 'premium'} className="max-w-7xl mx-auto px-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4.5">
              <h2 className="text-[20px] sm:text-[26px] font-extrabold text-[#111827] tracking-tight">
                {sec.title || 'Premium Segment'}
              </h2>

              <Link
                href="/shop?cat=Computer%20Peripherals"
                className="h-8.5 sm:h-9.5 px-4 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-[11.5px] sm:text-[12.5px] font-bold flex items-center gap-1.5 transition-colors w-fit shadow-xs flex-shrink-0"
              >
                <span>Explore All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {premiumItems.slice(0, 16).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        );
      }

      // 4. REFURBISHED LAPTOPS & PRINTERS SECTION
      case 'refurbished_laptops': {
        const refCandidate = [
          ...trendingLaptops.filter(p => !isDemoProduct(p)).slice(0, 4),
          ...trendingPrinters.filter(p => !isDemoProduct(p)).slice(0, 4)
        ];
        const refurbishedFallback = refCandidate.length > 0 
          ? refCandidate 
          : products.filter(p => p.category === 'Laptops' || p.category === 'Printers').slice(0, 8).length > 0
          ? products.filter(p => p.category === 'Laptops' || p.category === 'Printers').slice(0, 8)
          : products.slice(0, 8);
        const refItems = getSectionProducts(sec, refurbishedFallback).filter(p => !isDemoProduct(p));
        if (refItems.length === 0) return null;
        return (
          <div key={sec.id || 'refurbished_laptops'} className="max-w-7xl mx-auto px-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4.5">
              <h2 className="text-[20px] sm:text-[26px] font-extrabold text-[#111827] tracking-tight">
                {sec.title || 'Refurbished Laptops & Printers'}
              </h2>

              <Link
                href="/shop?cat=Printers"
                className="h-8.5 sm:h-9.5 px-4 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-[11.5px] sm:text-[12.5px] font-bold flex items-center gap-1.5 transition-colors w-fit shadow-xs flex-shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {refItems.slice(0, 16).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        );
      }

      // CCTV SPOTLIGHT
      case 'cctv_spotlight': {
        const cctvFallback = trendingCctv.filter(p => !isDemoProduct(p)).slice(0, 8);
        const cctvItems = getSectionProducts(sec, cctvFallback).filter(p => !isDemoProduct(p));
        if (cctvItems.length === 0) return null;
        return (
          <div key={sec.id || 'cctv_spotlight'} className="max-w-7xl mx-auto px-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4.5">
              <h2 className="text-[20px] sm:text-[26px] font-extrabold text-[#111827] tracking-tight">
                {sec.title || 'CCTV & Security Surveillance'}
              </h2>

              <Link
                href="/shop?cat=CCTV%20%26%20Security"
                className="h-8.5 sm:h-9.5 px-4 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-[11.5px] sm:text-[12.5px] font-bold flex items-center gap-1.5 transition-colors w-fit shadow-xs flex-shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {cctvItems.slice(0, 16).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        );
      }

      // BRANDS SHOWCASE
      case 'brands':
        return <BrandShowcase key="brands" />;

      // GENERIC PRODUCT SECTION CREATED/EDITED BY ADMIN
      default: {
        const genericProducts = getSectionProducts(sec, products.slice(0, 8));
        if (genericProducts.length === 0) return null;
        return (
          <div key={sec.id || sec.sectionKey} className="max-w-7xl mx-auto px-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4.5">
              <div>
                {sec.badge && (
                  <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#1A56DB] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full mb-1">
                    {sec.badge}
                  </span>
                )}
                <h2 className="text-[20px] sm:text-[26px] font-extrabold text-[#111827] tracking-tight">
                  {sec.title}
                </h2>
                {sec.subtitle && (
                  <p className="text-xs sm:text-sm text-gray-500 mt-0.5 line-clamp-1">
                    {sec.subtitle}
                  </p>
                )}
              </div>

              <Link
                href="/shop"
                className="h-8.5 sm:h-9.5 px-4 rounded-lg bg-[#1A56DB] hover:bg-[#1E40AF] text-white text-[11.5px] sm:text-[12.5px] font-bold flex items-center gap-1.5 transition-colors w-fit shadow-xs flex-shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {genericProducts.slice(0, 16).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div className="space-y-6 sm:space-y-9 pb-20 sm:pb-14 bg-[#F1F3F6] overflow-x-hidden">
      {sortedSections.map((sec) => renderSection(sec))}
    </div>
  );
}
