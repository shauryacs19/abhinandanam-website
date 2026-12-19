'use client';

import { useCallback, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { popoverClass, useDismiss } from './usePopover';

export type SelectOption = { value: string; label: string; hint?: string };

type Props = {
  id: string;
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  /** 'panel': label inside the booking panel cell; 'field': a bordered form field (contact page) */
  variant?: 'panel' | 'field';
  labelClass?: string;
};

/** Themed dropdown (replaces the browser's plain <select> list): a listbox popover with arrow-key support. */
export default function Select({ id, label, options, value, onChange, variant = 'panel', labelClass = '' }: Props) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrapRef, open, close, buttonRef);
  const current = options.find((o) => o.value === value) ?? options[0];

  const openAt = () => {
    setCursor(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const choose = (i: number) => {
    onChange(options[i].value);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      openAt();
      return;
    }
    if (!open) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (c + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(cursor);
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-opt-${cursor}` : undefined}
        onClick={() => (open ? setOpen(false) : openAt())}
        onKeyDown={onKey}
        aria-label={variant === 'field' ? label : undefined}
        className={
          variant === 'field'
            ? 'mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl border border-gold/25 bg-cream px-4 py-3 text-left text-[16px] outline-none focus-visible:border-brass focus-visible:ring-2 focus-visible:ring-brass/30'
            : 'flex w-full flex-col items-start text-left outline-none'
        }
      >
        {variant === 'panel' && <span className={labelClass}>{label}</span>}
        <span className={`flex w-full items-center justify-between gap-2 ${variant === 'panel' ? 'mt-1 text-[15px] font-medium' : ''}`}>
          <span className="truncate">{current?.label}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-brass transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </span>
      </button>
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className={`${popoverClass} ${variant === 'panel' ? '-left-5 w-[calc(100%+2.5rem)]' : 'left-0 w-full rounded-b-xl'} min-w-[260px] py-2`}>
          {options.map((o, i) => {
            const selected = o.value === value;
            return (
              <li
                key={o.value}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setCursor(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 px-5 py-3 transition-colors ${i === cursor ? 'bg-sand' : ''}`}
              >
                <span>
                  <span className={`block font-serif text-lg font-semibold leading-tight ${selected ? 'text-brass' : ''}`}>{o.label}</span>
                  {o.hint && <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">{o.hint}</span>}
                </span>
                {selected && <Check className="h-4 w-4 shrink-0 text-brass" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
