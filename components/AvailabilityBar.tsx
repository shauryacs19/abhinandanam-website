'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, ChevronDown, Loader2, Minus, Plus, Users } from 'lucide-react';
import { waText, whatsappHref } from '@/lib/contact';
import Select from './booking/Select';
import DateRangeFields from './booking/DateRangeFields';
import { popoverClass } from './booking/usePopover';
import { track } from '@/lib/track';
import { onlineHotels } from '@/lib/booking';
import { openBooking } from '@/lib/openBooking';

export type AvailabilityHotel = { slug: string; name: string; soon: boolean; phone: string; whatsapp: string };

type Props = {
  hotels: AvailabilityHotel[];
  /** Hotel pages: the hotel is fixed, so the picker is hidden */
  fixedSlug?: string;
  trackLabel: string;
  className?: string;
  /** anchor for "Book now" links */
  id?: string;
};

/** "YYYY-MM-DD" for a local date, shifted by n days */
function isoDay(base: Date, n = 0): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const field = 'relative flex min-w-0 flex-col justify-center bg-paper px-5 py-3 transition-colors hover:bg-sand focus-within:bg-sand';
const label = 'flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brass';

type Status = { kind: 'idle' } | { kind: 'error'; message: string; field: 'in' | 'out' } | { kind: 'sending' } | { kind: 'sent' };

/**
 * Booking panel: hotel, dates, adults / children / rooms. "Check availability" validates the dates, then:
 *   - hotel open for online booking (per /api/hotels) → the booking pop-up with live rooms and prices
 *   - otherwise (switched off, pre-book, or no booking API on this host) → WhatsApp with the request typed out
 */
export default function AvailabilityBar({ hotels, fixedSlug, trackLabel, className = '', id }: Props) {
  const uid = useId();
  const [slug, setSlug] = useState(fixedSlug ?? hotels[0]?.slug ?? '');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [rooms, setRooms] = useState(1);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const guestsRef = useRef<HTMLDivElement>(null);
  // Set after mount: the static HTML is built once, so "today" can't be baked into it
  const [today, setToday] = useState<string>();
  useEffect(() => setToday(isoDay(new Date())), []);
  // Which hotels take online bookings right now (null = booking API not reachable: WhatsApp for all)
  const [online, setOnline] = useState<Set<string> | null>(null);
  useEffect(() => {
    onlineHotels().then(setOnline);
  }, []);

  // Guests popover: close on outside click / Escape
  useEffect(() => {
    if (!guestsOpen) return;
    const onDown = (e: MouseEvent) => !guestsRef.current?.contains(e.target as Node) && setGuestsOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setGuestsOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [guestsOpen]);

  const hotel = hotels.find((h) => h.slug === slug) ?? hotels[0];
  if (!hotel) return null;

  const validate = (): Extract<Status, { kind: 'error' }> | null => {
    if (!checkIn) return { kind: 'error', field: 'in', message: 'Choose a check-in date.' };
    if (today && checkIn < today) return { kind: 'error', field: 'in', message: 'Check-in can’t be in the past.' };
    if (!checkOut) return { kind: 'error', field: 'out', message: 'Choose a check-out date.' };
    if (checkOut <= checkIn) return { kind: 'error', field: 'out', message: 'Check-out must be after check-in.' };
    return null;
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const error = validate();
    if (error) {
      setStatus(error);
      document.getElementById(`${uid}-${error.field}`)?.focus();
      return;
    }
    // Hotel open for online booking: live rooms and prices in the booking pop-up
    if (online?.has(hotel.slug) && !hotel.soon) {
      setStatus({ kind: 'idle' });
      openBooking({ hotel: hotel.slug, checkIn, checkOut, adults, children, rooms });
      return;
    }
    setStatus({ kind: 'sending' });
    const text = waText.availability({ hotel: hotel.name, checkIn, checkOut, adults, children, rooms, soon: hotel.soon });
    // opened inside the click so pop-up blockers allow it
    window.open(whatsappHref(text, hotel.whatsapp), '_blank', 'noopener,noreferrer');
    track('whatsapp_click', { label: `availability:${trackLabel}`, hotel: hotel.slug, page: location.pathname });
    window.setTimeout(() => setStatus({ kind: 'sent' }), 700);
  };

  const guestsLabel = `${adults} adult${adults === 1 ? '' : 's'}${children ? `, ${children} child${children === 1 ? '' : 'ren'}` : ''} · ${rooms} room${rooms === 1 ? '' : 's'}`;
  const errorFor = (f: 'in' | 'out') => (status.kind === 'error' && status.field === f ? `${uid}-msg` : undefined);

  return (
    <div id={id} className={className}>
      <form
        onSubmit={submit}
        noValidate
        aria-label={fixedSlug ? `Check availability at ${hotel.name}` : 'Check availability'}
        className={`grid grid-cols-2 gap-px border-t-2 border-gold bg-ink/10 text-ink shadow-[0_30px_60px_-30px_rgb(32_32_30/0.45)] ${
          fixedSlug ? 'lg:grid-cols-[1fr_1fr_1.25fr_auto]' : 'lg:grid-cols-[1.35fr_1fr_1fr_1.3fr_auto]'
        }`}
      >
        {!fixedSlug && (
          <div className={`${field} col-span-2 lg:col-span-1`}>
            <Select
              id={`${uid}-hotel`}
              label="Hotel"
              options={hotels.map((h) => ({ value: h.slug, label: h.name, hint: h.soon ? 'Coming soon · pre-book' : undefined }))}
              value={slug}
              onChange={setSlug}
              labelClass={label}
            />
          </div>
        )}
        <DateRangeFields
          idIn={`${uid}-in`}
          idOut={`${uid}-out`}
          checkIn={checkIn}
          checkOut={checkOut}
          today={today}
          onChange={(inDay, outDay) => {
            setCheckIn(inDay);
            setCheckOut(outDay);
            setStatus({ kind: 'idle' });
          }}
          cellClass={field}
          labelClass={label}
          errorIn={errorFor('in')}
          errorOut={errorFor('out')}
        />

        {/* Guests: adults / children / rooms steppers in a popover */}
        <div ref={guestsRef} className={`${field} col-span-2 lg:col-span-1`}>
          <button
            type="button"
            aria-expanded={guestsOpen}
            aria-controls={`${uid}-guests`}
            onClick={() => setGuestsOpen((o) => !o)}
            className="flex w-full flex-col items-start text-left outline-none after:absolute after:inset-0"
          >
            <span className={label}>
              <Users className="h-3.5 w-3.5" aria-hidden="true" /> Guests
            </span>
            <span className="mt-1 flex w-full items-center justify-between gap-2 text-[15px] font-medium">
              {guestsLabel}
              <ChevronDown className={`h-4 w-4 shrink-0 text-brass transition-transform ${guestsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </span>
          </button>
          <div
            id={`${uid}-guests`}
            hidden={!guestsOpen}
            className={`${popoverClass} left-0 right-0 p-5 lg:left-auto lg:w-[300px]`}
          >
            {[
              { name: 'Adults', hint: '13 years and over', value: adults, set: setAdults, min: 1, max: 12 },
              { name: 'Children', hint: 'Up to 12 years', value: children, set: setChildren, min: 0, max: 8 },
              { name: 'Rooms', hint: '', value: rooms, set: setRooms, min: 1, max: 8 },
            ].map((s) => (
              <div key={s.name} className="flex items-center justify-between gap-4 py-2.5">
                <p>
                  <span className="block text-[15px] font-medium">{s.name}</span>
                  {s.hint && <span className="block text-xs text-muted">{s.hint}</span>}
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => s.set(Math.max(s.min, s.value - 1))}
                    disabled={s.value <= s.min}
                    aria-label={`Fewer ${s.name.toLowerCase()}`}
                    className="grid h-9 w-9 place-items-center rounded-full border border-ink/20 transition-colors hover:border-ink disabled:opacity-30"
                  >
                    <Minus className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <output aria-live="polite" aria-label={s.name} className="w-5 text-center font-serif text-xl font-semibold tabular-nums">
                    {s.value}
                  </output>
                  <button
                    type="button"
                    onClick={() => s.set(Math.min(s.max, s.value + 1))}
                    disabled={s.value >= s.max}
                    aria-label={`More ${s.name.toLowerCase()}`}
                    className="grid h-9 w-9 place-items-center rounded-full border border-ink/20 transition-colors hover:border-ink disabled:opacity-30"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => setGuestsOpen(false)} className="btn-dark mt-3 w-full !min-h-[44px]">
              Done
            </button>
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1">
          <button
            type="submit"
            disabled={status.kind === 'sending'}
            className="btn-primary h-full min-h-[64px] w-full !rounded-none !px-8"
          >
            {status.kind === 'sending' ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" /> {online?.has(hotel.slug) && !hotel.soon ? 'Checking rooms' : 'Opening WhatsApp'}
              </>
            ) : status.kind === 'sent' ? (
              <>
                <Check aria-hidden="true" /> Request sent
              </>
            ) : hotel.soon ? (
              'Pre-book'
            ) : (
              'Check availability'
            )}
          </button>
        </div>
      </form>
      <p
        id={`${uid}-msg`}
        role={status.kind === 'error' ? 'alert' : 'status'}
        aria-live="polite"
        className={`text-sm ${status.kind === 'idle' || status.kind === 'sending' ? 'sr-only' : 'mt-3 rounded-lg bg-paper/95 px-4 py-2.5 text-ink'}`}
      >
        {status.kind === 'error'
          ? status.message
          : status.kind === 'sent'
            ? `WhatsApp is open with your dates for ${hotel.name}. Our front desk will confirm availability and rates. Nothing is booked or charged until they do.`
            : 'Opens WhatsApp with your request; our front desk confirms availability and rates.'}
      </p>
    </div>
  );
}
