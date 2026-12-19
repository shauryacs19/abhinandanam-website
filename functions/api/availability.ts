// Public: GET /api/availability?hotel=<slug>&check_in=YYYY-MM-DD&check_out=YYYY-MM-DD&adults=2&children=0&rooms=1
// Room types the website can sell for that stay, with the total price. Never reveals exact room counts above 5.
import type { Env } from '../_lib/types';
import { fail, json } from '../_lib/http';
import { diffDays, isDay, todayIST } from '../_lib/dates';
import { quote } from '../_lib/inventory';
import { MAX_NIGHTS } from '../_lib/bookings';
import { expireHolds, razorpayReady } from '../_lib/payments';

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const u = new URL(request.url).searchParams;
  const hotel = u.get('hotel') ?? '';
  const checkIn = u.get('check_in');
  const checkOut = u.get('check_out');
  const n = (k: string, d: number) => (u.has(k) ? Number(u.get(k)) : d);
  const adults = n('adults', 2);
  const children = n('children', 0);
  const rooms = n('rooms', 1);

  if (!isDay(checkIn) || !isDay(checkOut)) return fail(400, 'Choose check-in and check-out dates');
  if (checkOut <= checkIn) return fail(400, 'Check-out must be after check-in');
  if (checkIn < todayIST()) return fail(400, 'Check-in can’t be in the past');
  if (diffDays(checkIn, checkOut) > MAX_NIGHTS) return fail(400, `For stays over ${MAX_NIGHTS} nights, please call the hotel`);
  if (![adults, children, rooms].every(Number.isInteger) || adults < 1 || children < 0 || rooms < 1 || rooms > 8 || adults > 40) return fail(400, 'Check guests and rooms');

  const h = await env.DB.prepare('SELECT slug, name, booking_enabled, check_in, check_out, phone, whatsapp, free_cancel_hours, payment_mode, deposit_pct FROM hotels WHERE slug = ?')
    .bind(hotel)
    .first<{ slug: string; name: string; booking_enabled: number; check_in: string | null; check_out: string | null; phone: string | null; whatsapp: string | null; free_cancel_hours: number; payment_mode: string; deposit_pct: number }>();
  if (!h) return fail(404, 'No such hotel');
  const base = { hotel: { slug: h.slug, name: h.name, checkIn: h.check_in, checkOut: h.check_out, phone: h.phone, whatsapp: h.whatsapp, freeCancelHours: h.free_cancel_hours },
    payment: { mode: razorpayReady(env) ? h.payment_mode : 'pay_at_hotel', depositPct: h.deposit_pct } };
  if (!h.booking_enabled) return json({ ...base, bookable: false, rooms: [] });

  await expireHolds(env);
  const quotes = await quote(env, { hotel, checkIn, checkOut, adults, children, rooms });
  const list = quotes
    .filter((q) => q.room.booking_enabled && q.room.total_rooms > 0 && q.total !== null)
    .map((q) => ({
      id: q.room.id,
      name: q.room.name,
      maxGuests: q.room.max_guests,
      available: q.available >= rooms,
      fits: q.fits,
      /** "Only N left" is shown only when it is genuinely low */
      fewLeft: q.available >= rooms && q.available <= 2 ? q.available : null,
      total: q.total,
      perNight: q.nightly,
      extraAdults: q.extraAdults,
      extraAdultPrice: q.room.extra_adult_price,
      soldOutNights: q.nights.filter((x) => x.webLeft < rooms).map((x) => x.night),
    }));
  return json({ ...base, bookable: list.length > 0, rooms: list, stay: { checkIn, checkOut, adults, children, rooms } });
};
