'use client';

import React, { useState, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  ChevronLeft, Search, Layers, ArrowRight, ShoppingBag, 
  Package, Check, Tag, Laptop, Shield, Printer, 
  HardDrive, Cpu, Mouse, SlidersHorizontal
} from 'lucide-react';
import { useStore, CMSCategory, CMSSubcategory } from '../../context/StoreContext';
import { CATEGORIES, Category } from '../../data/categories';

// Category fallback icon mapping
function getCategoryIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('laptop') && !n.includes('part') && !n.includes('spare')) return Laptop;
  if (n.includes('part') || n.includes('spare') || n.includes('adapter') || n.includes('battery')) return Cpu;
  if (n.includes('peripheral') || n.includes('mouse') || n.includes('keyboard')) return Mouse;
  if (n.includes('printer') || n.includes('toner') || n.includes('ink')) return Printer;
  if (n.includes('cctv') || n.includes('security')) return Shield;
  if (n.includes('storage') || n.includes('memory') || n.includes('ssd')) return HardDrive;
  return Layers;
}

// Subcategory image fallback mapping
function resolveSubcategoryImage(
  sub: { name: string; image?: string; imageUrl?: string },
  cat: { name: string; image?: string; imageUrl?: string },
  products: any[]
): string {
  if (sub.imageUrl && sub.imageUrl.trim() !== '') return sub.imageUrl;
  if (sub.image && sub.image.trim() !== '') return sub.image;

  // Search matching product in this subcategory
  const matchingProd = products.find(p => 
    (p.category?.toLowerCase() === cat.name.toLowerCase()) &&
    (p.subcategory?.toLowerCase() === sub.name.toLowerCase() || sub.name.toLowerCase().includes(p.subcategory?.toLowerCase() || '---'))
  );
  if (matchingProd) {
    if (Array.isArray(matchingProd.images) && matchingProd.images.length > 0 && matchingProd.images[0]) {
      return matchingProd.images[0];
    }
    if (matchingProd.image) return matchingProd.image;
  }

  // Keyword-based fallback images
  const sName = sub.name.toLowerCase();
  if (sName.includes('battery')) return '/images/categories/laptop-batteries.png';
  if (sName.includes('adapt') || sName.includes('charger')) return '/images/categories/laptop-adapters.png';
  if (sName.includes('keyboard')) return '/images/categories/laptop-keyboard.png';
  if (sName.includes('screen') || sName.includes('panel') || sName.includes('display')) return '/images/categories/laptop-screen.png';
  if (sName.includes('mouse')) return '/images/categories/mouse.png';
  if (sName.includes('ssd') || sName.includes('hard disk') || sName.includes('storage')) return '/images/categories/laptop-ssd.png';
  if (sName.includes('cable') || sName.includes('connector')) return '/images/categories/cables-and-connectors.png';
  if (sName.includes('webcam') || sName.includes('camera')) return '/images/categories/web-cams.png';
  if (sName.includes('headset') || sName.includes('speaker') || sName.includes('soundbar')) return '/images/categories/headsets.png';

  // Fallback to parent category image or placeholder
  return cat.image || cat.imageUrl || '/images/product-placeholder.svg';
}

function CategoriesExplorerContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { categories: cmsCategories, products } = useStore();

  const [searchFilter, setSearchFilter] = useState('');

  // 1. Prepare all parent categories
  const categoriesList = useMemo(() => {
    const raw = (Array.isArray(cmsCategories) && cmsCategories.length > 0)
      ? cmsCategories
      : CATEGORIES;

    return raw
      .filter((c: any) => c.status !== 'inactive' && !c.parentId)
      .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0));
  }, [cmsCategories]);

  // Calculate real product counts per category
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cat of categoriesList) {
      const matchCount = products.filter(p => 
        p.category?.toLowerCase() === cat.name.toLowerCase() ||
        p.category?.toLowerCase() === cat.slug?.toLowerCase()
      ).length;
      counts[cat.id] = matchCount;
    }
    return counts;
  }, [categoriesList, products]);

  // Selected Category (from URL query ?cat=... or default to first category)
  const initialCatParam = searchParams.get('cat') || searchParams.get('category');
  const [selectedCatId, setSelectedCatId] = useState<string>(() => {
    if (initialCatParam) {
      const found = categoriesList.find(c => 
        c.name.toLowerCase() === initialCatParam.toLowerCase() ||
        c.slug.toLowerCase() === initialCatParam.toLowerCase()
      );
      if (found) return found.id;
    }
    return categoriesList[0]?.id || '';
  });

  // Active selected category
  const selectedCategory = useMemo(() => {
    return categoriesList.find(c => c.id === selectedCatId) || categoriesList[0] || null;
  }, [categoriesList, selectedCatId]);

  // Subcategories of selected category
  const subcategories = useMemo(() => {
    if (!selectedCategory) return [];
    const subs = selectedCategory.subcategories || [];
    if (searchFilter.trim() === '') return subs;
    
    const q = searchFilter.toLowerCase();
    return subs.filter(s => s.name.toLowerCase().includes(q));
  }, [selectedCategory, searchFilter]);

  // Products belonging to the selected category (for direct fallback if no subs, or preview)
  const categoryProducts = useMemo(() => {
    if (!selectedCategory) return [];
    return products.filter(p => 
      p.category?.toLowerCase() === selectedCategory.name.toLowerCase() ||
      p.category?.toLowerCase() === selectedCategory.slug?.toLowerCase()
    );
  }, [selectedCategory, products]);

  // Filtered categories for left rail when search is typed
  const filteredCategories = useMemo(() => {
    if (!searchFilter.trim()) return categoriesList;
    const q = searchFilter.toLowerCase();
    return categoriesList.filter(c => 
      c.name.toLowerCase().includes(q) ||
      (c.subcategories && c.subcategories.some(s => s.name.toLowerCase().includes(q)))
    );
  }, [categoriesList, searchFilter]);

  return (
    <div className="h-[calc(100dvh-60px)] md:h-screen bg-[#F8FAFC] flex flex-col overflow-hidden">
      {/* Top Header / App Bar */}
      <header className="flex-shrink-0 z-30 bg-white border-b border-gray-200 shadow-2xs h-[52px] flex items-center">
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Back button & Title */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => router.back()}
              className="p-1.5 -ml-1 text-gray-700 hover:text-black hover:bg-gray-100 rounded-full transition-colors active:scale-90"
              aria-label="Go Back"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.4]" />
            </button>
            <div>
              <h1 className="text-[17px] sm:text-xl font-black text-gray-900 tracking-tight leading-none">
                All Categories
              </h1>
              <p className="text-[11px] text-gray-500 font-medium hidden sm:block mt-0.5">
                Explore {categoriesList.length} hardware categories & showroom spares
              </p>
            </div>
          </div>

          {/* Quick Search inside Categories */}
          <div className="relative flex-1 max-w-[200px] sm:max-w-xs">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search category..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full bg-[#F1F5F9] border border-gray-200 rounded-xl pl-8 pr-7 py-1.5 text-xs text-gray-900 placeholder-gray-400 focus:bg-white focus:outline-none focus:border-[#1A56DB] shadow-2xs transition-all"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs p-0.5"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Two-Column Split Explorer View (Reference Image 2) */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex overflow-hidden min-h-0">
        
        {/* LEFT RAIL: Vertical Categories List */}
        <aside 
          aria-label="Category Rail"
          className="w-[96px] sm:w-[110px] md:w-56 flex-shrink-0 bg-[#F1F5F9]/80 border-r border-gray-200 overflow-y-auto overscroll-contain select-none divide-y divide-gray-200/50 pb-20 touch-pan-y"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {filteredCategories.map((cat) => {
            const isSelected = selectedCategory?.id === cat.id;
            const count = categoryCounts[cat.id] ?? 0;
            const IconComponent = getCategoryIcon(cat.name);
            const imageSrc = cat.image || cat.imageUrl;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCatId(cat.id);
                  // Update URL param without full reload
                  const url = new URL(window.location.href);
                  url.searchParams.set('cat', cat.name);
                  window.history.replaceState({}, '', url.toString());
                }}
                className={`relative w-full py-3 px-1.5 flex flex-col items-center justify-center text-center transition-all cursor-pointer active:scale-95 ${
                  isSelected
                    ? 'bg-white shadow-xs font-bold text-gray-900'
                    : 'bg-transparent hover:bg-white/60 text-[#475569] font-medium'
                }`}
              >
                {/* Active Indicator: Vertical Solid Red Bar on Left Edge (Reference Image 2) */}
                {isSelected && (
                  <span 
                    className="absolute left-0 top-1 bottom-1 w-[4px] bg-[#EF4444] rounded-r-md shadow-xs" 
                    aria-hidden="true"
                  />
                )}

                {/* Category Thumbnail */}
                <div className={`w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center p-1 mb-1.5 transition-all ${
                  isSelected 
                    ? 'bg-white border border-gray-200 shadow-xs' 
                    : 'bg-white/80 border border-gray-100'
                }`}>
                  {imageSrc ? (
                    <img
                      src={imageSrc}
                      alt={cat.name}
                      className="max-h-full max-w-full object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <IconComponent className={`w-5 h-5 ${isSelected ? 'text-[#EF4444]' : 'text-gray-500'}`} />
                  )}
                </div>

                {/* Category Name & Count: e.g. Electricals(20) / Computer Peripherals(35) */}
                <span className={`text-[10px] sm:text-[11.5px] leading-tight line-clamp-2 px-0.5 tracking-tight ${
                  isSelected ? 'font-black text-gray-900' : 'font-medium text-[#475569]'
                }`}>
                  {cat.name}({count})
                </span>
              </button>
            );
          })}
        </aside>

        {/* RIGHT CONTENT PANE: Category Header & 2-Column Subcategories Grid */}
        <main 
          className="flex-1 bg-white overflow-y-auto overscroll-contain p-3 sm:p-5 flex flex-col justify-between pb-24 touch-pan-y"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div>
            {selectedCategory ? (
              <>
                {/* Header at Top of Pane: Category Name + Total Count in Parentheses */}
                <div className="flex items-center justify-between pb-3 border-b border-gray-100 gap-2">
                  <div>
                    <h2 className="text-[16px] sm:text-[22px] font-black text-gray-900 tracking-tight leading-tight">
                      {selectedCategory.name} ({categoryCounts[selectedCategory.id] ?? 0})
                    </h2>
                    <p className="text-[11px] sm:text-xs text-gray-500 mt-0.5 line-clamp-1">
                      {selectedCategory.shortDesc || `Explore genuine ${selectedCategory.name} products and spares.`}
                    </p>
                  </div>

                  <Link
                    href={`/shop?cat=${encodeURIComponent(selectedCategory.name)}`}
                    className="flex-shrink-0 text-[11px] sm:text-xs font-bold text-[#1A56DB] hover:text-[#1E40AF] hover:underline flex items-center gap-1 py-1 px-2.5 rounded-lg bg-blue-50/80 hover:bg-blue-100 transition-colors"
                  >
                    <span>View All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {/* 2-COLUMN SUBCATEGORIES GRID (Matching Reference Image 2) */}
                {subcategories && subcategories.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 mt-3">
                    {subcategories.map((sub) => {
                      const subImg = resolveSubcategoryImage(sub, selectedCategory, products);
                      
                      // Count products in this subcategory
                      const subProductCount = products.filter(p => 
                        (p.category?.toLowerCase() === selectedCategory.name.toLowerCase() || p.category?.toLowerCase() === selectedCategory.slug?.toLowerCase()) &&
                        (p.subcategory?.toLowerCase() === sub.name.toLowerCase() || sub.name.toLowerCase().includes(p.subcategory?.toLowerCase() || '---'))
                      ).length;

                      // Display badge text: count (e.g. 2460 in reference image) or starting price
                      const badgeText = subProductCount > 0 
                        ? `${subProductCount} Available` 
                        : (sub.startingPrice ? `${sub.startingPrice}` : 'In Stock');

                      return (
                        <Link
                          key={sub.id || sub.slug}
                          href={`/shop?cat=${encodeURIComponent(selectedCategory.name)}&sub=${encodeURIComponent(sub.name)}`}
                          className="group bg-white rounded-xl border border-gray-200/90 hover:border-[#1A56DB] p-2 sm:p-3 flex flex-col justify-between items-center text-center transition-all duration-150 hover:shadow-md active:scale-[0.98] cursor-pointer shadow-2xs"
                        >
                          {/* Image Box */}
                          <div className="w-full h-24 sm:h-28 bg-[#F8FAFC] rounded-lg p-1.5 flex items-center justify-center relative overflow-hidden group-hover:bg-blue-50/40 transition-colors">
                            <img
                              src={subImg}
                              alt={sub.name}
                              className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                            />
                          </div>

                          {/* Dark Pill Badge with Count / Icon (Reference Image 2) */}
                          <div className="mt-2 bg-[#334155]/95 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center justify-center gap-1 shadow-2xs">
                            <Package className="w-3 h-3 text-gray-300" />
                            <span>{badgeText}</span>
                          </div>

                          {/* Subcategory Name */}
                          <h3 className="mt-1.5 text-[11.5px] sm:text-[13px] font-bold text-gray-900 group-hover:text-[#1A56DB] line-clamp-2 leading-tight">
                            {sub.name}
                          </h3>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  /* Fallback when category has no subcategories (e.g. Refurbished, Battery) -> Display category products */
                  <div className="mt-3 space-y-4">
                    {categoryProducts.length > 0 ? (
                      <div>
                        <p className="text-xs font-semibold text-gray-500 mb-2.5">
                          Products in {selectedCategory.name}:
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-4">
                          {categoryProducts.slice(0, 12).map((prod) => (
                            <Link
                              key={prod.id}
                              href={`/product/${prod.slug || prod.id}`}
                              className="group bg-white rounded-xl border border-gray-200/90 hover:border-[#1A56DB] p-2.5 flex flex-col justify-between transition-all hover:shadow-md active:scale-[0.98]"
                            >
                              <div className="w-full h-24 bg-gray-50 rounded-lg p-1 flex items-center justify-center">
                                <img
                                  src={prod.images?.[0] || prod.image || '/images/product-placeholder.svg'}
                                  alt={prod.name}
                                  className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform"
                                  loading="lazy"
                                />
                              </div>
                              <div className="mt-2 bg-[#334155] text-white text-[10px] font-bold px-2 py-0.5 rounded-md self-center">
                                ₹{prod.price?.toLocaleString('en-IN')}
                              </div>
                              <h4 className="mt-1 text-xs font-bold text-gray-900 line-clamp-2 text-center group-hover:text-[#1A56DB]">
                                {prod.name}
                              </h4>
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="py-12 text-center">
                        <Package className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                        <p className="text-sm font-bold text-gray-700">
                          Showroom Inventory Updating
                        </p>
                        <p className="text-xs text-gray-400 mt-1 max-w-xs mx-auto">
                          New stocks for {selectedCategory.name} are being cataloged by our showroom team.
                        </p>
                        <Link
                          href="/shop"
                          className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2 bg-[#1A56DB] text-white rounded-xl hover:bg-[#1E40AF] transition-colors"
                        >
                          <span>Explore All Shop Items</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="py-16 text-center text-gray-500">
                <p>No category selected</p>
              </div>
            )}
          </div>

          {/* Bottom Action Banner for Selected Category */}
          {selectedCategory && (
            <div className="mt-6 pt-4 border-t border-gray-100">
              <Link
                href={`/shop?cat=${encodeURIComponent(selectedCategory.name)}`}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/80 hover:border-blue-400 flex items-center justify-between transition-all group"
              >
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#1A56DB]" />
                  <span className="text-xs font-bold text-gray-900 group-hover:text-[#1A56DB]">
                    Browse all {categoryCounts[selectedCategory.id] ?? 0} {selectedCategory.name} in Shop
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-[#1A56DB] group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default function CategoriesPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[70vh] flex items-center justify-center bg-[#F8FAFC]">
        <div className="flex flex-col items-center gap-2">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#1A56DB]"></div>
          <span className="text-xs font-medium text-gray-500">Loading Categories...</span>
        </div>
      </div>
    }>
      <CategoriesExplorerContent />
    </Suspense>
  );
}
