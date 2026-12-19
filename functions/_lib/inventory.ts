// Prices and availability per room type per night, and the atomic booking statements.
//
// Counting rule: inventory_nights.sold = rooms taken that night by ALL sources (website, MakeMyTrip, phone…).
//   website can sell while  sold < sellable   (sellable = per-night override, else total_rooms − web_buffer)
//   partners can sell while sold < total_rooms
// So the web buffer keeps the last room(s) for MakeMyTrip & co., which update with a delay.
import type { BookingRow, Env } from './types';
import { isWeekendNight, nights } from './dates';

export type RoomInfo = {
  id: number;
  hotel_slug: string;
  hotel_name: string;
  name: string;
  total_rooms: number;
  web_buffer: number;
  max_guests: number | null;
  booking_enabled: number;
  hotel_enabled: number;
  base_price: number | null;
  weekend_price: number | null;
  base_occupancy: number;
  extra_adult_price: number;
  sort_order: number;
};

export type Night = {
  night: string;
  /** Website price per room (incl. tax); null = no price set, not sold online */
  price: number | null;
  sold: number;
  total: number;
  /** Website stops selling when sold reaches this */
  sellable: number;
  sellableOverride: boolean;
  /** Rooms the website can still sell (0 if closed, switched off or unpriced) */
  webLeft: number;
  /** Physical rooms still free, as partners should show (0 if closed for all channels) */
  otaLeft: number;
  closed: 'all' | 'web' | null;
};

const ROOM_SQL = `SELECT r.id, r.hotel_slug, h.name AS hotel_name, r.name, r.total_rooms, r.web_buffer, r.max_guests, r.booking_enabled,
  h.booking_enabled AS hotel_enabled, r.base_price, r.weekend_price, r.base_occupancy, r.extra_adult_price, r.sort_order
  FROM room_types r JOIN hotels h ON h.slug = r.hotel_slug`;

export const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');

export async function loadRooms(env: Env, where: { hotel?: string; ids?: number[] }): Promise<RoomInfo[]> {
  if (where.ids) {
    if (!where.ids.length) return [];
    const { results } = await env.DB.prepare(`${ROOM_SQL} WHERE r.id IN (${marks(where.ids.length)}) ORDER BY h.sort_order, r.sort_order`).bind(...where.ids).all<RoomInfo>();
    return results;
  }
  const { results } = await env.DB.prepare(`${ROOM_SQL} WHERE r.hotel_slug = ? ORDER BY r.sort_order`).bind(where.hotel ?? '').all<RoomInfo>();
  return results;
}

/** Per-night prices and availability for the given rooms, nights from..toExcl */
export async function calendar(env: Env, rooms: RoomInfo[], from: string, toExcl: string): Promise<Map<number, Night[]>> {
  const out = new Map<number, Night[]>();
  if (!rooms.length || toExcl <= from) return out;
  const ids = rooms.map((r) => r.id);
  const hotels = [...new Set(rooms.map((r) => r.hotel_slug))];
  const [rates, inv, stops] = await env.DB.batch([
    env.DB.prepare(`SELECT room_type_id, date_from, date_to, price, weekend_price FROM rates WHERE room_type_id IN (${marks(ids.length)}) AND date_to >= ? AND date_from < ? ORDER BY id DESC`).bind(...ids, from, toExcl),
    env.DB.prepare(`SELECT room_type_id, night, sold, sellable FROM inventory_nights WHERE room_type_id IN (${marks(ids.length)}) AND night >= ? AND night < ?`).bind(...ids, from, toExcl),
    env.DB.prepare(`SELECT hotel_slug, room_type_id, date_from, date_to, all_channels FROM stop_sell WHERE hotel_slug IN (${marks(hotels.length)}) AND date_to >= ? AND date_from < ?`).bind(...hotels, from, toExcl),
  ]);
  type Rate = { room_type_id: number; date_from: string; date_to: string; price: number; weekend_price: number | null };
  type Inv = { room_type_id: number; night: string; sold: number; sellable: number | null };
  type Stop = { hotel_slug: string; room_type_id: number | null; date_from: string; date_to: string; all_channels: number };
  const invMap = new Map((inv.results as Inv[]).map((i) => [`${i.room_type_id}|${i.night}`, i]));

  const days = nights(from, toExcl);
  for (const r of rooms) {
    const myRates = (rates.results as Rate[]).filter((x) => x.room_type_id === r.id);
    const myStops = (stops.results as Stop[]).filter((s) => s.hotel_slug === r.hotel_slug && (s.room_type_id === null || s.room_type_id === r.id));
    const onWeb = !!(r.booking_enabled && r.hotel_enabled);
    out.set(
      r.id,
      days.map((night) => {
        const wk = isWeekendNight(night);
        const rate = myRates.find((x) => x.date_from <= night && x.date_to >= night);
        const price = rate ? (wk ? rate.weekend_price ?? rate.price : rate.price) : wk ? r.weekend_price ?? r.base_price : r.base_price;
        const stopHere = myStops.filter((s) => s.date_from <= night && s.date_to >= night);
        const closed = stopHere.some((s) => s.all_channels) ? 'all' : stopHere.length ? 'web' : null;
        const i = invMap.get(`${r.id}|${night}`);
        const sold = i?.sold ?? 0;
        const sellable = Math.min(r.total_rooms, i?.sellable ?? Math.max(0, r.total_rooms - r.web_buffer));
        return {
          night,
          price,
          sold,
          total: r.total_rooms,
          sellable,
          sellableOverride: i?.sellable !== null && i?.sellable !== undefined,
          webLeft: closed || !onWeb || price === null ? 0 : Math.max(0, sellable - sold),
          otaLeft: closed === 'all' ? 0 : Math.max(0, r.total_rooms - sold),
          closed,
        };
      }),
    );
  }
  return out;
}

export type Quote = {
  room: RoomInfo;
  nights: Night[];
  /** Rooms the website can sell for the whole stay */
  available: number;
  /** Per room per night, before extra-adult charges */
  nightly: { night: string; price: number }[];
  extraAdults: number;
  total: number | null;
  fits: boolean;
};

/** Website quote for every room type of a hotel (or one) for a stay */
export async function quote(
  env: Env,
  q: { hotel: string; roomTypeId?: number; checkIn: string; checkOut: string; adults: number; children: number; rooms: number },
): Promise<Quote[]> {
  let rooms = await loadRooms(env, { hotel: q.hotel });
  if (q.roomTypeId) rooms = rooms.filter((r) => r.id === q.roomTypeId);
  const cal = await calendar(env, rooms, q.checkIn, q.checkOut);
  return rooms.map((room) => {
    const ns = cal.get(room.id) ?? [];
    const available = ns.length ? Math.min(...ns.map((n) => n.webLeft)) : 0;
    const priced = ns.every((n) => n.price !== null);
    const nightly = ns.map((n) => ({ night: n.night, price: n.price ?? 0 }));
    const extraAdults = Math.max(0, q.adults - room.base_occupancy * q.rooms);
    const total = priced ? nightly.reduce((s, n) => s + n.price * q.rooms + extraAdults * room.extra_adult_price, 0) : null;
    const fits = room.max_guests === null || q.adults + q.children <= room.max_guests * q.rooms;
    return { room, nights: ns, available, nightly, extraAdults, total, fits };
  });
}

// ── Atomic booking statements ──────────────────────────────────────────────────

type Stay = { room_type_id: number; check_in: string; check_out: string; rooms: number };

/** Add (sign 1) or release (sign -1) the stay's rooms in inventory_nights */
export function occupyStmts(env: Env, s: Stay, sign: 1 | -1): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  if (sign === 1) {
    const ns = nights(s.check_in, s.check_out);
    for (let i = 0; i < ns.length; i += 40) {
      const chunk = ns.slice(i, i + 40);
      out.push(
        env.DB.prepare(`INSERT OR IGNORE INTO inventory_nights (room_type_id, night) VALUES ${chunk.map(() => '(?, ?)').join(',')}`).bind(...chunk.flatMap((n) => [s.room_type_id, n])),
      );
    }
    out.push(env.DB.prepare('UPDATE inventory_nights SET sold = sold + ? WHERE room_type_id = ? AND night >= ? AND night < ?').bind(s.rooms, s.room_type_id, s.check_in, s.check_out));
  } else {
    out.push(env.DB.prepare('UPDATE inventory_nights SET sold = MAX(0, sold - ?) WHERE room_type_id = ? AND night >= ? AND night < ?').bind(s.rooms, s.room_type_id, s.check_in, s.check_out));
  }
  return out;
}

/**
 * Fails the whole batch (CHECK on booking_guard) if, after the stay was added, it is oversold.
 *   web      = website rules: switches on, not closed, sold ≤ sellable
 *   physical = sold ≤ total rooms (staff bookings)
 */
export function guardStmts(env: Env, s: Stay, mode: 'web' | 'physical'): D1PreparedStatement[] {
  const sql =
    mode === 'web'
      ? `INSERT INTO booking_guard (ok) SELECT CASE WHEN
           (SELECT h.booking_enabled * r.booking_enabled FROM room_types r JOIN hotels h ON h.slug = r.hotel_slug WHERE r.id = ?1) = 1
           AND NOT EXISTS (SELECT 1 FROM inventory_nights i JOIN room_types r ON r.id = i.room_type_id
                WHERE i.room_type_id = ?1 AND i.night >= ?2 AND i.night < ?3
                  AND i.sold > MIN(r.total_rooms, COALESCE(i.sellable, r.total_rooms - r.web_buffer)))
           AND NOT EXISTS (SELECT 1 FROM stop_sell s JOIN room_types r ON r.id = ?1
                WHERE s.hotel_slug = r.hotel_slug AND (s.room_type_id IS NULL OR s.room_type_id = ?1) AND s.date_from < ?3 AND s.date_to >= ?2)
         THEN 1 ELSE 0 END`
      : `INSERT INTO booking_guard (ok) SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM inventory_nights i JOIN room_types r ON r.id = i.room_type_id
                WHERE i.room_type_id = ?1 AND i.night >= ?2 AND i.night < ?3 AND i.sold > r.total_rooms) THEN 1 ELSE 0 END`;
  return [env.DB.prepare(sql).bind(s.room_type_id, s.check_in, s.check_out), env.DB.prepare('DELETE FROM booking_guard')];
}

/** Sets bookings.overbooked for a booking whose stay now has more rooms sold than exist */
export const overbookedStmt = (env: Env, ref: string) =>
  env.DB.prepare(
    `UPDATE bookings SET overbooked = EXISTS (SELECT 1 FROM inventory_nights i JOIN room_types r ON r.id = i.room_type_id
       WHERE i.room_type_id = bookings.room_type_id AND i.night >= bookings.check_in AND i.night < bookings.check_out AND i.sold > r.total_rooms)
     WHERE ref = ?`,
  ).bind(ref);

export class SoldOutError extends Error {
  constructor() {
    super('Sold out for those dates');
  }
}

/** Runs a booking batch; a guard failure becomes SoldOutError */
export async function runBatch(env: Env, stmts: D1PreparedStatement[]) {
  try {
    return await env.DB.batch(stmts);
  } catch (e) {
    if (String((e as Error)?.message ?? e).includes('CHECK constraint failed')) throw new SoldOutError();
    throw e;
  }
}

// ── Booking codes and guest links ──────────────────────────────────────────────

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newRef() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return 'ABH-' + [...b].map((x) => ALPHABET[x % ALPHABET.length]).join('');
}

export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export const INSERT_BOOKING = `INSERT INTO bookings (ref, source, ota_ref, status, hotel_slug, room_type_id, rooms, check_in, check_out, adults, children,
  guest_name, guest_phone, guest_email, amount, nightly, notes, manage_token_hash, created_by)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export type NewBooking = Omit<
  BookingRow,
  | 'id' | 'overbooked' | 'cancelled_at' | 'cancel_reason' | 'created_at' | 'updated_at' | 'hold_expires_at'
  | 'payment_status' | 'amount_due_online' | 'paid_amount' | 'refunded_amount' | 'razorpay_order_id' | 'razorpay_payment_id'
> & { manage_token_hash: string | null };

export const insertBookingStmt = (env: Env, b: NewBooking) =>
  env.DB.prepare(INSERT_BOOKING).bind(
    b.ref, b.source, b.ota_ref, b.status, b.hotel_slug, b.room_type_id, b.rooms, b.check_in, b.check_out, b.adults, b.children,
    b.guest_name, b.guest_phone, b.guest_email, b.amount, b.nightly, b.notes, b.manage_token_hash, b.created_by,
  );

export const getBooking = (env: Env, ref: string) => env.DB.prepare('SELECT * FROM bookings WHERE ref = ?').bind(ref).first<BookingRow & { manage_token_hash: string | null }>();
