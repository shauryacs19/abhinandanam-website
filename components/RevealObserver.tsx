'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Adds .is-visible to .reveal (fade-up) and .reveal-img (photo curtain) elements as they scroll into view.
 * Reveals start just before an element enters the screen (not after it is already 8% in), so content is
 * there when it arrives (owner, 2026-12-17: "photos appear a little late when I scroll").
 * Photos also start downloading two screens ahead instead of at the browser's lazy-load distance, so on a
 * first visit (nothing cached) the curtain doesn't open on an empty frame.
 */
export default function RevealObserver() {
  const pathname = usePathname();
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal:not(.is-visible), .reveal-img:not(.is-visible)'));
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    // Fetch lazy photos well before they're needed
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('main img[loading="lazy"]'));
    const prefetch = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLImageElement).loading = 'eager';
          prefetch.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px 200% 0px' },
    );
    imgs.forEach((img) => prefetch.observe(img));

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((el) => el.classList.add('is-visible'));
      return () => prefetch.disconnect();
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px 12% 0px', threshold: 0 },
    );
    els.forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      prefetch.disconnect();
    };
  }, [pathname]);
  return null;
}
