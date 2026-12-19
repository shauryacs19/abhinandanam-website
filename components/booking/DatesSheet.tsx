'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Minus, Plus, X } from 'lucide-react';
import { RangeCalendar, stayLabel } from './DateRangeFields';
import type { Search } from './BookingFlow';

/**
 * "Select your dates": a small dialog over the room pop-up, opened by "Book this room". Just the calendar,
 * a compact guests line, and "Check availability". Errors (sold out, too many guests) show inside it, so the
 * guest can try other dates without losing their place. Phones: a sheet from the bottom.
 */
export default function DatesSheet({
  roomName, value, today, maxGuests, busy, message, onChange, onSubmit, onClose,
}: {
  roomName: string;
  value: Search;
  today?: string;
  /** per room, if known: warns before searching */
  maxGuests?: number;
  busy: boolean;
  message?: string | null;
  onChange: (s: Search) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const [selecting, setSelecting] = useState<'in' | 'out'>(value.checkIn && !value.checkOut ? 'out' : 'in');
  const [guestsOpen, setGuestsOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const v = value;
  const ready = !!v.checkIn && !!v.checkOut;
  const guests = `${v.adults} adult${v.adults === 1 ? '' : 's'}${v.children ? `, ${v.children} child${v.children === 1 ? '' : 'ren'}` : ''} · ${v.rooms} room${v.rooms === 1 ? '' : 's'}`;
  const tooMany = !!maxGuests && v.adults + v.children > maxGuests * v.rooms;

  useEffect(() => {
    box.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="presentation">
      <div className="absolute inset-0 animate-[fade-in_200ms_ease-out] bg-[rgb(8_16_32/0.45)] backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dates-title"
        className="relative max-h-full w-full max-w-[680px] animate-[booking-in_.25s_ease-out] overflow-y-auto rounded-t-2xl bg-paper text-ink shadow-[0_40px_100px_-20px_rgb(0_0_0/0.55)] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-gold/10 px-6 py-5">
          <div>
            <h3 id="dates-title" className="text-xl font-semibold">
              Select your dates
            </h3>
            <p className="mt-0.5 text-sm text-muted">{roomName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close date picker" data-autofocus className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-ink/[0.07]">
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !busy) onSubmit();
          }}
          className="px-6 pb-6 pt-5"
        >
          {/* Check-in / check-out summary chips: tap one to pick that date */}
          <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-gold/15">
            {(['in', 'out'] as const).map((w) => {
              const d = w === 'in' ? v.checkIn : v.checkOut;
              const active = selecting === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => setSelecting(w)}
                  aria-pressed={active}
                  className={`px-4 py-3 text-left transition-colors ${w === 'out' ? 'border-l border-gold/15' : ''} ${active ? 'bg-sand shadow-[inset_0_-2px_0_rgb(var(--gold-line))]' : 'hover:bg-sand/60'}`}
                >
                  <span className="block text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">{w === 'in' ? 'Check-in' : 'Check-out'}</span>
                  <span className={`mt-0.5 block text-[15px] font-medium ${d ? '' : 'text-ink/45'}`}>
                    {d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Add date'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-6">
            <RangeCalendar
              checkIn={v.checkIn}
              checkOut={v.checkOut}
              today={today}
              selecting={selecting}
              onPick={(checkIn, checkOut, next) => {
                onChange({ ...v, checkIn, checkOut });
                setSelecting(next ?? 'out');
              }}
            />
          </div>

          {/* Guests: one quiet line, opens steppers */}
          <div className="mt-6 rounded-xl border border-gold/15">
            <button type="button" onClick={() => setGuestsOpen((o) => !o)} aria-expanded={guestsOpen} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left">
              <span>
                <span className="block text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted">Guests</span>
                <span className="mt-0.5 block text-[15px] font-medium">{guests}</span>
              </span>
              <span className="text-sm font-semibold text-brass">{guestsOpen ? 'Done' : 'Change'}</span>
            </button>
            {guestsOpen && (
              <div className="grid gap-1 border-t border-gold/10 px-4 py-2 sm:grid-cols-3 sm:gap-4">
                <Stepper name="Adults" value={v.adults} min={1} max={12} set={(adults) => onChange({ ...v, adults })} />
                <Stepper name="Children" value={v.children} min={0} max={8} set={(children) => onChange({ ...v, children })} />
                <Stepper name="Rooms" value={v.rooms} min={1} max={8} set={(rooms) => onChange({ ...v, rooms })} />
              </div>
            )}
          </div>

          {(message || tooMany) && (
            <p role="alert" className="mt-4 rounded-lg bg-sand px-4 py-3 text-sm leading-relaxed">
              {message ?? `This room fits up to ${maxGuests} guests. Add a room for ${v.adults + v.children} guests.`}
            </p>
          )}

          <div className="mt-6 flex flex-col-reverse items-stretch gap-3 border-t border-gold/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted" aria-live="polite">
              {stayLabel(v.checkIn, v.checkOut)}
            </p>
            <button type="submit" disabled={!ready || busy || tooMany} className="btn-primary disabled:cursor-not-allowed disabled:opacity-45">
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />} {busy ? 'Checking…' : 'Check availability'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Stepper({ name, value, min, max, set }: { name: string; value: number; min: number; max: number; set: (n: number) => void }) {
  const round = 'grid h-8 w-8 place-items-center rounded-full border border-ink/15 transition-colors hover:border-ink/50 disabled:opacity-30';
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className="text-sm font-medium">{name}</span>
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={() => set(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer ${name.toLowerCase()}`} className={round}>
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <output aria-live="polite" aria-label={name} className="w-4 text-center text-[15px] font-semibold tabular-nums">
          {value}
        </output>
        <button type="button" onClick={() => set(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${name.toLowerCase()}`} className={round}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
