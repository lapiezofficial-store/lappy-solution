'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useStore } from '../context/StoreContext';

function getOrCreateStorageId(storage: Storage | null, key: string, prefix: string): string {
  if (!storage) return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    let val = storage.getItem(key);
    if (!val) {
      val = `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      storage.setItem(key, val);
    }
    return val;
  } catch {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

function detectVisibleSection(): { section: string; scrollPercent: number } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { section: '', scrollPercent: 0 };
  }
  const docEl = document.documentElement;
  const maxScroll = Math.max(1, docEl.scrollHeight - window.innerHeight);
  const rawPct = Math.round((window.scrollY / maxScroll) * 100);
  const scrollPercent = window.scrollY <= 10 ? 0 : Math.min(100, Math.max(1, rawPct));

  let bestLabel = '';
  let bestScore = Infinity;

  const candidates = document.querySelectorAll<HTMLElement>(
    'main [data-track-section], main section h1, main section h2, main h1, main h2, main h3'
  );
  const viewportAnchor = window.innerHeight * 0.35;

  candidates.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) return;
    const dist = Math.abs(rect.top - viewportAnchor);
    if (dist < bestScore) {
      const txt =
        el.getAttribute('data-track-section') ||
        (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt && txt.length >= 2 && txt.length <= 85) {
        bestScore = dist;
        bestLabel = txt;
      }
    }
  });

  if (!bestLabel) {
    if (scrollPercent >= 90) bestLabel = 'Page Bottom / Footer';
    else if (scrollPercent <= 5) bestLabel = 'Top of Page';
  }

  return { section: bestLabel, scrollPercent };
}

function getFriendlyReferrer(): string {
  if (typeof document === 'undefined') return 'Direct';
  const ref = document.referrer || '';
  if (!ref) return 'Direct';
  try {
    const host = new URL(ref).hostname.replace(/^www\./, '');
    if (!host || host.includes('lapiez.com') || host.includes('localhost')) return 'Internal';
    if (host.includes('google')) return 'Google Search';
    if (host.includes('instagram')) return 'Instagram';
    if (host.includes('facebook') || host.includes('fb.')) return 'Facebook';
    if (host.includes('whatsapp')) return 'WhatsApp';
    if (host.includes('youtube')) return 'YouTube';
    return host;
  } catch {
    return 'Direct';
  }
}

export const VisitorTracker: React.FC = () => {
  const pathname = usePathname() || '/';
  const { products, cart, selectedProduct, customer, customerLocation } = useStore();

  const lastTrackedProductRef = useRef<string>('');
  const maxScrollOnPageRef = useRef<number>(0);
  const lastSectionRef = useRef<string>('');
  const sessionStartRef = useRef<number>(Date.now());
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isIgnoredRoute =
    pathname.startsWith('/admin') ||
    pathname.startsWith('/manager') ||
    pathname.startsWith('/staff') ||
    pathname.startsWith('/rider') ||
    pathname.startsWith('/portal-access') ||
    pathname.startsWith('/invoice');

  // Helper to build & dispatch payload
  const sendTrackingEvent = React.useCallback(
    (
      eventType: string,
      opts?: {
        useBeacon?: boolean;
        exited?: boolean;
        product?: { id: string; name: string; price?: number };
      }
    ) => {
      if (typeof window === 'undefined' || isIgnoredRoute) return;

      const visitorId = getOrCreateStorageId(window.localStorage, 'lpz_visitor_id', 'v');
      const sessionId = getOrCreateStorageId(window.sessionStorage, 'lpz_session_id', 's');

      try {
        const storedStart = window.sessionStorage.getItem('lpz_session_start');
        if (storedStart) {
          sessionStartRef.current = Number(storedStart) || Date.now();
        } else {
          sessionStartRef.current = Date.now();
          window.sessionStorage.setItem('lpz_session_start', String(sessionStartRef.current));
        }
      } catch {}

      const { section, scrollPercent } = detectVisibleSection();
      maxScrollOnPageRef.current = Math.max(maxScrollOnPageRef.current, scrollPercent);
      const effectiveSection = section || lastSectionRef.current;
      if (effectiveSection) lastSectionRef.current = effectiveSection;

      const durationSec = Math.max(1, Math.round((Date.now() - sessionStartRef.current) / 1000));

      const cartCount = Array.isArray(cart)
        ? cart.reduce((sum, item: any) => sum + (Number(item?.quantity) || 1), 0)
        : 0;
      const cartTotal = Array.isArray(cart)
        ? cart.reduce((sum, item: any) => {
            const qty = Number(item?.quantity) || 1;
            const unitPrice = Number(item?.variantPrice ?? item?.product?.price ?? item?.price ?? 0);
            return sum + unitPrice * qty;
          }, 0)
        : 0;

      // Resolve product if viewing /product/[id]
      let activeProduct = opts?.product;
      if (!activeProduct && pathname.startsWith('/product/')) {
        const rawId = decodeURIComponent(pathname.replace('/product/', '')).trim().toLowerCase();
        const found = products.find(
          (p) => p.id.toLowerCase() === rawId || (p.slug && p.slug.toLowerCase() === rawId)
        );
        if (found) {
          activeProduct = { id: found.id, name: found.name, price: found.price };
        }
      }

      const cityOverride = customerLocation?.area || customerLocation?.city || '';
      const custName =
        (customer as any)?.name ||
        customer?.user_metadata?.full_name ||
        customer?.email ||
        '';
      const custPhone = customer?.phone || '';
      const customerLabel =
        custName || custPhone
          ? `${custName || 'Customer'}${custPhone ? ` (${custPhone})` : ''}`
          : undefined;

      const payload = JSON.stringify({
        sessionId,
        visitorId,
        path: pathname,
        pageTitle: typeof document !== 'undefined' ? document.title : '',
        referrer: getFriendlyReferrer(),
        eventType,
        exited: Boolean(opts?.exited),
        lastSection: effectiveSection,
        scrollPercent: maxScrollOnPageRef.current,
        durationSec,
        cartCount,
        cartTotal,
        cityOverride: cityOverride || undefined,
        customerLabel,
        product: activeProduct,
      });

      if (opts?.useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          const blob = new Blob([payload], { type: 'application/json' });
          navigator.sendBeacon('/api/analytics/visitors', blob);
          return;
        } catch {}
      }

      fetch('/api/analytics/visitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: Boolean(opts?.exited),
      }).catch(() => {});
    },
    [pathname, isIgnoredRoute, cart, products, customer, customerLocation]
  );

  // Track route / page navigation
  useEffect(() => {
    if (isIgnoredRoute) return;
    maxScrollOnPageRef.current = 0;
    lastSectionRef.current = '';
    const t = setTimeout(() => {
      sendTrackingEvent('page_view');
    }, 550);
    return () => clearTimeout(t);
  }, [pathname, isIgnoredRoute]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track Quick-View product modal openings
  useEffect(() => {
    if (isIgnoredRoute || !selectedProduct) return;
    if (lastTrackedProductRef.current === selectedProduct.id) return;
    lastTrackedProductRef.current = selectedProduct.id;
    sendTrackingEvent('product_view', {
      product: {
        id: selectedProduct.id,
        name: selectedProduct.name,
        price: selectedProduct.price,
      },
    });
  }, [selectedProduct, isIgnoredRoute, sendTrackingEvent]);

  // Track scroll depth & section pauses + 25s visible heartbeat + exit beacon
  useEffect(() => {
    if (isIgnoredRoute || typeof window === 'undefined') return;

    const onScroll = () => {
      const { section, scrollPercent } = detectVisibleSection();
      maxScrollOnPageRef.current = Math.max(maxScrollOnPageRef.current, scrollPercent);
      if (section) lastSectionRef.current = section;

      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      flushTimerRef.current = setTimeout(() => {
        if (document.visibilityState === 'visible') {
          sendTrackingEvent('heartbeat');
        }
      }, 4500);
    };

    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        sendTrackingEvent('exit', { useBeacon: true, exited: true });
      }
    };

    const onPageHide = () => {
      sendTrackingEvent('exit', { useBeacon: true, exited: true });
    };

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        sendTrackingEvent('heartbeat');
      }
    }, 25000);

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      clearInterval(interval);
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [isIgnoredRoute, sendTrackingEvent]);

  return null;
};
