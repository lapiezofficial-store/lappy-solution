'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore, CMSBanner } from '../context/StoreContext';
import { INITIAL_BANNERS, decodeBannerConfig } from '../data/banners';

interface SlideItem {
  id: string;
  title: string;
  ctaLink: string;
  image: string;
  desktopImage: string;
  mobileImage: string;
  targetDevice: 'all' | 'desktop' | 'mobile';
}

export const TopBannerSlider: React.FC = () => {
  const { banners: cmsBanners } = useStore();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  // Filter active banners - deterministic on both SSR and Client to prevent layout shift or flicker
  const slides: SlideItem[] = useMemo(() => {
    if (!cmsBanners || cmsBanners.length === 0) {
      return [];
    }

    const activeList = cmsBanners
      .filter((b) => b.status !== 'inactive' && !String(b.id || '').startsWith('banner-'))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    return activeList.map((b, idx) => {
      const { targetDevice } = decodeBannerConfig(b.bgGradient);
      const isCloudinaryDesktop = b.desktopImage && (b.desktopImage.startsWith('http://') || b.desktopImage.startsWith('https://'));
      const pcImage = b.desktopImage || b.mobileImage || '/images/banners/refurbished-laptops-printers.png';
      // If mobileImage is dummy fallback or empty while desktopImage is an uploaded image, use desktopImage on mobile
      const phoneImage = (b.mobileImage && !b.mobileImage.startsWith('/images/banners/'))
        ? b.mobileImage
        : (isCloudinaryDesktop ? b.desktopImage : (b.mobileImage || pcImage));

      return {
        id: b.id || `banner-${idx}`,
        title: b.title || 'Promotional Banner',
        ctaLink: b.buttonUrl || '/shop',
        image: pcImage,
        desktopImage: pcImage,
        mobileImage: phoneImage,
        targetDevice,
      };
    });
  }, [cmsBanners]);

  const totalSlides = slides.length;

  // Safe slide index clamping if slides list shrinks
  useEffect(() => {
    if (currentSlide >= totalSlides && totalSlides > 0) {
      setCurrentSlide(0);
    }
  }, [totalSlides, currentSlide]);

  const nextSlide = useCallback(() => {
    if (totalSlides <= 1) return;
    setCurrentSlide((prev) => (prev + 1) % totalSlides);
  }, [totalSlides]);

  const prevSlide = useCallback(() => {
    if (totalSlides <= 1) return;
    setCurrentSlide((prev) => (prev - 1 + totalSlides) % totalSlides);
  }, [totalSlides]);

  // Autoplay timer (5 seconds) - strictly disabled if only 1 slide
  useEffect(() => {
    if (isPaused || totalSlides <= 1) return;
    const interval = setInterval(() => {
      nextSlide();
    }, 5000);
    return () => clearInterval(interval);
  }, [isPaused, nextSlide, totalSlides]);

  // Touch Swipe Handlers for mobile users
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const diff = touchStartX.current - touchEndX.current;
    if (diff > 45) {
      nextSlide();
    } else if (diff < -45) {
      prevSlide();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  if (totalSlides === 0) {
    return (
      <section className="w-full relative pt-2 sm:pt-4 pb-1 px-2.5 sm:px-6">
        <div className="w-full max-w-[1240px] mx-auto rounded-2xl md:rounded-[2rem] bg-slate-200/80 animate-pulse aspect-[2.4/1] sm:aspect-[3/1] max-h-[440px]" />
      </section>
    );
  }

  return (
    <section 
      className="w-full relative pt-2 sm:pt-4 pb-1 select-none px-2.5 sm:px-6"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-label="Promotional Banners Carousel"
    >
      {/* Sleek, stable Hero Slider Frame: zero layout-jump flicker */}
      <div 
        className="relative w-full max-w-[1240px] mx-auto overflow-hidden rounded-2xl md:rounded-[2rem] shadow-sm bg-[#071A33] border border-[#E5E7EB] aspect-[2.4/1] sm:aspect-[3/1] max-h-[440px]"
      >
        
        {/* Smooth Crossfade Slide Deck: 100% active slide visible, zero half-cutoff glitches */}
        <div className="relative w-full h-full">
          {slides.map((slide, index) => {
            const isActive = index === currentSlide;
            return (
              <div 
                key={slide.id} 
                className={`absolute inset-0 w-full h-full ${totalSlides > 1 ? 'transition-opacity duration-500 ease-in-out' : ''} ${
                  isActive ? 'opacity-100 z-10 pointer-events-auto' : 'opacity-0 z-0 pointer-events-none'
                }`}
              >
                <Link
                  href={slide.ctaLink}
                  aria-label={slide.title}
                  className="block w-full h-full relative group cursor-pointer"
                >
                  <picture className="w-full h-full block">
                    <source media="(max-width: 767px)" srcSet={slide.mobileImage} />
                    <img
                      src={slide.desktopImage}
                      alt={slide.title}
                      className="w-full h-full object-contain sm:object-cover object-center"
                      loading={index === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                    />
                  </picture>
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors pointer-events-none" />
                </Link>
              </div>
            );
          })}
        </div>

        {/* Left Arrow Navigation Button */}
        {totalSlides > 1 && (
          <button
            type="button"
            onClick={prevSlide}
            aria-label="Previous Slide"
            className="hidden sm:flex absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-9 h-9 md:w-10 md:h-10 rounded-full bg-black/40 hover:bg-black/75 text-white items-center justify-center backdrop-blur-md transition-all border border-white/20 shadow-md z-20 active:scale-95 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Right Arrow Navigation Button */}
        {totalSlides > 1 && (
          <button
            type="button"
            onClick={nextSlide}
            aria-label="Next Slide"
            className="hidden sm:flex absolute right-3 md:right-4 top-1/2 -translate-y-1/2 w-9 h-9 md:w-10 md:h-10 rounded-full bg-black/40 hover:bg-black/75 text-white items-center justify-center backdrop-blur-md transition-all border border-white/20 shadow-md z-20 active:scale-95 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {/* Bottom Dots Indicator Bar */}
        {totalSlides > 1 && (
          <div className="absolute bottom-1.5 sm:bottom-3 left-0 right-0 z-20 flex items-center justify-center gap-1.5 pointer-events-none">
            {slides.map((_, i) => (
              <button
                type="button"
                key={i}
                onClick={() => setCurrentSlide(i)}
                aria-label={`Go to slide ${i + 1}`}
                className={`pointer-events-auto transition-all duration-300 rounded-full h-1 sm:h-2 cursor-pointer ${
                  currentSlide === i 
                    ? 'w-5 sm:w-8 bg-[#FDE047] shadow-xs' 
                    : 'w-1 sm:w-2 bg-white/50 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        )}

      </div>
    </section>
  );
};
