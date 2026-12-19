'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Subtle parallax for large photos: every [data-parallax="0.1"] element on screen drifts by
 * (distance from the viewport centre × speed) through the --py custom property (CSS does the transform).
 * One passive scroll listener + rAF, only elements near the viewport are touched, off for reduced motion
 * and on touch-only phones (smoother scrolling matters more there).
 */
export default function ParallaxObserver() {
  const pathname = usePathname();
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !matchMedia('(min-width: 768px)').matches) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-parallax]'));
    if (!els.length) return;
    const visible = new Set<HTMLElement>();
    let frame = 0;
    const update = () => {
      frame = 0;
      const mid = window.innerHeight / 2;
      visible.forEach((el) => {
        const frameEl = el.parentElement ?? el;
        const r = frameEl.getBoundingClientRect();
        const speed = Number(el.dataset.parallax) || 0.1;
        el.style.setProperty('--py', `${((r.top + r.height / 2 - mid) * -speed).toFixed(1)}px`);
      });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => (e.isIntersecting ? visible.add(e.target as HTMLElement) : visible.delete(e.target as HTMLElement)));
        onScroll();
      },
      { rootMargin: '20% 0px' },
    );
    els.forEach((el) => io.observe(el));
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [pathname]);
  return null;
}
