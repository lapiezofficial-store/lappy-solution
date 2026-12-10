'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Product } from '../data/products';
import {
  STORE_INFO,
  BRAND_ASSETS,
  normalizeBrandLogo,
  INITIAL_ORDERS,
  INITIAL_LEADS,
  LAPIEZ_STORES,
  StoreLocation,
} from '../data/storeData';
import {
  computeDeliveryFeeFromSettings,
  DeliveryFeeCalculationResult,
} from '../lib/deliveryCalculator';
import { CartItem } from '../components/CartDrawer';
import {
  Invoice,
  InvoiceSettings,
  DEFAULT_INVOICE_SETTINGS,
  buildInvoiceFromOrder,
  formatInvoiceNumber
} from '../lib/invoiceUtils';
import { supabase, signOutCustomer, User } from '../lib/supabase';
import { Coupon, INITIAL_COUPONS, calculateCouponDiscount } from '../data/coupons';
import { CMSBrand, DEFAULT_BRANDS, BrandsCarouselConfig, DEFAULT_BRANDS_CAROUSEL_CONFIG } from '../data/brands';
import { CATEGORIES } from '../data/categories';
import { INITIAL_BANNERS, encodeBannerConfig, decodeBannerConfig } from '../data/banners';
import { adminFetch, broadcastCmsUpdate, subscribeToCmsUpdates } from '../lib/adminApi';
import { playCustomerUpdateSound, triggerDesktopNotification } from '../lib/soundAlert';

export interface CMSSubcategory {
  id: string;
  name: string;
  slug: string;
  image?: string;
  imageUrl?: string;
  parentId?: string | null;
  startingPrice?: string | null;
  position?: number;
  status?: string;
  itemCount?: number;
}

export interface CMSCategory {
  id: string;
  name: string;
  slug: string;
  image: string;
  imageUrl?: string;
  href?: string;
  startingPrice?: string | null;
  position?: number;
  status?: string;
  parentId?: string | null;
  title?: string;
  shortDesc?: string;
  iconName?: string;
  subcategories?: CMSSubcategory[];
}

export type { Coupon, CMSBrand, BrandsCarouselConfig };
export { DEFAULT_BRANDS_CAROUSEL_CONFIG };


export interface SiteSettings {
  siteName: string;
  tagline: string;
  logo: string;
  favicon: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  timings: string;
  announcementText: string;
  maintenanceMode: boolean;
  facebookUrl?: string;
  instagramUrl?: string;
  youtubeUrl?: string;
  twitterUrl?: string;
  googleMapsUrl?: string;
}

export interface PaymentMethodsConfig {
  enableUPI: boolean;
  enableBankTransfer: boolean;
  enableStorePickup: boolean;
  enableCOD: boolean;
}

export const DEFAULT_PAYMENT_METHODS_CONFIG: PaymentMethodsConfig = {
  enableUPI: true,
  enableBankTransfer: true,
  enableStorePickup: true,
  enableCOD: true,
};

export interface ThemeSettings {
  primaryColor: string;
  secondaryColor: string;
  dealColor: string;
  canvasBg: string;
  fontFamily: string;
  borderRadius: string;
}

export interface BankAccount {
  id: string;
  accountHolderName: string;
  bankName: string;
  branch: string;
  accountNumber: string;
  ifscCode: string;
  accountType?: 'Current' | 'Savings';
  upiId?: string;
  isPrimary: boolean;
  status: 'active' | 'inactive';
  createdAt: string;
}

export const DEFAULT_BANK_ACCOUNTS: BankAccount[] = [
  {
    id: 'bank-union-01',
    accountHolderName: 'lappy solutions',
    bankName: 'Union Bank of India',
    branch: 'GARHWA',
    accountNumber: '638301010050261',
    ifscCode: 'UBIN0563838',
    accountType: 'Current',
    upiId: 'lappy.solution@ybl',
    isPrimary: true,
    status: 'active',
    createdAt: '2026-01-01T00:00:00.000Z'
  }
];

export interface PaymentSettings {
  upiId: string;
  upiName: string;
  codEnabled: boolean;
  gstRate: number;
  gstin: string;
  bankAccountsJson?: string;
}

export interface CMSBanner {
  id: string;
  title: string;
  titleHighlight?: string;
  subtitle?: string;
  badge?: string;
  desktopImage: string;
  mobileImage?: string;
  buttonText: string;
  buttonUrl: string;
  whatsappMsg?: string;
  bgGradient: string;
  position: number;
  status: string;
  targetDevice?: 'all' | 'desktop' | 'mobile';
  bannerType?: 'full_image' | 'custom_layout';
  fullBleedImage?: boolean;
}

export interface CMSSection {
  id: string;
  sectionKey: string;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  productIds?: string | string[] | null;
  position: number;
  isVisible: boolean;
}

export const DEFAULT_HOMEPAGE_SECTIONS: CMSSection[] = [
  { id: 'sec-1', sectionKey: 'banners', title: 'Banner Slider', position: 1, isVisible: true },
  { id: 'sec-2', sectionKey: 'categories', title: 'Categories', position: 2, isVisible: true },
  { id: 'sec-3', sectionKey: 'brands', title: 'Brands Showcase', position: 3, isVisible: true },
  { id: 'sec-4', sectionKey: 'trending', title: 'Trending Products', position: 4, isVisible: true },
  { id: 'sec-5', sectionKey: 'bestsellers', title: 'Best Sellers', position: 5, isVisible: true },
  { id: 'sec-6', sectionKey: 'premium', title: 'Premium Segment', position: 6, isVisible: true },
  { id: 'sec-7', sectionKey: 'refurbished_laptops', title: 'Refurbished Laptops & Printers', position: 7, isVisible: true },
  { id: 'sec-8', sectionKey: 'cctv_spotlight', title: 'CCTV & Security Surveillance', position: 8, isVisible: true },
];

export interface CMSCustomPage {
  id: string;
  slug: string;
  title: string;
  content: string;
  metaTitle?: string | null;
  metaDesc?: string | null;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CMSBlogPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  coverImage: string;
  category: string;
  author: string;
  readTime: string;
  tags?: string | null;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerDeliveryLocation {
  area: string;
  city: string;
  pincode: string;
  landmark?: string;
  fullAddress?: string;
  distanceKm: number;
  distanceSlab: string;
  deliveryFee: number;
  lat?: number;
  lng?: number;
  updatedAt?: string;
  isConfirmed?: boolean;
}

interface StoreContextType {
  products: Product[];
  cart: CartItem[];
  wishlistIds: string[];
  orders: any[];
  leads: any[];
  siteSettings: SiteSettings;
  themeSettings: ThemeSettings;
  paymentSettings: PaymentSettings;
  paymentMethodsConfig: PaymentMethodsConfig;
  bankAccounts: BankAccount[];
  addBankAccount: (account: Omit<BankAccount, 'id' | 'createdAt'>) => Promise<BankAccount>;
  updateBankAccount: (id: string, updates: Partial<BankAccount>) => Promise<boolean>;
  deleteBankAccount: (id: string) => Promise<boolean>;
  setPrimaryBankAccount: (id: string) => Promise<boolean>;
  banners: CMSBanner[];
  homepageSections: CMSSection[];
  customPages: CMSCustomPage[];
  blogPosts: CMSBlogPost[];
  invoices: Invoice[];
  invoiceSettings: InvoiceSettings;
  selectedProduct: Product | null;
  setSelectedProduct: (p: Product | null) => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  isAccountOpen: boolean;
  setIsAccountOpen: (open: boolean) => void;
  isAppModalOpen: boolean;
  setIsAppModalOpen: (open: boolean) => void;
  customerLocation: CustomerDeliveryLocation | null;
  setCustomerDeliveryLocation: (location: any) => void;
  deliverySettings: any;
  deliveryFee: number;
  deliveryQuote: DeliveryFeeCalculationResult;
  updateDeliverySettingsInStore: (settings: any) => Promise<boolean>;
  accountTab: 'orders' | 'cart' | 'wishlist';
  setAccountTab: (tab: 'orders' | 'cart' | 'wishlist') => void;
  toast: string | null;
  showToast: (msg: string) => void;
  addToCart: (p: Product, qty?: number, variant?: { id: string; name: string; price?: number | null }) => void;
  updateQuantity: (id: string, qty: number, variantId?: string) => void;
  removeFromCart: (id: string, variantId?: string) => void;
  clearCart: () => void;
  toggleWishlist: (p: Product) => void;
  placeOrder: (order: any) => Promise<Invoice>;
  createLead: (lead: any) => void;
  updateProducts: (prods: Product[]) => void;
  updateOrders: (ords: any[]) => void;
  fetchOrders: () => Promise<any[]>;
  updateLeads: (lds: any[]) => void;
  updateSiteSettings: (settings: Partial<SiteSettings>) => Promise<void>;
  updateThemeSettings: (theme: Partial<ThemeSettings>) => Promise<void>;
  updatePaymentSettings: (payment: Partial<PaymentSettings>) => Promise<void>;
  updatePaymentMethodsConfig: (config: Partial<PaymentMethodsConfig>) => Promise<void>;
  updateStoreAndPaymentSettings: (site: Partial<SiteSettings>, payment: Partial<PaymentSettings>, methodsConfig?: Partial<PaymentMethodsConfig>) => Promise<void>;
  updateInvoiceSettings: (settings: Partial<InvoiceSettings>) => void;
  createInvoiceFromOrder: (order: any, buyerGstin?: string, isInterstate?: boolean) => Invoice;
  createManualInvoice: (invoice: Partial<Invoice>) => Invoice;
  updateInvoice: (invoice: Invoice) => void;
  deleteInvoice: (id: string) => void;
  getInvoiceById: (idOrNumber: string) => Invoice | undefined;
  getInvoiceByOrderId: (orderId: string) => Invoice | undefined;
  updateBanners: (banners: CMSBanner[]) => Promise<void>;
  addBanner: (banner: Partial<CMSBanner>) => Promise<void>;
  editBanner: (banner: CMSBanner) => Promise<void>;
  deleteBanner: (id: string) => Promise<void>;
  resetBannersToDefault: () => Promise<boolean>;
  addProductToDb: (prod: Partial<Product>) => Promise<Product | void>;
  updateProductInDb: (id: string, updatedFields: Partial<Product>) => Promise<boolean>;
  updateProductsBulkStock: (ids: string[], inStock: boolean) => Promise<boolean>;
  deleteProductFromDb: (id: string, permanent?: boolean) => Promise<void>;
  wipeAllProductsFromDb: () => Promise<boolean>;
  trashProducts: Product[];
  isLoadingTrash: boolean;
  fetchTrashProducts: () => Promise<void>;
  restoreProductFromDb: (id: string) => Promise<void>;
  restoreAllTrash: () => Promise<void>;
  emptyTrashDb: () => Promise<void>;
  updateHomepageSections: (sections: CMSSection[]) => Promise<void>;
  updateHomepageSectionDetails: (sectionKey: string, details: Partial<CMSSection>) => Promise<void>;
  updateHomepageSectionProducts: (sectionKey: string, productIds: string[]) => Promise<void>;
  addHomepageSection: (section: Partial<CMSSection>) => Promise<CMSSection | null>;
  deleteHomepageSection: (idOrKey: string) => Promise<boolean>;
  resetHomepageSectionsToDefault: () => Promise<void>;
  makeAllHomepageSectionsVisible: () => Promise<void>;
  stores: StoreLocation[];
  addStore: (store: Partial<StoreLocation>) => Promise<StoreLocation | null>;
  updateStore: (id: string, updates: Partial<StoreLocation>) => Promise<boolean>;
  deleteStore: (id: string) => Promise<boolean>;
  resetStoresToDefault: () => Promise<boolean>;
  addCustomPage: (page: Partial<CMSCustomPage>) => Promise<CMSCustomPage>;
  editCustomPage: (page: CMSCustomPage) => Promise<void>;
  deleteCustomPage: (id: string) => Promise<void>;
  addBlogPost: (post: Partial<CMSBlogPost>) => Promise<CMSBlogPost>;
  editBlogPost: (post: CMSBlogPost) => Promise<void>;
  deleteBlogPost: (id: string) => Promise<void>;
  syncWithDatabase: (options?: { forceFresh?: boolean }) => Promise<void>;
  customer: User | null;
  isCustomerLoading: boolean;
  signInWithGoogle: (redirectTo?: string) => Promise<void>;
  loginCustomerManually: (userData: { id?: string; email: string; name?: string; picture?: string; phone?: string }) => void;
  signOutCustomer: () => Promise<void>;
  isCustomerAuthModalOpen: boolean;
  openCustomerAuthModal: (redirectTo?: string) => void;
  closeCustomerAuthModal: () => void;
  authRedirectUrl: string | null;
  isApp: boolean;
  coupons: Coupon[];
  appliedCoupon: Coupon | null;
  couponDiscount: number;
  applyCoupon: (code: string, orderTotal: number) => { success: boolean; message: string; discount: number };
  removeCoupon: () => void;
  createCoupon: (couponData: any) => Promise<{ success: boolean; message?: string }>;
  updateCoupon: (id: string, couponData: any) => Promise<{ success: boolean; message?: string }>;
  deleteCoupon: (id: string) => Promise<{ success: boolean; message?: string }>;
  fetchCoupons: () => Promise<void>;
  brands: CMSBrand[];
  addBrand: (brandData: Partial<CMSBrand>) => Promise<CMSBrand | null>;
  updateBrand: (id: string, updates: Partial<CMSBrand>) => Promise<boolean>;
  deleteBrand: (id: string) => Promise<boolean>;
  reorderBrands: (newBrands: CMSBrand[]) => Promise<boolean>;
  resetBrandsToDefault: () => Promise<boolean>;
  brandsConfig: BrandsCarouselConfig;
  updateBrandsConfig: (config: Partial<BrandsCarouselConfig>) => Promise<boolean>;
  categories: CMSCategory[];
  addCategory: (catData: Partial<CMSCategory>) => Promise<CMSCategory | null>;
  updateCategory: (id: string, updates: Partial<CMSCategory>) => Promise<boolean>;
  deleteCategory: (id: string) => Promise<boolean>;
  addSubcategory: (parentId: string, subData: Partial<CMSSubcategory>) => Promise<CMSSubcategory | null>;
  updateSubcategory: (id: string, updates: Partial<CMSSubcategory>) => Promise<boolean>;
  deleteSubcategory: (id: string) => Promise<boolean>;
  reorderCategories: (newCategories: CMSCategory[]) => Promise<boolean>;
  resetCategoriesToDefault: () => Promise<boolean>;
  fetchCategories: () => Promise<void>;
  customerNotifications: any[];
  unreadCustomerNotifCount: number;
  fetchCustomerNotifications: () => Promise<void>;
  markCustomerNotificationAsRead: (id?: string) => Promise<void>;
  markAllCustomerNotificationsAsRead: () => Promise<void>;
}

export const DEFAULT_SHOP_BY_CATEGORIES: CMSCategory[] = [
  {
    id: 'cat-laptops',
    name: 'Computer & Laptops',
    slug: 'laptops',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794544844/lapiez/categories/rh3lpqqkh4wza6omv2tm.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794544844/lapiez/categories/rh3lpqqkh4wza6omv2tm.jpg',
    position: 0,
    status: 'active',
    href: '/shop?cat=Computer%20%26%20Laptops',
  },
  {
    id: 'cat-laptop-parts',
    name: 'Laptop Parts & Spares',
    slug: 'laptop-parts',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794676574/lapiez/categories/ejv9y4jzyhc6ntvhjhlp.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794676574/lapiez/categories/ejv9y4jzyhc6ntvhjhlp.jpg',
    position: 1,
    status: 'active',
    href: '/shop?cat=Laptop%20Parts%20%26%20Spares',
  },
  {
    id: 'cat-peripherals',
    name: 'Computer Peripherals',
    slug: 'peripherals',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794677271/lapiez/categories/h3n0l67t65a9qnvjhl2m.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794677271/lapiez/categories/h3n0l67t65a9qnvjhl2m.jpg',
    position: 2,
    status: 'active',
    href: '/shop?cat=Computer%20Peripherals',
  },
  {
    id: 'cat-printers',
    name: 'Printers',
    slug: 'printers',
    image: 'https://cdn.dotpe.in/longtail/item_collection/8473996/ZIB6owYD.webp',
    imageUrl: 'https://cdn.dotpe.in/longtail/item_collection/8473996/ZIB6owYD.webp',
    position: 3,
    status: 'active',
    href: '/shop?cat=Printers',
  },
  {
    id: 'cat-cctv',
    name: 'CCTV & Security',
    slug: 'cctv-security',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1792034738/lapiez/categories/tmqqbyejjsmmmogqlwlh.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1792034738/lapiez/categories/tmqqbyejjsmmmogqlwlh.jpg',
    position: 4,
    status: 'active',
    href: '/shop?cat=CCTV%20%26%20Security',
  },
  {
    id: 'cat-storage',
    name: 'Storage & Memory',
    slug: 'storage',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1792034503/lapiez/categories/eqqtzkb1o6r7ctxzz3a3.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1792034503/lapiez/categories/eqqtzkb1o6r7ctxzz3a3.jpg',
    position: 5,
    status: 'active',
    href: '/shop?cat=Storage%20%26%20Memory',
  },
  {
    id: 'cat-software',
    name: 'Antivirus & Software',
    slug: 'antivirus',
    image: 'https://cdn.dotpe.in/longtail/item_collection/8473996/M0Si0HDm.webp',
    imageUrl: 'https://cdn.dotpe.in/longtail/item_collection/8473996/M0Si0HDm.webp',
    position: 6,
    status: 'active',
    href: '/shop?cat=Antivirus%20%26%20Software',
  },
  {
    id: 'cat-electronics',
    name: 'Electronic',
    slug: 'screen',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794676310/lapiez/categories/jqvgihs1ezsxsgbca4lr.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794676310/lapiez/categories/jqvgihs1ezsxsgbca4lr.jpg',
    position: 7,
    status: 'active',
    href: '/shop?cat=Electronic',
  },
  {
    id: 'cmvhvzqln0000l507w15zkg57',
    name: 'Toner & ink',
    slug: 'toner---ink',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794677916/lapiez/categories/t2crpmqkeegtwrwwygjv.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794677916/lapiez/categories/t2crpmqkeegtwrwwygjv.jpg',
    position: 8,
    status: 'active',
    href: '/shop?cat=Toner%20%26%20ink',
  },
  {
    id: 'cmweetc8x0002l1084bkacugq',
    name: 'Refurbished',
    slug: 'r',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794545038/lapiez/categories/n97cwmemaykpi7sw8mqw.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794545038/lapiez/categories/n97cwmemaykpi7sw8mqw.jpg',
    position: 9,
    status: 'active',
    href: '/shop?cat=Refurbished',
  },
  {
    id: 'cmweeusjv0000jp08sfqy641e',
    name: 'Paper &Sticker',
    slug: 'paper--sticker',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794677051/lapiez/categories/uktafkupju6iruvmiqmc.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794677051/lapiez/categories/uktafkupju6iruvmiqmc.jpg',
    position: 10,
    status: 'active',
    href: '/shop?cat=Paper%20%26Sticker',
  },
  {
    id: 'cmweev64j0001jp08le6ikuyw',
    name: 'Battery',
    slug: 'battery',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794548667/lapiez/categories/gllf6xzxjb43yuqdohuo.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794548667/lapiez/categories/gllf6xzxjb43yuqdohuo.jpg',
    position: 11,
    status: 'active',
    href: '/shop?cat=Battery',
  },
  {
    id: 'cmweevtwk0003l1083g37q35n',
    name: 'Cable & Connector',
    slug: 'cable---connector',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794675985/lapiez/categories/czfa9jplqk0wqvzvwraz.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794675985/lapiez/categories/czfa9jplqk0wqvzvwraz.jpg',
    position: 12,
    status: 'active',
    href: '/shop?cat=Cable%20%26%20Connector',
  },
  {
    id: 'cmweexco90004l108zxzfyoee',
    name: 'Adapters',
    slug: 'adapters',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794548466/lapiez/categories/tupjzxf2np2l2bhyek2l.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794548466/lapiez/categories/tupjzxf2np2l2bhyek2l.jpg',
    position: 13,
    status: 'active',
    href: '/shop?cat=Adapters',
  },
  {
    id: 'cmwek9x5c0000l207qu12qn1l',
    name: 'Keyboard',
    slug: 'keyboard',
    image: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794549218/lapiez/categories/q7tmxodgyvdg27f0fkib.jpg',
    imageUrl: 'https://res.cloudinary.com/ydugu2xq/image/upload/v1794549218/lapiez/categories/q7tmxodgyvdg27f0fkib.jpg',
    position: 14,
    status: 'active',
    href: '/shop?cat=Keyboard',
  },
];

export const DEFAULT_CMS_CATEGORIES: CMSCategory[] = DEFAULT_SHOP_BY_CATEGORIES.map((cat) => {
  const matched = CATEGORIES.find((c) => c.id === cat.id || c.slug === cat.slug);
  return {
    ...cat,
    title: matched?.title || cat.name,
    shortDesc: matched?.shortDesc,
    iconName: matched?.iconName,
    startingPrice: matched?.startingPrice || cat.startingPrice,
    subcategories: matched?.subcategories || [],
  };
});
export const CORE_STORE_DEPARTMENTS: CMSCategory[] = DEFAULT_CMS_CATEGORIES;


const defaultSiteSettings: SiteSettings = {
  siteName: STORE_INFO.name,
  tagline: STORE_INFO.tagline,
  logo: BRAND_ASSETS.LOGO_URL,
  favicon: BRAND_ASSETS.FAVICON_URL,
  phone: STORE_INFO.phone,
  whatsapp: STORE_INFO.whatsapp,
  email: STORE_INFO.email,
  address: `${STORE_INFO.address}, ${STORE_INFO.city}, ${STORE_INFO.state} - ${STORE_INFO.pincode}`,
  timings: STORE_INFO.timings,
  announcementText: '100% Original Products • Official Warranty • Lapiez Garhwa',
  maintenanceMode: false,
  facebookUrl: 'https://facebook.com',
  instagramUrl: 'https://instagram.com',
  youtubeUrl: 'https://youtube.com',
  twitterUrl: STORE_INFO.mapsUrl,
  googleMapsUrl: STORE_INFO.mapsUrl,
};

const defaultThemeSettings: ThemeSettings = {
  primaryColor: '#1A56DB',
  secondaryColor: '#FB641B',
  dealColor: '#15803D',
  canvasBg: '#F1F3F6',
  fontFamily: 'Plus Jakarta Sans',
  borderRadius: '12px',
};

const defaultPaymentSettings: PaymentSettings = {
  upiId: 'lappy.solution@ybl',
  upiName: 'LAPPY SOLUTIONS',
  codEnabled: true,
  gstRate: 18,
  gstin: '20AABCL1234F1Z5',
};

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export function isDemoProduct(p: any): boolean {
  if (!p) return false;
  if (p.id && (String(p.id).startsWith('prod-flagship-') || String(p.id).startsWith('prod-demo-'))) return true;
  return false;
}

export function normalizeProduct(p: any): Product {
  let galleryImages: string[] = [];
  if (Array.isArray(p.images) && p.images.length > 0) {
    galleryImages = p.images
      .flatMap((s: any) => typeof s === 'string' && s.includes('|||') ? s.split('|||') : [s])
      .map((s: string) => String(s).trim())
      .filter(Boolean);
  } else if (typeof p.image === 'string' && p.image.includes('|||')) {
    galleryImages = p.image.split('|||').map((s: string) => s.trim()).filter(Boolean);
  } else if (typeof p.image === 'string' && p.image.startsWith('[')) {
    try {
      const parsed = JSON.parse(p.image);
      if (Array.isArray(parsed)) galleryImages = parsed.map((s: string) => String(s).trim()).filter(Boolean);
    } catch (e) { }
  } else if (p.image) {
    galleryImages = [String(p.image).trim()];
  }

  const primaryImage = galleryImages[0] || (typeof p.image === 'string' ? p.image.split('|||')[0].trim() : '') || '/images/product-placeholder.svg';
  const resolvedSubcat = p.subcategory || p.subCategory || '';

  return {
    ...p,
    serialNumber: p.serialNumber || '',
    subcategory: resolvedSubcat,
    subCategory: resolvedSubcat,
    image: primaryImage,
    images: galleryImages.length > 0 ? galleryImages : [primaryImage],
  };
}

export function serializeBankAccountsWithConfig(accounts: BankAccount[], config: PaymentMethodsConfig): string {
  const clean = accounts.filter(a => a.id !== '__payment_methods_config__');
  const payload = [
    ...clean,
    {
      id: '__payment_methods_config__',
      enableUPI: config.enableUPI !== false,
      enableBankTransfer: config.enableBankTransfer !== false,
      enableStorePickup: config.enableStorePickup !== false,
      enableCOD: config.enableCOD !== false,
    }
  ];
  return JSON.stringify(payload);
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isApp, setIsApp] = useState(false);
  const [isCustomerAuthModalOpen, setIsCustomerAuthModalOpen] = useState(false);
  const [authRedirectUrl, setAuthRedirectUrl] = useState<string | null>(null);

  const openCustomerAuthModal = (redirectTo?: string) => {
    if (redirectTo) setAuthRedirectUrl(redirectTo);
    setIsCustomerAuthModalOpen(true);
  };

  const closeCustomerAuthModal = () => {
    setIsCustomerAuthModalOpen(false);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ua = navigator.userAgent || '';
    const searchParams = new URLSearchParams(window.location.search);
    const isFromUrl = searchParams.get('app') === 'true' || searchParams.get('isApp') === 'true';
    const isSavedApp = localStorage.getItem('isLapiezApp') === 'true';
    const isNativeUA = /LapiezApp|LapiezAndroidApp/i.test(ua);
    const isWebView = /wv|Android.*Version\/[0-9.]+/i.test(ua) && !/Chrome\/[0-9.]+ Mobile/i.test(ua);

    if (isFromUrl || isSavedApp || isNativeUA || isWebView) {
      setIsApp(true);
      try {
        localStorage.setItem('isLapiezApp', 'true');
      } catch (e) { }
    }
  }, []);

  function safeSaveProductsToLocalStorage(productsList: Product[]) {
    if (typeof window === 'undefined') return;
    try {
      // Store complete, authoritative catalog cache without any truncation to prevent flickering
      localStorage.setItem('ls_products_v3', JSON.stringify(productsList));
      // Delete old legacy truncated cache key
      localStorage.removeItem('ls_products');
    } catch (e) {
      // Safely ignore QuotaExceededError if device disk is completely full
    }
  }

  const [products, setProducts] = useState<Product[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        // Purge legacy truncated 100-item cache so it never causes a transient 100 -> 122 count jump
        const oldLegacy = localStorage.getItem('ls_products');
        if (oldLegacy) {
          localStorage.removeItem('ls_products');
        }

        const saved = localStorage.getItem('ls_products_v3');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map(normalizeProduct);
          }
        }
      } catch (e) { }
    }
    return [];
  });
  const [trashProducts, setTrashProducts] = useState<Product[]>([]);
  const [isLoadingTrash, setIsLoadingTrash] = useState<boolean>(false);
  const [cart, setCart] = useState<CartItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('ls_cart');
        if (saved) return JSON.parse(saved);
      } catch (e) { }
    }
    return [];
  });
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('ls_wishlist');
        if (saved) return JSON.parse(saved);
      } catch (e) { }
    }
    return [];
  });
  const [orders, setOrders] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(defaultSiteSettings);
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(defaultThemeSettings);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(defaultPaymentSettings);
  const [paymentMethodsConfig, setPaymentMethodsConfig] = useState<PaymentMethodsConfig>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('ls_payment_methods_config');
        if (saved) return JSON.parse(saved);
      } catch (e) { }
    }
    return DEFAULT_PAYMENT_METHODS_CONFIG;
  });
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(DEFAULT_BANK_ACCOUNTS);
  const [stores, setStores] = useState<StoreLocation[]>(LAPIEZ_STORES);
  const [banners, setBanners] = useState<CMSBanner[]>([]);
  const [homepageSections, setHomepageSections] = useState<CMSSection[]>(DEFAULT_HOMEPAGE_SECTIONS);
  const [customPages, setCustomPages] = useState<CMSCustomPage[]>([]);
  const [blogPosts, setBlogPosts] = useState<CMSBlogPost[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>(INITIAL_COUPONS);
  const [brands, setBrands] = useState<CMSBrand[]>(DEFAULT_BRANDS);
  const [brandsConfig, setBrandsConfig] = useState<BrandsCarouselConfig>(DEFAULT_BRANDS_CAROUSEL_CONFIG);
  const [categories, setCategories] = useState<CMSCategory[]>([]);

  // Synchronously hydrate cached CMS data right after mount (avoids SSR mismatch & old-data flicker)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedStores = localStorage.getItem('ls_stores_config');
      if (savedStores) {
        const parsed = JSON.parse(savedStores);
        if (Array.isArray(parsed) && parsed.length > 0) setStores(parsed);
      }
      const savedBanners = localStorage.getItem('ls_banners');
      if (savedBanners) {
        const parsed = JSON.parse(savedBanners);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const clean = parsed.filter((b: any) => !String(b.id || '').startsWith('banner-'));
          if (clean.length > 0) setBanners(clean);
        }
      }
      const savedSections = localStorage.getItem('ls_homepage_sections');
      if (savedSections) {
        const parsed = JSON.parse(savedSections);
        if (Array.isArray(parsed) && parsed.length > 0) setHomepageSections(parsed);
      }
      const savedCategories = localStorage.getItem('ls_categories');
      if (savedCategories) {
        const parsed = JSON.parse(savedCategories);
        if (Array.isArray(parsed) && parsed.length > 0) setCategories(parsed);
      }
    } catch (e) { }
  }, []);
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponDiscount, setCouponDiscount] = useState<number>(0);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceSettings, setInvoiceSettings] = useState<InvoiceSettings>(DEFAULT_INVOICE_SETTINGS);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isAppModalOpen, setIsAppModalOpen] = useState(false);
  const [accountTab, setAccountTab] = useState<'orders' | 'cart' | 'wishlist'>('orders');
  const [toast, setToast] = useState<string | null>(null);
  const [customer, setCustomer] = useState<User | null>(null);
  const [isCustomerLoading, setIsCustomerLoading] = useState(true);

  const [customerLocation, setCustomerLocation] = useState<CustomerDeliveryLocation | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('lapiez_customer_location');
        if (saved) {
          return JSON.parse(saved);
        }
      } catch (e) { }
    }
    return null;
  });
  const [deliverySettings, setDeliverySettings] = useState<any>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('ls_delivery_settings');
        if (saved) return JSON.parse(saved);
      } catch (e) { }
    }
    return null;
  });

  // Fetch Delivery Settings & Slabs from Server only on storefront/admin/checkout routes (init already hydrates for general pages)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = window.location.pathname || '';
    if (p.startsWith('/rider') || p.startsWith('/staff') || p.startsWith('/portal-access')) {
      return;
    }
    fetch('/api/delivery/rates', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) {
          setDeliverySettings(data.settings);
          try {
            localStorage.setItem('ls_delivery_settings', JSON.stringify(data.settings));
          } catch (e) { }
        }
      })
      .catch(() => { });
  }, []);

  // Realtime Delivery Fee & Zone Quote calculation based on customer distance & cart total
  const deliveryQuote = useMemo(() => {
    const subtotal = cart.reduce((acc, item) => acc + (Number(item.product.price) || 0) * item.quantity, 0);
    const dist = customerLocation?.distanceKm ?? 0;
    return computeDeliveryFeeFromSettings(dist, subtotal, deliverySettings);
  }, [customerLocation, deliverySettings, cart]);

  const deliveryFee = deliveryQuote.fee;

  const setCustomerDeliveryLocation = useCallback((loc: CustomerDeliveryLocation) => {
    const enrichedLoc: CustomerDeliveryLocation = {
      ...loc,
      isConfirmed: true,
      updatedAt: loc.updatedAt || new Date().toISOString(),
    };
    setCustomerLocation(enrichedLoc);
    try {
      localStorage.setItem('lapiez_customer_location', JSON.stringify(enrichedLoc));
      localStorage.setItem('lapiez_loc_confirmed', 'true');
    } catch (e) { }

    // Realtime sync to backend so admin can view active customer location immediately
    fetch('/api/customer/location', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(enrichedLoc),
    }).catch(() => { });
  }, []);

  const updateDeliverySettingsInStore = useCallback(async (newSettings: any): Promise<boolean> => {
    try {
      setDeliverySettings(newSettings);
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('ls_delivery_settings', JSON.stringify(newSettings));
        } catch (e) { }
      }

      const res = await adminFetch('/api/delivery/rates', {
        method: 'POST',
        body: JSON.stringify(newSettings),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.settings) {
          setDeliverySettings(data.settings);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('ls_delivery_settings', JSON.stringify(data.settings));
            } catch (e) { }
          }
        }
        broadcastCmsUpdate('delivery');
        broadcastCmsUpdate('settings');
        setToast('Delivery rates updated successfully!');
        setTimeout(() => setToast(null), 2800);
        return true;
      }
      return false;
    } catch (e) {
      console.error('Failed to update delivery settings:', e);
      return false;
    }
  }, []);

  // Restore the app profile before waiting on the network-backed sign-in state.
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('ls_customer_session') || 'null');
      if (stored?.id) {
        const guestPhone = typeof stored.email === 'string' && stored.email.endsWith('@guest.lapiez.com')
          ? stored.email.split('@')[0].replace(/\D/g, '').slice(-10)
          : '';
        setCustomer(!stored.phone && guestPhone.length === 10 ? { ...stored, phone: guestPhone } : stored);
        setIsCustomerLoading(false);
      }
    } catch { }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        setCustomer(session.user);
        try {
          localStorage.setItem('ls_customer_session', JSON.stringify(session.user));
        } catch { }
        if (session.access_token) {
          fetch('/api/customer/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ supabaseAccessToken: session.access_token }),
          }).catch(() => {});
        }
      } else if (event === 'SIGNED_OUT') {
        setCustomer(null);
        try {
          localStorage.removeItem('ls_customer_session');
          localStorage.removeItem('ls_order_tokens');
        } catch { }
        fetch('/api/customer/session', { method: 'DELETE', credentials: 'include' }).catch(() => {});
      }
      setIsCustomerLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const [customerNotifications, setCustomerNotifications] = useState<any[]>([]);
  const [unreadCustomerNotifCount, setUnreadCustomerNotifCount] = useState<number>(0);

  const fetchCustomerNotifications = useCallback(async () => {
    try {
      const phone = customer?.phone || (typeof window !== 'undefined' ? localStorage.getItem('ls_customer_phone') : null) || '';
      const customerId = customer?.id || '';
      const searchParams = new URLSearchParams();
      if (phone) searchParams.set('phone', phone);
      if (customerId) searchParams.set('customerId', customerId);

      if (!phone && !customerId && typeof window !== 'undefined') {
        const lastOrder = localStorage.getItem('ls_last_order');
        if (lastOrder) {
          try {
            const parsed = JSON.parse(lastOrder);
            if (parsed.phone) searchParams.set('phone', parsed.phone);
          } catch { }
        }
      }

      if (!searchParams.get('phone') && !searchParams.get('customerId')) {
        return;
      }

      const res = await fetch(`/api/notifications?${searchParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCustomerNotifications(data.notifications || []);
        setUnreadCustomerNotifCount(data.unreadCount || 0);
      }
    } catch (e) {
      console.warn('Error fetching customer notifications:', e);
    }
  }, [customer]);

  const markCustomerNotificationAsRead = async (id?: string) => {
    try {
      if (id) {
        setCustomerNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
        setUnreadCustomerNotifCount(prev => Math.max(0, prev - 1));
        await fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        });
      }
    } catch { }
  };

  const markAllCustomerNotificationsAsRead = async () => {
    try {
      const phone = customer?.phone || (typeof window !== 'undefined' ? localStorage.getItem('ls_customer_phone') : null) || '';
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);
      setCustomerNotifications(prev => prev.map(n => ({ ...n, read: true })));
      setUnreadCustomerNotifCount(0);
      if (cleanPhone) {
        await fetch('/api/notifications', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ markAllRead: true, recipient: cleanPhone }),
        });
      }
    } catch { }
  };

  // Live Realtime listener for customer order updates (storefront only)
  const ordersRef = React.useRef(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = window.location.pathname || '';
    if (
      p.startsWith('/rider') ||
      p.startsWith('/staff') ||
      p.startsWith('/manager') ||
      p.startsWith('/admin') ||
      p.startsWith('/portal-access')
    ) {
      return;
    }
    fetchCustomerNotifications();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchCustomerNotifications();
      }
    }, 45000);

    let channel: any = null;
    try {
      channel = supabase.channel('lapiez_notifications');
      channel.on('broadcast', { event: 'customer_order_update' }, (msg: any) => {
        const payload = msg?.payload;
        if (!payload?.orderId) return;
        const isMine = ordersRef.current.some(o => o.orderId === payload.orderId);

        if (isMine) {
          playCustomerUpdateSound();
          const toastTitle = payload.title || `Order #${payload.orderId} Updated`;
          const toastMsg = payload.message || `Status: ${payload.orderStatus || 'Updated'}`;
          showToast(`${toastTitle}: ${toastMsg}`);
          triggerDesktopNotification(toastTitle, { body: toastMsg });
          fetchCustomerNotifications();
          setOrders(prev => {
            const nextList = prev.map(o => o.orderId === payload.orderId ? {
              ...o,
              orderStatus: payload.orderStatus || o.orderStatus,
              paymentStatus: payload.paymentStatus || o.paymentStatus,
            } : o);
            try {
              localStorage.setItem('ls_orders', JSON.stringify(nextList));
              const lastRaw = localStorage.getItem('ls_last_order');
              if (lastRaw) {
                const lastParsed = JSON.parse(lastRaw);
                if (lastParsed?.orderId === payload.orderId) {
                  localStorage.setItem('ls_last_order', JSON.stringify({
                    ...lastParsed,
                    orderStatus: payload.orderStatus || lastParsed.orderStatus,
                    paymentStatus: payload.paymentStatus || lastParsed.paymentStatus,
                  }));
                }
              }
            } catch { }
            return nextList;
          });
        }
      })
      .on('broadcast', { event: 'order-updated' }, (msg: any) => {
        const payload = msg?.payload;
        if (!payload?.orderId) return;
        const isMine = ordersRef.current.some(o => o.orderId === payload.orderId);
        if (isMine) {
          setOrders(prev => {
            const nextList = prev.map(o => o.orderId === payload.orderId ? {
              ...o,
              orderStatus: payload.orderStatus || o.orderStatus,
              paymentStatus: payload.paymentStatus || o.paymentStatus,
              ...(payload.approvedBy ? { approvedBy: payload.approvedBy } : {}),
            } : o);
            try { localStorage.setItem('ls_orders', JSON.stringify(nextList)); } catch { }
            return nextList;
          });
        }
      })
      .subscribe();
    } catch (e) { }

    return () => {
      clearInterval(interval);
      if (channel) {
        try { supabase.removeChannel(channel); } catch { }
      }
    };
  }, [fetchCustomerNotifications, customer]);

  const loginCustomerManually = (userData: { id?: string; email: string; name?: string; picture?: string; phone?: string }) => {
    const userObj: any = {
      id: userData.id || `usr-${Date.now()}`,
      email: userData.email,
      phone: userData.phone || '',
      user_metadata: {
        full_name: userData.name || userData.email.split('@')[0],
        name: userData.name || userData.email.split('@')[0],
        avatar_url: userData.picture || '',
        picture: userData.picture || '',
        email: userData.email,
        phone: userData.phone || '',
        provider: 'google',
      },
    };
    setCustomer(userObj);
    try {
      localStorage.setItem('ls_customer_session', JSON.stringify(userObj));
    } catch (e) { }
    showToast(`Welcome ${userObj.user_metadata.full_name}! Account Connected.`);
  };

  const handleSignInWithGoogle = async (redirectTo?: string) => {
    if (customer || isCustomerLoading) return;
    if (redirectTo) setAuthRedirectUrl(redirectTo);

    // 1. In standard desktop browser, try Google Identity Services One Tap prompt in background if available
    try {
      const google = typeof window !== 'undefined' ? (window as any).google : null;
      if (google?.accounts?.id && !isApp) {
        google.accounts.id.prompt();
      }
    } catch (e) { }

    // 2. Open dedicated CustomerAuthModal instantly for guaranteed login
    setIsCustomerAuthModalOpen(true);
  };

  const handleSignOutCustomer = async () => {
    try {
      await signOutCustomer().catch(() => { });
      await fetch('/api/customer/session', { method: 'DELETE', credentials: 'include' }).catch(() => { });
    } catch (err: any) { }
    setCustomer(null);
    try {
      localStorage.removeItem('ls_customer_session');
      localStorage.removeItem('ls_order_tokens');
      localStorage.removeItem('ls_customer_phone');
      localStorage.removeItem('ls_orders');
      localStorage.removeItem('ls_customer_profile');
      localStorage.removeItem('ls_customer_addresses');
      localStorage.removeItem('ls_customer_gst');
      localStorage.removeItem('ls_last_order');
      localStorage.removeItem('ls_last_invoice');
    } catch (e) { }
    setOrders([]);
    showToast('Signed out of customer account');
  };

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);


  // Concurrency lock and deduplication for database synchronization
  const inFlightSyncRef = React.useRef<Promise<void> | null>(null);
  const pendingFreshSyncRef = React.useRef<boolean>(false);
  const mutationSeqRef = React.useRef<Map<string, number>>(new Map());

  // Synchronize state with Database via unified /api/cms/init endpoint
  const syncWithDatabase = useCallback(async (options?: { forceFresh?: boolean; explicitAdminWipe?: boolean }) => {
    // If a sync is already running, avoid duplicate concurrent network requests
    if (inFlightSyncRef.current) {
      if (options?.forceFresh) {
        pendingFreshSyncRef.current = true;
      }
      return inFlightSyncRef.current;
    }

    const runSync = async () => {
      try {
        // 1. Unified Fast Batch Fetch (Always fresh, bypass stale cache)
        const url = options?.forceFresh ? '/api/cms/init?fresh=true' : '/api/cms/init';
        const resInit = await adminFetch(url, { cache: 'no-store' });
        if (resInit.ok) {
          const initData = await resInit.json();

          // 1. Settings
          if (initData.siteSettings) {
            const rawPhone = initData.siteSettings.phone;
            const cleanPhone = (rawPhone === '9128282845' || !rawPhone || rawPhone.trim() === '')
              ? STORE_INFO.phone
              : rawPhone;
            const site = {
              ...initData.siteSettings,
              logo: normalizeBrandLogo(initData.siteSettings.logo, BRAND_ASSETS.LOGO_URL),
              favicon: normalizeBrandLogo(initData.siteSettings.favicon, BRAND_ASSETS.FAVICON_URL),
              phone: cleanPhone,
              siteName: initData.siteSettings.siteName || 'Lapiez',
              googleMapsUrl: initData.siteSettings.googleMapsUrl || initData.siteSettings.twitterUrl || STORE_INFO.mapsUrl,
              twitterUrl: initData.siteSettings.twitterUrl || STORE_INFO.mapsUrl,
            };
            setSiteSettings(site);
            try {
              localStorage.setItem('ls_site_settings', JSON.stringify(site));
            } catch (e) { }
          }
          if (initData.paymentSettings) {
            const payment = {
              ...initData.paymentSettings,
              upiId: initData.paymentSettings.upiId && initData.paymentSettings.upiId !== 'lappy.solution@ibl' ? initData.paymentSettings.upiId : 'lappy.solution@ybl',
              upiName: initData.paymentSettings.upiName || 'LAPPY SOLUTIONS',
            };
            setPaymentSettings(payment);
            try {
              localStorage.setItem('ls_payment_settings', JSON.stringify(payment));
            } catch (e) { }

            if (initData.paymentSettings.bankAccountsJson) {
              try {
                const parsedBanks = JSON.parse(initData.paymentSettings.bankAccountsJson);
                if (Array.isArray(parsedBanks) && parsedBanks.length > 0) {
                  const configObj = parsedBanks.find((b: any) => b.id === '__payment_methods_config__');
                  const realBanks = parsedBanks.filter((b: any) => b.id !== '__payment_methods_config__');

                  if (configObj) {
                    const resolvedConfig: PaymentMethodsConfig = {
                      enableUPI: configObj.enableUPI !== false,
                      enableBankTransfer: configObj.enableBankTransfer !== false,
                      enableStorePickup: configObj.enableStorePickup !== false,
                      enableCOD: configObj.enableCOD !== false && initData.paymentSettings.codEnabled !== false,
                    };
                    setPaymentMethodsConfig(resolvedConfig);
                    try {
                      localStorage.setItem('ls_payment_methods_config', JSON.stringify(resolvedConfig));
                    } catch (e) { }
                  } else if (initData.paymentSettings.codEnabled !== undefined) {
                    setPaymentMethodsConfig((prev) => ({
                      ...prev,
                      enableCOD: Boolean(initData.paymentSettings.codEnabled),
                    }));
                  }

                  if (realBanks.length > 0) {
                    setBankAccounts(realBanks);
                    try {
                      localStorage.setItem('ls_bank_accounts', JSON.stringify(realBanks));
                    } catch (e) { }
                    const primary = realBanks.find((b: any) => b.isPrimary) || realBanks[0];
                    if (primary) {
                      setInvoiceSettings((prev) => ({
                        ...prev,
                        accountHolderName: primary.accountHolderName || prev.accountHolderName,
                        bankName: primary.bankName || prev.bankName,
                        accountNumber: primary.accountNumber || prev.accountNumber,
                        ifscCode: primary.ifscCode || prev.ifscCode,
                        branch: primary.branch || prev.branch,
                      }));
                    }
                  }
                }
              } catch (e) { }
            }
          }

          // 2. Theme
          if (initData.themeSettings) {
            setThemeSettings(initData.themeSettings);
          }

          // 2b. Delivery Settings (Sync real-time slabs & free shipping limit)
          if (initData.deliverySettings) {
            setDeliverySettings(initData.deliverySettings);
            try {
              localStorage.setItem('ls_delivery_settings', JSON.stringify(initData.deliverySettings));
            } catch (e) { }
          }

          // 2c. Store Branches
          if (initData.stores && Array.isArray(initData.stores) && initData.stores.length > 0) {
            setStores((prev) => {
              if (prev && JSON.stringify(prev) === JSON.stringify(initData.stores)) return prev;
              try {
                localStorage.setItem('ls_stores_config', JSON.stringify(initData.stores));
              } catch (e) { }
              return initData.stores;
            });
          }

          // 3. Banners
          if (initData.banners && Array.isArray(initData.banners) && initData.banners.length > 0) {
            setBanners((prev) => {
              if (prev && JSON.stringify(prev) === JSON.stringify(initData.banners)) {
                return prev;
              }
              try {
                localStorage.setItem('ls_banners', JSON.stringify(initData.banners));
              } catch (e) { }
              return initData.banners;
            });
          } else {
            setBanners((prev) => (prev && prev.length > 0 ? prev : INITIAL_BANNERS));
          }

          // 4. Homepage Sections
          if (initData.homepageSections && Array.isArray(initData.homepageSections) && initData.homepageSections.length > 0) {
            setHomepageSections((prev) => {
              if (prev && JSON.stringify(prev) === JSON.stringify(initData.homepageSections)) {
                return prev;
              }
              try {
                localStorage.setItem('ls_homepage_sections', JSON.stringify(initData.homepageSections));
              } catch (e) { }
              return initData.homepageSections;
            });
          }

          // 5. Categories
          if (initData.categories && Array.isArray(initData.categories) && initData.categories.length > 0) {
            setCategories((prev) => {
              if (prev && JSON.stringify(prev) === JSON.stringify(initData.categories)) {
                return prev;
              }
              try {
                localStorage.setItem('ls_categories', JSON.stringify(initData.categories));
              } catch (e) { }
              return initData.categories;
            });
          }

          // 6. Products: Database is the authoritative source of truth
          if (initData.products && Array.isArray(initData.products)) {
            if (initData.productsQueryFailed) {
              console.warn('[StoreContext] Server indicated products query failed. Retaining local products catalog.');
            } else if (initData.products.length === 0) {
              setProducts((prev) => {
                // Crucial guard: Never wipe an existing catalog on a transient background sync!
                // Only allow wipe if catalog was already empty or explicitly wiped by admin.
                if (prev.length > 0 && !options?.explicitAdminWipe) {
                  console.warn('[StoreContext] Ignored transient empty products response; retaining existing', prev.length, 'products.');
                  return prev;
                }
                safeSaveProductsToLocalStorage([]);
                return [];
              });
            } else {
              const cleanProds = initData.products
                .filter((p: any) => !isDemoProduct(p))
                .map(normalizeProduct);

              // Fast DB index maps for exact SKU, Name, and ID matching
              const dbBySku = new Map<string, Product>();
              const dbByName = new Map<string, Product>();
              const dbById = new Map<string, Product>();
              cleanProds.forEach((p: Product) => {
                if (p.sku) dbBySku.set(p.sku.trim().toLowerCase(), p);
                if (p.name) dbByName.set(p.name.trim().toLowerCase(), p);
                if (p.id) dbById.set(p.id.trim().toLowerCase(), p);
              });

              setProducts((prev) => {
                const nextList = cleanProds;

                // Deep check to prevent re-rendering when state is already identical
                if (
                  prev.length === nextList.length &&
                  prev.every((item, i) =>
                    item.id === nextList[i]?.id &&
                    item.price === nextList[i]?.price &&
                    item.inStock === nextList[i]?.inStock &&
                    item.stockQuantity === nextList[i]?.stockQuantity &&
                    item.name === nextList[i]?.name &&
                    item.serialNumber === nextList[i]?.serialNumber &&
                    item.status === nextList[i]?.status
                  )
                ) {
                  return prev;
                }

                safeSaveProductsToLocalStorage(nextList);

                return nextList;
              });
            }
          }

          // 7. Custom Pages
          if (initData.customPages && Array.isArray(initData.customPages) && initData.customPages.length > 0) {
            setCustomPages(initData.customPages);
            try {
              localStorage.setItem('ls_custom_pages', JSON.stringify(initData.customPages));
            } catch (e) { }
          }

          // 8. Blog Posts
          if (initData.blogPosts && Array.isArray(initData.blogPosts) && initData.blogPosts.length > 0) {
            setBlogPosts(initData.blogPosts);
            try {
              localStorage.setItem('ls_blog_posts', JSON.stringify(initData.blogPosts));
            } catch (e) { }
          }

          // 9. Coupons
          if (initData.coupons && Array.isArray(initData.coupons) && initData.coupons.length > 0) {
            setCoupons(initData.coupons);
          }
        }

        // Sync admin orders if on admin / portal route or forced fresh sync
        const isConsoleRoute = typeof window !== 'undefined' && (window.location.pathname.startsWith('/admin') || window.location.pathname.startsWith('/portal'));
        if (isConsoleRoute || options?.forceFresh) {
          try {
            const resOrders = await adminFetch('/api/cms/orders', { cache: 'no-store' });
            if (resOrders.ok) {
              const data = await resOrders.json();
              if (Array.isArray(data.orders)) {
                setOrders(data.orders);
                try {
                  localStorage.setItem('ls_orders', JSON.stringify(data.orders));
                } catch (e) { }
              }
            }
          } catch (e) { }
        }

        // Brands (cached, only re-fetch if forceFresh is requested)
        if (options?.forceFresh) {
          try {
            const resBrands = await adminFetch('/api/cms/brands', { cache: 'no-store' });
            if (resBrands.ok) {
              const data = await resBrands.json();
              if (Array.isArray(data.brands) && data.brands.length > 0) {
                setBrands(data.brands);
                try {
                  localStorage.setItem('ls_brands', JSON.stringify(data.brands));
                } catch (e) { }
              }
              if (data.config) {
                setBrandsConfig(data.config);
                try {
                  localStorage.setItem('ls_brands_config', JSON.stringify(data.config));
                } catch (e) { }
              }
            }
          } catch (e) { }
        }

      } catch (e) {
        console.warn('CMS DB sync fallback to local cache:', e);
      } finally {
        inFlightSyncRef.current = null;
        if (pendingFreshSyncRef.current) {
          pendingFreshSyncRef.current = false;
          setTimeout(() => {
            syncWithDatabase({ forceFresh: true }).catch(() => { });
          }, 60);
        }
      }
    };

    inFlightSyncRef.current = runSync();
    return inFlightSyncRef.current;
  }, []);

  // Initial Load from localStorage & trigger DB sync
  useEffect(() => {
    try {
      const savedBrands = localStorage.getItem('ls_brands');
      if (savedBrands) {
        try {
          const parsed = JSON.parse(savedBrands);
          if (Array.isArray(parsed) && parsed.length >= DEFAULT_BRANDS.length) {
            setBrands(parsed);
          } else {
            setBrands(DEFAULT_BRANDS);
            try {
              localStorage.setItem('ls_brands', JSON.stringify(DEFAULT_BRANDS));
            } catch (e) { }
          }
        } catch (e) {
          setBrands(DEFAULT_BRANDS);
        }
      } else {
        setBrands(DEFAULT_BRANDS);
      }

      const savedBrandsConfig = localStorage.getItem('ls_brands_config');
      if (savedBrandsConfig) {
        try {
          const parsedConfig = JSON.parse(savedBrandsConfig);
          if (parsedConfig && typeof parsedConfig.autoScroll === 'boolean') {
            setBrandsConfig(parsedConfig);
          }
        } catch (e) { }
      }

      const savedOrders = localStorage.getItem('ls_orders');
      if (savedOrders) {
        try {
          const parsed = JSON.parse(savedOrders);
          const realOrders = Array.isArray(parsed)
            ? parsed.filter((o: any) => !['LS-10248', 'LS-10247', 'LS-10246'].includes(o.orderId))
            : [];
          setOrders(realOrders);
          localStorage.setItem('ls_orders', JSON.stringify(realOrders));
        } catch {
          setOrders([]);
        }
      } else {
        setOrders([]);
      }

      const savedLeads = localStorage.getItem('ls_leads');
      if (savedLeads) {
        try {
          const parsed = JSON.parse(savedLeads);
          const realLeads = Array.isArray(parsed)
            ? parsed.filter((l: any) => !['lead-101', 'lead-102', 'lead-103', 'lead-104'].includes(l.id))
            : [];
          setLeads(realLeads);
          localStorage.setItem('ls_leads', JSON.stringify(realLeads));
        } catch {
          setLeads([]);
        }
      } else {
        setLeads([]);
      }



      const savedInvoices = localStorage.getItem('ls_invoices');
      if (savedInvoices) {
        try {
          const parsed = JSON.parse(savedInvoices);
          const realInvs = Array.isArray(parsed)
            ? parsed.filter((inv: any) => !['LS-10248', 'LS-10247', 'LS-10246'].includes(inv.orderId))
            : [];
          setInvoices(realInvs);
          localStorage.setItem('ls_invoices', JSON.stringify(realInvs));
        } catch {
          setInvoices([]);
        }
      } else {
        setInvoices([]);
      }

      const savedInvSettings = localStorage.getItem('ls_invoice_settings');
      if (savedInvSettings) {
        try {
          const parsed = JSON.parse(savedInvSettings);
          if (!parsed.nextNumber || parsed.nextNumber >= 10000) {
            parsed.nextNumber = 1;
          }
          setInvoiceSettings(parsed);
        } catch (e) { }
      }

      const savedPages = localStorage.getItem('ls_custom_pages');
      if (savedPages) setCustomPages(JSON.parse(savedPages));

      const savedBlogs = localStorage.getItem('ls_blog_posts');
      if (savedBlogs) setBlogPosts(JSON.parse(savedBlogs));

      const savedSiteSettings = localStorage.getItem('ls_site_settings');
      if (savedSiteSettings) {
        try {
          const parsed = JSON.parse(savedSiteSettings);
          if (parsed && typeof parsed === 'object') {
            if (parsed.phone === '9128282845' || !parsed.phone) {
              parsed.phone = STORE_INFO.phone;
            }
            parsed.logo = normalizeBrandLogo(parsed.logo, BRAND_ASSETS.LOGO_URL);
            parsed.favicon = normalizeBrandLogo(parsed.favicon, BRAND_ASSETS.FAVICON_URL);
            setSiteSettings(parsed);
          }
        } catch (e) { }
      }

      const savedPaymentSettings = localStorage.getItem('ls_payment_settings');
      if (savedPaymentSettings) {
        try {
          const parsed = JSON.parse(savedPaymentSettings);
          if (parsed && typeof parsed === 'object') setPaymentSettings(parsed);
        } catch (e) { }
      }

      const savedBankAccounts = localStorage.getItem('ls_bank_accounts');
      if (savedBankAccounts) {
        try {
          const parsed = JSON.parse(savedBankAccounts);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setBankAccounts(parsed);
            const primary = parsed.find((b: any) => b.isPrimary) || parsed[0];
            if (primary) {
              setInvoiceSettings((prev) => ({
                ...prev,
                accountHolderName: primary.accountHolderName || prev.accountHolderName,
                bankName: primary.bankName || prev.bankName,
                accountNumber: primary.accountNumber || prev.accountNumber,
                ifscCode: primary.ifscCode || prev.ifscCode,
                branch: primary.branch || prev.branch,
              }));
            }
          } else {
            setBankAccounts(DEFAULT_BANK_ACCOUNTS);
            localStorage.setItem('ls_bank_accounts', JSON.stringify(DEFAULT_BANK_ACCOUNTS));
          }
        } catch {
          setBankAccounts(DEFAULT_BANK_ACCOUNTS);
        }
      } else {
        setBankAccounts(DEFAULT_BANK_ACCOUNTS);
        localStorage.setItem('ls_bank_accounts', JSON.stringify(DEFAULT_BANK_ACCOUNTS));
      }
    } catch (e) {
      console.error('LocalStorage load error:', e);
    }

    if (typeof window !== 'undefined') {
      const p = window.location.pathname || '';
      if (!p.startsWith('/rider') && !p.startsWith('/staff') && !p.startsWith('/portal-access')) {
        syncWithDatabase();
      }
    }
  }, [syncWithDatabase]);

  // Live Auto-Sync for Mobile App & Web (Heartbeat + Visibility + Window Focus)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = window.location.pathname || '';
    const isLightOpsRoute = p.startsWith('/rider') || p.startsWith('/staff') || p.startsWith('/portal-access');

    // Expose global bridge hook for Native Android App (MainActivity.java)
    (window as any).__lapiezSync = () => {
      syncWithDatabase({ forceFresh: true }).catch(() => { });
    };

    let lastForegroundSyncTime = 0;
    const handleForegroundSync = () => {
      if (isLightOpsRoute) return;
      const now = Date.now();
      if (document.visibilityState === 'visible' && now - lastForegroundSyncTime > 30000) {
        lastForegroundSyncTime = now;
        syncWithDatabase().catch(() => { });
      }
    };

    const unsubscribeBroadcast = subscribeToCmsUpdates(() => {
      if (!isLightOpsRoute) {
        syncWithDatabase({ forceFresh: true }).catch(() => { });
      }
    });

    window.addEventListener('focus', handleForegroundSync);
    document.addEventListener('visibilitychange', handleForegroundSync);

    // 60-second lightweight background heartbeat using warm server cache
    const heartbeat = setInterval(() => {
      if (!isLightOpsRoute && document.visibilityState === 'visible') {
        syncWithDatabase().catch(() => { });
      }
    }, 60000);

    return () => {
      unsubscribeBroadcast();
      window.removeEventListener('focus', handleForegroundSync);
      document.removeEventListener('visibilitychange', handleForegroundSync);
      clearInterval(heartbeat);
    };
  }, [syncWithDatabase]);

  const addToCart = (
    product: Product,
    qty: number = 1,
    variant?: { id: string; name: string; price?: number | null }
  ) => {
    const isOutOfStock = product.inStock === false || (product.stockQuantity !== undefined && product.stockQuantity !== null && Number(product.stockQuantity) <= 0);
    if (isOutOfStock) {
      showToast(`Sorry, "${product.name}" is currently Out of Stock!`);
      return;
    }

    const addCount = Math.max(1, qty);
    const chosenVariantId = variant?.id || undefined;
    const effectiveProduct =
      variant && typeof variant.price === 'number' && variant.price > 0
        ? { ...product, price: variant.price }
        : product;

    setCart((prev) => {
      const idx = prev.findIndex(
        (item) => item.product.id === product.id && (item.variantId || undefined) === chosenVariantId
      );
      let updated: CartItem[];
      if (idx >= 0) {
        updated = [...prev];
        updated[idx].quantity += addCount;
      } else {
        updated = [
          {
            product: effectiveProduct,
            quantity: addCount,
            ...(chosenVariantId ? { variantId: chosenVariantId, variantName: variant?.name, variantPrice: variant?.price ?? undefined } : {}),
          },
          ...prev,
        ];
      }
      try {
        localStorage.setItem('ls_cart', JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });
    const label = variant?.name ? `${product.name} (${variant.name})` : product.name;
    showToast(addCount > 1 ? `Added ${addCount}x "${label}" to cart!` : `Added "${label}" to cart!`);
  };

  const updateQuantity = (id: string, qty: number, variantId?: string) => {
    if (qty <= 0) {
      removeFromCart(id, variantId);
      return;
    }
    const updated = cart.map((item) => {
      const match = item.product.id === id && (!variantId || item.variantId === variantId);
      if (match) {
        return { ...item, quantity: qty };
      }
      return item;
    });
    setCart(updated);
    try {
      localStorage.setItem('ls_cart', JSON.stringify(updated));
    } catch (e) { }
  };

  const removeFromCart = (id: string, variantId?: string) => {
    const updated = cart.filter(
      (item) => !(item.product.id === id && (!variantId || item.variantId === variantId))
    );
    setCart(updated);
    try {
      localStorage.setItem('ls_cart', JSON.stringify(updated));
    } catch (e) { }
    showToast('Item removed from cart');
  };

  const clearCart = () => {
    setCart([]);
    try {
      localStorage.removeItem('ls_cart');
    } catch (e) { }
  };

  const toggleWishlist = (product: Product) => {
    setWishlistIds((prev) => {
      let updated: string[];
      if (prev.includes(product.id)) {
        updated = prev.filter((id) => id !== product.id);
        showToast('Removed from wishlist');
      } else {
        updated = [...prev, product.id];
        showToast('Added to wishlist');
      }
      try {
        localStorage.setItem('ls_wishlist', JSON.stringify(updated));
      } catch (e) { }
      return updated;
    });
  };

  const placeOrder = async (newOrder: any): Promise<Invoice> => {
    try {
      // Direct frictionless checkout support: If customer session is absent, link guest details seamlessly
      const guestEmail = newOrder.customerEmail || newOrder.email || (newOrder.phone ? `${newOrder.phone}@customer.lapiez.com` : 'customer@lapiez.com');
      const guestId = customer?.id || newOrder.customerId || `cust-${Date.now()}`;
      const guestName = customer?.user_metadata?.full_name || customer?.user_metadata?.name || newOrder.customerName || 'Valued Customer';

      const orderPayload = {
        ...newOrder,
        customerId: guestId,
        customerEmail: guestEmail,
      };
      const response = await fetch('/api/cms/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Order could not be placed');

      const savedOrder = data.order;
      if (data.orderAccessToken && savedOrder?.orderId) {
        try {
          const tokMap = JSON.parse(localStorage.getItem('ls_order_tokens') || '{}');
          tokMap[savedOrder.orderId] = data.orderAccessToken;
          localStorage.setItem('ls_order_tokens', JSON.stringify(tokMap));
        } catch { }
      }
      if (!customer) {
        loginCustomerManually({
          id: guestId,
          name: guestName,
          email: guestEmail,
          phone: savedOrder.phone || '',
        });
      }
      const updated = [savedOrder, ...orders.filter((o) => o.orderId !== savedOrder.orderId)];
      setOrders(updated);
      setCart([]);
      const newInvoice = createInvoiceFromOrder(savedOrder);
      try {
        localStorage.setItem('ls_orders', JSON.stringify(updated));
        localStorage.setItem('ls_last_order', JSON.stringify(savedOrder));
        localStorage.setItem('ls_last_invoice', JSON.stringify(newInvoice));
        localStorage.setItem('ls_cart', JSON.stringify([]));
        if (savedOrder.phone) {
          const cleanPhone = savedOrder.phone.replace(/\D/g, '').slice(-10);
          localStorage.setItem('ls_customer_phone', cleanPhone);
        }
      } catch { }
      showToast(`Order #${savedOrder.orderId} placed! Live confirmation & bill status opened.`);
      broadcastCmsUpdate('orders');
      fetchCustomerNotifications().catch(() => { });
      return { ...newInvoice, orderId: savedOrder.orderId };
    } catch (e) {
      console.error('Order save error:', e);
      throw e;
    }
  };

  const fetchOrders = useCallback(async (): Promise<any[]> => {
    try {
      const res = await adminFetch('/api/cms/orders');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.orders)) {
          setOrders(data.orders);
          try {
            localStorage.setItem('ls_orders', JSON.stringify(data.orders));
          } catch (e) { }
          return data.orders;
        }
      }
    } catch (e) {
      console.warn('Orders fetch error:', e);
    }
    return [];
  }, []);

  const createLead = (leadData: any) => {
    const newLead = {
      id: `lead-${Date.now()}`,
      customerName: leadData.customerName,
      phone: leadData.phone,
      location: 'Garhwa / Palamu',
      type: leadData.type,
      requirement:
        leadData.requirement ||
        (leadData.type === 'CCTV Setup'
          ? `${leadData.cameraCount}x ${leadData.cameraType} for ${leadData.propertyType}, Storage: ${leadData.storage}`
          : `Custom PC: ${leadData.cpu} + ${leadData.gpu} + ${leadData.ram}`),
      estimatedBudget: leadData.estimatedBudget,
      date: leadData.date || new Date().toISOString().split('T')[0],
      status: 'New' as const,
    };
    const updated = [newLead, ...leads];
    setLeads(updated);
    try {
      localStorage.setItem('ls_leads', JSON.stringify(updated));
    } catch (e) { }
    fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: leadData.customerName || 'Customer',
        phone: leadData.phone || '',
        interest: leadData.type || 'Consultation Request',
        notes: newLead.requirement,
        source: leadData.source || leadData.type || 'Website Builder Form',
      }),
    }).catch(() => {});
    showToast('Consultation request sent to Garhwa showroom!');
  };

  const updateProducts = async (prods: Product[]) => {
    const previous = [...products];
    setProducts(prods);
    try {
      safeSaveProductsToLocalStorage(prods);
      const changes = prods.filter((product) => {
        const prevProd = previous.find((current) => current.id === product.id || (product.sku && current.sku === product.sku));
        return prevProd && (prevProd.inStock !== product.inStock || prevProd.stockQuantity !== product.stockQuantity || prevProd.price !== product.price);
      });

      if (changes.length === 0) return;

      // Single atomic batch update to database instead of flooding with separate PUT requests
      const res = await adminFetch('/api/cms/products', {
        method: 'PUT',
        body: JSON.stringify({
          batch: changes.map((product) => ({
            id: product.id,
            sku: product.sku,
            name: product.name,
            inStock: product.inStock,
            stockQuantity: product.inStock === false ? 0 : (product.stockQuantity || 10),
            price: product.price,
            status: product.status || 'active',
          })),
        }),
      });

      if (res.ok) {
        broadcastCmsUpdate('products');
      } else {
        setProducts(previous);
        safeSaveProductsToLocalStorage(previous);
        showToast('Failed to save stock changes to database. Reverted.');
      }
    } catch (e) {
      setProducts(previous);
      safeSaveProductsToLocalStorage(previous);
      showToast('Error saving stock to database.');
    }
  };

  const updateOrders = async (ords: any[]) => {
    const prevOrders = [...orders];
    setOrders(ords);
    try {
      localStorage.setItem('ls_orders', JSON.stringify(ords));
      const changes = ords.filter((order) => {
        const previous = prevOrders.find((current) => current.orderId === order.orderId);
        return previous && (
          previous.paymentStatus !== order.paymentStatus ||
          previous.orderStatus !== order.orderStatus ||
          previous.pickupHandedBy !== order.pickupHandedBy ||
          (previous as any).approvedBy !== (order as any).approvedBy
        );
      });
      const responses = await Promise.all(changes.map(async (order) => {
        const res = await adminFetch('/api/cms/orders', {
          method: 'PUT',
          body: JSON.stringify({
            orderId: order.orderId,
            paymentStatus: order.paymentStatus,
            orderStatus: order.orderStatus,
            pickupHandedBy: order.pickupHandedBy,
            approvedBy: (order as any).approvedBy,
          }),
        });
        const data = await res.json().catch(() => null);
        return { ok: res.ok, orderId: order.orderId, serverOrder: data?.order };
      }));
      const hasFailed = responses.some((r) => !r.ok);
      if (hasFailed) {
        setOrders(prevOrders);
        try { localStorage.setItem('ls_orders', JSON.stringify(prevOrders)); } catch { }
        showToast('Failed to update orders in database. Reverted.');
      } else {
        const serverMap = new Map<string, any>();
        responses.forEach((r) => {
          if (r.serverOrder?.orderId) serverMap.set(r.serverOrder.orderId, r.serverOrder);
        });
        if (serverMap.size > 0) {
          const synced = ords.map((o) => serverMap.get(o.orderId) || o);
          setOrders(synced);
          try {
            localStorage.setItem('ls_orders', JSON.stringify(synced));
            const lastRaw = localStorage.getItem('ls_last_order');
            if (lastRaw) {
              const lastParsed = JSON.parse(lastRaw);
              if (lastParsed?.orderId && serverMap.has(lastParsed.orderId)) {
                localStorage.setItem('ls_last_order', JSON.stringify(serverMap.get(lastParsed.orderId)));
              }
            }
          } catch { }
        }
        broadcastCmsUpdate('orders');
      }
    } catch (e) {
      setOrders(prevOrders);
      try { localStorage.setItem('ls_orders', JSON.stringify(prevOrders)); } catch { }
    }
  };

  const updateLeads = (lds: any[]) => {
    setLeads(lds);
    try {
      localStorage.setItem('ls_leads', JSON.stringify(lds));
    } catch (e) { }
  };

  // CMS Server Update Handlers
  const updateSiteSettings = async (settings: Partial<SiteSettings>) => {
    const prevSite = siteSettings;
    const updated = { ...siteSettings, ...settings };
    setSiteSettings(updated);
    try {
      localStorage.setItem('ls_site_settings', JSON.stringify(updated));
    } catch (e) { }
    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({ siteSettings: updated }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      broadcastCmsUpdate('settings');
      showToast('Store settings saved successfully!');
    } catch (e: any) {
      console.error('Failed to update site settings in DB:', e);
      setSiteSettings(prevSite);
      try { localStorage.setItem('ls_site_settings', JSON.stringify(prevSite)); } catch { }
      showToast(`Database error: ${e.message || 'Failed to save settings'}. Reverted.`);
    }
  };

  const updateThemeSettings = async (theme: Partial<ThemeSettings>) => {
    const prevTheme = themeSettings;
    const updated = { ...themeSettings, ...theme };
    setThemeSettings(updated);
    try {
      const res = await adminFetch('/api/cms/theme', {
        method: 'PUT',
        body: JSON.stringify(updated),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      broadcastCmsUpdate('theme');
      showToast('Theme colors updated in database!');
    } catch (e: any) {
      console.error('Failed to update theme:', e);
      setThemeSettings(prevTheme);
      showToast(`Database error: ${e.message || 'Failed to save theme'}. Reverted.`);
    }
  };

  const updatePaymentSettings = async (payment: Partial<PaymentSettings>) => {
    const prevPayment = paymentSettings;
    const updated = {
      ...paymentSettings,
      ...payment,
      bankAccountsJson: serializeBankAccountsWithConfig(bankAccounts, paymentMethodsConfig),
    };
    setPaymentSettings(updated);
    try {
      localStorage.setItem('ls_payment_settings', JSON.stringify(updated));
    } catch (e) { }
    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({ paymentSettings: updated }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      broadcastCmsUpdate('payment');
      showToast('Payment & UPI settings saved successfully!');
    } catch (e: any) {
      console.error('Failed to update payment settings in DB:', e);
      setPaymentSettings(prevPayment);
      try { localStorage.setItem('ls_payment_settings', JSON.stringify(prevPayment)); } catch { }
      showToast(`Database error: ${e.message || 'Failed to save payment settings'}. Reverted.`);
    }
  };

  const updatePaymentMethodsConfig = async (config: Partial<PaymentMethodsConfig>) => {
    const prevMethods = paymentMethodsConfig;
    const prevPayment = paymentSettings;
    const updatedMethods = { ...paymentMethodsConfig, ...config };
    setPaymentMethodsConfig(updatedMethods);
    try {
      localStorage.setItem('ls_payment_methods_config', JSON.stringify(updatedMethods));
    } catch (e) { }

    const updatedPayment = {
      ...paymentSettings,
      codEnabled: updatedMethods.enableCOD,
      bankAccountsJson: serializeBankAccountsWithConfig(bankAccounts, updatedMethods),
    };
    setPaymentSettings(updatedPayment);
    try {
      localStorage.setItem('ls_payment_settings', JSON.stringify(updatedPayment));
    } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({ paymentSettings: updatedPayment }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      broadcastCmsUpdate('payment_methods');
      showToast('Payment methods configuration saved!');
    } catch (e: any) {
      console.error('Failed to update payment methods in DB:', e);
      setPaymentMethodsConfig(prevMethods);
      setPaymentSettings(prevPayment);
      showToast(`Database error: ${e.message || 'Failed to save payment methods'}. Reverted.`);
    }
  };

  const updateStoreAndPaymentSettings = async (
    site: Partial<SiteSettings>,
    payment: Partial<PaymentSettings>,
    methodsConfig?: Partial<PaymentMethodsConfig>
  ) => {
    const prevSite = siteSettings;
    const prevPayment = paymentSettings;
    const prevMethods = paymentMethodsConfig;

    const updatedMethods = methodsConfig ? { ...paymentMethodsConfig, ...methodsConfig } : paymentMethodsConfig;
    if (methodsConfig) {
      setPaymentMethodsConfig(updatedMethods);
      try {
        localStorage.setItem('ls_payment_methods_config', JSON.stringify(updatedMethods));
      } catch (e) { }
    }

    const updatedSite = {
      ...siteSettings,
      ...site,
      twitterUrl: site.googleMapsUrl || site.twitterUrl || siteSettings.googleMapsUrl || siteSettings.twitterUrl || STORE_INFO.mapsUrl,
      googleMapsUrl: site.googleMapsUrl || site.twitterUrl || siteSettings.googleMapsUrl || siteSettings.twitterUrl || STORE_INFO.mapsUrl,
    };

    const combinedBankJson = serializeBankAccountsWithConfig(
      bankAccounts,
      updatedMethods
    );

    const updatedPayment = {
      ...paymentSettings,
      ...payment,
      codEnabled: methodsConfig ? updatedMethods.enableCOD : (payment.codEnabled !== undefined ? payment.codEnabled : paymentSettings.codEnabled),
      bankAccountsJson: combinedBankJson,
    };

    setSiteSettings(updatedSite);
    setPaymentSettings(updatedPayment);
    try {
      localStorage.setItem('ls_site_settings', JSON.stringify(updatedSite));
      localStorage.setItem('ls_payment_settings', JSON.stringify(updatedPayment));
    } catch (e) { }
    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({ siteSettings: updatedSite, paymentSettings: updatedPayment }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      broadcastCmsUpdate('store_settings');
      showToast('Store details & Payment settings saved permanently to database!');
    } catch (e: any) {
      console.error('Failed to update settings in DB:', e);
      setSiteSettings(prevSite);
      setPaymentSettings(prevPayment);
      if (methodsConfig) setPaymentMethodsConfig(prevMethods);
      showToast(`Database error: ${e.message || 'Failed to save settings'}. Reverted.`);
    }
  };

  const addBankAccount = async (accountData: Omit<BankAccount, 'id' | 'createdAt'>): Promise<BankAccount> => {
    const newAccount: BankAccount = {
      ...accountData,
      id: `bank-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    let updated = [...bankAccounts];
    if (newAccount.isPrimary) {
      updated = updated.map(a => ({ ...a, isPrimary: false }));
    }
    updated.push(newAccount);
    setBankAccounts(updated);
    try {
      localStorage.setItem('ls_bank_accounts', JSON.stringify(updated));
    } catch (e) { }

    if (newAccount.isPrimary || updated.length === 1) {
      updateInvoiceSettings({
        accountHolderName: newAccount.accountHolderName,
        bankName: newAccount.bankName,
        accountNumber: newAccount.accountNumber,
        ifscCode: newAccount.ifscCode,
        branch: newAccount.branch,
      });
    }

    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({
          paymentSettings: {
            ...paymentSettings,
            bankAccountsJson: serializeBankAccountsWithConfig(updated, paymentMethodsConfig),
          },
        }),
      });
      if (res.ok) {
        broadcastCmsUpdate('bank_accounts');
      }
    } catch (e) { }

    showToast(`Bank account "${newAccount.bankName}" added!`);
    return newAccount;
  };

  const updateBankAccount = async (id: string, updates: Partial<BankAccount>): Promise<boolean> => {
    let updated = bankAccounts.map((acc) => {
      if (acc.id === id) {
        return { ...acc, ...updates };
      }
      if (updates.isPrimary) {
        return { ...acc, isPrimary: false };
      }
      return acc;
    });
    setBankAccounts(updated);
    try {
      localStorage.setItem('ls_bank_accounts', JSON.stringify(updated));
    } catch (e) { }

    const primaryAcc = updated.find(a => a.isPrimary) || (updates.isPrimary ? updated.find(a => a.id === id) : null);
    if (primaryAcc) {
      updateInvoiceSettings({
        accountHolderName: primaryAcc.accountHolderName,
        bankName: primaryAcc.bankName,
        accountNumber: primaryAcc.accountNumber,
        ifscCode: primaryAcc.ifscCode,
        branch: primaryAcc.branch,
      });
    }

    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({
          paymentSettings: {
            ...paymentSettings,
            bankAccountsJson: serializeBankAccountsWithConfig(updated, paymentMethodsConfig),
          },
        }),
      });
      if (res.ok) {
        broadcastCmsUpdate('bank_accounts');
      }
    } catch (e) { }

    showToast('Bank details updated successfully!');
    return true;
  };

  const deleteBankAccount = async (id: string): Promise<boolean> => {
    if (bankAccounts.length <= 1) {
      showToast('Cannot delete the only bank account. At least 1 bank account is required.');
      return false;
    }
    const target = bankAccounts.find(a => a.id === id);
    let updated = bankAccounts.filter((a) => a.id !== id);
    if (target?.isPrimary && updated.length > 0) {
      updated[0].isPrimary = true;
      updateInvoiceSettings({
        accountHolderName: updated[0].accountHolderName,
        bankName: updated[0].bankName,
        accountNumber: updated[0].accountNumber,
        ifscCode: updated[0].ifscCode,
        branch: updated[0].branch,
      });
    }
    setBankAccounts(updated);
    try {
      localStorage.setItem('ls_bank_accounts', JSON.stringify(updated));
    } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({
          paymentSettings: {
            ...paymentSettings,
            bankAccountsJson: serializeBankAccountsWithConfig(updated, paymentMethodsConfig),
          },
        }),
      });
      if (res.ok) {
        broadcastCmsUpdate('bank_accounts');
      }
    } catch (e) { }

    showToast('Bank account removed successfully!');
    return true;
  };

  const setPrimaryBankAccount = async (id: string): Promise<boolean> => {
    const updated = bankAccounts.map((a) => ({
      ...a,
      isPrimary: a.id === id,
    }));
    setBankAccounts(updated);
    try {
      localStorage.setItem('ls_bank_accounts', JSON.stringify(updated));
    } catch (e) { }

    const primary = updated.find(a => a.id === id);
    if (primary) {
      updateInvoiceSettings({
        accountHolderName: primary.accountHolderName,
        bankName: primary.bankName,
        accountNumber: primary.accountNumber,
        ifscCode: primary.ifscCode,
        branch: primary.branch,
      });
    }

    try {
      const res = await adminFetch('/api/cms/settings', {
        method: 'PUT',
        body: JSON.stringify({
          paymentSettings: {
            ...paymentSettings,
            bankAccountsJson: serializeBankAccountsWithConfig(updated, paymentMethodsConfig),
          },
        }),
      });
      if (res.ok) {
        broadcastCmsUpdate('bank_accounts');
      }
    } catch (e) { }

    showToast(`"${primary?.bankName}" set as primary bank account!`);
    return true;
  };

  // Dynamically apply Theme CSS Variables to document root
  useEffect(() => {
    if (typeof document !== 'undefined' && themeSettings) {
      document.documentElement.style.setProperty('--primary-color', themeSettings.primaryColor || '#1A56DB');
      document.documentElement.style.setProperty('--secondary-color', themeSettings.secondaryColor || '#FB641B');
      document.documentElement.style.setProperty('--deal-color', themeSettings.dealColor || '#15803D');
    }
  }, [themeSettings]);

  const updateBanners = async (newBanners: CMSBanner[]) => {
    setBanners(newBanners);
    showToast('Banners updated!');
  };

  const addBanner = async (bannerData: Partial<CMSBanner>) => {
    try {
      const gradient = encodeBannerConfig(
        bannerData.bgGradient || 'from-[#0A1633] via-[#0F2960] to-[#1A56DB]',
        bannerData.targetDevice || 'all',
        bannerData.bannerType || 'full_image'
      );
      const payload = {
        title: bannerData.title || '',
        titleHighlight: bannerData.titleHighlight || '',
        subtitle: bannerData.subtitle || '',
        badge: bannerData.badge || '',
        desktopImage: bannerData.desktopImage || '',
        mobileImage: bannerData.mobileImage || bannerData.desktopImage || '',
        buttonText: bannerData.buttonText || 'Shop Deals',
        buttonUrl: bannerData.buttonUrl || '/shop',
        whatsappMsg: bannerData.whatsappMsg || `Hello Lapiez Garhwa, I want to inquire about: ${bannerData.title || 'offers'}`,
        bgGradient: gradient,
        position: bannerData.position || (banners.length + 1),
        status: bannerData.status || 'active',
      };
      const res = await adminFetch('/api/cms/banners', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        setBanners((prev) => [...prev, data.banner]);
        broadcastCmsUpdate('banners');
        showToast('New Banner added to database!');
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to add banner');
      }
    } catch (e) {
      console.error('Failed to add banner:', e);
      showToast('Error saving banner');
    }
  };

  const editBanner = async (bannerData: CMSBanner) => {
    const prevBanners = banners;
    try {
      const gradient = encodeBannerConfig(
        bannerData.bgGradient || 'from-[#0A1633] via-[#0F2960] to-[#1A56DB]',
        bannerData.targetDevice || 'all',
        bannerData.bannerType || 'full_image'
      );
      const payload = {
        id: bannerData.id,
        title: bannerData.title || '',
        titleHighlight: bannerData.titleHighlight || '',
        subtitle: bannerData.subtitle || '',
        badge: bannerData.badge || '',
        desktopImage: bannerData.desktopImage || '',
        mobileImage: bannerData.mobileImage || bannerData.desktopImage || '',
        buttonText: bannerData.buttonText || 'Shop Deals',
        buttonUrl: bannerData.buttonUrl || '/shop',
        whatsappMsg: bannerData.whatsappMsg || `Hello Lapiez Garhwa, I want to inquire about: ${bannerData.title || 'offers'}`,
        bgGradient: gradient,
        position: bannerData.position ?? 1,
        status: bannerData.status || 'active',
      };
      setBanners((prev) => prev.map((b) => (b.id === bannerData.id ? { ...b, ...bannerData, bgGradient: gradient } : b)));
      const res = await adminFetch('/api/cms/banners', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        broadcastCmsUpdate('banners');
        showToast('Banner updated in database!');
      } else {
        setBanners(prevBanners);
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to update banner. Reverted.');
      }
    } catch (e) {
      setBanners(prevBanners);
      console.error('Failed to update banner:', e);
      showToast('Error updating banner');
    }
  };

  const deleteBanner = async (id: string) => {
    const prevBanners = banners;
    try {
      setBanners((prev) => prev.filter((b) => b.id !== id));
      const res = await adminFetch(`/api/cms/banners?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        broadcastCmsUpdate('banners');
        showToast('Banner deleted from database!');
      } else {
        setBanners(prevBanners);
        showToast('Failed to delete banner from database. Reverted.');
      }
    } catch (e) {
      setBanners(prevBanners);
      console.error('Failed to delete banner:', e);
      showToast('Error deleting banner');
    }
  };

  const resetBannersToDefault = async () => {
    try {
      const res = await adminFetch('/api/cms/banners', {
        method: 'POST',
        body: JSON.stringify({ action: 'seed_defaults' }),
      });
      if (res.ok) {
        setBanners(INITIAL_BANNERS);
        try {
          localStorage.setItem('ls_banners', JSON.stringify(INITIAL_BANNERS));
        } catch (e) { }
        broadcastCmsUpdate('banners');
        showToast('All 6 official storefront banners restored!');
        return true;
      }
    } catch (e) {
      console.error('Failed to reset banners in DB:', e);
    }
    setBanners(INITIAL_BANNERS);
    try {
      localStorage.setItem('ls_banners', JSON.stringify(INITIAL_BANNERS));
    } catch (e) { }
    showToast('Official banners restored!');
    return true;
  };

  const addProductToDb = async (prod: Partial<Product>) => {
    // Ensure collision-free unique SKU for database
    const catClean = ((prod.category || 'GEN') as string).replace(/[^a-zA-Z]/g, '').substring(0, 3).toUpperCase() || 'GEN';
    let sku = prod.sku?.trim();
    if (!sku || products.some(p => p.sku && p.sku.toLowerCase() === sku!.toLowerCase())) {
      sku = `LS-${catClean}-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
    const finalProd = { ...prod, sku };

    // 1. Instant optimistic catalog insertion so admin sees it with 0ms delay!
    const tempId = `prod-temp-${Date.now()}`;
    const optimisticProduct: Product = {
      id: tempId,
      name: finalProd.name || 'New Product',
      slug: finalProd.slug || `prod-${Date.now()}`,
      category: finalProd.category || ('Laptops' as any),
      subcategory: finalProd.subcategory || undefined,
      brand: finalProd.brand || 'Generic',
      price: Number(finalProd.price) || 0,
      mrp: Number(finalProd.mrp) || Number(finalProd.price) || 0,
      discount: Number(finalProd.discount) || 0,
      specs: finalProd.specs || '',
      description: finalProd.description || '',
      image: finalProd.image || '',
      images: Array.isArray(finalProd.images) && finalProd.images.length > 0 ? finalProd.images : (finalProd.image ? [finalProd.image] : []),
      inStock: finalProd.inStock ?? true,
      stockQuantity: finalProd.stockQuantity !== undefined ? Number(finalProd.stockQuantity) : 10,
      sku: sku,
      serialNumber: finalProd.serialNumber || '',
      rating: finalProd.rating || 4.8,
      reviewsCount: finalProd.reviewsCount || 12,
      status: 'active',
      gstRate: finalProd.gstRate !== undefined ? Number(finalProd.gstRate) : 18,
      hsnCode: finalProd.hsnCode || '8471',
      stores: finalProd.stores || ['LAPIEZ_GARHWA', 'LAPIEZ_RANCHI', 'LAPIEZ_DELHI'],
    };

    setProducts((prev) => {
      const updated = [optimisticProduct, ...prev.filter(p => p.id !== tempId && (!p.sku || p.sku.toLowerCase() !== sku.toLowerCase()))];
      safeSaveProductsToLocalStorage(updated);
      return updated;
    });

    try {
      const res = await adminFetch('/api/cms/products', {
        method: 'POST',
        body: JSON.stringify(finalProd),
      });

      if (res.ok) {
        const data = await res.json();
        const created = normalizeProduct(data.product);
        setProducts((prev) => {
          const updated = prev.map(p => (p.id === tempId || p.sku === created.sku ? created : p));
          safeSaveProductsToLocalStorage(updated);
          return updated;
        });
        broadcastCmsUpdate('products');
        syncWithDatabase({ forceFresh: true }).catch(() => { });
        showToast(`Product "${created.name}" saved to database! ✨`);
        return created;
      } else {
        // Rollback optimistic product
        setProducts((prev) => {
          const reverted = prev.filter(p => p.id !== tempId);
          safeSaveProductsToLocalStorage(reverted);
          return reverted;
        });
        const err = await res.json().catch(() => ({}));
        const errorMessage = res.status === 401
          ? 'Admin session expired. Please re-login to the Admin Panel.'
          : (err.error || `Server error (${res.status}): Failed to save product`);
        showToast(errorMessage);
        throw new Error(errorMessage);
      }
    } catch (e: any) {
      // Rollback optimistic product
      setProducts((prev) => {
        const reverted = prev.filter(p => p.id !== tempId);
        safeSaveProductsToLocalStorage(reverted);
        return reverted;
      });
      console.error('Failed to add product to DB:', e);
      throw e;
    }
  };

  const fetchTrashProducts = async () => {
    try {
      setIsLoadingTrash(true);
      const res = await adminFetch('/api/cms/products?trash=true');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.products)) {
          setTrashProducts(data.products.map(normalizeProduct));
        }
      }
    } catch (e) {
      console.error('Failed to fetch trash products:', e);
    } finally {
      setIsLoadingTrash(false);
    }
  };

  const deleteProductFromDb = async (id: string, permanent = false) => {
    const prevProducts = products;
    const prevTrash = trashProducts;
    try {
      const prodToDelete = products.find(p => p.id === id || p.sku === id || (p as any).dbId === id)
        || trashProducts.find(p => p.id === id || p.sku === id || (p as any).dbId === id);
      const sku = prodToDelete?.sku;
      const targetId = prodToDelete?.id || id;

      if (!permanent) {
        // Soft-delete: Move to Dustbin (15 Days Retention)
        setProducts((prev) => {
          const next = prev.filter((p) =>
            p.id !== id &&
            p.id !== targetId &&
            (p as any).dbId !== id &&
            (p as any).dbId !== targetId &&
            (!sku || !p.sku || p.sku.toLowerCase() !== sku.toLowerCase())
          );
          safeSaveProductsToLocalStorage(next);
          return next;
        });

        if (prodToDelete) {
          const trashedItem: Product = {
            ...prodToDelete,
            status: 'trash',
            deletedAt: new Date().toISOString()
          };
          setTrashProducts(prev => [trashedItem, ...prev.filter(p => p.id !== targetId)]);
        }

        const res = await adminFetch(`/api/cms/products?id=${encodeURIComponent(targetId)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          broadcastCmsUpdate('products');
          syncWithDatabase({ forceFresh: true }).catch(() => { });
          showToast('Product moved to Dustbin! Kept safely for 15 days.');
        } else {
          setProducts(prevProducts);
          setTrashProducts(prevTrash);
          safeSaveProductsToLocalStorage(prevProducts);
          const err = await res.json().catch(() => ({}));
          showToast(err.error || 'Failed to move product to Dustbin on server');
        }
      } else {
        // Hard delete: Permanent deletion from database
        setTrashProducts(prev => prev.filter(p => p.id !== id && p.id !== targetId));
        setProducts(prev => prev.filter(p => p.id !== id && p.id !== targetId));

        const res = await adminFetch(`/api/cms/products?id=${encodeURIComponent(targetId)}&permanent=true`, {
          method: 'DELETE',
        });
        if (res.ok) {
          try {
            const saved = localStorage.getItem('ls_products_v3');
            if (saved) {
              const parsed = JSON.parse(saved);
              const filtered = parsed.filter((p: any) => p.id !== id && p.id !== targetId);
              safeSaveProductsToLocalStorage(filtered);
            }
          } catch (e) { }
          broadcastCmsUpdate('products');
          syncWithDatabase({ forceFresh: true }).catch(() => { });
          showToast('Product permanently deleted from database!');
        } else {
          setProducts(prevProducts);
          setTrashProducts(prevTrash);
          safeSaveProductsToLocalStorage(prevProducts);
          const err = await res.json().catch(() => ({}));
          showToast(err.error || 'Failed to permanently delete product on server');
        }
      }
    } catch (e) {
      console.error('Failed to delete product:', e);
      setProducts(prevProducts);
      setTrashProducts(prevTrash);
      safeSaveProductsToLocalStorage(prevProducts);
      showToast('Error communicating with server');
    }
  };

  const restoreProductFromDb = async (id: string) => {
    const prevProducts = products;
    const prevTrash = trashProducts;
    try {
      const prodToRestore = trashProducts.find(p => p.id === id || p.sku === id || (p as any).dbId === id);
      const targetId = prodToRestore?.id || id;

      setTrashProducts(prev => prev.filter(p => p.id !== id && p.id !== targetId));

      if (prodToRestore) {
        const restored: Product = {
          ...prodToRestore,
          status: 'active',
          deletedAt: null
        };
        setProducts(prev => {
          const exists = prev.some(p => p.id === targetId || (p.sku && prodToRestore.sku && p.sku.toLowerCase() === prodToRestore.sku.toLowerCase()));
          const next = exists ? prev : [restored, ...prev];
          safeSaveProductsToLocalStorage(next);
          return next;
        });
      }

      const res = await adminFetch(`/api/cms/products?action=restore&id=${encodeURIComponent(targetId)}`, {
        method: 'PATCH',
      });
      if (res.ok) {
        broadcastCmsUpdate('products');
        syncWithDatabase({ forceFresh: true }).catch(() => { });
        showToast('Product restored to Active Catalog!');
      } else {
        setProducts(prevProducts);
        setTrashProducts(prevTrash);
        safeSaveProductsToLocalStorage(prevProducts);
        showToast('Failed to restore product on server');
      }
    } catch (e) {
      console.error('Failed to restore product:', e);
      setProducts(prevProducts);
      setTrashProducts(prevTrash);
      safeSaveProductsToLocalStorage(prevProducts);
      showToast('Error communicating with server');
    }
  };

  const restoreAllTrash = async () => {
    const prevProducts = products;
    const prevTrash = trashProducts;
    try {
      const items = [...trashProducts];
      setTrashProducts([]);
      setProducts(prev => {
        const restored = items.map(p => ({ ...p, status: 'active', deletedAt: null }));
        const next = [...restored, ...prev];
        safeSaveProductsToLocalStorage(next);
        return next;
      });

      const res = await adminFetch('/api/cms/products?action=restoreAll', {
        method: 'PATCH',
      });
      if (res.ok) {
        broadcastCmsUpdate('products');
        syncWithDatabase({ forceFresh: true }).catch(() => { });
        showToast('All products restored to active catalog!');
      } else {
        setProducts(prevProducts);
        setTrashProducts(prevTrash);
        safeSaveProductsToLocalStorage(prevProducts);
        showToast('Failed to restore all trash on server');
      }
    } catch (e) {
      console.error('Failed to restore all trash:', e);
      setProducts(prevProducts);
      setTrashProducts(prevTrash);
      safeSaveProductsToLocalStorage(prevProducts);
      showToast('Error communicating with server');
    }
  };

  const emptyTrashDb = async () => {
    const prevTrash = trashProducts;
    try {
      setTrashProducts([]);
      const res = await adminFetch('/api/cms/products?emptyTrash=true', {
        method: 'DELETE',
      });
      if (res.ok) {
        broadcastCmsUpdate('products');
        showToast('Dustbin emptied permanently!');
      } else {
        setTrashProducts(prevTrash);
        showToast('Failed to empty dustbin on server');
      }
    } catch (e) {
      console.error('Failed to empty dustbin:', e);
      setTrashProducts(prevTrash);
      showToast('Error communicating with server');
    }
  };

  const wipeAllProductsFromDb = async (): Promise<boolean> => {
    const prevProducts = products;
    const prevTrash = trashProducts;
    try {
      setProducts([]);
      setTrashProducts([]);
      try {
        localStorage.setItem('ls_products_v3', '[]');
        localStorage.removeItem('ls_products');
      } catch (e) { }

      const res = await adminFetch('/api/cms/wipe-products', {
        method: 'POST',
        body: JSON.stringify({ secret: 'Lapiez@2026#' }),
      });
      if (res.ok) {
        broadcastCmsUpdate('products');
        showToast('All products successfully deleted from database!');
        return true;
      } else {
        setProducts(prevProducts);
        setTrashProducts(prevTrash);
        safeSaveProductsToLocalStorage(prevProducts);
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to wipe products from database');
        return false;
      }
    } catch (e) {
      console.error('Failed to wipe all products:', e);
      setProducts(prevProducts);
      setTrashProducts(prevTrash);
      safeSaveProductsToLocalStorage(prevProducts);
      showToast('Error communicating with server');
      return false;
    }
  };

  const updateProductInDb = async (id: string, updatedFields: Partial<Product>): Promise<boolean> => {
    // Find current product snapshot for precise granular rollback
    const currentProd = products.find((p) => p.id === id || p.sku === id || (p as any).dbId === id);
    const originalProdSnapshot = currentProd ? { ...currentProd } : undefined;
    const sku = currentProd?.sku;
    const name = currentProd?.name;
    const finalFields: Partial<Product> = { ...updatedFields };

    if (finalFields.inStock === false) {
      finalFields.stockQuantity = 0;
    } else if (finalFields.inStock === true && (finalFields.stockQuantity === undefined || finalFields.stockQuantity <= 0)) {
      finalFields.stockQuantity = (currentProd?.stockQuantity && currentProd.stockQuantity > 0) ? currentProd.stockQuantity : 10;
    }

    // Sequence ID for this specific product to ignore stale out-of-order network responses
    const nextSeq = (mutationSeqRef.current.get(id) || 0) + 1;
    mutationSeqRef.current.set(id, nextSeq);

    // 1. Instant optimistic local state update
    setProducts((prev) => {
      const next = prev.map((p) => {
        const isMatch = p.id === id ||
          (p as any).dbId === id ||
          (sku && p.sku && p.sku.toLowerCase() === sku.toLowerCase()) ||
          (name && p.name && p.name.trim().toLowerCase() === name.trim().toLowerCase());
        return isMatch ? { ...p, ...finalFields } : p;
      });
      safeSaveProductsToLocalStorage(next);
      return next;
    });

    try {
      // 2. Persist to Prisma DB
      const res = await adminFetch('/api/cms/products', {
        method: 'PUT',
        body: JSON.stringify({
          id,
          sku: sku || (id.startsWith('LS-') || id.startsWith('MON-') || id.startsWith('FT-') || id.startsWith('KB-') ? id : undefined),
          name,
          ...finalFields
        }),
      });

      // If a newer mutation for this product occurred while in flight, ignore this older response
      if (mutationSeqRef.current.get(id) !== nextSeq) {
        return true;
      }

      if (res.ok) {
        const data = await res.json();
        if (data.product) {
          const updatedProd = normalizeProduct(data.product);
          setProducts((prev) => {
            const next = prev.map((p) => {
              const isMatch = p.id === updatedProd.id ||
                (p as any).dbId === updatedProd.id ||
                (updatedProd.sku && p.sku && p.sku.toLowerCase() === updatedProd.sku.toLowerCase()) ||
                (updatedProd.name && p.name && p.name.trim().toLowerCase() === updatedProd.name.trim().toLowerCase());
              return isMatch ? updatedProd : p;
            });
            safeSaveProductsToLocalStorage(next);
            return next;
          });
        }
        broadcastCmsUpdate('products');
        syncWithDatabase({ forceFresh: true }).catch(() => { });
        return true;
      } else {
        // Granular rollback: ONLY revert this single product, leaving all other products intact
        if (originalProdSnapshot) {
          setProducts((prev) => {
            const reverted = prev.map((p) => {
              const isMatch = p.id === id || (p as any).dbId === id || (sku && p.sku === sku);
              return isMatch ? originalProdSnapshot : p;
            });
            safeSaveProductsToLocalStorage(reverted);
            return reverted;
          });
        }
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to update product in database');
        return false;
      }
    } catch (e) {
      console.error('Failed to update product:', e);
      if (mutationSeqRef.current.get(id) === nextSeq && originalProdSnapshot) {
        setProducts((prev) => {
          const reverted = prev.map((p) => {
            const isMatch = p.id === id || (p as any).dbId === id || (sku && p.sku === sku);
            return isMatch ? originalProdSnapshot : p;
          });
          safeSaveProductsToLocalStorage(reverted);
          return reverted;
        });
      }
      showToast('Error saving product changes');
      return false;
    }
  };

  const updateProductsBulkStock = async (ids: string[], inStock: boolean): Promise<boolean> => {
    if (!ids || ids.length === 0) return true;
    const targetSet = new Set(ids);

    // 1. Instant optimistic update in local state
    setProducts((prev) => {
      const next = prev.map((p) => {
        if (targetSet.has(p.id) || (p.sku && targetSet.has(p.sku))) {
          return {
            ...p,
            inStock,
            stockQuantity: inStock ? (p.stockQuantity && p.stockQuantity > 0 ? p.stockQuantity : 10) : 0,
          };
        }
        return p;
      });
      safeSaveProductsToLocalStorage(next);
      return next;
    });

    try {
      // 2. Persist in database using single atomic updateMany call
      const res = await adminFetch('/api/cms/products', {
        method: 'PUT',
        body: JSON.stringify({
          ids,
          inStock,
          stockQuantity: inStock ? 10 : 0,
        }),
      });

      if (res.ok) {
        broadcastCmsUpdate('products');
        return true;
      } else {
        syncWithDatabase({ forceFresh: true });
        return false;
      }
    } catch (e) {
      console.error('Failed bulk stock update:', e);
      syncWithDatabase({ forceFresh: true });
      return false;
    }
  };

  const updateHomepageSections = async (sections: CMSSection[]) => {
    const prevSections = homepageSections;
    setHomepageSections(sections);
    try {
      localStorage.setItem('ls_homepage_sections', JSON.stringify(sections));
    } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/homepage-sections', {
        method: 'PUT',
        body: JSON.stringify({ sections }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.sections && Array.isArray(data.sections)) {
          setHomepageSections(data.sections);
          try {
            localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections));
          } catch (e) { }
        }
        broadcastCmsUpdate('homepage_sections');
        showToast('Homepage section order saved!');
      } else {
        setHomepageSections(prevSections);
        try {
          localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections));
        } catch (e) { }
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Failed to save sections to database');
      }
    } catch (e) {
      console.error('Failed to update homepage sections:', e);
      setHomepageSections(prevSections);
      try {
        localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections));
      } catch (e) { }
      showToast('Error saving sections');
    }
  };

  const updateHomepageSectionDetails = async (sectionKey: string, details: Partial<CMSSection>) => {
    const prevSections = homepageSections;
    const optimistic = prevSections.map((s) => (s.sectionKey === sectionKey ? { ...s, ...details } : s));
    setHomepageSections(optimistic);
    try { localStorage.setItem('ls_homepage_sections', JSON.stringify(optimistic)); } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/homepage-sections', {
        method: 'PUT',
        body: JSON.stringify({ sectionKey, ...details }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.sections && Array.isArray(data.sections)) {
          setHomepageSections(data.sections);
          try {
            localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections));
          } catch (e) { }
        }
        broadcastCmsUpdate('homepage_sections');
        showToast(`Section "${details.title || sectionKey}" updated!`);
      } else {
        setHomepageSections(prevSections);
        try { localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections)); } catch (e) { }
        showToast('Failed to update section on server');
      }
    } catch (e) {
      console.error('Failed to update section:', e);
      setHomepageSections(prevSections);
      try { localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections)); } catch (e) { }
      showToast('Error updating section');
    }
  };

  const updateHomepageSectionProducts = async (sectionKey: string, productIds: string[]) => {
    const prevSections = homepageSections;
    const optimistic = prevSections.map((s) => (s.sectionKey === sectionKey ? { ...s, productIds } : s));
    setHomepageSections(optimistic);
    try { localStorage.setItem('ls_homepage_sections', JSON.stringify(optimistic)); } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/homepage-sections', {
        method: 'PUT',
        body: JSON.stringify({ sectionKey, productIds }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.sections && Array.isArray(data.sections)) {
          setHomepageSections(data.sections);
          try {
            localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections));
          } catch (e) { }
        }
        broadcastCmsUpdate('homepage_sections');
        showToast(`Products updated for section!`);
      } else {
        setHomepageSections(prevSections);
        try { localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections)); } catch (e) { }
        showToast('Failed to update section products on server');
      }
    } catch (e) {
      console.error('Failed to update section products:', e);
      setHomepageSections(prevSections);
      try { localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections)); } catch (e) { }
      showToast('Error updating section products');
    }
  };

  const resetHomepageSectionsToDefault = async () => {
    try {
      const res = await adminFetch('/api/cms/homepage-sections', {
        method: 'PUT',
        body: JSON.stringify({ resetToDefaults: true }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.sections && Array.isArray(data.sections)) {
          setHomepageSections(data.sections);
          try {
            localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections));
          } catch (e) { }
        }
        broadcastCmsUpdate('homepage_sections');
        showToast('All homepage sections reset to default layout!');
      } else {
        showToast('Failed to reset homepage sections on server');
      }
    } catch (e) {
      console.error('Failed to reset sections:', e);
      showToast('Error resetting sections');
    }
  };

  const makeAllHomepageSectionsVisible = async () => {
    try {
      const res = await adminFetch('/api/cms/homepage-sections', {
        method: 'PUT',
        body: JSON.stringify({ makeAllVisible: true }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.sections && Array.isArray(data.sections)) {
          setHomepageSections(data.sections);
          try {
            localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections));
          } catch (e) { }
        }
        broadcastCmsUpdate('homepage_sections');
        showToast('All homepage sections are now visible!');
      } else {
        showToast('Failed to update section visibility on server');
      }
    } catch (e) {
      console.error('Failed to make all visible:', e);
      showToast('Error updating visibility');
    }
  };

  const addHomepageSection = async (section: Partial<CMSSection>): Promise<CMSSection | null> => {
    try {
      const res = await adminFetch('/api/cms/homepage-sections', {
        method: 'POST',
        body: JSON.stringify(section),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.sections) {
        setHomepageSections(data.sections);
        try { localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections)); } catch (e) { }
        broadcastCmsUpdate('homepage_sections');
        showToast(`Section "${section.title}" added!`);
        return data.section || null;
      } else {
        showToast(data?.error || 'Failed to add homepage section');
        return null;
      }
    } catch (e) {
      console.error('Failed to add homepage section:', e);
      showToast('Error adding homepage section');
      return null;
    }
  };

  const deleteHomepageSection = async (idOrKey: string): Promise<boolean> => {
    const prevSections = homepageSections;
    const optimistic = prevSections.filter(s => s.id !== idOrKey && s.sectionKey !== idOrKey);
    setHomepageSections(optimistic);
    try { localStorage.setItem('ls_homepage_sections', JSON.stringify(optimistic)); } catch (e) { }

    try {
      const matched = prevSections.find(s => s.id === idOrKey || s.sectionKey === idOrKey);
      const query = matched?.id
        ? `id=${encodeURIComponent(matched.id)}&sectionKey=${encodeURIComponent(matched.sectionKey)}`
        : `sectionKey=${encodeURIComponent(idOrKey)}`;
      const res = await adminFetch(`/api/cms/homepage-sections?${query}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.sections)) {
        setHomepageSections(data.sections);
        try { localStorage.setItem('ls_homepage_sections', JSON.stringify(data.sections)); } catch (e) { }
        broadcastCmsUpdate('homepage_sections');
        showToast('Section removed from homepage!');
        return true;
      } else {
        setHomepageSections(prevSections);
        try { localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections)); } catch (e) { }
        showToast(data?.error || 'Failed to delete section');
        return false;
      }
    } catch (e) {
      console.error('Failed to delete section:', e);
      setHomepageSections(prevSections);
      try { localStorage.setItem('ls_homepage_sections', JSON.stringify(prevSections)); } catch (e) { }
      showToast('Error removing section');
      return false;
    }
  };

  const addStore = async (store: Partial<StoreLocation>): Promise<StoreLocation | null> => {
    try {
      const res = await adminFetch('/api/cms/stores', {
        method: 'POST',
        body: JSON.stringify(store),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.stores)) {
        setStores(data.stores);
        try { localStorage.setItem('ls_stores_config', JSON.stringify(data.stores)); } catch (e) { }
        broadcastCmsUpdate('stores');
        showToast(`Store "${store.name || store.city}" added!`);
        return data.store || null;
      } else {
        showToast(data?.error || 'Failed to add store');
        return null;
      }
    } catch (e) {
      console.error('Failed to add store:', e);
      showToast('Error adding store');
      return null;
    }
  };

  const updateStore = async (id: string, updates: Partial<StoreLocation>): Promise<boolean> => {
    try {
      const res = await adminFetch('/api/cms/stores', {
        method: 'PUT',
        body: JSON.stringify({ id, store: updates }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.stores)) {
        setStores(data.stores);
        try { localStorage.setItem('ls_stores_config', JSON.stringify(data.stores)); } catch (e) { }
        broadcastCmsUpdate('stores');
        showToast('Store details updated!');
        return true;
      } else {
        showToast(data?.error || 'Failed to update store');
        return false;
      }
    } catch (e) {
      console.error('Failed to update store:', e);
      showToast('Error updating store');
      return false;
    }
  };

  const deleteStore = async (id: string): Promise<boolean> => {
    try {
      const res = await adminFetch(`/api/cms/stores?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.stores)) {
        setStores(data.stores);
        try { localStorage.setItem('ls_stores_config', JSON.stringify(data.stores)); } catch (e) { }
        broadcastCmsUpdate('stores');
        showToast('Store removed!');
        return true;
      } else {
        showToast(data?.error || 'Failed to delete store');
        return false;
      }
    } catch (e) {
      console.error('Failed to delete store:', e);
      showToast('Error removing store');
      return false;
    }
  };

  const resetStoresToDefault = async (): Promise<boolean> => {
    try {
      const res = await adminFetch('/api/cms/stores', {
        method: 'PUT',
        body: JSON.stringify({ resetToDefaults: true }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.stores)) {
        setStores(data.stores);
        try { localStorage.setItem('ls_stores_config', JSON.stringify(data.stores)); } catch (e) { }
        broadcastCmsUpdate('stores');
        showToast('Stores reset to Garhwa, Ranchi & Delhi defaults!');
        return true;
      }
      return false;
    } catch (e) {
      console.error('Failed to reset stores:', e);
      return false;
    }
  };

  const addCustomPage = async (page: Partial<CMSCustomPage>): Promise<CMSCustomPage> => {
    try {
      const res = await adminFetch('/api/cms/pages', {
        method: 'POST',
        body: JSON.stringify(page),
      });
      const data = await res.json();
      if (res.ok && data.page) {
        setCustomPages((prev) => [data.page, ...prev]);
        broadcastCmsUpdate('pages');
        showToast('Page published successfully!');
        return data.page;
      }
    } catch (e) {
      console.error('Failed to create page:', e);
    }
    const fallback: CMSCustomPage = {
      id: `page-${Date.now()}`,
      slug: page.slug || 'custom-page',
      title: page.title || 'Untitled Page',
      content: page.content || '',
      status: page.status || 'published',
    };
    setCustomPages((prev) => [fallback, ...prev]);
    return fallback;
  };

  const editCustomPage = async (page: CMSCustomPage) => {
    const prevPages = customPages;
    setCustomPages((prev) => prev.map((p) => (p.id === page.id ? page : p)));
    try {
      const res = await adminFetch('/api/cms/pages', {
        method: 'PUT',
        body: JSON.stringify(page),
      });
      if (res.ok) {
        broadcastCmsUpdate('pages');
        showToast('Page updated successfully!');
      } else {
        setCustomPages(prevPages);
        showToast('Failed to update page on server');
      }
    } catch (e) {
      console.error('Failed to update page:', e);
      setCustomPages(prevPages);
      showToast('Error updating page');
    }
  };

  const deleteCustomPage = async (id: string) => {
    const prevPages = customPages;
    setCustomPages((prev) => prev.filter((p) => p.id !== id));
    try {
      const res = await adminFetch(`/api/cms/pages?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        broadcastCmsUpdate('pages');
        showToast('Page deleted!');
      } else {
        setCustomPages(prevPages);
        showToast('Failed to delete page on server');
      }
    } catch (e) {
      console.error('Failed to delete page:', e);
      setCustomPages(prevPages);
      showToast('Error deleting page');
    }
  };

  const addBlogPost = async (post: Partial<CMSBlogPost>): Promise<CMSBlogPost> => {
    try {
      const res = await adminFetch('/api/cms/blogs', {
        method: 'POST',
        body: JSON.stringify(post),
      });
      const data = await res.json();
      if (res.ok && data.blog) {
        setBlogPosts((prev) => [data.blog, ...prev]);
        broadcastCmsUpdate('blogs');
        showToast('Blog article published!');
        return data.blog;
      }
    } catch (e) {
      console.error('Failed to create blog:', e);
    }
    const fallback: CMSBlogPost = {
      id: `blog-${Date.now()}`,
      slug: post.slug || 'tech-article',
      title: post.title || 'New Tech Article',
      excerpt: post.excerpt || '',
      content: post.content || '',
      coverImage: post.coverImage || 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000',
      category: post.category || 'Hardware Guide',
      author: post.author || 'Lapiez Team',
      readTime: post.readTime || '4 min read',
      status: post.status || 'published',
    };
    setBlogPosts((prev) => [fallback, ...prev]);
    return fallback;
  };

  const editBlogPost = async (post: CMSBlogPost) => {
    const prevBlogs = blogPosts;
    setBlogPosts((prev) => prev.map((b) => (b.id === post.id ? post : b)));
    try {
      const res = await adminFetch('/api/cms/blogs', {
        method: 'PUT',
        body: JSON.stringify(post),
      });
      if (res.ok) {
        broadcastCmsUpdate('blogs');
        showToast('Blog article updated!');
      } else {
        setBlogPosts(prevBlogs);
        showToast('Failed to update blog on server');
      }
    } catch (e) {
      console.error('Failed to update blog:', e);
      setBlogPosts(prevBlogs);
      showToast('Error updating blog');
    }
  };

  const deleteBlogPost = async (id: string) => {
    const prevBlogs = blogPosts;
    setBlogPosts((prev) => prev.filter((b) => b.id !== id));
    try {
      const res = await adminFetch(`/api/cms/blogs?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        broadcastCmsUpdate('blogs');
        showToast('Blog article deleted!');
      } else {
        setBlogPosts(prevBlogs);
        showToast('Failed to delete blog on server');
      }
    } catch (e) {
      console.error('Failed to delete blog:', e);
      setBlogPosts(prevBlogs);
      showToast('Error deleting blog');
    }
  };

  // Coupon Engine Methods
  const fetchCoupons = useCallback(async () => {
    try {
      const res = await adminFetch('/api/cms/coupons');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.coupons) && data.coupons.length > 0) {
          setCoupons(data.coupons);
        }
      }
    } catch (e) {
      console.error('Failed to fetch coupons:', e);
    }
  }, []);

  const applyCoupon = useCallback((code: string, orderTotal: number) => {
    if (!code || !code.trim()) {
      return { success: false, message: 'Please enter a coupon code.', discount: 0 };
    }
    const cleanCode = code.trim().toUpperCase();
    const found = coupons.find((c) => c.code === cleanCode);
    if (!found) {
      return {
        success: false,
        message: `Invalid or expired coupon code.`,
        discount: 0
      };
    }
    const result = calculateCouponDiscount(found, orderTotal);
    if (!result.isValid) {
      return { success: false, message: result.error || 'Coupon cannot be applied.', discount: 0 };
    }
    setAppliedCoupon(found);
    setCouponDiscount(result.discountAmount);
    showToast(`Coupon "${found.code}" applied! Saved ₹${result.discountAmount.toLocaleString('en-IN')}`);
    return {
      success: true,
      message: `Applied ${found.code}! Saved ₹${result.discountAmount.toLocaleString('en-IN')}`,
      discount: result.discountAmount
    };
  }, [coupons]);

  const removeCoupon = useCallback(() => {
    setAppliedCoupon(null);
    setCouponDiscount(0);
    showToast('Coupon removed');
  }, []);

  const createCoupon = useCallback(async (couponData: any) => {
    try {
      const res = await adminFetch('/api/cms/coupons', {
        method: 'POST',
        body: JSON.stringify(couponData),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create coupon');
      await fetchCoupons();
      broadcastCmsUpdate('coupons');
      showToast(`Coupon ${couponData.code?.toUpperCase()} created successfully!`);
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err.message || 'Failed to create coupon' };
    }
  }, [fetchCoupons]);

  const updateCoupon = useCallback(async (id: string, couponData: any) => {
    try {
      const res = await adminFetch('/api/cms/coupons', {
        method: 'PUT',
        body: JSON.stringify({ id, ...couponData }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update coupon');
      await fetchCoupons();
      broadcastCmsUpdate('coupons');
      showToast('Coupon updated successfully!');
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err.message || 'Failed to update coupon' };
    }
  }, [fetchCoupons]);

  const deleteCoupon = useCallback(async (id: string) => {
    try {
      const res = await adminFetch(`/api/cms/coupons?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete coupon');
      await fetchCoupons();
      broadcastCmsUpdate('coupons');
      showToast('Coupon deleted!');
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err.message || 'Failed to delete coupon' };
    }
  }, [fetchCoupons]);

  // Brand Engine Methods
  const addBrand = async (brandData: Partial<CMSBrand>): Promise<CMSBrand | null> => {
    try {
      const res = await adminFetch('/api/cms/brands', {
        method: 'POST',
        body: JSON.stringify(brandData),
      });
      const data = await res.json();
      if (res.ok && data.brands) {
        setBrands(data.brands);
        localStorage.setItem('ls_brands', JSON.stringify(data.brands));
        broadcastCmsUpdate('brands');
        showToast(`Brand "${brandData.name || 'New'}" added successfully!`);
        return data.brand || null;
      }
    } catch (e) {
      console.error('Failed to add brand:', e);
    }
    const newBrand: CMSBrand = {
      id: `brand-${Date.now()}`,
      name: brandData.name || 'New Brand',
      query: brandData.query || brandData.name || 'Brand',
      logoType: brandData.logoType || 'preset',
      presetKey: brandData.presetKey,
      imageUrl: brandData.imageUrl,
      bgColor: brandData.bgColor,
      textColor: brandData.textColor,
      position: brands.length,
      isVisible: brandData.isVisible !== undefined ? brandData.isVisible : true,
    };
    const updated = [...brands, newBrand];
    setBrands(updated);
    localStorage.setItem('ls_brands', JSON.stringify(updated));
    showToast(`Brand "${newBrand.name}" added locally!`);
    return newBrand;
  };

  const updateBrand = async (id: string, updates: Partial<CMSBrand>): Promise<boolean> => {
    const prevBrands = brands;
    const updated = brands.map((b) => (b.id === id ? { ...b, ...updates } : b));
    setBrands(updated);
    localStorage.setItem('ls_brands', JSON.stringify(updated));
    try {
      const res = await adminFetch('/api/cms/brands', {
        method: 'PUT',
        body: JSON.stringify({ id, ...updates }),
      });
      if (res.ok) {
        broadcastCmsUpdate('brands');
        showToast('Brand updated successfully!');
        return true;
      } else {
        setBrands(prevBrands);
        localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
        showToast('Failed to update brand on server');
        return false;
      }
    } catch (e) {
      console.error('Failed to update brand:', e);
      setBrands(prevBrands);
      localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
      showToast('Error updating brand');
      return false;
    }
  };

  const deleteBrand = async (id: string): Promise<boolean> => {
    const prevBrands = brands;
    const filtered = brands.filter((b) => b.id !== id).map((b, idx) => ({ ...b, position: idx }));
    setBrands(filtered);
    localStorage.setItem('ls_brands', JSON.stringify(filtered));
    try {
      const res = await adminFetch(`/api/cms/brands?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        broadcastCmsUpdate('brands');
        showToast('Brand removed!');
        return true;
      } else {
        setBrands(prevBrands);
        localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
        showToast('Failed to delete brand on server');
        return false;
      }
    } catch (e) {
      console.error('Failed to delete brand:', e);
      setBrands(prevBrands);
      localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
      showToast('Error deleting brand');
      return false;
    }
  };

  const reorderBrands = async (newBrands: CMSBrand[]): Promise<boolean> => {
    const prevBrands = brands;
    const reindexed = newBrands.map((b, idx) => ({ ...b, position: idx }));
    setBrands(reindexed);
    localStorage.setItem('ls_brands', JSON.stringify(reindexed));
    try {
      const res = await adminFetch('/api/cms/brands', {
        method: 'PUT',
        body: JSON.stringify({ brands: reindexed }),
      });
      if (res.ok) {
        broadcastCmsUpdate('brands');
        showToast('Brand order saved!');
        return true;
      } else {
        setBrands(prevBrands);
        localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
        showToast('Failed to save brand order on server');
        return false;
      }
    } catch (e) {
      console.error('Failed to save brand order:', e);
      setBrands(prevBrands);
      localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
      return false;
    }
  };

  const resetBrandsToDefault = async (): Promise<boolean> => {
    const prevBrands = brands;
    setBrands(DEFAULT_BRANDS);
    localStorage.setItem('ls_brands', JSON.stringify(DEFAULT_BRANDS));
    try {
      const res = await adminFetch('/api/cms/brands', {
        method: 'PUT',
        body: JSON.stringify({ resetToDefaults: true }),
      });
      if (res.ok) {
        broadcastCmsUpdate('brands');
        showToast('Brands restored to defaults!');
        return true;
      } else {
        setBrands(prevBrands);
        localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
        showToast('Failed to reset brands on server');
        return false;
      }
    } catch (e) {
      console.error('Failed to reset brands:', e);
      setBrands(prevBrands);
      localStorage.setItem('ls_brands', JSON.stringify(prevBrands));
      return false;
    }
  };

  const updateBrandsConfig = async (updates: Partial<BrandsCarouselConfig>): Promise<boolean> => {
    const prev = brandsConfig;
    const merged: BrandsCarouselConfig = { ...prev, ...updates };
    setBrandsConfig(merged);
    try {
      localStorage.setItem('ls_brands_config', JSON.stringify(merged));
    } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/brands', {
        method: 'PUT',
        body: JSON.stringify({ config: merged }),
      });
      if (res.ok) {
        broadcastCmsUpdate('brands');
        showToast('Brands carousel settings saved!');
        return true;
      } else {
        setBrandsConfig(prev);
        localStorage.setItem('ls_brands_config', JSON.stringify(prev));
        showToast('Failed to save brands carousel settings');
        return false;
      }
    } catch (e) {
      console.error('Failed to save brands config:', e);
      setBrandsConfig(prev);
      localStorage.setItem('ls_brands_config', JSON.stringify(prev));
      showToast('Error saving carousel settings');
      return false;
    }
  };

  // Categories & Subcategories CMS Methods
  const fetchCategories = async () => {
    try {
      const res = await adminFetch('/api/cms/categories');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories);
          try { localStorage.setItem('ls_categories', JSON.stringify(data.categories)); } catch (e) { }
        }
      }
    } catch (e) { }
  };

  const addCategory = async (catData: Partial<CMSCategory>) => {
    const prevCategories = categories;
    const newCat: CMSCategory = {
      id: catData.id || `cat-${Date.now()}`,
      name: catData.name || 'New Category',
      slug: catData.slug || (catData.name || 'new-category').toLowerCase().replace(/[^a-z0-9]/g, '-'),
      image: catData.image || catData.imageUrl || '/images/categories/laptop-adapters.png',
      imageUrl: catData.imageUrl || catData.image || '/images/categories/laptop-adapters.png',
      startingPrice: catData.startingPrice || 'From ₹499',
      position: categories.length,
      status: catData.status || 'active',
      subcategories: catData.subcategories || [],
      href: catData.href || `/shop?search=${encodeURIComponent((catData.name || '').replace(/^Laptop\s*/i, ''))}`,
      ...catData,
    };

    // Optimistic local state update
    const updated = [...categories, newCat];
    setCategories(updated);
    try { localStorage.setItem('ls_categories', JSON.stringify(updated)); } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/categories', {
        method: 'POST',
        body: JSON.stringify(catData),
      });
      if (res.ok) {
        await fetchCategories();
        broadcastCmsUpdate('categories');
        showToast(`Category "${newCat.name}" added!`);
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to add category on server');
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      showToast('Error saving category');
    }
    return newCat;
  };

  const updateCategory = async (id: string, updates: Partial<CMSCategory>) => {
    const prevCategories = categories;
    const updated = categories.map((c) => (c.id === id || c.slug === id ? { ...c, ...updates } : c));
    setCategories(updated);
    try { localStorage.setItem('ls_categories', JSON.stringify(updated)); } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/categories', {
        method: 'PUT',
        body: JSON.stringify({ id, ...updates }),
      });
      if (res.ok) {
        broadcastCmsUpdate('categories');
        showToast('Category updated!');
        return true;
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to update category on server');
        return false;
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      showToast('Error updating category');
      return false;
    }
  };

  const deleteCategory = async (id: string) => {
    const prevCategories = categories;
    const updated = categories.filter((c) => c.id !== id && c.slug !== id).map((c, idx) => ({ ...c, position: idx }));
    setCategories(updated);
    try { localStorage.setItem('ls_categories', JSON.stringify(updated)); } catch (e) { }

    try {
      const res = await adminFetch(`/api/cms/categories?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        broadcastCmsUpdate('categories');
        showToast('Category deleted!');
        return true;
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to delete category on server');
        return false;
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      showToast('Error deleting category');
      return false;
    }
  };

  const addSubcategory = async (parentId: string, subData: Partial<CMSSubcategory>) => {
    const prevCategories = categories;
    const resolvedImg = subData.image ?? subData.imageUrl ?? '';
    const newSub: CMSSubcategory = {
      id: subData.id || `sub-${Date.now()}`,
      name: subData.name || 'New Subcategory',
      slug: subData.slug || (subData.name || 'new-sub').toLowerCase().replace(/[^a-z0-9]/g, '-'),
      parentId,
      image: resolvedImg,
      imageUrl: resolvedImg,
      startingPrice: subData.startingPrice || '',
      position: subData.position ?? 0,
      status: subData.status || 'active',
      ...subData,
    };

    const updated = categories.map((c) => {
      if (c.id === parentId || c.slug === parentId) {
        return {
          ...c,
          subcategories: [...(c.subcategories || []), newSub],
        };
      }
      return c;
    });
    setCategories(updated);
    try { localStorage.setItem('ls_categories', JSON.stringify(updated)); } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/categories', {
        method: 'POST',
        body: JSON.stringify({ ...subData, parentId }),
      });
      if (res.ok) {
        await fetchCategories();
        broadcastCmsUpdate('categories');
        showToast(`Subcategory "${newSub.name}" added!`);
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to add subcategory on server');
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      showToast('Error adding subcategory');
    }
    return newSub;
  };

  const updateSubcategory = async (id: string, updates: Partial<CMSSubcategory>) => {
    const prevCategories = categories;
    const syncedUpdates: Partial<CMSSubcategory> = {
      ...updates,
      ...(updates.image !== undefined ? { image: updates.image, imageUrl: updates.image } : {}),
    };
    const updated = categories.map((c) => ({
      ...c,
      subcategories: (c.subcategories || []).map((s) =>
        s.id === id || s.slug === id ? { ...s, ...syncedUpdates } : s
      ),
    }));
    setCategories(updated);
    try { localStorage.setItem('ls_categories', JSON.stringify(updated)); } catch (e) { }

    try {
      const res = await adminFetch('/api/cms/categories', {
        method: 'PUT',
        body: JSON.stringify({ id, ...syncedUpdates }),
      });
      if (res.ok) {
        await fetchCategories();
        broadcastCmsUpdate('categories');
        showToast('Subcategory updated!');
        return true;
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to update subcategory on server');
        return false;
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      showToast('Error updating subcategory');
      return false;
    }
  };

  const deleteSubcategory = async (id: string) => {
    const prevCategories = categories;
    const updated = categories.map((c) => ({
      ...c,
      subcategories: (c.subcategories || []).filter((s) => s.id !== id && s.slug !== id),
    }));
    setCategories(updated);
    try { localStorage.setItem('ls_categories', JSON.stringify(updated)); } catch (e) { }

    try {
      const res = await adminFetch(`/api/cms/categories?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        broadcastCmsUpdate('categories');
        showToast('Subcategory removed!');
        return true;
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to remove subcategory on server');
        return false;
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      showToast('Error removing subcategory');
      return false;
    }
  };

  const reorderCategories = async (newCategories: CMSCategory[]) => {
    const prevCategories = categories;
    const reindexed = newCategories.map((c, i) => ({ ...c, position: i }));
    setCategories(reindexed);
    try { localStorage.setItem('ls_categories', JSON.stringify(reindexed)); } catch (e) { }

    try {
      const items = reindexed.map((c, i) => ({ id: c.id, position: i }));
      const res = await adminFetch('/api/cms/categories', {
        method: 'PUT',
        body: JSON.stringify({ categories: items }),
      });
      if (res.ok) {
        broadcastCmsUpdate('categories');
        showToast('Category order saved!');
        return true;
      } else {
        setCategories(prevCategories);
        try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
        showToast('Failed to save category order on server');
        return false;
      }
    } catch (e) {
      console.error(e);
      setCategories(prevCategories);
      try { localStorage.setItem('ls_categories', JSON.stringify(prevCategories)); } catch (e) { }
      return false;
    }
  };

  const resetCategoriesToDefault = async (): Promise<boolean> => {
    setCategories(DEFAULT_CMS_CATEGORIES);
    try { localStorage.setItem('ls_categories', JSON.stringify(DEFAULT_CMS_CATEGORIES)); } catch (e) { }
    try {
      const res = await adminFetch('/api/cms/categories', {
        method: 'PUT',
        body: JSON.stringify({ resetToDefaults: true }),
      });
      if (res.ok) {
        broadcastCmsUpdate('categories');
      }
    } catch (e) { }
    showToast('Categories restored to 10 homepage showroom defaults!');
    return true;
  };

  // Invoicing Engine Methods
  const createInvoiceFromOrder = (order: any, buyerGstin?: string, isInterstate: boolean = false): Invoice => {
    const currentSettings = { ...invoiceSettings };
    if (!currentSettings.nextNumber || currentSettings.nextNumber >= 10000) {
      currentSettings.nextNumber = 1;
    }
    const nextSeq = currentSettings.nextNumber;
    currentSettings.nextNumber = nextSeq + 1;
    setInvoiceSettings(currentSettings);
    try {
      localStorage.setItem('ls_invoice_settings', JSON.stringify(currentSettings));
    } catch (e) { }

    const newInv = buildInvoiceFromOrder({
      order,
      settings: currentSettings,
      customBuyerGstin: buyerGstin,
      isInterstate
    });

    const updated = [newInv, ...invoices.filter((inv) => inv.orderId !== order.orderId && inv.id !== newInv.id)];
    setInvoices(updated);
    try {
      localStorage.setItem('ls_invoices', JSON.stringify(updated));
    } catch (e) { }

    return newInv;
  };

  const createManualInvoice = (manualData: Partial<Invoice>): Invoice => {
    const currentSettings = { ...invoiceSettings };
    if (!currentSettings.nextNumber || currentSettings.nextNumber >= 10000) {
      currentSettings.nextNumber = 1;
    }
    const nextSeq = currentSettings.nextNumber;
    currentSettings.nextNumber = nextSeq + 1;
    setInvoiceSettings(currentSettings);
    try {
      localStorage.setItem('ls_invoice_settings', JSON.stringify(currentSettings));
    } catch (e) { }

    const invoiceNumber = formatInvoiceNumber(currentSettings.prefix, currentSettings.financialYear, nextSeq);
    const newInv: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber,
      financialYear: currentSettings.financialYear,
      date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      dueDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      placeOfSupply: `${currentSettings.state} (${currentSettings.stateCode})`,
      reverseCharge: 'No',
      sellerName: currentSettings.businessName,
      sellerAddress: `${currentSettings.address}, ${currentSettings.city}, ${currentSettings.state} - ${currentSettings.pincode}`,
      sellerGstin: currentSettings.gstin,
      sellerPan: currentSettings.pan,
      sellerPhone: currentSettings.phone,
      sellerEmail: currentSettings.email,
      sellerState: currentSettings.state,
      sellerStateCode: currentSettings.stateCode,
      buyerName: manualData.buyerName || 'Walk-in Customer',
      buyerPhone: manualData.buyerPhone || '+91 9608828288',
      buyerEmail: manualData.buyerEmail,
      buyerAddress: manualData.buyerAddress || 'Garhwa, Jharkhand',
      buyerState: manualData.buyerState || currentSettings.state,
      buyerStateCode: manualData.buyerStateCode || currentSettings.stateCode,
      buyerGstin: manualData.buyerGstin,
      items: manualData.items || [],
      subtotal: manualData.subtotal || 0,
      discountTotal: manualData.discountTotal || 0,
      taxableAmount: manualData.taxableAmount || 0,
      cgstTotal: manualData.cgstTotal || 0,
      sgstTotal: manualData.sgstTotal || 0,
      igstTotal: manualData.igstTotal || 0,
      totalTax: manualData.totalTax || 0,
      shipping: manualData.shipping || 0,
      roundOff: manualData.roundOff || 0,
      grandTotal: manualData.grandTotal || 0,
      amountInWords: manualData.amountInWords || 'Zero Rupees',
      paymentMethod: manualData.paymentMethod || 'Cash on Counter',
      paymentStatus: manualData.paymentStatus || 'Paid',
      upiId: currentSettings.upiId,
      upiQrData: manualData.upiQrData || '',
      notes: manualData.notes || 'Counter sale invoice. 100% genuine guaranteed.',
      terms: currentSettings.termsAndConditions,
      declaration: currentSettings.declaration,
      signatoryName: currentSettings.signatoryName && currentSettings.signatoryName !== 'Jay Prakash Chaubey' ? currentSettings.signatoryName : '',
      signatoryTitle: currentSettings.signatoryTitle || 'Authorized Signatory for Lapiez',
      createdAt: new Date().toISOString(),
      ...manualData
    };

    const updated = [newInv, ...invoices];
    setInvoices(updated);
    try {
      localStorage.setItem('ls_invoices', JSON.stringify(updated));
    } catch (e) { }
    showToast(`Invoice #${newInv.invoiceNumber} generated!`);
    return newInv;
  };

  const updateInvoice = (inv: Invoice) => {
    const updated = invoices.map((i) => (i.id === inv.id || i.invoiceNumber === inv.invoiceNumber ? inv : i));
    setInvoices(updated);
    try {
      localStorage.setItem('ls_invoices', JSON.stringify(updated));
    } catch (e) { }
    showToast(`Invoice #${inv.invoiceNumber} updated!`);
  };

  const deleteInvoice = (id: string) => {
    const updated = invoices.filter((i) => i.id !== id && i.invoiceNumber !== id);
    setInvoices(updated);
    try {
      localStorage.setItem('ls_invoices', JSON.stringify(updated));
    } catch (e) { }
    showToast('Invoice deleted.');
  };

  const updateInvoiceSettings = (settings: Partial<InvoiceSettings>) => {
    const updated = { ...invoiceSettings, ...settings };
    setInvoiceSettings(updated);
    try {
      localStorage.setItem('ls_invoice_settings', JSON.stringify(updated));
    } catch (e) { }
    showToast('Invoice settings saved!');
  };

  const getInvoiceById = (idOrNumber: string) => {
    return invoices.find((i) => i.id === idOrNumber || i.invoiceNumber === idOrNumber);
  };

  const getInvoiceByOrderId = (orderId: string) => {
    return invoices.find((i) => i.orderId === orderId);
  };

  return (
    <StoreContext.Provider
      value={{
        products,
        cart,
        wishlistIds,
        orders,
        leads,
        siteSettings,
        themeSettings,
        paymentSettings,
        paymentMethodsConfig,
        bankAccounts,
        addBankAccount,
        updateBankAccount,
        deleteBankAccount,
        setPrimaryBankAccount,
        banners,
        homepageSections,
        customPages,
        blogPosts,
        invoices,
        invoiceSettings,
        selectedProduct,
        setSelectedProduct,
        isCartOpen,
        setIsCartOpen,
        isCheckoutOpen,
        setIsCheckoutOpen,
        isAccountOpen,
        setIsAccountOpen,
        isAppModalOpen,
        setIsAppModalOpen,
        customerLocation,
        setCustomerDeliveryLocation,
        deliverySettings,
        deliveryFee,
        deliveryQuote,
        updateDeliverySettingsInStore,
        accountTab,
        setAccountTab,
        toast,
        showToast,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        toggleWishlist,
        placeOrder,
        createLead,
        updateProducts,
        updateOrders,
        fetchOrders,
        updateLeads,
        updateSiteSettings,
        updateThemeSettings,
        updatePaymentSettings,
        updatePaymentMethodsConfig,
        updateStoreAndPaymentSettings,
        updateInvoiceSettings,
        createInvoiceFromOrder,
        createManualInvoice,
        updateInvoice,
        deleteInvoice,
        getInvoiceById,
        getInvoiceByOrderId,
        updateBanners,
        addBanner,
        editBanner,
        deleteBanner,
        resetBannersToDefault,
        addProductToDb,
        updateProductInDb,
        updateProductsBulkStock,
        deleteProductFromDb,
        wipeAllProductsFromDb,
        trashProducts,
        isLoadingTrash,
        fetchTrashProducts,
        restoreProductFromDb,
        restoreAllTrash,
        emptyTrashDb,
        updateHomepageSections,
        updateHomepageSectionDetails,
        updateHomepageSectionProducts,
        addHomepageSection,
        deleteHomepageSection,
        resetHomepageSectionsToDefault,
        makeAllHomepageSectionsVisible,
        stores,
        addStore,
        updateStore,
        deleteStore,
        resetStoresToDefault,
        addCustomPage,
        editCustomPage,
        deleteCustomPage,
        addBlogPost,
        editBlogPost,
        deleteBlogPost,
        syncWithDatabase,
        customer,
        isCustomerLoading,
        signInWithGoogle: handleSignInWithGoogle,
        loginCustomerManually,
        signOutCustomer: handleSignOutCustomer,
        isCustomerAuthModalOpen,
        openCustomerAuthModal,
        closeCustomerAuthModal,
        authRedirectUrl,
        isApp,
        coupons,
        appliedCoupon,
        couponDiscount,
        applyCoupon,
        removeCoupon,
        createCoupon,
        updateCoupon,
        deleteCoupon,
        fetchCoupons,
        brands,
        addBrand,
        updateBrand,
        deleteBrand,
        reorderBrands,
        resetBrandsToDefault,
        brandsConfig,
        updateBrandsConfig,
        categories,
        addCategory,
        updateCategory,
        deleteCategory,
        addSubcategory,
        updateSubcategory,
        deleteSubcategory,
        reorderCategories,
        resetCategoriesToDefault,
        fetchCategories,
        customerNotifications,
        unreadCustomerNotifCount,
        fetchCustomerNotifications,
        markCustomerNotificationAsRead,
        markAllCustomerNotificationsAsRead,
      }}
    >

      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
