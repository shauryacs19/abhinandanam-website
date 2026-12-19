// Public: GET /api/bookings/:ref?t=<token> — the guest's own booking.
import type { Env } from '../../../_lib/types';
import { fail, json } from '../../../_lib/http';
import { guestBooking, guestView } from '../../../_lib/guest';

export const onRequestGet: PagesFunction<Env> = async ({ env, params, request }) => {
  const b = await guestBooking(env, String(params.ref), new URL(request.url).searchParams.get('t'));
  if (!b) return fail(404, 'Booking not found. Check the link in your confirmation.');
  return json({ booking: await guestView(env, b) });
};
