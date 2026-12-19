// Creating, changing and cancelling bookings from any source, always keeping inventory and partner tasks in step.
import type { BookingRow, BookingStatus, Env } from './types';
import { isActive } from './types';
import { addDays, diffDays, isDay, todayIST } from './dates';
import { getBooking, guardStmts, insertBookingStmt, newRef, occupyStmts, overbookedStmt, runBatch } from './inventory';
import { stayTaskStmt } from './channels';
import { now } from './http';

export const MAX_NIGHTS = 60;

export type StayInput = { room_type_id: number; check_in: string; check_out: string; rooms: number; adults: number; children: number };

/** Validates the stay part of a request body; returns an error message or the clean stay */
export function readStay(body: Record<string, unknown>, opts: { allowPast?: boolean; maxNights?: number } = {}): StayInput | string {
  const { room_type_id, check_in, check_out } = body;
  const rooms = body.rooms ?? 1;
  const adults = body.adults ?? 1;
  const children = body.children ?? 0;
  const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
  if (!int(room_type_id, 1, 1e9)) return 'Choose a room type';
  if (!isDay(check_in) || !isDay(check_out)) return 'Dates must be YYYY-MM-DD';
  if (check_out <= check_in) return 'Check-out must be after check-in';
  if (!opts.allowPast && check_in < todayIST()) return 'Check-in can’t be in the past';
  if (diffDays(check_in, check_out) > (opts.maxNights ?? MAX_NIGHTS)) return `Stays longer than ${opts.maxNights ?? MAX_NIGHTS} nights: please call the hotel`;
  if (!int(rooms, 1, 20)) return 'Rooms must be 1 to 20';
  if (!int(adults, 1, 60)) return 'Adults must be 1 or more';
  if (!int(children, 0, 40)) return 'Children must be 0 or more';
  return { room_type_id: room_type_id as number, check_in, check_out, rooms: rooms as number, adults: adults as number, children: children as number };
}

export const cleanText = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
export const cleanPhone = (v: unknown) => {
  const s = cleanText(v, 30);
  return s && /^[+\d][\d\s()-]{6,}$/.test(s) ? s : null;
};
export const cleanEmail = (v: unknown) => {
  const s = cleanText(v, 200);
  return s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s.toLowerCase() : null;
};

export type CreateInput = StayInput & {
  hotel_slug: string;
  source: string;
  ota_ref?: string | null;
  status?: BookingStatus;
  guest_name: string;
  guest_phone?: string | null;
  guest_email?: string | null;
  amount?: number | null;
  nightly?: string | null;
  notes?: string | null;
  manage_token_hash?: string | null;
  created_by: string;
  /** Set to know the code before the batch runs (e.g. for extra statements) */
  ref?: string;
};

/**
 * Creates a booking and takes its rooms in one transaction.
 *   guard 'web'      → fails (SoldOutError) unless the website may sell it
 *   guard 'physical' → fails if more rooms than exist would be sold (staff)
 *   guard 'none'     → always succeeds; marks it overbooked if it oversells (partner bookings are facts)
 */
export async function createBooking(env: Env, b: CreateInput, guard: 'web' | 'physical' | 'none', extra: D1PreparedStatement[] = []) {
  const ref = b.ref ?? newRef();
  const status = b.status ?? 'confirmed';
  const stmts = [
    insertBookingStmt(env, {
      ref, source: b.source, ota_ref: b.ota_ref ?? null, status, hotel_slug: b.hotel_slug, room_type_id: b.room_type_id, rooms: b.rooms,
      check_in: b.check_in, check_out: b.check_out, adults: b.adults, children: b.children, guest_name: b.guest_name,
      guest_phone: b.guest_phone ?? null, guest_email: b.guest_email ?? null, amount: b.amount ?? null, nightly: b.nightly ?? null,
      notes: b.notes ?? null, manage_token_hash: b.manage_token_hash ?? null, created_by: b.created_by,
    }),
  ];
  if (isActive(status)) {
    stmts.push(...occupyStmts(env, b, 1));
    if (guard !== 'none') stmts.push(...guardStmts(env, b, guard));
    stmts.push(overbookedStmt(env, ref));
    // A hold awaiting payment isn't announced to partners until it's paid (see payments.markPaid)
    if (status !== 'held') stmts.push(stayTaskStmt(env, b, `New ${sourceLabel(b.source)} booking ${ref}`, ref, b.source));
  }
  await runBatch(env, [...stmts, ...extra]);
  return (await getBooking(env, ref))!;
}

/** Moves a booking to another status, releasing or re-taking its rooms as needed */
export async function setStatus(
  env: Env,
  b: BookingRow,
  status: BookingStatus,
  actor: string,
  opts: { reason?: string | null; guard?: 'physical' | 'none'; extra?: D1PreparedStatement[] } = {},
) {
  const was = isActive(b.status);
  const will = isActive(status);
  const stmts: D1PreparedStatement[] = [];
  const cancelling = status === 'cancelled' || status === 'no-show';
  stmts.push(
    env.DB.prepare('UPDATE bookings SET status = ?, updated_at = ?, cancelled_at = ?, cancel_reason = ? WHERE id = ?').bind(
      status, now(), cancelling ? now() : null, cancelling ? opts.reason ?? null : null, b.id,
    ),
  );
  // A no-show on the arrival day frees the remaining nights; a cancellation frees all of them.
  if (was && !will) {
    const from = status === 'no-show' ? maxDay(b.check_in, todayIST()) : b.check_in;
    if (from < b.check_out) {
      stmts.push(...occupyStmts(env, { ...b, check_in: from }, -1));
      stmts.push(stayTaskStmt(env, { ...b, check_in: from }, `${status === 'no-show' ? 'No-show' : 'Cancelled'} ${b.ref}`, b.ref, b.source));
    }
    stmts.push(env.DB.prepare('UPDATE bookings SET overbooked = 0 WHERE id = ?').bind(b.id));
  } else if (!was && will) {
    stmts.push(...occupyStmts(env, b, 1));
    if ((opts.guard ?? 'physical') !== 'none') stmts.push(...guardStmts(env, b, 'physical'));
    stmts.push(overbookedStmt(env, b.ref), stayTaskStmt(env, b, `Reinstated ${b.ref}`, b.ref, b.source));
  } else if (status === 'checked-out' && b.check_out > todayIST() && b.check_in <= todayIST()) {
    // Early departure: free the nights not stayed
    const from = maxDay(addDays(todayIST(), 0), b.check_in);
    stmts.push(...occupyStmts(env, { ...b, check_in: from }, -1));
    stmts.push(stayTaskStmt(env, { ...b, check_in: from }, `Early check-out ${b.ref}`, b.ref, b.source));
  }
  void actor;
  await runBatch(env, [...stmts, ...(opts.extra ?? [])]);
  return (await getBooking(env, b.ref))!;
}

/** Changes dates, room type or room count of an active booking in one transaction */
export async function changeStay(
  env: Env,
  b: BookingRow,
  next: { room_type_id: number; check_in: string; check_out: string; rooms: number },
  guard: 'physical' | 'none',
  set: Record<string, unknown>,
  extra: D1PreparedStatement[] = [],
) {
  const fields = { ...set, room_type_id: next.room_type_id, check_in: next.check_in, check_out: next.check_out, rooms: next.rooms, updated_at: now() };
  const keys = Object.keys(fields);
  const stmts: D1PreparedStatement[] = [env.DB.prepare(`UPDATE bookings SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => (fields as Record<string, unknown>)[k]), b.id)];
  if (isActive(b.status)) {
    stmts.push(...occupyStmts(env, b, -1), ...occupyStmts(env, next, 1));
    if (guard !== 'none') stmts.push(...guardStmts(env, next, 'physical'));
    stmts.push(overbookedStmt(env, b.ref));
    stmts.push(stayTaskStmt(env, b, `Changed ${b.ref} (old dates)`, b.ref, b.source));
    stmts.push(stayTaskStmt(env, next, `Changed ${b.ref}`, b.ref, b.source));
  }
  await runBatch(env, [...stmts, ...extra]);
  return (await getBooking(env, b.ref))!;
}

const maxDay = (a: string, b: string) => (a > b ? a : b);

export const sourceLabel = (s: string) =>
  ({ website: 'website', phone: 'phone', 'walk-in': 'walk-in', whatsapp: 'WhatsApp', email: 'email', mmt: 'MakeMyTrip', goibibo: 'Goibibo', booking_com: 'Booking.com', agoda: 'Agoda', expedia: 'Expedia', cleartrip: 'Cleartrip', airbnb: 'Airbnb' })[s] ?? s;
