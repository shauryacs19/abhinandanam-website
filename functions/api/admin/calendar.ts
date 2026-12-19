// Rates & availability grid.
// GET  /api/admin/calendar?hotel=<slug>&from=YYYY-MM-DD&days=14
// POST /api/admin/calendar  bulk update, any of:
//   { room_type_ids: [..], from, to (inclusive), weekdays?: [0..6] (0 = Sunday; empty/omitted = every day),
//     price?: number|null, weekend_price?: number|null,   → website price per room per night incl. tax (null = back to base price)
//     sellable?: number|null,                             → website sells until this many rooms are taken (null = total − held back)
//     close?: boolean, all_channels?: boolean, reason? }  → stop-sell (true) or reopen (false)
import type { AdminHandler } from '../../_lib/types';
import { fail, json, readJson } from '../../_lib/http';
import { addDays, diffDays, isDay, nights, runs, todayIST, weekday } from '../../_lib/dates';
import { calendar, loadRooms, marks } from '../../_lib/inventory';
import { canManage, canView } from '../../_lib/perm';
import { auditStmt } from '../../_lib/audit';
import { pushTasks, taskStmts } from '../../_lib/channels';

export const onRequestGet: AdminHandler = async ({ env, data, request }) => {
  const u = new URL(request.url).searchParams;
  const hotel = u.get('hotel') ?? '';
  if (!canView(data.admin, hotel)) return fail(403, 'Not your hotel');
  const from = isDay(u.get('from')) ? u.get('from')! : todayIST();
  const days = Math.min(62, Math.max(1, Number(u.get('days')) || 14));
  const rooms = await loadRooms(env, { hotel });
  const cal = await calendar(env, rooms, from, addDays(from, days));
  return json({
    hotel,
    from,
    days: nights(from, addDays(from, days)),
    can_manage: canManage(data.admin, hotel),
    rooms: rooms.map((r) => ({
      id: r.id, name: r.name, total_rooms: r.total_rooms, web_buffer: r.web_buffer, base_price: r.base_price, weekend_price: r.weekend_price,
      on_website: !!(r.booking_enabled && r.hotel_enabled), nights: cal.get(r.id) ?? [],
    })),
  });
};

type Body = {
  room_type_ids?: unknown; from?: unknown; to?: unknown; weekdays?: unknown;
  price?: unknown; weekend_price?: unknown; sellable?: unknown; close?: unknown; all_channels?: unknown; reason?: unknown;
};
const money = (v: unknown) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10_000_000);

export const onRequestPost: AdminHandler = async ({ env, data, request, waitUntil }) => {
  const b = await readJson<Body>(request);
  if (!b) return fail(400, 'Send JSON');
  const ids = Array.isArray(b.room_type_ids) ? b.room_type_ids.filter((x): x is number => Number.isInteger(x)) : [];
  if (!ids.length) return fail(400, 'Pick at least one room type');
  if (!isDay(b.from) || !isDay(b.to) || b.to < b.from) return fail(400, 'Pick a valid date range');
  if (diffDays(b.from, b.to) > 730) return fail(400, 'At most 2 years at a time');
  const wd = Array.isArray(b.weekdays) && b.weekdays.length ? new Set(b.weekdays.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6)) : null;
  if ('price' in b && !money(b.price)) return fail(400, 'Price must be whole rupees');
  if ('weekend_price' in b && !money(b.weekend_price)) return fail(400, 'Weekend price must be whole rupees');
  if ('sellable' in b && !(b.sellable === null || (Number.isInteger(b.sellable) && (b.sellable as number) >= 0 && (b.sellable as number) <= 500))) return fail(400, 'Rooms must be 0–500');
  if ('close' in b && typeof b.close !== 'boolean') return fail(400, 'close must be true or false');
  const doPrice = 'price' in b || 'weekend_price' in b;
  if (!doPrice && !('sellable' in b) && !('close' in b)) return fail(400, 'Nothing to change');

  const rooms = await loadRooms(env, { ids });
  if (rooms.length !== ids.length) return fail(404, 'Unknown room type');
  for (const r of rooms) if (!canManage(data.admin, r.hotel_slug)) return fail(403, `You can't change ${r.hotel_name}`);

  // Selected days, as runs of consecutive dates (all days → a single run)
  const days = nights(b.from, addDays(b.to, 1)).filter((d) => !wd || wd.has(weekday(d)));
  if (!days.length) return fail(400, 'No days match those weekdays');
  const spans = runs(days.map((night) => ({ night, value: 1 })));
  const reason = typeof b.reason === 'string' ? b.reason.slice(0, 200) : null;
  const stmts: D1PreparedStatement[] = [];
  const actor = data.admin.email;

  for (const r of rooms) {
    if (doPrice) {
      if (b.price === null) {
        // Back to base price: remove overrides inside the range (trim ones that stick out)
        stmts.push(...(await clearRates(env, r.id, spans)));
      } else {
        const price = typeof b.price === 'number' ? b.price : null;
        const weekend = typeof b.weekend_price === 'number' ? b.weekend_price : null;
        if (price === null) return fail(400, 'Give a price (weekend price is optional)');
        for (const s of spans) {
          stmts.push(env.DB.prepare('INSERT INTO rates (room_type_id, date_from, date_to, price, weekend_price) VALUES (?, ?, ?, ?, ?)').bind(r.id, s.from, s.to, price, wd ? null : weekend));
        }
      }
      for (const s of spans) stmts.push(taskStmts(env, { roomTypeId: r.id, from: s.from, to: s.to, kind: 'rate', reason: 'Price changed' }));
    }
    if ('sellable' in b) {
      const val = b.sellable as number | null;
      for (let i = 0; i < days.length; i += 30) {
        const chunk = days.slice(i, i + 30);
        stmts.push(
          env.DB.prepare(`INSERT INTO inventory_nights (room_type_id, night, sellable) VALUES ${chunk.map(() => '(?, ?, ?)').join(',')}
             ON CONFLICT (room_type_id, night) DO UPDATE SET sellable = excluded.sellable`).bind(...chunk.flatMap((d) => [r.id, d, val])),
        );
      }
    }
    if ('close' in b) {
      stmts.push(...(await clearStops(env, r.hotel_slug, r.id, spans)));
      if (b.close) {
        for (const s of spans) {
          stmts.push(
            env.DB.prepare('INSERT INTO stop_sell (hotel_slug, room_type_id, date_from, date_to, reason, created_by, all_channels) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
              r.hotel_slug, r.id, s.from, s.to, reason, actor, b.all_channels === false ? 0 : 1,
            ),
          );
        }
      }
      for (const s of spans) stmts.push(taskStmts(env, { roomTypeId: r.id, from: s.from, to: s.to, kind: 'availability', reason: b.close ? `Closed${reason ? `: ${reason}` : ''}` : 'Reopened' }));
    }
    stmts.push(
      auditStmt(env, actor, 'calendar.update', `room_type:${r.id}`, {
        hotel: r.hotel_slug, room: r.name, from: b.from, to: b.to, weekdays: wd ? [...wd] : null,
        changes: Object.fromEntries(['price', 'weekend_price', 'sellable', 'close', 'all_channels'].filter((k) => k in b).map((k) => [k, (b as Record<string, unknown>)[k]])),
      }),
    );
  }
  await env.DB.batch(stmts);
  waitUntil(pushTasks(env).catch((e) => console.error('push', e)));
  return json({ ok: true, rooms: rooms.length, days: days.length });
};

/** Removes stop-sells of this room (and leaves hotel-wide ones alone) inside the spans, splitting ones that overlap the edges */
async function clearStops(env: Parameters<AdminHandler>[0]['env'], hotel: string, roomId: number, spans: { from: string; to: string }[]) {
  const first = spans[0].from;
  const last = spans[spans.length - 1].to;
  const { results } = await env.DB.prepare('SELECT * FROM stop_sell WHERE room_type_id = ? AND date_to >= ? AND date_from <= ?').bind(roomId, first, last).all<{
    id: number; date_from: string; date_to: string; reason: string | null; created_by: string | null; all_channels: number;
  }>();
  return splitOut(env, 'stop_sell', results, spans, (row, from, to) =>
    env.DB.prepare('INSERT INTO stop_sell (hotel_slug, room_type_id, date_from, date_to, reason, created_by, all_channels) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(hotel, roomId, from, to, row.reason, row.created_by, row.all_channels),
  );
}

async function clearRates(env: Parameters<AdminHandler>[0]['env'], roomId: number, spans: { from: string; to: string }[]) {
  const first = spans[0].from;
  const last = spans[spans.length - 1].to;
  const { results } = await env.DB.prepare('SELECT * FROM rates WHERE room_type_id = ? AND date_to >= ? AND date_from <= ? ORDER BY id').bind(roomId, first, last).all<{
    id: number; date_from: string; date_to: string; price: number; weekend_price: number | null; meal_plan: string; extra_person: number | null;
  }>();
  return splitOut(env, 'rates', results, spans, (row, from, to) =>
    env.DB.prepare('INSERT INTO rates (room_type_id, date_from, date_to, meal_plan, price, weekend_price, extra_person) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(roomId, from, to, row.meal_plan, row.price, row.weekend_price, row.extra_person),
  );
}

/** Deletes each row and re-inserts the parts of it that fall outside the spans */
function splitOut<R extends { id: number; date_from: string; date_to: string }>(
  env: Parameters<AdminHandler>[0]['env'],
  table: 'rates' | 'stop_sell',
  rows: R[],
  spans: { from: string; to: string }[],
  insert: (row: R, from: string, to: string) => D1PreparedStatement,
) {
  const out: D1PreparedStatement[] = [];
  if (!rows.length) return out;
  out.push(env.DB.prepare(`DELETE FROM ${table} WHERE id IN (${marks(rows.length)})`).bind(...rows.map((r) => r.id)));
  const inSpan = (d: string) => spans.some((s) => s.from <= d && d <= s.to);
  for (const row of rows) {
    const keep = nights(row.date_from, addDays(row.date_to, 1)).filter((d) => !inSpan(d));
    for (const r of runs(keep.map((night) => ({ night, value: 1 })))) out.push(insert(row, r.from, r.to));
  }
  return out;
}
