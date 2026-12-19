// Public: POST /api/bookings — a guest books on the website.
// Body: { hotel, room_type_id, check_in, check_out, rooms, adults, children, guest_name, guest_phone, guest_email,
//         notes?, expected_total, consent: true, website?: "" (honeypot, must stay empty) }
// Pay-at-hotel hotels: confirmed at once. Online-payment hotels: rooms held for HOLD_MINUTES and a Razorpay order is
// returned; the booking is confirmed by /api/bookings/:ref/pay or the Razorpay webhook.
import type { Env } from '../../_lib/types';
import { fail, json, now, readJson } from '../../_lib/http';
import { quote, newRef, newToken, sha256, SoldOutError, getBooking } from '../../_lib/inventory';
import { cleanEmail, cleanPhone, cleanText, createBooking, readStay, setStatus } from '../../_lib/bookings';
import { afterWebsiteBooking, createOrder, dueOnline, expireHolds, HOLD_MINUTES, razorpayReady } from '../../_lib/payments';

const TAKEN = 'Sorry, this room was just taken for some of your dates. Please pick another room or dates.';

export const onRequestPost: PagesFunction<Env> = async ({ env, request, waitUntil }) => {
  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return fail(400, 'Send JSON');
  if (body.website) return fail(400, 'Rejected'); // honeypot: bots fill every field

  const stay = readStay(body, { maxNights: 30 });
  if (typeof stay === 'string') return fail(400, stay);
  if (stay.rooms > 8) return fail(400, 'For more than 8 rooms, please call the hotel');
  const hotel = typeof body.hotel === 'string' ? body.hotel : '';
  const name = cleanText(body.guest_name, 100);
  const phone = cleanPhone(body.guest_phone);
  const email = cleanEmail(body.guest_email);
  if (!name || name.length < 2) return fail(400, 'Enter the guest’s full name');
  if (!phone) return fail(400, 'Enter a valid mobile number');
  if (body.guest_email && !email) return fail(400, 'Enter a valid email, or leave it empty');
  if (body.consent !== true) return fail(400, 'Please accept the booking terms');

  await expireHolds(env);
  const [q] = await quote(env, { hotel, roomTypeId: stay.room_type_id, checkIn: stay.check_in, checkOut: stay.check_out, adults: stay.adults, children: stay.children, rooms: stay.rooms });
  if (!q || q.room.hotel_slug !== hotel) return fail(404, 'No such room');
  if (!q.fits) return fail(400, `${q.room.name} fits up to ${q.room.max_guests} guests per room. Add a room or choose a bigger room type.`);
  if (q.total === null || q.available < stay.rooms) return fail(409, TAKEN);
  if (typeof body.expected_total === 'number' && body.expected_total !== q.total) {
    return json({ error: 'The price for these dates has just changed. Please check the new total.', total: q.total }, 409);
  }

  const h = await env.DB.prepare('SELECT name, payment_mode, deposit_pct FROM hotels WHERE slug = ?').bind(hotel).first<{ name: string; payment_mode: string; deposit_pct: number }>();
  const online = razorpayReady(env) ? dueOnline(h?.payment_mode ?? 'pay_at_hotel', h?.deposit_pct ?? 0, q.total) : 0;

  const token = newToken();
  const ref = newRef();
  const holdUntil = new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  let b;
  try {
    b = await createBooking(
      env,
      {
        ...stay, ref, hotel_slug: hotel, source: 'website', status: online ? 'held' : 'confirmed', guest_name: name, guest_phone: phone, guest_email: email,
        amount: q.total, nightly: JSON.stringify(q.nightly), notes: cleanText(body.notes, 500), manage_token_hash: await sha256(token), created_by: 'guest',
      },
      'web',
      online
        ? [env.DB.prepare("UPDATE bookings SET hold_expires_at = ?, payment_status = 'pending', amount_due_online = ?, pending_token = ? WHERE ref = ?").bind(holdUntil, online, token, ref)]
        : [],
    );
  } catch (e) {
    if (e instanceof SoldOutError) return fail(409, TAKEN);
    throw e;
  }

  const origin = new URL(request.url).origin;
  const manageUrl = `${env.SITE_URL || origin}/booking/?ref=${b.ref}&t=${token}`;

  if (!online) {
    waitUntil(afterWebsiteBooking(env, b, origin, token).catch((e) => console.error('after-booking jobs', e)));
    return json({ ref: b.ref, token, manageUrl, status: b.status, total: b.amount, payNow: 0, emailed: !!(b.guest_email && env.RESEND_API_KEY) }, 201);
  }

  // Online payment: open a Razorpay order for the amount due now
  let order;
  try {
    order = await createOrder(env, { rupees: online, receipt: b.ref, notes: { booking: b.ref, hotel } });
  } catch (e) {
    console.error('razorpay order', e);
    const held = await getBooking(env, b.ref);
    if (held) {
      await setStatus(env, held, 'cancelled', 'system', { reason: 'Payment could not be started', guard: 'none' });
      await env.DB.prepare("UPDATE bookings SET payment_status = 'failed', pending_token = NULL WHERE id = ?").bind(held.id).run();
    }
    return fail(502, 'Online payment is not available right now. Please try again in a minute, or call the hotel.');
  }
  await env.DB.prepare('UPDATE bookings SET razorpay_order_id = ?, updated_at = ? WHERE ref = ?').bind(order.id, now(), b.ref).run();

  return json(
    {
      ref: b.ref, token, manageUrl, status: 'held', total: b.amount, payNow: online, holdUntil,
      payment: {
        key: env.RAZORPAY_KEY_ID, order_id: order.id, amount: order.amount, currency: order.currency,
        name: h?.name ?? 'Abhinandanam Hotels', description: `${q.room.name} × ${stay.rooms}, booking ${b.ref}`,
        prefill: { name, contact: phone, email: email ?? undefined },
      },
    },
    201,
  );
};
