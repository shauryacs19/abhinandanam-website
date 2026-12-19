'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { popoverClass, useDismiss } from './usePopover';

type Props = {
  idIn: string;
  idOut: string;
  checkIn: string;
  checkOut: string;
  today?: string;
  onChange: (checkIn: string, checkOut: string) => void;
  /** the booking panel's cell + label classes, so the two date cells match the others */
  cellClass: string;
  labelClass: string;
  errorIn?: string;
  errorOut?: string;
};

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s: string) => new Date(`${s}T00:00:00`);
const short = (s: string) => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const long = (s: string) => parse(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const nightsBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);

/** Days of a month as ISO strings, padded with nulls so the 1st falls on its weekday (weeks start Monday) */
function monthDays(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1);
  const pad = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [...Array<null>(pad).fill(null), ...Array.from({ length: count }, (_, i) => iso(new Date(year, month, i + 1)))];
}

/**
 * The range calendar itself (month grid(s), month arrows, nights summary). Used inside the booking bar's popover
 * and inline in the room pop-up's "Select your dates" sheet. `selecting` says which date the next tap sets;
 * `onPick` returns the new dates and what to select next (null = both chosen).
 */
export function RangeCalendar({
  checkIn,
  checkOut,
  today,
  selecting,
  onPick,
  months = 2,
  footer,
}: {
  checkIn: string;
  checkOut: string;
  today?: string;
  selecting: 'in' | 'out';
  onPick: (checkIn: string, checkOut: string, next: 'in' | 'out' | null) => void;
  /** months side by side from the sm breakpoint (phones always show one) */
  months?: 1 | 2;
  footer?: ReactNode;
}) {
  const [hover, setHover] = useState<string>();
  const base = parse((selecting === 'out' && checkOut) || checkIn || today || iso(new Date()));
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });

  const pick = (d: string) => {
    if (selecting === 'in' || !checkIn || d <= checkIn) onPick(d, checkOut && checkOut > d ? checkOut : '', 'out');
    else onPick(checkIn, d, null);
  };

  const shift = (n: number) => setView(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const atStart = today ? view.y === parse(today).getFullYear() && view.m === parse(today).getMonth() : false;
  const rangeEnd = checkOut || (selecting === 'out' && hover && checkIn && hover > checkIn ? hover : '');

  const month = (offset: number) => {
    const y = view.m + offset > 11 ? view.y + 1 : view.y;
    const m = (view.m + offset) % 12;
    const title = new Date(y, m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    return (
      <div key={`${y}-${m}`} className={offset ? 'hidden sm:block' : ''}>
        <p className="mb-3 text-center text-[15px] font-semibold">{title}</p>
        <div className="grid grid-cols-7 text-center text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
          {WEEKDAYS.map((w) => (
            <span key={w} className="py-1.5">
              {w}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5" role="grid" aria-label={title}>
          {monthDays(y, m).map((d, i) => {
            if (!d) return <span key={`pad-${i}`} />;
            const disabled = !!today && d < today;
            const isStart = d === checkIn;
            const isEnd = d === rangeEnd;
            const inRange = !!checkIn && !!rangeEnd && d > checkIn && d < rangeEnd;
            return (
              <span key={d} className={`relative ${inRange ? 'bg-gold/[0.08]' : ''} ${isStart && rangeEnd ? 'bg-gradient-to-r from-transparent from-50% to-gold/[0.08] to-50%' : ''} ${isEnd && checkIn ? 'bg-gradient-to-l from-transparent from-50% to-gold/[0.08] to-50%' : ''}`}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(d)}
                  onMouseEnter={() => setHover(d)}
                  aria-label={`${long(d)}${isStart ? ', check-in' : ''}${isEnd ? ', check-out' : ''}`}
                  aria-pressed={isStart || isEnd}
                  className={`mx-auto grid h-10 w-10 place-items-center rounded-full text-[14px] tabular-nums transition-colors ${
                    isStart || isEnd ? 'bg-gold font-semibold text-cream' : disabled ? 'cursor-not-allowed text-ink/25' : 'hover:bg-ink/[0.07]'
                  } ${d === today && !isStart && !isEnd ? 'font-semibold text-brass' : ''}`}
                >
                  {parse(d).getDate()}
                </button>
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="relative">
        <div className="absolute inset-x-0 top-0 flex justify-between">
          <button type="button" onClick={() => shift(-1)} disabled={atStart} aria-label="Previous month" className="grid h-8 w-8 place-items-center rounded-full text-ink transition-colors hover:bg-ink/[0.07] disabled:opacity-25">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => shift(1)} aria-label="Next month" className="grid h-8 w-8 place-items-center rounded-full text-ink transition-colors hover:bg-ink/[0.07]">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className={`grid gap-8 ${months === 2 ? 'sm:grid-cols-2' : ''}`} onMouseLeave={() => setHover(undefined)}>
          {month(0)}
          {months === 2 && month(1)}
        </div>
      </div>
      {footer}
    </div>
  );
}

export const stayLabel = (checkIn: string, checkOut: string) => {
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  return nights ? `${nights} night${nights === 1 ? '' : 's'} · ${short(checkIn)} – ${short(checkOut)}` : checkIn ? 'Now choose your check-out date' : 'Choose your check-in date';
};

/**
 * Check-in + check-out cells for the booking panel with a themed range calendar (replaces the browser's plain
 * date picker). Choosing check-in moves straight on to check-out; past days are disabled; the stay is highlighted.
 * Two months side by side on desktop, one on phones.
 */
export default function DateRangeFields({ idIn, idOut, checkIn, checkOut, today, onChange, cellClass, labelClass, errorIn, errorOut }: Props) {
  const [open, setOpen] = useState<null | 'in' | 'out'>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(null), []);
  useDismiss(wrapRef, open !== null, close, inRef);

  const cell = (which: 'in' | 'out', id: string, value: string, error?: string, extra?: ReactNode) => (
    <div className={`${cellClass} ${open === which ? '!bg-sand' : ''}`}>
      <button
        ref={which === 'in' ? inRef : undefined}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open === which}
        aria-describedby={error}
        onClick={() => setOpen(open === which ? null : which)}
        className="flex w-full flex-col items-start text-left outline-none after:absolute after:inset-0"
      >
        <span className={labelClass}>
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> {which === 'in' ? 'Check-in' : 'Check-out'}
        </span>
        <span className={`mt-1 text-[15px] font-medium ${value ? '' : 'text-ink/50'}`}>{value ? short(value) : 'Add date'}</span>
      </button>
      {extra}
    </div>
  );

  return (
    <div ref={wrapRef} className="contents">
      {cell(
        'in',
        idIn,
        checkIn,
        errorIn,
        open && (
          <div role="dialog" aria-label={open === 'in' ? 'Choose check-in date' : 'Choose check-out date'} className={`${popoverClass} left-0 w-[calc(100vw-2rem)] max-w-[340px] p-5 sm:w-[620px] sm:max-w-none`}>
            <p className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-brass">{open === 'in' ? 'Select check-in' : 'Select check-out'}</p>
            <RangeCalendar
              checkIn={checkIn}
              checkOut={checkOut}
              today={today}
              selecting={open}
              onPick={(a, b, next) => {
                onChange(a, b);
                setOpen(next);
                if (!next) document.getElementById(idOut)?.focus();
              }}
              footer={
                <div className="mt-5 flex items-center justify-between gap-4 border-t border-ink/10 pt-4 text-sm">
                  <p className="text-muted" aria-live="polite">
                    {stayLabel(checkIn, checkOut)}
                  </p>
                  <div className="flex shrink-0 gap-2">
                    {(checkIn || checkOut) && (
                      <button type="button" onClick={() => { onChange('', ''); setOpen('in'); }} className="px-3 py-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-muted hover:text-ink">
                        Clear
                      </button>
                    )}
                    <button type="button" onClick={close} className="btn-primary !min-h-[40px] !px-5 text-sm">
                      Done
                    </button>
                  </div>
                </div>
              }
            />
          </div>
        ),
      )}
      {cell('out', idOut, checkOut, errorOut)}
    </div>
  );
}
