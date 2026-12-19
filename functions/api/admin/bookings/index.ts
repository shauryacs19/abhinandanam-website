import { expireHolds } from '../../../_lib/payments';
// GET  /api/admin/bookings?hotel=&status=&source=&from=&to=&q=   (stays overlapping from..to; default: next 30 days)
// POST /api/admin/bookings  staff adds a booking (phone, walk-in, WhatsApp, or a partner booking typed in by hand)
//   { hotel, room_type_id, check_in, check_out, rooms, adults, children, source, ota_ref?, guest_name, guest_phone?,
//     guest_email?, amount? (default: website price), notes?, force?: true (allow overbooking) }
import type { AdminHandler, BookingRow } from '../../../_lib/types';
import { DIRECT_SOURCES } from '../../../_lib/types';
import { fail, json, readJson } from '../../../_lib/http';
import { addDays, isDay, todayIST } from '../../../_lib/dates';
import { quote, SoldOutError } from '../../../_lib/inventory';
import { cleanEmail, cleanPhone, cleanText, createBooking, readStay } from '../../../_lib/bookings';
import { canBook } from '../../../_lib/perm';
import { auditStmt } from '../../../_lib/audit';
import { pushTasks } from '../../../_lib/channels';

export const onRequestGet: AdminHandler = async ({ env, data, request }) => {
  await expireHolds(env);
  const u = new URL(request.url).searchParams;
  const a = data.admin;
  const where: string[] = [];
  const args: unknown[] = [];
  const hotel = u.get('hotel') || a.hotel_slug;
  if (hotel) {
    if (!canBook(a, hotel)) return fail(403, 'Not your hotel');
    where.push('b.hotel_slug = ?');
    args.push(hotel);
  }
  const q = u.get('q')?.trim();
  if (q) {
    where.push('(b.ref LIKE ? OR b.ota_ref LIKE ? OR b.guest_name LIKE ? OR b.guest_phone LIKE ?)');
    args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
  } else {
    const from = isDay(u.get('from')) ? u.get('from')! : todayIST();
    const to = isDay(u.get('to')) ? u.get('to')! : addDays(from, 30);
    where.push('b.check_out > ? AND b.check_in <= ?');
    args.push(from, to);
  }
  const status = u.get('status');
  if (status === 'active') where.push("b.status IN ('held','confirmed','checked-in')");
  else if (status) {
    where.push('b.status = ?');
    args.push(status);
  }
  const source = u.get('source');
  if (source) {
    where.push('b.source = ?');
    args.push(source);
  }
  if (u.get('overbooked') === '1') where.push('b.overbooked = 1');
  const { results } = await env.DB.prepare(
    `SELECT b.*, r.name AS room_name, h.name AS hotel_name FROM bookings b JOIN room_types r ON r.id = b.room_type_id JOIN hotels h ON h.slug = b.hotel_slug
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY b.check_in, b.id LIMIT 500`,
  )
    .bind(...args)
    .all<BookingRow & { room_name: string; hotel_name: string }>();
  return json({ bookings: results.map(({ manage_token_hash: _, pending_token: __, ...b }: BookingRow & { manage_token_hash?: unknown; pending_token?: unknown; room_name: string; hotel_name: string }) => b) });
};

export const onRequestPost: AdminHandler = async ({ env, data, request, waitUntil }) => {
  const body = await readJson<Record<string, unknown>>(request);
  if (!body) return fail(400, 'Send JSON');
  const hotel = typeof body.hotel === 'string' ? body.hotel : '';
  if (!canBook(data.admin, hotel)) return fail(403, 'Not your hotel');
  const stay = readStay(body, { allowPast: true, maxNights: 365 });
  if (typeof stay === 'string') return fail(400, stay);
  const source = typeof body.source === 'string' ? body.source : '';
  const isChannel = !(DIRECT_SOURCES as readonly string[]).includes(source);
  if (source === 'website') return fail(400, 'Website bookings are made by guests');
  if (isChannel && !(await env.DB.prepare('SELECT 1 FROM channels WHERE code = ?').bind(source).first())) return fail(400, 'Unknown source');
  const ota_ref = cleanText(body.ota_ref, 60);
  if (isChannel && !ota_ref) return fail(400, 'Enter the partner’s booking ID');
  const name = cleanText(body.guest_name, 100);
  if (!name) return fail(400, 'Enter the guest’s name');
  if (body.guest_email && !cleanEmail(body.guest_email)) return fail(400, 'Email looks wrong');

  const [q] = await quote(env, { hotel, roomTypeId: stay.room_type_id, checkIn: stay.check_in, checkOut: stay.check_out, adults: stay.adults, children: stay.children, rooms: stay.rooms });
  if (!q || q.room.hotel_slug !== hotel) return fail(404, 'No such room type at this hotel');
  let amount: number | null = q.total;
  if (body.amount !== undefined && body.amount !== null && body.amount !== '') {
    if (typeof body.amount !== 'number' || !Number.isInteger(body.amount) || body.amount < 0) return fail(400, 'Amount must be whole rupees');
    amount = body.amount;
  }
  if (isChannel && ota_ref && (await env.DB.prepare('SELECT 1 FROM bookings WHERE source = ? AND ota_ref = ?').bind(source, ota_ref).first())) {
    return fail(409, `${ota_ref} is already in the system`);
  }

  try {
    const b = await createBooking(
      env,
      {
        ...stay, hotel_slug: hotel, source, ota_ref, guest_name: name, guest_phone: cleanPhone(body.guest_phone) ?? cleanText(body.guest_phone, 30),
        guest_email: cleanEmail(body.guest_email), amount, nightly: q.total !== null ? JSON.stringify(q.nightly) : null, notes: cleanText(body.notes, 1000), created_by: data.admin.email,
      },
      body.force === true || isChannel ? 'none' : 'physical',
      [auditStmt(env, data.admin.email, 'booking.create', `hotel:${hotel}`, { hotel, source, ota_ref })],
    );
    waitUntil(pushTasks(env).catch((e) => console.error('push', e)));
    return json({ booking: b }, 201);
  } catch (e) {
    if (e instanceof SoldOutError) return fail(409, 'No room of this type is free for all those nights. Tick “Allow overbooking” to add it anyway.');
    throw e;
  }
};
