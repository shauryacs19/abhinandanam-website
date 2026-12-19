'use client';

import { useEffect, useState } from 'react';
import { MessageCircle, Phone } from 'lucide-react';

type Props = { slug?: string; name: string; place: string; phone: string; whatsappHref: string; soon?: boolean; checkIn?: string; checkOut?: string };

/**
 * Desktop booking bar for hotel pages: slides up once the hero and the booking panel (#book) have scrolled away,
 * and slides back down near the footer so it never covers the closing content. Phones use MobileBar instead.
 */
export default function StickyBookBar({ slug, name, place, phone, whatsappHref, soon, checkIn, checkOut }: Props) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const book = document.getElementById('book');
    const footer = document.querySelector('footer');
    let pastBook = false;
    let nearEnd = false;
    const update = () => setShow(pastBook && !nearEnd);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.target === book) pastBook = !e.isIntersecting && e.boundingClientRect.top < 0;
        else nearEnd = e.isIntersecting;
      });
      update();
    });
    if (book) io.observe(book);
    if (footer) io.observe(footer);
    return () => io.disconnect();
  }, []);

  return (
    <div
      className={`theme-dark fixed inset-x-0 bottom-0 z-40 hidden border-t border-gold/30 bg-charcoal/95 text-ink backdrop-blur-xl transition-transform duration-500 lg:block ${show ? 'translate-y-0' : 'translate-y-full'}`}
      aria-hidden={!show}
    >
      <div className="container-wide flex h-[76px] items-center justify-between gap-6">
        <div className="min-w-0">
          <p className="truncate font-serif text-2xl font-medium leading-tight">{name}</p>
          <p className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            {place}
            {checkIn && checkOut && !soon ? ` · Check-in ${checkIn} · Check-out ${checkOut}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <a href={`tel:${phone}`} tabIndex={show ? 0 : -1} data-track="sticky-bar" className="btn-ghost-light !min-h-[46px] !px-5">
            <Phone aria-hidden="true" /> Call
          </a>
          <a href={whatsappHref} tabIndex={show ? 0 : -1} target="_blank" rel="noopener noreferrer" data-track="sticky-bar" className="btn-ghost-light !min-h-[46px] !px-5">
            <MessageCircle aria-hidden="true" /> WhatsApp
          </a>
          <a href="#book" tabIndex={show ? 0 : -1} data-track="sticky-bar-book" {...(soon || !slug ? {} : { 'data-book': slug })} className="btn-primary !min-h-[46px]">
            {soon ? 'Pre-book' : 'Check availability'}
          </a>
        </div>
      </div>
    </div>
  );
}
