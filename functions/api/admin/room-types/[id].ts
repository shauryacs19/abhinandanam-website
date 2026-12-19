// PATCH any of { booking_enabled, total_rooms, web_buffer, max_guests, base_price, weekend_price, base_occupancy, extra_adult_price }
import type { AdminHandler } from '../../../_lib/types';
import { fail, json, now, readJson } from '../../../_lib/http';
import { canManage } from '../../../_lib/perm';
import { auditStmt } from '../../../_lib/audit';
import { pushTasks, taskStmts } from '../../../_lib/channels';
import { addDays, todayIST } from '../../../_lib/dates';

type Room = {
  id: number; hotel_slug: string; name: string; total_rooms: number; web_buffer: number; max_guests: number | null; booking_enabled: number;
  base_price: number | null; weekend_price: number | null; base_occupancy: number; extra_adult_price: number;
};
const FIELDS = ['booking_enabled', 'total_rooms', 'web_buffer', 'max_guests', 'base_price', 'weekend_price', 'base_occupancy', 'extra_adult_price'] as const;
type Field = (typeof FIELDS)[number];

const int = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

export const onRequestPatch: AdminHandler = async ({ env, data, params, request, waitUntil }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return fail(404, 'No such room type');
  const body = await readJson<Partial<Record<Field, unknown>>>(request);
  if (!body) return fail(400, 'Send a JSON body');

  const room = await env.DB.prepare(`SELECT id, hotel_slug, name, ${FIELDS.join(', ')} FROM room_types WHERE id = ?`).bind(id).first<Room>();
  if (!room) return fail(404, 'No such room type');
  if (!canManage(data.admin, room.hotel_slug)) return fail(403, 'You cannot change this hotel');

  const next = { ...room };
  if ('booking_enabled' in body) {
    if (typeof body.booking_enabled !== 'boolean') return fail(400, 'booking_enabled must be true or false');
    next.booking_enabled = body.booking_enabled ? 1 : 0;
  }
  if ('total_rooms' in body) {
    if (!int(body.total_rooms, 0, 500)) return fail(400, 'Total rooms must be a whole number from 0 to 500');
    next.total_rooms = body.total_rooms as number;
  }
  if ('web_buffer' in body) {
    if (!int(body.web_buffer, 0, 500)) return fail(400, 'Held back must be a whole number from 0 to 500');
    next.web_buffer = body.web_buffer as number;
  }
  if ('max_guests' in body) {
    if (body.max_guests !== null && !int(body.max_guests, 1, 20)) return fail(400, 'Max guests must be 1 to 20, or empty');
    next.max_guests = body.max_guests as number | null;
  }
  for (const k of ['base_price', 'weekend_price'] as const) {
    if (k in body) {
      if (body[k] !== null && !int(body[k], 0, 10_000_000)) return fail(400, 'Prices are whole rupees');
      next[k] = body[k] as number | null;
    }
  }
  if ('base_occupancy' in body) {
    if (!int(body.base_occupancy, 1, 20)) return fail(400, 'Adults included must be 1 to 20');
    next.base_occupancy = body.base_occupancy as number;
  }
  if ('extra_adult_price' in body) {
    if (!int(body.extra_adult_price, 0, 1_000_000)) return fail(400, 'Extra adult charge is whole rupees');
    next.extra_adult_price = body.extra_adult_price as number;
  }
  if (next.booking_enabled && next.total_rooms <= next.web_buffer) {
    return fail(400, `Can't switch on: ${next.total_rooms} rooms with ${next.web_buffer} held back leaves none for the website`);
  }
  if (next.booking_enabled && next.base_price === null) {
    const rate = await env.DB.prepare('SELECT 1 FROM rates WHERE room_type_id = ? AND date_to >= ? LIMIT 1').bind(id, todayIST()).first();
    if (!rate) return fail(400, 'Set a price before switching this room on for the website');
  }

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const f of FIELDS) if (next[f] !== room[f]) changes[f] = { from: room[f], to: next[f] };
  if (Object.keys(changes).length) {
    const stmts = [
      env.DB.prepare(`UPDATE room_types SET ${FIELDS.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).bind(...FIELDS.map((f) => next[f]), now(), id),
      auditStmt(env, data.admin.email, 'room_type.update', `room_type:${id}`, { hotel: room.hotel_slug, room: room.name, changes }),
    ];
    // Room count changes what partners can sell; base price changes what they charge (if price sync is on)
    const t = todayIST();
    if ('total_rooms' in changes) stmts.push(taskStmts(env, { roomTypeId: id, from: t, to: addDays(t, 179), kind: 'availability', reason: `Room count ${room.total_rooms} → ${next.total_rooms}` }));
    if ('base_price' in changes || 'weekend_price' in changes) stmts.push(taskStmts(env, { roomTypeId: id, from: t, to: addDays(t, 179), kind: 'rate', reason: 'Base price changed' }));
    await env.DB.batch(stmts);
    waitUntil(pushTasks(env).catch((e) => console.error('push', e)));
  }
  return json({ room: { ...next, booking_enabled: !!next.booking_enabled } });
};
