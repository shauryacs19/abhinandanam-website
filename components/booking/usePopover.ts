import { useEffect, type RefObject } from 'react';

/** Close a popover on a click outside `ref` or on Escape (focus goes back to `returnTo`). */
export function useDismiss(ref: RefObject<HTMLElement>, open: boolean, close: () => void, returnTo?: RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      returnTo?.current?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open, close, returnTo]);
}

/** Shared look for the booking panel's popovers (guests, hotel list, calendar) */
export const popoverClass = 'absolute top-full z-30 mt-px border-t-2 border-gold bg-paper text-ink shadow-[0_24px_48px_-20px_rgb(0_0_0/0.6)] animate-[fade-in_200ms_ease-out]';
