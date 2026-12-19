'use client';

import { useState } from 'react';
import { ArrowLeft, BedDouble, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, MessageCircle, Phone, Ruler, ShieldCheck, Users } from 'lucide-react';
import type { FlowHotel, FlowRoom, Search } from './BookingFlow';
import { amenityIcon } from '@/lib/amenity-icons';
import { dayShort, inr, type ApiAvailability, type ApiRoom } from '@/lib/booking';

/** Price for the chosen dates, once the guest has picked them */
export type RoomQuote = { room: ApiRoom; avail: ApiAvailability; search: Search; nights: number };

/**
 * The room pop-up: photos, key facts, what's in the room, timings, hotel facilities and policies.
 * Before dates are chosen (opened from a room card) the side card asks for dates ("Book this room" → date sheet);
 * after, it shows the price for the stay with "Book now" to go on to guest details.
 * Phones get the same call to action in a bar pinned to the bottom of the pop-up.
 */
export default function RoomInfo({
  roomName, info, hotel, quote, online = true, whatsapp, onBack, backLabel = 'All rooms', onDates, onBook,
}: {
  roomName: string;
  info?: FlowRoom;
  hotel?: FlowHotel;
  quote?: RoomQuote | null;
  /** false when the hotel isn't taking bookings online: the card offers WhatsApp / call instead */
  online?: boolean;
  whatsapp: string;
  onBack?: () => void;
  backLabel?: string;
  /** opens the date sheet */
  onDates?: () => void;
  onBook: () => void;
}) {
  const room = quote?.room;
  const avail = quote?.avail;
  const search = quote?.search;
  const pay = avail?.payment ?? { mode: 'pay_at_hotel', depositPct: 0 };
  const payNow = !room ? 0 : pay.mode === 'full' ? room.total : pay.mode === 'deposit' ? Math.max(1, Math.ceil((room.total * pay.depositPct) / 100)) : 0;
  const checkIn = avail?.hotel.checkIn ?? hotel?.checkIn;
  const checkOut = avail?.hotel.checkOut ?? hotel?.checkOut;
  const p = hotel?.policies;
  const freeCancel = avail?.hotel.freeCancelHours ?? 0;
  const policies = [
    avail ? (freeCancel > 0 ? `Free cancellation online until ${freeCancel} hours before check-in day. After that, please call the hotel.` : 'To cancel, please call the hotel.') : p?.cancellation,
    p?.idProof && `ID: ${p.idProof}`,
    p?.children && `Children: ${p.children}`,
    p?.extraBed && `Extra bed: ${p.extraBed}`,
    p?.pets,
  ].filter(Boolean) as string[];
  const occupancy = info?.occupancy ?? (room?.maxGuests ? `Up to ${room.maxGuests} guests` : undefined);
  const facts = [
    occupancy && { Icon: Users, label: 'Occupancy', value: occupancy },
    info?.bed && { Icon: BedDouble, label: 'Bed', value: info.bed },
    info?.sizeSqft && { Icon: Ruler, label: 'Size', value: `${info.sizeSqft} sq ft` },
  ].filter(Boolean) as { Icon: typeof Users; label: string; value: string }[];

  const primary = !online ? (
    <a href={whatsapp} target="_blank" rel="noopener noreferrer" data-track={`room-popup-whatsapp:${roomName}`} className="btn-primary w-full">
      <MessageCircle aria-hidden="true" /> Book on WhatsApp
    </a>
  ) : room ? (
    <button type="button" onClick={onBook} className="btn-primary w-full">
      Book now
    </button>
  ) : (
    <button type="button" onClick={onDates} className="btn-primary w-full">
      <CalendarDays aria-hidden="true" /> Book this room
    </button>
  );

  const pair = 'grid gap-x-14 lg:grid-cols-2';

  return (
    <section aria-labelledby="room-info-title">
      {onBack && (
        <button type="button" onClick={onBack} className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-muted transition-colors hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backLabel}
        </button>
      )}

      {/* Full width: photos, then the room, then details in two columns on wider screens */}
      <Gallery info={info} name={roomName} />

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-end lg:gap-14">
        <div>
          {hotel && <p className="eyebrow">{hotel.name}</p>}
          <h3 id="room-info-title" className="mt-2 font-serif text-[clamp(1.9rem,3vw,2.75rem)] font-semibold leading-tight">
            {roomName}
          </h3>
          {info?.description && <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-muted">{info.description}</p>}
        </div>
        {facts.length > 0 && (
          <dl className={`grid divide-x divide-gold/10 rounded-xl border border-gold/10 bg-sand/60 ${facts.length === 3 ? 'grid-cols-3' : facts.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {facts.map(({ Icon, label, value }) => (
              <div key={label} className="flex flex-col gap-1.5 px-4 py-4 sm:flex-row sm:items-center sm:gap-3 sm:px-5">
                <Icon className="h-5 w-5 shrink-0 text-brass" strokeWidth={1.5} aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</dt>
                  <dd className="text-[14px] font-medium leading-snug">{value}</dd>
                </div>
              </div>
            ))}
          </dl>
        )}
      </div>

      {!!info?.amenities.length && (
        <Block title="In the room">
          <Expandable items={info.amenities} show={12} icons columns={4} />
        </Block>
      )}

      <div className={pair}>
        {(checkIn || checkOut) && (
          <Block title="Check-in and check-out">
            <div className="grid max-w-md grid-cols-2 gap-3">
              {[['Check-in', checkIn, search?.checkIn], ['Check-out', checkOut, search?.checkOut]].map(([label, time, day]) => (
                <div key={label} className="rounded-lg border border-gold/10 px-4 py-3">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">
                    <Clock className="h-3.5 w-3.5 text-brass" aria-hidden="true" /> {label}
                  </p>
                  <p className="mt-1 text-lg font-semibold">{time ?? '—'}</p>
                  {day && <p className="text-xs text-muted">{dayShort(day)}</p>}
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted">Early check-in and late check-out depend on availability; ask the front desk.</p>
          </Block>
        )}
        {policies.length > 0 && (
          <Block title="Policies">
            <ul className="grid gap-2.5">
              {policies.map((x) => (
                <li key={x} className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brass" strokeWidth={1.75} aria-hidden="true" /> {x}
                </li>
              ))}
            </ul>
          </Block>
        )}
      </div>

      <div className={pair}>
        {!!hotel?.facilities.length && (
          <Block title={`At ${hotel.name}`}>
            <Expandable items={hotel.facilities} show={8} columns={2} />
          </Block>
        )}
        {!!hotel?.rules?.length && (
          <Block title="House rules">
            <Expandable items={hotel.rules} show={4} columns={1} />
          </Block>
        )}
      </div>

      {/* Booking bar pinned to the bottom of the pop-up on every screen size: scrolling never moves it */}
      <div className="sticky bottom-0 z-30 -mx-5 -mb-12 mt-10 border-t border-gold/10 bg-cream/95 px-5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] pt-3.5 shadow-[0_-12px_32px_-20px_rgb(14_22_38/0.35)] backdrop-blur sm:-mx-8 sm:px-8 sm:py-4">
        <div className="flex items-center justify-between gap-4 sm:gap-8">
          {room && search && quote ? (
            <div className="flex min-w-0 items-center gap-6">
              <div className="min-w-0">
                <p className="text-xl font-semibold tabular-nums leading-tight sm:text-2xl">
                  {inr(room.total)} <span className="text-xs font-normal text-muted">incl. taxes</span>
                </p>
                <p className="truncate text-xs text-muted sm:text-sm">
                  <span className="hidden sm:inline">
                    {dayShort(search.checkIn)} – {dayShort(search.checkOut)} · {guestLine(search)} ·{' '}
                  </span>
                  {quote.nights} night{quote.nights === 1 ? '' : 's'}
                  <span className="hidden md:inline"> · {payNow ? `${inr(payNow)} online now` : 'pay at the hotel'}</span>
                  {onDates && (
                    <button type="button" onClick={onDates} className="ml-2 font-semibold text-brass underline underline-offset-2">
                      Change dates
                    </button>
                  )}
                </p>
              </div>
              {room.fewLeft !== null && <p className="hidden shrink-0 text-sm font-medium text-brass md:block">Only {room.fewLeft} left online</p>}
            </div>
          ) : (
            <div className="min-w-0">
              <p className="text-sm font-semibold sm:text-[15px]">{online ? 'Rates & availability' : 'Online booking opens soon'}</p>
              <p className="text-xs leading-snug text-muted sm:text-sm">
                {online ? 'Choose your dates to see the price' : 'Book with our team on WhatsApp or by phone'}
                {(checkIn || checkOut) && <span className="hidden md:inline"> · Check-in {checkIn} · Check-out {checkOut}</span>}
              </p>
            </div>
          )}
          <div className="flex shrink-0 items-center gap-2">
            {!online && hotel?.phone && (
              <a href={`tel:${hotel.phone}`} aria-label="Call to book" className="hidden h-12 w-12 place-items-center rounded-full border border-ink/15 transition-colors hover:border-ink sm:grid">
                <Phone className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
            <div className="w-[min(46vw,220px)] sm:w-[240px]">{primary}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

const guestLine = (s: Search) =>
  `${s.adults} adult${s.adults === 1 ? '' : 's'}${s.children ? `, ${s.children} child${s.children === 1 ? '' : 'ren'}` : ''}${s.rooms > 1 ? ` · ${s.rooms} rooms` : ''}`;

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-10 border-t border-gold/10 pt-8">
      <h4 className="mb-5 text-lg font-semibold">{title}</h4>
      {children}
    </div>
  );
}

function Expandable({ items, show, columns = 3, icons }: { items: string[]; show: number; columns?: 1 | 2 | 3 | 4; icons?: boolean }) {
  const [all, setAll] = useState(false);
  const list = all ? items : items.slice(0, show);
  return (
    <>
      <ul className={`grid gap-x-6 gap-y-3 ${columns === 4 ? 'grid-cols-2 lg:grid-cols-3 xl:grid-cols-4' : columns === 3 ? 'sm:grid-cols-2 xl:grid-cols-3' : columns === 2 ? 'sm:grid-cols-2' : ''}`}>
        {list.map((a) => {
          const Icon = icons ? amenityIcon(a) : Check;
          return (
            <li key={a} className="flex items-start gap-2.5 text-sm leading-snug">
              <Icon className="mt-px h-4 w-4 shrink-0 text-brass" strokeWidth={1.6} aria-hidden="true" /> {a}
            </li>
          );
        })}
      </ul>
      {items.length > show && (
        <button type="button" onClick={() => setAll((x) => !x)} aria-expanded={all} className="mt-4 text-sm font-semibold text-brass underline-offset-4 hover:underline">
          {all ? 'Show less' : `Show all ${items.length}`}
        </button>
      )}
    </>
  );
}

/** Large photo with previous / next and a strip of thumbnails */
function Gallery({ info, name }: { info?: FlowRoom; name: string }) {
  const imgs = info?.images ?? [];
  const [i, setI] = useState(0);
  if (!imgs.length) return <div className="aspect-[16/10] w-full rounded-2xl bg-sand sm:aspect-[21/9]" aria-hidden="true" />;
  const cur = imgs[i];
  const go = (d: number) => setI((x) => (x + d + imgs.length) % imgs.length);
  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-sand">
        <img
          key={cur.src}
          src={cur.src}
          srcSet={cur.srcSet}
          sizes="(min-width: 1024px) 1100px, 100vw"
          width={cur.width}
          height={cur.height}
          alt={`${name}, photo ${i + 1} of ${imgs.length}`}
          decoding="async"
          className="aspect-[16/10] w-full animate-[fade-in_300ms_ease-out] object-cover sm:aspect-[21/9]"
        />
        {imgs.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-[#0C182E] shadow-md transition hover:bg-white">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-[#0C182E] shadow-md transition hover:bg-white">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium tabular-nums text-white">
              {i + 1} / {imgs.length}
            </span>
          </>
        )}
      </div>
      {imgs.length > 1 && (
        <ul className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
          {imgs.map((im, n) => (
            <li key={im.src} className="shrink-0">
              <button
                type="button"
                onClick={() => setI(n)}
                aria-label={`Show photo ${n + 1}`}
                aria-current={n === i}
                className={`block overflow-hidden rounded-lg ring-2 ring-offset-2 ring-offset-cream transition ${n === i ? 'ring-gold' : 'opacity-60 ring-transparent hover:opacity-100'}`}
              >
                <img src={im.src} srcSet={im.srcSet} sizes="96px" width={im.width} height={im.height} alt="" loading="lazy" decoding="async" className="h-14 w-20 object-cover sm:h-16 sm:w-24" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
