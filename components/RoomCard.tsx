'use client';

import { useState } from 'react';
import { BedDouble, CalendarDays, ChevronLeft, ChevronRight, Expand, MessageCircle, Phone, Ruler, Users } from 'lucide-react';
import Img from './Img';
import { amenityIcon } from '@/lib/amenity-icons';
import { roomAnchor } from '@/lib/anchors';

type Props = {
  name: string;
  description: string;
  occupancy?: string;
  sizeSqft?: number;
  bed?: string;
  images: string[];
  amenities: string[];
  isRender?: boolean;
  phone: string;
  whatsappHref: string;
  /** hotel slug: "Book this room" opens the booking pop-up when that hotel books online, else WhatsApp */
  bookSlug?: string;
  comingSoon?: boolean;
  /** position in the list, for the large index numeral */
  index?: number;
};

/** One room category: large photo carousel, key facts with icons, in-room facilities, book / call. No prices (none supplied). */
export default function RoomCard({ name, description, occupancy, sizeSqft, bed, images, amenities, isRender, phone, whatsappHref, bookSlug, comingSoon, index = 0 }: Props) {
  const photos = images.length ? images : ['/images/placeholder-room.webp'];
  const [i, setI] = useState(0);
  const go = (d: number) => setI((n) => (n + d + photos.length) % photos.length);

  // TODO (client): occupancy / size per room where missing; never estimated
  const facts = [
    { icon: Users, label: 'Occupancy', value: occupancy ?? 'On request' },
    { icon: BedDouble, label: 'Bed', value: bed ?? 'On request' },
    { icon: Ruler, label: 'Size', value: sizeSqft ? `${sizeSqft} sq ft` : 'On request' },
  ];

  // With online booking wired (bookSlug), the photo, the name and the main button open the room pop-up
  // (components/booking/RoomInfo.tsx: all photos, facts, amenities, then dates + price). Without JS they fall back.
  const popup = bookSlug ? { 'data-book': bookSlug, 'data-book-room': name, 'data-track': `room-popup:${name}` } : null;

  return (
    <article id={roomAnchor(name)} className="reveal group flex flex-col" style={{ '--d': `${(index % 2) * 120}ms` } as React.CSSProperties}>
      <div className="relative aspect-[4/3] overflow-hidden bg-sand" role="group" aria-roledescription="carousel" aria-label={`${name} photos`}>
        <Img
          key={photos[i]}
          src={photos[i]}
          alt={images.length ? `${name}, photo ${i + 1} of ${photos.length}` : `${name}: photo coming soon`}
          sizes="(min-width: 768px) 45vw, 100vw"
          className="zoom-img absolute inset-0 h-full w-full animate-[fade-in_500ms_ease-out] object-cover"
        />
        {popup && (
          <a href={whatsappHref} target="_blank" rel="noopener noreferrer" {...popup} aria-label={`View ${name} details and book`} className="absolute inset-0">
            <span className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-[12px] font-semibold text-[#0C182E] opacity-0 shadow transition-opacity duration-300 group-hover:opacity-100">
              <Expand className="h-3.5 w-3.5" aria-hidden="true" /> View room
            </span>
          </a>
        )}
        {isRender && images.length > 0 && <span className="badge absolute left-4 top-4">Artist&rsquo;s impression</span>}
        {photos.length > 1 && (
          <>
            <div className="absolute bottom-4 right-4 flex items-center gap-2">
              <span className="badge tabular-nums" aria-live="polite">
                {i + 1} / {photos.length}
              </span>
              <button type="button" onClick={() => go(-1)} className="grid h-10 w-10 place-items-center rounded-full bg-ivory/90 text-charcoal transition-colors hover:bg-white" aria-label={`Previous ${name} photo`}>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={() => go(1)} className="grid h-10 w-10 place-items-center rounded-full bg-ivory/90 text-charcoal transition-colors hover:bg-white" aria-label={`Next ${name} photo`}>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-1 flex-col pt-7">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="h-card">
            {popup ? (
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer" {...popup} className="decoration-gold/30 decoration-1 underline-offset-[6px] hover:underline">
                {name}
              </a>
            ) : (
              name
            )}
          </h3>
          <span className="font-serif text-lg text-gold" aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
        </div>
        <p className="mt-3 text-[15.5px] leading-relaxed text-muted">{description}</p>

        <dl className="mt-6 grid grid-cols-3 border-y border-ink/10">
          {facts.map(({ icon: Icon, label, value }) => (
            <div key={label} className="py-4 pr-2 [&:not(:first-child)]:border-l [&:not(:first-child)]:border-ink/10 [&:not(:first-child)]:pl-4">
              <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-brass">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
              </dt>
              <dd className={`mt-1.5 text-[14px] font-medium ${value === 'On request' ? 'text-muted' : ''}`}>{value}</dd>
            </div>
          ))}
        </dl>

        {amenities.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2.5" aria-label={`${name} facilities`}>
            {amenities.map((a) => {
              const Icon = amenityIcon(a);
              return (
                <li key={a} className="flex items-center gap-2 text-[13.5px] text-ink/80">
                  <Icon className="h-4 w-4 text-brass" strokeWidth={1.6} aria-hidden="true" />
                  {a}
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-auto flex flex-wrap items-center justify-between gap-4 pt-7">
          {/* No published rates: the front desk quotes on enquiry */}
          <p className="text-[13px] text-muted">
            <span className="block text-[10.5px] font-semibold uppercase tracking-[0.12em] text-brass">Rates</span>
            {comingSoon ? 'Opening soon' : popup ? 'Choose dates for prices' : 'On request'}
          </p>
          <div className="flex items-center gap-2">
            <a
              href={`tel:${phone}`}
              data-track={`room:${name}`}
              aria-label={`Call to book the ${name}`}
              className="grid h-[50px] w-[50px] place-items-center rounded-lg border border-ink/20 transition-colors hover:border-ink hover:bg-ink hover:text-cream"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
            </a>
            <a href={whatsappHref} {...(popup ?? { "data-track": `room:${name}` })} target="_blank" rel="noopener noreferrer" className="btn-dark">
              {popup ? <CalendarDays aria-hidden="true" /> : <MessageCircle aria-hidden="true" />} {comingSoon ? 'Pre-book' : popup ? 'View & book' : 'Book this room'}
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}
