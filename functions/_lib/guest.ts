// Guest "manage booking" link: /booking/?ref=ABH-XXXXXX&t=<token>. The token's hash is stored, never the token.
import type { BookingRow, Env } from './types';
import { getBooking, sha256 } from './inventory';
import { hoursUntilNoonIST, todayIST } from './dates';

export async function guestBooking(env: Env, ref: string, token: unknown) {
  if (typeof token !== 'string' || token.length < 20 || !/^ABH-[A-Z0-9]{6}$/.test(ref)) return null;
  const b = await getBooking(env, ref);
  if (!b || !b.manage_token_hash || b.manage_token_hash !== (await sha256(token))) return null;
  return b;
}

export async function guestView(env: Env, b: BookingRow) {
  const x = await env.DB.prepare(
    'SELECT h.name AS hotel, h.phone, h.whatsapp, h.check_in AS in_time, h.check_out AS out_time, h.free_cancel_hours, r.name AS room FROM hotels h JOIN room_types r ON r.id = ? WHERE h.slug = ?',
  )
    .bind(b.room_type_id, b.hotel_slug)
    .first<{ hotel: string; phone: string | null; whatsapp: string | null; in_time: string | null; out_time: string | null; free_cancel_hours: number; room: string }>();
  const hours = x?.free_cancel_hours ?? 0;
  const canCancel = b.status === 'confirmed' && hours > 0 && hoursUntilNoonIST(b.check_in) >= hours && b.check_in >= todayIST();
  return {
    ref: b.ref,
    status: b.status,
    hotel: { slug: b.hotel_slug, name: x?.hotel, phone: x?.phone, whatsapp: x?.whatsapp, checkInTime: x?.in_time, checkOutTime: x?.out_time },
    room: x?.room,
    rooms: b.rooms,
    checkIn: b.check_in,
    checkOut: b.check_out,
    adults: b.adults,
    children: b.children,
    guestName: b.guest_name,
    amount: b.amount,
    paymentStatus: b.payment_status,
    paid: b.paid_amount,
    refunded: b.refunded_amount,
    dueOnline: b.amount_due_online,
    holdUntil: b.status === 'held' ? b.hold_expires_at : null,
    canCancel,
    freeCancelHours: hours,
  };
}
