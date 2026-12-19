'use client';

import { useEffect, useState } from 'react';
import { Loader2, MessageCircle, Phone } from 'lucide-react';
import { bookingApi, dayLong, inr, nightsBetween, type GuestBooking } from '@/lib/booking';
import { whatsappHref } from '@/lib/contact';
import { track } from '@/lib/track';

const STATUS: Record<string, string> = {
  confirmed: 'Confirmed', held: 'Being confirmed', 'checked-in': 'Checked in', 'checked-out': 'Completed', cancelled: 'Cancelled', 'no-show': 'No-show',
};

/** The guest's own booking, from the private link in their confirmation: /booking/?ref=ABH-XXXXXX&t=… */
export default function ManageBooking() {
  const [b, setB] = useState<GuestBooking | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [link, setLink] = useState<{ ref: string; t: string } | null>(null);

  useEffect(() => {
    const u = new URLSearchParams(location.search);
    const ref = u.get('ref') ?? '';
    const t = u.get('t') ?? '';
    setLink({ ref, t });
    if (!ref || !t) return setErr('This link is incomplete. Open the link from your confirmation email or page.');
    bookingApi<{ booking: GuestBooking }>(`bookings/${encodeURIComponent(ref)}?t=${encodeURIComponent(t)}`)
      .then((r) => setB(r.booking))
      .catch((e) => setErr((e as Error).message));
  }, []);

  const cancel = async () => {
    if (!link) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await bookingApi<{ booking: GuestBooking }>(`bookings/${encodeURIComponent(link.ref)}/cancel`, { method: 'POST', body: JSON.stringify({ t: link.t }) });
      setB(r.booking);
      setConfirming(false);
      track('booking_cancelled', { hotel: r.booking.hotel.slug });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-page pb-28 pt-10">
      <p className="eyebrow-rule">Your booking</p>
      {!b && !err && (
        <p className="mt-10 flex items-center gap-3 text-muted" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> Loading your booking…
        </p>
      )}
      {err && !b && <p className="mt-10 max-w-xl rounded-lg bg-sand px-5 py-4" role="alert">{err}</p>}
      {b && (
        <div className="mt-6 max-w-2xl">
          <h1 className="h-display">{b.ref}</h1>
          <p className={`mt-4 inline-block rounded-full px-3 py-1 text-sm font-semibold ${b.status === 'cancelled' ? 'bg-ink/10 text-muted' : 'bg-sand text-ink'}`}>{STATUS[b.status] ?? b.status}</p>
          <div className="mt-8 rounded-xl border border-gold/15 bg-sand p-7 shadow-lift">
            <p className="eyebrow">{b.hotel.name}</p>
            <p className="mt-2 font-serif text-3xl font-semibold">
              {b.room} × {b.rooms}
            </p>
            <dl className="mt-6 grid gap-4 text-[15px] sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">Check-in</dt>
                <dd className="font-medium">{dayLong(b.checkIn)}{b.hotel.checkInTime ? `, from ${b.hotel.checkInTime}` : ''}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Check-out</dt>
                <dd className="font-medium">{dayLong(b.checkOut)}{b.hotel.checkOutTime ? `, by ${b.hotel.checkOutTime}` : ''}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Guests</dt>
                <dd className="font-medium">
                  {b.guestName} · {b.adults} adult{b.adults === 1 ? '' : 's'}
                  {b.children ? `, ${b.children} child${b.children === 1 ? '' : 'ren'}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Total ({nightsBetween(b.checkIn, b.checkOut)} nights)</dt>
                <dd className="font-medium">{b.amount !== null ? `${inr(b.amount)} incl. taxes, pay at the hotel` : 'Confirmed by the hotel'}</dd>
              </div>
            </dl>
          </div>

          {b.status !== 'cancelled' && (
            <div className="mt-8">
              {b.canCancel ? (
                confirming ? (
                  <div className="rounded-xl border border-gold/15 p-6" role="alertdialog" aria-labelledby="cancel-q">
                    <p id="cancel-q" className="font-medium">Cancel this booking? This can’t be undone.</p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button type="button" onClick={cancel} disabled={busy} className="btn-primary">
                        {busy && <Loader2 className="animate-spin" aria-hidden="true" />} Yes, cancel booking
                      </button>
                      <button type="button" onClick={() => setConfirming(false)} className="btn-dark">
                        Keep booking
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirming(true)} className="btn-dark">
                    Cancel booking
                  </button>
                )
              ) : (
                b.status === 'confirmed' && <p className="text-muted">To change or cancel this booking, please contact the hotel.</p>
              )}
              {b.canCancel && <p className="mt-3 text-sm text-muted">Free cancellation online until {b.freeCancelHours} hours before check-in day.</p>}
            </div>
          )}
          {err && <p className="mt-4 rounded-lg bg-sand px-4 py-3 text-sm" role="alert">{err}</p>}

          <div className="mt-10 flex flex-wrap gap-3">
            {b.hotel.phone && (
              <a href={`tel:${b.hotel.phone}`} className="btn-dark" data-track={`booking-manage:${b.hotel.slug}`}>
                <Phone className="h-4 w-4" aria-hidden="true" /> Call the hotel
              </a>
            )}
            {b.hotel.whatsapp && (
              <a href={whatsappHref(`Hi, about my booking ${b.ref} at ${b.hotel.name}.`, b.hotel.whatsapp)} target="_blank" rel="noopener noreferrer" className="btn-whatsapp" data-track={`booking-manage:${b.hotel.slug}`}>
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
