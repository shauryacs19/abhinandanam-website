// Public: POST /api/bookings/:ref/pay  { t, razorpay_payment_id, razorpay_order_id, razorpay_signature }
// Called by the booking page when Razorpay Checkout succeeds. The signature proves the payment; we then confirm.
import type { Env } from '../../../_lib/types';
import { fail, json, readJson } from '../../../_lib/http';
import { guestBooking, guestView } from '../../../_lib/guest';
import { afterWebsiteBooking, markPaid, verifyCheckout } from '../../../_lib/payments';

type Body = { t?: string; razorpay_payment_id?: string; razorpay_order_id?: string; razorpay_signature?: string };

export const onRequestPost: PagesFunction<Env> = async ({ env, params, request, waitUntil }) => {
  const body = await readJson<Body>(request);
  const b = await guestBooking(env, String(params.ref), body?.t);
  if (!b || !body) return fail(404, 'Booking not found');
  const { razorpay_payment_id: pid, razorpay_order_id: oid, razorpay_signature: sig } = body;
  if (!pid || !oid || !sig || oid !== b.razorpay_order_id) return fail(400, 'Payment details missing');
  if (!(await verifyCheckout(env, oid, pid, sig))) return fail(400, 'Payment could not be verified. If money was taken, it will be confirmed automatically or refunded.');

  // Amount: what this order was for (Razorpay only marks the order paid in full)
  await env.DB.prepare("INSERT OR IGNORE INTO payment_events (event_id, event, booking_ref, payment_id, amount) VALUES (?, 'checkout.success', ?, ?, ?)")
    .bind(`checkout:${pid}`, b.ref, pid, b.amount_due_online)
    .run();
  const r = await markPaid(env, b.ref, pid, b.amount_due_online ?? 0);
  if (!r) return fail(404, 'Booking not found');
  if (r.confirmedNow) waitUntil(afterWebsiteBooking(env, r.booking, new URL(request.url).origin, body.t).catch((e) => console.error('after-pay jobs', e)));
  return json({ booking: await guestView(env, r.booking), emailed: !!(r.booking.guest_email && env.RESEND_API_KEY) });
};
