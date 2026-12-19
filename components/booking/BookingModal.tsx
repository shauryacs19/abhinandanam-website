'use client';

import { useEffect, useRef, useState } from 'react';
import BookingFlow, { type FlowHotel, type FlowStart } from './BookingFlow';
import { BOOKING_EVENT, type BookingStart } from '@/lib/openBooking';
import { onlineHotels } from '@/lib/booking';

/**
 * Site-wide booking pop-up. Opens from openBooking() or any element with data-book="<hotel slug | ''>"
 * (plus data-book-room="<room name>" to go straight to that room once dates are chosen).
 * It closes only with its X button: clicks outside and the Escape key are ignored, so a guest half-way
 * through booking or paying can't lose it by accident.
 */
export default function BookingModal({ hotels }: { hotels: FlowHotel[] }) {
  const [start, setStart] = useState<FlowStart | null>(null);
  // Bumped on every open, so the flow starts fresh each time
  const [run, setRun] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const online = useRef<Set<string> | null | undefined>(undefined);

  useEffect(() => {
    const open = (s: BookingStart) => {
      opener.current = document.activeElement as HTMLElement | null;
      setStart({ ...s });
      setRun((n) => n + 1);
    };
    const onEvent = (e: Event) => open((e as CustomEvent<BookingStart>).detail ?? {});
    // Buttons and links marked data-book open the pop-up when that hotel takes online bookings;
    // otherwise they keep doing what they did (scroll to the booking panel, WhatsApp…)
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest<HTMLElement>('[data-book]');
      if (!el || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const slug = el.dataset.book || undefined;
      const room = el.dataset.bookRoom || undefined;
      const set = online.current;
      if (slug && !hotels.some((h) => h.slug === slug)) return;
      // A room card always opens the room pop-up (its details are useful either way; without online booking
      // the pop-up offers WhatsApp / call). Other Book buttons keep their fallback when booking is offline.
      if (!(slug && room) && (set === null || (set && slug && !set.has(slug)) || (set && !slug && set.size === 0))) return;
      e.preventDefault();
      open({ hotel: slug, room });
    };
    window.addEventListener(BOOKING_EVENT, onEvent);
    document.addEventListener('click', onClick);
    onlineHotels().then((s) => (online.current = s));
    // /book/?hotel=…&in=…&out=… (old links, emails) opens the pop-up straight away
    const u = new URLSearchParams(location.search);
    if (u.get('book') === '1' || location.pathname.replace(/\/$/, '') === '/book') {
      const n = (k: string) => (u.get(k) ? Number(u.get(k)) : undefined);
      open({ hotel: u.get('hotel') ?? undefined, checkIn: u.get('in') ?? undefined, checkOut: u.get('out') ?? undefined, adults: n('adults'), children: n('children'), rooms: n('rooms') });
    }
    return () => {
      window.removeEventListener(BOOKING_EVENT, onEvent);
      document.removeEventListener('click', onClick);
    };
  }, [hotels]);

  const isOpen = start !== null;

  // Lock the page behind, move focus in, and keep Tab inside the pop-up
  useEffect(() => {
    if (!isOpen) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('button, select, input')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Ignored on purpose: the pop-up closes with its X only. Inner menus still handle their own Escape.
        return;
      }
      if (e.key !== 'Tab' || !panel.current) return;
      const f = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      } else if (!panel.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      html.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, run]);

  const close = () => {
    setStart(null);
    if (location.pathname.replace(/\/$/, '') === '/book') {
      location.href = '/';
      return;
    }
    opener.current?.focus?.({ preventScroll: true });
  };

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-stretch justify-center sm:items-center sm:p-6">
      {/* Backdrop: deliberately does nothing when clicked */}
      <div className="absolute inset-0 bg-[rgb(8_16_32/0.55)] backdrop-blur-sm" aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-title"
        className="relative flex h-full w-full max-w-6xl flex-col overflow-hidden bg-cream text-ink shadow-[0_40px_120px_-20px_rgb(0_0_0/0.6)] animate-[booking-in_.28s_ease-out] sm:h-[min(92vh,980px)] sm:rounded-xl sm:border sm:border-gold/25"
      >
        <BookingFlow
          key={run}
          hotels={hotels}
          initial={start}
          online={start.hotel && online.current !== undefined ? !!online.current?.has(start.hotel) : undefined}
          onClose={close}
        />
      </div>
    </div>
  );
}
