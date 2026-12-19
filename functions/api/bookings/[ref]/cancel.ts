// Public: POST /api/bookings/:ref/cancel  { t } — the guest cancels within the hotel's free-cancellation window.
import type { Env } from '../../../_lib/types';
import { fail, json, readJson } from '../../../_lib/http';
import { guestBooking, guestView } from '../../../_lib/guest';
import { setStatus } from '../../../_lib/bookings';
import { auditStmt } from '../../../_lib/audit';
import { pushTasks, syncHint } from '../../../_lib/channels';
import { alertStaff, bookingSummary, guestEmail, sendEmail } from '../../../_lib/notify';
import { addDays } from '../../../_lib/dates';
import { refundBooking } from '../../../_lib/payments';

export const onRequestPost: PagesFunction<Env> = async ({ env, params, request, waitUntil }) => {
  const body = await readJson<{ t?: string }>(request);
  const b = await guestBooking(env, String(params.ref), body?.t);
  if (!b) return fail(404, 'Booking not found. Check the link in your confirmation.');
  const view = await guestView(env, b);
  if (b.status === 'cancelled') return json({ booking: view });
  if (!view.canCancel) return fail(409, 'This booking can no longer be cancelled online. Please call the hotel.');

  const next = await setStatus(env, b, 'cancelled', 'guest', {
    reason: 'Cancelled by guest online',
    extra: [auditStmt(env, 'guest', 'booking.cancel', `booking:${b.ref}`, { hotel: b.hotel_slug, by: 'guest' })],
  });
  // Inside the free-cancellation window: refund everything paid online
  let refunded = 0;
  let refundError: string | null = null;
  if (b.paid_amount > b.refunded_amount) {
    try {
      refunded = await refundBooking(env, next, b.paid_amount, 'guest');
    } catch (e) {
      refundError = (e as Error).message;
    }
  }
  const ctx = { hotelName: view.hotel.name ?? b.hotel_slug, roomName: view.room ?? '', hotelPhone: view.hotel.phone ?? undefined };
  waitUntil(
    (async () => {
      const hint = await syncHint(env, b.room_type_id, b.check_in, addDays(b.check_out, -1));
      await alertStaff(
        env,
        `Guest cancelled ${b.ref}\n${bookingSummary(next, ctx)}${refunded ? `\nRefunded ₹${refunded} via Razorpay` : ''}${refundError ? `\nREFUND FAILED, refund by hand in Razorpay: ${refundError}` : ''}${hint ? `\n\n${hint}` : ''}`,
      );
      if (b.guest_email) {
        const m = guestEmail(next, ctx, 'cancelled');
        await sendEmail(env, b.guest_email, m.subject, m.html);
      }
      await pushTasks(env);
    })().catch((e) => console.error('after-cancel jobs', e)),
  );
  const after = (await env.DB.prepare('SELECT * FROM bookings WHERE id = ?').bind(b.id).first()) as typeof next;
  return json({ booking: await guestView(env, after ?? next), refunded, refundPending: !!refundError });
};
