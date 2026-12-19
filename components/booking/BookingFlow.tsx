'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, BedDouble, Check, ChevronDown, Loader2, Lock, MessageCircle, Minus, Phone, Plus, Ruler, Users, X } from 'lucide-react';
import Select from './Select';
import DateRangeFields from './DateRangeFields';
import { popoverClass, useDismiss } from './usePopover';
import { waText, whatsappHref } from '@/lib/contact';
import { ApiError, bookingApi, dayLong, dayShort, inr, nightsBetween, type ApiAvailability, type ApiRoom } from '@/lib/booking';
import { track } from '@/lib/track';
import RoomInfo from './RoomInfo';
import DatesSheet from './DatesSheet';

export type FlowImage = { src: string; srcSet?: string; width: number; height: number };
export type FlowRoom = {
  name: string;
  description: string;
  image: FlowImage | null;
  /** All photos of the room, for the room details step */
  images: FlowImage[];
  amenities: string[];
  sizeSqft?: number;
  bed?: string;
  occupancy?: string;
};
export type FlowHotel = {
  slug: string;
  name: string;
  phone: string;
  whatsapp: string;
  rooms: FlowRoom[];
  checkIn?: string;
  checkOut?: string;
  /** Property + dining facilities */
  facilities: string[];
  policies?: { idProof?: string; pets?: string; extraBed?: string; children?: string; cancellation?: string };
  rules?: string[];
};

export type Search = { hotel: string; checkIn: string; checkOut: string; adults: number; children: number; rooms: number };
/** How the pop-up was opened; room = a room type's name when the guest pressed "Book this room" on a room card */
export type FlowStart = Partial<Search> & { room?: string };
type Done = { ref: string; manageUrl: string; total: number; emailed: boolean; paid: number };

type Created = {
  ref: string; token: string; manageUrl: string; status: string; total: number; payNow: number; emailed?: boolean; holdUntil?: string;
  payment?: { key: string; order_id: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string | undefined> };
};
type RazorpayResult = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, cb: (r: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}
/** Loads Razorpay Checkout once, only when a guest is about to pay */
function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = 'https://checkout.razorpay.com/v1/checkout.js';
    el.onload = () => resolve();
    el.onerror = () => reject(new Error('load'));
    document.head.appendChild(el);
  });
}

const cell = 'relative flex min-w-0 flex-col justify-center bg-paper px-5 py-3 transition-colors hover:bg-sand focus-within:bg-sand';
const label = 'flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brass';
const input = 'mt-2 w-full rounded-lg border border-ink/15 bg-paper px-4 py-3 text-[15px] font-normal text-ink outline-none transition-[border-color,box-shadow] placeholder:text-ink/35 focus:border-brass focus:shadow-[0_0_0_3px_rgb(var(--brass)/0.12)]';

const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/**
 * Website booking inside the booking pop-up: dates + guests → live rooms and prices → guest details →
 * (Razorpay payment, if the hotel takes payment online) → confirmed.
 * Falls back to WhatsApp / call when online booking isn't available for the hotel.
 */
export default function BookingFlow({ hotels, initial, online: onlineProp, onClose }: { hotels: FlowHotel[]; initial?: FlowStart; online?: boolean; onClose: () => void }) {
  const uid = useId();
  const [s, setS] = useState<Search>({ hotel: hotels[0]?.slug ?? '', checkIn: '', checkOut: '', adults: 2, children: 0, rooms: 1 });
  const [today, setToday] = useState<string>();
  // preview = a room's details before dates are chosen (opened from a room card's "Book this room")
  const [phase, setPhase] = useState<'search' | 'loading' | 'results' | 'preview' | 'room' | 'details' | 'done'>('search');
  const [data, setData] = useState<ApiAvailability | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<ApiRoom | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const top = useRef<HTMLDivElement>(null);
  // The room the guest chose on a room card: once dates are searched, skip the room list and open that room.
  // Cleared when they change hotel or go back to the list (they want to compare).
  const wantRoom = useRef<string | undefined>(initial?.room?.toLowerCase());
  const [notice, setNotice] = useState<string | null>(null);
  // Room path (opened from a room card): the guest stays on that room; dates come from a small sheet
  const [roomPath, setRoomPath] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetMsg, setSheetMsg] = useState<string | null>(null);
  const [online, setOnline] = useState(onlineProp !== false);

  const hotel = hotels.find((h) => h.slug === s.hotel) ?? hotels[0];
  const info = (name: string) => hotel?.rooms.find((r) => r.name.toLowerCase() === name.toLowerCase());
  const nights = s.checkIn && s.checkOut ? nightsBetween(s.checkIn, s.checkOut) : 0;
  const wantedName = wantRoom.current ? hotel?.rooms.find((r) => r.name.toLowerCase() === wantRoom.current)?.name : undefined;

  // Room path: check the chosen room for the dates from the sheet. Success → that room with its price;
  // sold out / too many guests / errors → a message inside the sheet, so the guest can try other dates.
  const checkRoom = useCallback(async (q: Search) => {
    const want = wantRoom.current;
    setSheetMsg(null);
    if (!q.checkIn || !q.checkOut) return setSheetMsg('Choose your check-in and check-out dates.');
    setSheetBusy(true);
    try {
      const r = await bookingApi<ApiAvailability>(
        `availability?hotel=${encodeURIComponent(q.hotel)}&check_in=${q.checkIn}&check_out=${q.checkOut}&adults=${q.adults}&children=${q.children}&rooms=${q.rooms}`,
      );
      track('booking_search', { hotel: q.hotel, label: `${nightsBetween(q.checkIn, q.checkOut)}n` });
      if (!r.bookable) {
        setOnline(false);
        setPick(null);
        setPhase('preview');
        setDatesOpen(false);
        return;
      }
      setData(r);
      const room = r.rooms.find((x) => x.name.toLowerCase() === want);
      if (room && room.available && room.fits) {
        setPick(room);
        setPhase('room');
        setDatesOpen(false);
        track('booking_room', { hotel: q.hotel, label: room.name });
        setTimeout(() => top.current?.scrollTo({ top: 0 }), 0);
        return;
      }
      setPick(null);
      setPhase('preview');
      setSheetMsg(
        !room
          ? 'This room can’t be booked online at the moment. Please WhatsApp or call the hotel.'
          : !room.fits
            ? `This room fits up to ${room.maxGuests} guests. Add a room, or choose fewer guests.`
            : room.soldOutNights.length && room.soldOutNights.length < nightsBetween(q.checkIn, q.checkOut)
              ? `Not available on ${room.soldOutNights.map(dayShort).join(', ')}. Try other dates.`
              : 'This room is sold out online for these dates. Try other dates.',
      );
    } catch (e) {
      setSheetMsg(e instanceof ApiError && e.status === 0 ? 'Online booking isn’t available right now. Please WhatsApp or call the hotel.' : (e as Error).message);
    } finally {
      setSheetBusy(false);
    }
  }, []);

  const search = useCallback(async (q: Search) => {
    setError(null);
    setOffline(null);
    setNotice(null);
    setPick(null);
    if (!q.checkIn || !q.checkOut) return setError('Choose your check-in and check-out dates.');
    if (q.checkOut <= q.checkIn) return setError('Check-out must be after check-in.');
    setPhase('loading');
    try {
      const r = await bookingApi<ApiAvailability>(
        `availability?hotel=${encodeURIComponent(q.hotel)}&check_in=${q.checkIn}&check_out=${q.checkOut}&adults=${q.adults}&children=${q.children}&rooms=${q.rooms}`,
      );
      setData(r);
      track('booking_search', { hotel: q.hotel, label: `${nightsBetween(q.checkIn, q.checkOut)}n` });
      if (!r.bookable) {
        setOffline(`Online booking isn’t open for ${r.hotel.name} yet.`);
        setPhase('results');
        return;
      }
      const wanted = wantRoom.current ? r.rooms.find((x) => x.name.toLowerCase() === wantRoom.current) : undefined;
      if (wanted && wanted.available && wanted.fits) {
        setPick(wanted);
        setPhase('room');
        track('booking_room', { hotel: q.hotel, label: wanted.name });
        return;
      }
      if (wanted)
        setNotice(
          wanted.fits
            ? `The ${wanted.name} isn’t free online for these dates. Here’s what is.`
            : `The ${wanted.name} fits up to ${wanted.maxGuests} guests per room. Add a room, or choose another room below.`,
        );
      setPhase('results');
    } catch (e) {
      if (e instanceof ApiError && e.status === 400) {
        setError(e.message);
        setPhase('search');
      } else {
        setOffline(e instanceof ApiError && e.status === 0 ? 'Online booking isn’t available right now.' : (e as Error).message);
        setPhase('results');
      }
    }
  }, []);

  // Start from what the visitor chose in the booking bar (if anything)
  useEffect(() => {
    const t = isoLocal(new Date());
    setToday(t);
    const q: Search = {
      hotel: hotels.some((h) => h.slug === initial?.hotel) ? initial!.hotel! : hotels[0]?.slug ?? '',
      checkIn: initial?.checkIn && initial.checkIn >= t ? initial.checkIn : '',
      checkOut: initial?.checkOut ?? '',
      adults: initial?.adults ?? 2,
      children: initial?.children ?? 0,
      rooms: initial?.rooms ?? 1,
    };
    if (q.checkOut <= q.checkIn) q.checkOut = '';
    setS(q);
    const h = hotels.find((x) => x.slug === q.hotel);
    const asked = initial?.room && h?.rooms.find((r) => r.name.toLowerCase() === initial.room!.toLowerCase());
    if (asked) {
      // Opened from a room card: show the room first, dates only when they press "Book this room"
      setRoomPath(true);
      setPhase('preview');
      if (q.checkIn && q.checkOut) checkRoom(q);
      return;
    }
    if (q.checkIn && q.checkOut) search(q);
  }, [hotels, initial, search, checkRoom]);

  const scrollTop = () => top.current?.scrollTo({ top: 0, behavior: 'smooth' });

  const whatsapp = whatsappHref(waText.availability({ hotel: hotel?.name ?? '', checkIn: s.checkIn, checkOut: s.checkOut, adults: s.adults, children: s.children, rooms: s.rooms }), data?.hotel.whatsapp ?? hotel?.whatsapp);
  const phone = data?.hotel.phone ?? hotel?.phone;
  const pay = data?.payment ?? { mode: 'pay_at_hotel', depositPct: 0 };
  const payLine =
    pay.mode === 'full' ? 'You pay securely online to confirm (UPI, cards, net banking).'
    : pay.mode === 'deposit' ? `You pay ${pay.depositPct}% online to confirm, the rest at the hotel.`
    : 'You pay at the hotel; no card needed to book.';
  const title = phase === 'done' ? 'You’re booked' : phase === 'details' ? 'Your details' : phase === 'room' || phase === 'preview' ? 'Room details' : 'Book your stay';
  const step = phase === 'done' ? 3 : phase === 'details' ? 2 : phase === 'room' || phase === 'preview' ? 1 : 0;
  const previewName = wantedName ?? pick?.name ?? '';

  return (
    <div className="relative h-full">
    <div ref={top} className="relative h-full overflow-y-auto overscroll-contain">
      <div className="sticky top-0 z-40 flex items-center justify-between gap-4 border-b border-gold/10 bg-cream/95 px-5 py-3.5 backdrop-blur sm:px-8">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{hotel?.name ?? 'Abhinandanam Hospitality'} · Book direct</p>
          <h2 id="booking-title" className="mt-0.5 text-xl font-semibold sm:text-2xl">{title}</h2>
        </div>
        {step > 0 && (
          <ol className="hidden items-center gap-2 text-[12px] font-semibold md:flex" aria-label="Booking steps">
            {['Room', 'Your details', 'Confirmed'].map((x, n) => (
              <li key={x} className="flex items-center gap-2" aria-current={step === n + 1 ? 'step' : undefined}>
                {n > 0 && <span className="h-px w-6 bg-gold/20" aria-hidden="true" />}
                <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] ${step > n + 1 ? 'bg-brass text-cream' : step === n + 1 ? 'bg-gold text-cream' : 'border border-gold/25 text-muted'}`}>
                  {step > n + 1 ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : n + 1}
                </span>
                <span className={step === n + 1 ? 'text-ink' : 'text-muted'}>{x}</span>
              </li>
            ))}
          </ol>
        )}
        <button type="button" onClick={onClose} aria-label="Close booking" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-gold/15 text-ink transition-colors hover:border-gold hover:bg-gold hover:text-cream">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="px-5 pb-12 pt-6 sm:px-8">
        {(phase === 'search' || phase === 'loading' || phase === 'results') && (
          <SearchPanel
            uid={uid}
            hotels={hotels}
            value={s}
            today={today}
            onChange={(v) => {
              if (v.hotel !== s.hotel) wantRoom.current = undefined;
              setS(v);
              setError(null);
            }}
            onSubmit={() => search(s)}
            busy={phase === 'loading'}
            compact={false}
          />
        )}
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-sand px-4 py-2.5 text-sm text-ink">
            {error}
          </p>
        )}

        {phase === 'search' && !error && (
          <p className="mt-6 text-muted">
            {wantedName ? (
              <>
                Choose your dates and guests to see the price of the <b className="font-semibold text-ink">{wantedName}</b>.
              </>
            ) : (
              'Choose your dates and guests to see rooms and prices.'
            )}
          </p>
        )}

        {phase === 'loading' && (
          <p className="mt-10 flex items-center gap-3 text-muted" role="status">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Checking rooms and prices…
          </p>
        )}

        {phase === 'results' && offline && <Fallback message={offline} hotelName={hotel?.name ?? ''} whatsapp={whatsapp} phone={phone} slug={s.hotel} />}

        {phase === 'results' && !offline && data && (
          <section className="mt-8" aria-labelledby={`${uid}-rooms`}>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <h3 id={`${uid}-rooms`} className="font-serif text-2xl font-semibold sm:text-3xl">
                Rooms at {data.hotel.name}
              </h3>
              <p className="text-sm text-muted">
                {dayShort(s.checkIn)} → {dayShort(s.checkOut)} · {nights} night{nights === 1 ? '' : 's'} · {s.rooms} room{s.rooms === 1 ? '' : 's'}
              </p>
            </div>
            {notice && (
              <p role="status" className="mt-4 rounded-lg bg-sand px-4 py-2.5 text-sm text-ink">
                {notice}
              </p>
            )}
            <ul className="mt-6 grid gap-5">
              {data.rooms.map((r) => (
                <RoomRow
                  key={r.id}
                  room={r}
                  info={info(r.name)}
                  nights={nights}
                  rooms={s.rooms}
                  onPick={() => {
                    setPick(r);
                    setPhase('room');
                    track('booking_room', { hotel: s.hotel, label: r.name });
                    setTimeout(scrollTop, 0);
                  }}
                />
              ))}
            </ul>
            {data.rooms.every((r) => !r.available || !r.fits) && (
              <Fallback message="Nothing is free online for these dates and guests. Try other dates, or ask the front desk: they may still find you a room." hotelName={data.hotel.name} whatsapp={whatsapp} phone={phone} slug={s.hotel} />
            )}
            <p className="mt-6 text-sm text-muted">
              Prices are per stay for {s.rooms} room{s.rooms === 1 ? '' : 's'}, including taxes. {payLine}
              {data.hotel.freeCancelHours > 0 ? ` Free cancellation online until ${data.hotel.freeCancelHours} hours before check-in day.` : ''}
            </p>
          </section>
        )}

        {phase === 'preview' && previewName && (
          <RoomInfo
            roomName={previewName}
            info={info(previewName)}
            hotel={hotel}
            online={online}
            whatsapp={whatsappHref(`Hi, I'd like to book the ${previewName} at ${hotel?.name ?? 'your hotel'}.`, hotel?.whatsapp)}
            onDates={() => setDatesOpen(true)}
            onBook={() => setDatesOpen(true)}
          />
        )}

        {phase === 'room' && pick && data && (
          <RoomInfo
            roomName={pick.name}
            info={info(pick.name)}
            hotel={hotel}
            quote={{ room: pick, avail: data, search: s, nights }}
            whatsapp={whatsapp}
            {...(roomPath
              ? { onDates: () => setDatesOpen(true) }
              : {
                  onBack: () => {
                    wantRoom.current = undefined;
                    setPhase('results');
                    setTimeout(scrollTop, 0);
                  },
                })}
            onBook={() => {
              setPhase('details');
              setTimeout(scrollTop, 0);
            }}
          />
        )}

        {phase === 'details' && pick && data && (
          <Details
            uid={uid}
            search={s}
            room={pick}
            info={info(pick.name)}
            avail={data}
            onBack={() => {
              setPhase('room');
              setTimeout(scrollTop, 0);
            }}
            onDone={(d) => {
              setDone(d);
              setPhase('done');
              setTimeout(scrollTop, 0);
            }}
            onStale={() => search(s)}
          />
        )}

        {phase === 'done' && done && data && pick && <Confirmation done={done} search={s} room={pick} avail={data} />}
      </div>
    </div>
      {datesOpen && (
        <DatesSheet
          roomName={previewName}
          value={s}
          today={today}
          busy={sheetBusy}
          message={sheetMsg}
          onChange={(v) => {
            setS(v);
            setSheetMsg(null);
          }}
          onSubmit={() => checkRoom(s)}
          onClose={() => setDatesOpen(false)}
        />
      )}
    </div>
  );
}

// ── Search panel ───────────────────────────────────────────────────────────────
function SearchPanel({
  uid, hotels, value, today, onChange, onSubmit, busy, compact,
}: { uid: string; hotels: FlowHotel[]; value: Search; today?: string; onChange: (s: Search) => void; onSubmit: () => void; busy: boolean; compact: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, open, close, btn);
  const v = value;
  const guests = `${v.adults} adult${v.adults === 1 ? '' : 's'}${v.children ? `, ${v.children} child${v.children === 1 ? '' : 'ren'}` : ''} · ${v.rooms} room${v.rooms === 1 ? '' : 's'}`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setOpen(false);
    onSubmit();
  };
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Search rooms"
      className={`mt-8 grid grid-cols-2 gap-px border-t-2 border-gold bg-ink/10 text-ink shadow-[0_30px_60px_-30px_rgb(32_32_30/0.45)] lg:grid-cols-[1.35fr_1fr_1fr_1.3fr_auto] ${compact ? 'opacity-90' : ''}`}
    >
      <div className={`${cell} col-span-2 lg:col-span-1`}>
        <Select id={`${uid}-hotel`} label="Hotel" options={hotels.map((h) => ({ value: h.slug, label: h.name }))} value={v.hotel} onChange={(hotel) => onChange({ ...v, hotel })} labelClass={label} />
      </div>
      <DateRangeFields
        idIn={`${uid}-in`}
        idOut={`${uid}-out`}
        checkIn={v.checkIn}
        checkOut={v.checkOut}
        today={today}
        onChange={(checkIn, checkOut) => onChange({ ...v, checkIn, checkOut })}
        cellClass={cell}
        labelClass={label}
      />
      <div ref={wrap} className={`${cell} col-span-2 lg:col-span-1`}>
        <button ref={btn} type="button" aria-expanded={open} aria-controls={`${uid}-guests`} onClick={() => setOpen((o) => !o)} className="flex w-full flex-col items-start text-left outline-none after:absolute after:inset-0">
          <span className={label}>
            <Users className="h-3.5 w-3.5" aria-hidden="true" /> Guests
          </span>
          <span className="mt-1 flex w-full items-center justify-between gap-2 text-[15px] font-medium">
            {guests}
            <ChevronDown className={`h-4 w-4 shrink-0 text-brass transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
          </span>
        </button>
        <div id={`${uid}-guests`} hidden={!open} className={`${popoverClass} left-0 right-0 p-5 lg:left-auto lg:w-[300px]`}>
          <Stepper name="Adults" hint="13 years and over" value={v.adults} min={1} max={12} set={(adults) => onChange({ ...v, adults })} />
          <Stepper name="Children" hint="Up to 12 years" value={v.children} min={0} max={8} set={(children) => onChange({ ...v, children })} />
          <Stepper name="Rooms" value={v.rooms} min={1} max={8} set={(rooms) => onChange({ ...v, rooms })} />
          <button type="button" onClick={() => setOpen(false)} className="btn-dark mt-3 w-full !min-h-[44px]">
            Done
          </button>
        </div>
      </div>
      <div className="col-span-2 lg:col-span-1">
        <button type="submit" disabled={busy} className="btn-primary h-full min-h-[64px] w-full !rounded-none !px-8">
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null} {compact ? 'Change search' : 'Show rooms'}
        </button>
      </div>
    </form>
  );
}

function Stepper({ name, hint, value, min, max, set }: { name: string; hint?: string; value: number; min: number; max: number; set: (n: number) => void }) {
  const round = 'grid h-9 w-9 place-items-center rounded-full border border-ink/20 transition-colors hover:border-ink disabled:opacity-30';
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <p>
        <span className="block text-[15px] font-medium">{name}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </p>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => set(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer ${name.toLowerCase()}`} className={round}>
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <output aria-live="polite" aria-label={name} className="w-5 text-center font-serif text-xl font-semibold tabular-nums">
          {value}
        </output>
        <button type="button" onClick={() => set(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${name.toLowerCase()}`} className={round}>
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

// ── Results ────────────────────────────────────────────────────────────────────
function RoomPhoto({ info, className }: { info?: FlowRoom; className: string }) {
  if (!info?.image) return <div className={`${className} bg-sand`} aria-hidden="true" />;
  return <img src={info.image.src} srcSet={info.image.srcSet} sizes="(min-width: 768px) 320px, 100vw" width={info.image.width} height={info.image.height} alt={info.name} loading="lazy" decoding="async" className={`${className} object-cover`} />;
}

function RoomRow({ room, info, nights, rooms, onPick }: { room: ApiRoom; info?: FlowRoom; nights: number; rooms: number; onPick: () => void }) {
  const ok = room.available && room.fits;
  return (
    <li className={`grid overflow-hidden rounded-xl border border-gold/15 bg-paper shadow-card md:grid-cols-[320px_1fr] ${ok ? '' : 'opacity-75'}`}>
      <RoomPhoto info={info} className="aspect-[4/3] h-full w-full md:aspect-auto" />
      <div className="flex flex-col gap-5 p-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-xl">
          <h3 className="h-card">{room.name}</h3>
          {info?.description && <p className="mt-2 text-muted">{info.description}</p>}
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted">
            {info?.occupancy && (
              <li className="flex items-center gap-1.5">
                <Users className="h-4 w-4 text-brass" aria-hidden="true" /> {info.occupancy}
              </li>
            )}
            {info?.bed && (
              <li className="flex items-center gap-1.5">
                <BedDouble className="h-4 w-4 text-brass" aria-hidden="true" /> {info.bed}
              </li>
            )}
            {info?.sizeSqft && (
              <li className="flex items-center gap-1.5">
                <Ruler className="h-4 w-4 text-brass" aria-hidden="true" /> {info.sizeSqft} sq ft
              </li>
            )}
          </ul>
          {room.extraAdults > 0 && room.fits && (
            <p className="mt-3 text-sm text-muted">
              Includes {room.extraAdults} extra adult{room.extraAdults === 1 ? '' : 's'} at {inr(room.extraAdultPrice)} per night.
            </p>
          )}
        </div>
        <div className="shrink-0 md:text-right">
          {ok ? (
            <>
              <p className="font-serif text-3xl font-semibold tabular-nums">{inr(room.total)}</p>
              <p className="text-sm text-muted">
                {nights} night{nights === 1 ? '' : 's'}
                {rooms > 1 ? `, ${rooms} rooms` : ''} · incl. taxes
              </p>
              {room.fewLeft !== null && <p className="mt-1 text-sm font-medium text-brass">Only {room.fewLeft} left online</p>}
              <button type="button" onClick={onPick} className="btn-primary mt-4 w-full md:w-auto">
                Select room
              </button>
            </>
          ) : (
            <p className="text-sm font-medium text-muted">
              {!room.fits
                ? `Fits up to ${room.maxGuests} guests per room. Add a room to book it.`
                : room.soldOutNights.length && room.soldOutNights.length < nights
                  ? `Not available on ${room.soldOutNights.map(dayShort).join(', ')}`
                  : 'Sold out online for these dates'}
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

// ── Guest details ──────────────────────────────────────────────────────────────
function Details({
  uid, search, room, info, avail, onBack, onDone, onStale,
}: { uid: string; search: Search; room: ApiRoom; info?: FlowRoom; avail: ApiAvailability; onBack: () => void; onDone: (d: Done) => void; onStale: () => void }) {
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<{ msg: string; stale?: boolean } | null>(null);
  // A booking created and waiting for payment (room held for a few minutes)
  const [held, setHeld] = useState<Created | null>(null);
  const nights = nightsBetween(search.checkIn, search.checkOut);
  const mode = avail.payment?.mode ?? 'pay_at_hotel';
  const payNow = mode === 'full' ? room.total : mode === 'deposit' ? Math.max(1, Math.ceil((room.total * (avail.payment?.depositPct ?? 0)) / 100)) : 0;

  const pay = async (c: Created) => {
    setErr(null);
    setSending(true);
    try {
      await loadRazorpay();
    } catch {
      setSending(false);
      return setErr({ msg: 'The payment window couldn’t load. Check your connection and try again.' });
    }
    const p = c.payment!;
    const rzp = new window.Razorpay!({
      key: p.key,
      order_id: p.order_id,
      amount: p.amount,
      currency: p.currency,
      name: p.name,
      description: p.description,
      prefill: p.prefill,
      theme: { color: '#26221E' },
      handler: async (resp: RazorpayResult) => {
        setSending(true);
        try {
          const r = await bookingApi<{ emailed?: boolean }>(`bookings/${encodeURIComponent(c.ref)}/pay`, { method: 'POST', body: JSON.stringify({ t: c.token, ...resp }) });
          track('booking_confirmed', { hotel: search.hotel, label: room.name });
          onDone({ ref: c.ref, manageUrl: c.manageUrl, total: c.total, emailed: !!r.emailed, paid: c.payNow });
        } catch (e) {
          setErr({ msg: `${(e as Error).message} Your booking code is ${c.ref}.` });
        } finally {
          setSending(false);
        }
      },
      modal: { ondismiss: () => setSending(false), escape: false },
    });
    rzp.on('payment.failed', (r: { error?: { description?: string } }) => setErr({ msg: `Payment failed: ${r.error?.description ?? 'please try again'}. Your room is still held for a few minutes.` }));
    rzp.open();
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (held) return pay(held);
    const f = new FormData(e.currentTarget);
    const name = String(f.get('name') ?? '').trim();
    const phone = String(f.get('phone') ?? '').trim();
    const email = String(f.get('email') ?? '').trim();
    if (name.length < 2) return setErr({ msg: 'Please enter the guest’s full name.' });
    if (!/^[+\d][\d\s()-]{6,}$/.test(phone)) return setErr({ msg: 'Please enter a valid mobile number.' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr({ msg: 'That email doesn’t look right.' });
    if (!f.get('consent')) return setErr({ msg: 'Please accept the booking terms.' });
    setSending(true);
    setErr(null);
    try {
      const r = await bookingApi<Created>('bookings', {
        method: 'POST',
        body: JSON.stringify({
          hotel: search.hotel, room_type_id: room.id, check_in: search.checkIn, check_out: search.checkOut, rooms: search.rooms, adults: search.adults, children: search.children,
          guest_name: name, guest_phone: phone, guest_email: email || null, notes: String(f.get('notes') ?? ''), consent: true, expected_total: room.total, website: String(f.get('website') ?? ''),
        }),
      });
      if (r.payment) {
        setHeld(r);
        setSending(false);
        return pay(r);
      }
      track('booking_confirmed', { hotel: search.hotel, label: room.name });
      onDone({ ref: r.ref, manageUrl: r.manageUrl, total: r.total, emailed: r.emailed ?? false, paid: 0 });
    } catch (e) {
      const stale = e instanceof ApiError && e.status === 409;
      setErr({ msg: (e as Error).message, stale });
    } finally {
      setSending(false);
    }
  };

  const holdTime = held?.holdUntil ? new Date(held.holdUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';

  return (
    <section className="mt-2 grid gap-8 lg:grid-cols-[1fr_360px]" aria-labelledby={`${uid}-details`}>
      <form onSubmit={submit} noValidate className="max-w-2xl">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-muted transition-colors hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Room details
        </button>
        <h3 id={`${uid}-details`} className="mt-6 text-2xl font-semibold">
          Who’s staying?
        </h3>
        <p className="mt-1 text-sm text-muted">We’ll send the confirmation to these details.</p>
        <div className="mt-7 grid gap-5 sm:grid-cols-2">
          <label className="sm:col-span-2 text-sm font-medium">
            Full name (as on ID)
            <input name="name" autoComplete="name" required maxLength={100} className={input} />
          </label>
          <label className="text-sm font-medium">
            Mobile number
            <input name="phone" type="tel" autoComplete="tel" inputMode="tel" required placeholder="+91" className={input} />
          </label>
          <label className="text-sm font-medium">
            Email <span className="font-normal text-muted">(for your confirmation)</span>
            <input name="email" type="email" autoComplete="email" className={input} />
          </label>
          <label className="sm:col-span-2 text-sm font-medium">
            Special requests <span className="font-normal text-muted">(optional)</span>
            <textarea name="notes" rows={3} maxLength={500} className={input} placeholder="Arrival time, extra bed, occasion…" />
          </label>
          {/* honeypot: hidden from people, bots fill it */}
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
          <label className="sm:col-span-2 flex items-start gap-3 text-sm">
            <input type="checkbox" name="consent" className="mt-1 h-4 w-4 accent-[rgb(var(--brass))]" />
            <span>
              I agree to the <a href="/terms/" target="_blank" className="underline">booking terms</a> and <a href="/privacy/" target="_blank" className="underline">privacy policy</a>. A government photo ID is needed at check-in.
            </span>
          </label>
        </div>
        {err && (
          <div role="alert" className="mt-6 rounded-lg bg-sand px-4 py-3 text-sm">
            {err.msg}
            {err.stale && (
              <button type="button" onClick={onStale} className="ml-2 font-semibold underline">
                See updated rooms
              </button>
            )}
          </div>
        )}
        {held && (
          <p className="mt-6 rounded-lg border border-gold/30 px-4 py-3 text-sm" role="status">
            Booking <b>{held.ref}</b> is waiting for payment. Your room is held until {holdTime}.
          </p>
        )}
        <button type="submit" disabled={sending} className="btn-primary mt-8 w-full sm:w-auto">
          {sending ? <Loader2 className="animate-spin" aria-hidden="true" /> : payNow ? <Lock aria-hidden="true" /> : <Check aria-hidden="true" />}{' '}
          {payNow ? `Pay ${inr(payNow)} and confirm` : `Confirm booking · ${inr(room.total)}`}
        </button>
        <p className="mt-3 text-sm text-muted">
          {mode === 'full' ? 'Secure payment by Razorpay: UPI, cards, net banking, wallets.'
            : mode === 'deposit' ? `Deposit paid securely by Razorpay; the remaining ${inr(room.total - payNow)} is paid at the hotel.`
            : 'Pay at the hotel. Nothing is charged now.'}
        </p>
      </form>

      <aside className="h-fit rounded-2xl border border-gold/10 bg-paper p-6 shadow-[0_24px_60px_-28px_rgb(14_22_38/0.35)] lg:sticky lg:top-24">
        <div className="-mx-6 -mt-6 mb-5 overflow-hidden rounded-t-2xl">
          <RoomPhoto info={info} className="aspect-[16/9] w-full" />
        </div>
        <p className="eyebrow">{avail.hotel.name}</p>
        <p className="mt-1.5 text-xl font-semibold">{room.name}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted">Check-in</dt>
            <dd className="font-medium">{dayShort(search.checkIn)}{avail.hotel.checkIn ? `, ${avail.hotel.checkIn}` : ''}</dd>
          </div>
          <div>
            <dt className="text-muted">Check-out</dt>
            <dd className="font-medium">{dayShort(search.checkOut)}{avail.hotel.checkOut ? `, ${avail.hotel.checkOut}` : ''}</dd>
          </div>
          <div>
            <dt className="text-muted">Guests</dt>
            <dd className="font-medium">
              {search.adults} adult{search.adults === 1 ? '' : 's'}
              {search.children ? `, ${search.children} child${search.children === 1 ? '' : 'ren'}` : ''}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Rooms</dt>
            <dd className="font-medium">{search.rooms}</dd>
          </div>
        </dl>
        <ul className="mt-5 space-y-1.5 border-t border-gold/20 pt-4 text-sm">
          {room.perNight.map((n) => (
            <li key={n.night} className="flex justify-between gap-3">
              <span className="text-muted">
                {dayShort(n.night)}
                {search.rooms > 1 ? ` × ${search.rooms}` : ''}
              </span>
              <span className="tabular-nums">{inr(n.price * search.rooms)}</span>
            </li>
          ))}
          {room.extraAdults > 0 && (
            <li className="flex justify-between gap-3">
              <span className="text-muted">
                Extra adult × {room.extraAdults}, {nights} night{nights === 1 ? '' : 's'}
              </span>
              <span className="tabular-nums">{inr(room.extraAdults * room.extraAdultPrice * nights)}</span>
            </li>
          )}
        </ul>
        <p className="mt-4 flex items-baseline justify-between border-t border-gold/10 pt-4 text-2xl font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{inr(room.total)}</span>
        </p>
        <p className="mt-1 text-xs text-muted">Including taxes{payNow ? ` · ${inr(payNow)} online now${payNow < room.total ? `, ${inr(room.total - payNow)} at the hotel` : ''}` : ' · pay at the hotel'}</p>
        <p className="mt-4 text-sm text-muted">
          {avail.hotel.freeCancelHours > 0
            ? `Free cancellation online until ${avail.hotel.freeCancelHours} hours before check-in day. After that, please call the hotel.`
            : 'To cancel or change, please call the hotel.'}
        </p>
      </aside>
    </section>
  );
}

// ── Confirmation ───────────────────────────────────────────────────────────────
function Confirmation({ done, search, room, avail }: { done: Done; search: Search; room: ApiRoom; avail: ApiAvailability }) {
  const [copied, setCopied] = useState(false);
  const local = done.manageUrl.replace(/^https?:\/\/[^/]+/, '');
  return (
    <section className="mt-4 max-w-2xl" aria-live="polite">
      <div className="rounded-2xl border border-gold/10 bg-paper p-7 shadow-[0_24px_60px_-28px_rgb(14_22_38/0.35)]">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-gold text-cream">
          <Check className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="eyebrow mt-5">Booking confirmed · your code</p>
        <p className="mt-2 text-5xl font-semibold tracking-wide">{done.ref}</p>
        <p className="mt-4 text-[17px]">
          {room.name} × {search.rooms} at <b>{avail.hotel.name}</b>
          <br />
          {dayLong(search.checkIn)} → {dayLong(search.checkOut)}
        </p>
        <p className="mt-4 font-serif text-2xl font-semibold">
          {inr(done.total)}{' '}
          <span className="font-sans text-sm font-normal text-muted">
            incl. taxes{done.paid ? ` · ${inr(done.paid)} paid${done.paid < done.total ? `, ${inr(done.total - done.paid)} at the hotel` : ''}` : ', pay at the hotel'}
          </span>
        </p>
        <p className="mt-5 text-sm text-muted">
          {done.emailed ? 'We’ve emailed you the details. ' : ''}Show your booking code and a photo ID at check-in.
        </p>
      </div>
      <div className="mt-6 rounded-2xl border border-gold/10 p-6">
        <p className="font-medium">Your booking link</p>
        <p className="mt-1 text-sm text-muted">Keep it to view or cancel your booking. Anyone with this link can manage the booking.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a href={local} className="btn-dark">View booking</a>
          <button
            type="button"
            className="btn-dark"
            onClick={() => navigator.clipboard?.writeText(done.manageUrl).then(() => setCopied(true))}
          >
            {copied ? <Check aria-hidden="true" /> : null} {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      </div>
      {avail.hotel.phone && (
        <p className="mt-6 text-sm text-muted">
          Questions? <a href={`tel:${avail.hotel.phone}`} className="underline">Call the front desk</a>
          {avail.hotel.whatsapp && (
            <>
              {' '}or <a href={whatsappHref(`Hi, about my booking ${done.ref} at ${avail.hotel.name}.`, avail.hotel.whatsapp)} target="_blank" rel="noopener noreferrer" className="underline">WhatsApp us</a>
            </>
          )}
          .
        </p>
      )}
    </section>
  );
}

// ── Fallback when online booking can't be used ─────────────────────────────────
function Fallback({ message, hotelName, whatsapp, phone, slug }: { message: string; hotelName: string; whatsapp: string; phone?: string | null; slug: string }) {
  return (
    <div className="mt-8 max-w-2xl rounded-xl border border-gold/15 bg-sand p-7">
      <p className="font-serif text-2xl font-semibold">{message}</p>
      <p className="mt-3 text-muted">Our front desk at {hotelName} will confirm availability and rates for your dates straight away.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn-whatsapp" onClick={() => track('whatsapp_click', { label: 'book-fallback', hotel: slug, page: location.pathname })}>
          <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp your dates
        </a>
        {phone && (
          <a href={`tel:${phone}`} className="btn-dark" data-track={`book-fallback:${slug}`}>
            <Phone className="h-4 w-4" aria-hidden="true" /> Call to book
          </a>
        )}
      </div>
    </div>
  );
}
