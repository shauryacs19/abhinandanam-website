// GET   /api/admin/bookings/:ref
// PATCH /api/admin/bookings/:ref  any of:
//   { status }  confirmed | cancelled | no-show | checked-in | checked-out
//   { room_type_id, check_in, check_out, rooms }  change the stay (force: true allows overbooking)
//   { adults, children, guest_name, guest_phone, guest_email, amount, notes, ota_ref }
import type { AdminHandler, BookingRow, BookingStatus } from '../../../_lib/types';
import { fail, json, readJson } from '../../../_lib/http';
import { getBooking, SoldOutError } from '../../../_lib/inventory';
import { changeStay, cleanEmail, cleanPhone, cleanText, readStay, setStatus } from '../../../_lib/bookings';
import { canBook } from '../../../_lib/perm';
import { auditStmt } from '../../../_lib/audit';
import { pushTasks } from '../../../_lib/channels';
import { guestEmail, sendEmail } from '../../../_lib/notify';
import { refundBooking } from '../../../_lib/payments';

const STATUSES: BookingStatus[] = ['confirmed', 'cancelled', 'no-show', 'checked-in', 'checked-out'];

async function load(env: Parameters<AdminHandler>[0]['env'], ref: string) {
  return env.DB.prepare(
    `SELECT b.*, r.name AS room_name, h.name AS hotel_name FROM bookings b JOIN room_types r ON r.id = b.room_type_id JOIN hotels h ON h.slug = b.hotel_slug WHERE b.ref = ?`,
  )
    .bind(ref)
    .first<BookingRow & { room_name: string; hotel_name: string; manage_token_hash?: string }>();
}
const strip = <T extends { manage_token_hash?: unknown }>(b: T) => {
  const { manage_token_hash: _, pending_token: __, ...rest } = b as T & { pending_token?: unknown };
  return rest;
};

export const onRequestGet: AdminHandler = async ({ env, data, params }) => {
  const b = await load(env, String(params.ref));
  if (!b || !canBook(data.admin, b.hotel_slug)) return fail(404, 'No such booking');
  const { results: log } = await env.DB.prepare('SELECT at, actor, action, detail FROM audit_log WHERE target = ? ORDER BY id').bind(`booking:${b.ref}`).all();
  const { results: tasks } = await env.DB.prepare('SELECT t.id, t.channel, c.name AS channel_name, t.kind, t.date_from, t.date_to, t.status, t.done_by, t.done_at FROM channel_tasks t JOIN channels c ON c.code = t.channel WHERE t.booking_ref = ? ORDER BY t.id').bind(b.ref).all();
  return json({ booking: strip(b), log, tasks });
};

export const onRequestPatch: AdminHandler = async ({ env, data, params, request, waitUntil }) => {
  const b = await getBooking(env, String(params.ref));
  if (!b || !canBook(data.admin, b.hotel_slug)) return fail(404, 'No such booking');
  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return fail(400, 'Send JSON');
  const actor = data.admin.email;
  let next: BookingRow = b;

  try {
    // Details that don't touch inventory
    const set: Record<string, unknown> = {};
    if ('guest_name' in body) {
      const v = cleanText(body.guest_name, 100);
      if (!v) return fail(400, 'Guest name can’t be empty');
      set.guest_name = v;
    }
    if ('guest_phone' in body) set.guest_phone = cleanPhone(body.guest_phone) ?? cleanText(body.guest_phone, 30);
    if ('guest_email' in body) {
      if (body.guest_email && !cleanEmail(body.guest_email)) return fail(400, 'Email looks wrong');
      set.guest_email = cleanEmail(body.guest_email);
    }
    if ('notes' in body) set.notes = cleanText(body.notes, 1000);
    if ('ota_ref' in body) set.ota_ref = cleanText(body.ota_ref, 60);
    if ('amount' in body) {
      if (body.amount !== null && !(typeof body.amount === 'number' && Number.isInteger(body.amount) && body.amount >= 0)) return fail(400, 'Amount must be whole rupees');
      set.amount = body.amount;
    }
    for (const k of ['adults', 'children'] as const) {
      if (k in body) {
        if (!(typeof body[k] === 'number' && Number.isInteger(body[k]) && (body[k] as number) >= (k === 'adults' ? 1 : 0))) return fail(400, `${k} must be a whole number`);
        set[k] = body[k];
      }
    }

    const stayKeys = ['room_type_id', 'check_in', 'check_out', 'rooms'];
    if (stayKeys.some((k) => k in body)) {
      const stay = readStay({ room_type_id: b.room_type_id, check_in: b.check_in, check_out: b.check_out, rooms: b.rooms, adults: b.adults, children: b.children, ...body }, { allowPast: true, maxNights: 365 });
      if (typeof stay === 'string') return fail(400, stay);
      const room = await env.DB.prepare('SELECT hotel_slug FROM room_types WHERE id = ?').bind(stay.room_type_id).first<{ hotel_slug: string }>();
      if (room?.hotel_slug !== b.hotel_slug) return fail(400, 'Room type must be at the same hotel');
      next = await changeStay(env, b, stay, body.force === true ? 'none' : 'physical', set, [auditStmt(env, actor, 'booking.change', `booking:${b.ref}`, { hotel: b.hotel_slug, from: pick(b, stayKeys), to: pick(stay, stayKeys), ...set })]);
    } else if (Object.keys(set).length) {
      const keys = Object.keys(set);
      await env.DB.batch([
        env.DB.prepare(`UPDATE bookings SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`).bind(...keys.map((k) => set[k]), b.id),
        auditStmt(env, actor, 'booking.edit', `booking:${b.ref}`, { hotel: b.hotel_slug, ...set }),
      ]);
      next = (await getBooking(env, b.ref))!;
    }

    if (!('status' in body) && typeof body.refund === 'number' && body.refund > 0) {
      try {
        await refundBooking(env, next, body.refund, actor);
      } catch (e) {
        return fail(502, `Refund failed: ${(e as Error).message}`);
      }
    }
    if ('status' in body) {
      const status = body.status as BookingStatus;
      if (!STATUSES.includes(status)) return fail(400, 'Unknown status');
      if (status !== next.status) {
        next = await setStatus(env, next, status, actor, {
          reason: cleanText(body.reason, 200) ?? `By ${actor}`,
          guard: body.force === true ? 'none' : 'physical',
          extra: [auditStmt(env, actor, `booking.${status}`, `booking:${b.ref}`, { hotel: b.hotel_slug, from: b.status, to: status })],
        });
        if ((status === 'cancelled' || status === 'no-show') && typeof body.refund === 'number' && body.refund > 0) {
          try {
            await refundBooking(env, next, body.refund, actor);
          } catch (e) {
            return fail(502, `Booking ${status}, but the refund failed: ${(e as Error).message}. Refund it in the Razorpay dashboard.`);
          }
        }
        if (status === 'cancelled' && next.source === 'website' && next.guest_email && body.notify_guest !== false) {
          const x = await load(env, b.ref);
          const m = guestEmail(next, { hotelName: x?.hotel_name ?? '', roomName: x?.room_name ?? '' }, 'cancelled');
          waitUntil(sendEmail(env, next.guest_email, m.subject, m.html));
        }
      }
    }
  } catch (e) {
    if (e instanceof SoldOutError) return fail(409, 'Not enough free rooms for that change. Tick “Allow overbooking” to do it anyway.');
    throw e;
  }
  waitUntil(pushTasks(env).catch((e) => console.error('push', e)));
  return json({ booking: strip((await load(env, b.ref))!) });
};

const pick = (o: object, keys: string[]) => Object.fromEntries(keys.map((k) => [k, (o as Record<string, unknown>)[k]]));
