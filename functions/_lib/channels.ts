// Keeping MakeMyTrip, Goibibo and other partners in step with our inventory.
//
// Every change that affects what a partner should show (a booking from any source, a cancellation, a room-count
// change, a closure, a price change) adds a channel_task per active partner. Then:
//   manual  channels: the admin panel's "Sync to-do" lists exactly what to set on the partner extranet,
//                     with absolute numbers ("set to 3 rooms"), so a missed or repeated step can't drift.
//   webhook channels: pushTasks() POSTs the current numbers to the channel manager / partner API.
// Values are worked out when shown or pushed, never stored in the task, so they are always current.
import type { Env } from './types';
import { addDays, fmtRange, runs } from './dates';
import { calendar, loadRooms, marks, type Night } from './inventory';
import { now } from './http';

export type Channel = {
  code: string;
  name: string;
  mode: 'off' | 'manual' | 'webhook';
  covered_by: string | null;
  sync_rates: number;
  rate_adjust_pct: number;
  endpoint: string | null;
  extranet_url: string | null;
  sort_order: number;
};

export type Task = {
  id: number;
  channel: string;
  room_type_id: number;
  kind: 'availability' | 'rate';
  date_from: string;
  date_to: string;
  reason: string | null;
  booking_ref: string | null;
  status: 'pending' | 'done' | 'failed' | 'skipped';
  attempts: number;
  last_error: string | null;
  created_at: string;
};

/** Active channels that need their own updates (not covered by another active channel), minus the source of the change */
const TARGETS = `FROM channels c
  WHERE c.mode != 'off'
    AND (c.covered_by IS NULL OR NOT EXISTS (SELECT 1 FROM channels p WHERE p.code = c.covered_by AND p.mode != 'off'))
    AND c.code != ?5
    AND c.code != COALESCE((SELECT covered_by FROM channels WHERE code = ?5), '')`;

/**
 * Statements that queue an update for every partner.
 * @param source the channel the change came from (it already knows), or '' for website/staff changes
 */
export function taskStmts(
  env: Env,
  t: { roomTypeId: number; from: string; to: string; kind: 'availability' | 'rate'; reason: string; ref?: string | null; source?: string },
): D1PreparedStatement {
  const extra = t.kind === 'rate' ? ' AND c.sync_rates = 1' : '';
  return env.DB.prepare(
    `INSERT INTO channel_tasks (channel, room_type_id, kind, date_from, date_to, reason, booking_ref)
     SELECT c.code, ?1, ?6, ?2, ?3, ?4, ?7 ${TARGETS}${extra}`,
  ).bind(t.roomTypeId, t.from, t.to, t.reason, t.source ?? '', t.kind, t.ref ?? null);
}

/** Queue an availability update for a stay (check-out day excluded) */
export const stayTaskStmt = (env: Env, s: { room_type_id: number; check_in: string; check_out: string }, reason: string, ref: string | null, source: string) =>
  taskStmts(env, { roomTypeId: s.room_type_id, from: s.check_in, to: addDays(s.check_out, -1), kind: 'availability', reason, ref, source });

const partnerPrice = (price: number | null, pct: number) => (price === null ? null : Math.round(price * (1 + pct / 100)));

export type TaskGroup = {
  ids: number[];
  channel: Channel;
  hotel: string;
  room: { id: number; name: string; external_name: string | null; external_code: string | null };
  kind: 'availability' | 'rate';
  from: string;
  to: string;
  reasons: string[];
  oldest: string;
  status: 'pending' | 'failed';
  last_error: string | null;
  /** What to set, grouped into date runs */
  lines: { from: string; to: string; text: string }[];
  nights: { date: string; available: number; price: number | null; closed: boolean }[];
};

/** Open tasks merged per channel + room + kind, with the values to set right now */
export async function openTaskGroups(env: Env, filter: { hotel?: string | null; channel?: string; mode?: Channel['mode'] } = {}): Promise<TaskGroup[]> {
  const { results: tasks } = await env.DB.prepare(
    `SELECT t.* FROM channel_tasks t JOIN room_types r ON r.id = t.room_type_id JOIN channels c ON c.code = t.channel
      WHERE t.status IN ('pending','failed') AND c.mode != 'off'
        ${filter.hotel ? 'AND r.hotel_slug = ?1' : 'AND ?1 IS NULL'} ${filter.channel ? 'AND t.channel = ?2' : 'AND ?2 IS NULL'} ${filter.mode ? 'AND c.mode = ?3' : 'AND ?3 IS NULL'}
      ORDER BY t.id LIMIT 500`,
  )
    .bind(filter.hotel ?? null, filter.channel ?? null, filter.mode ?? null)
    .all<Task>();
  if (!tasks.length) return [];

  const channels = new Map((await env.DB.prepare('SELECT * FROM channels').all<Channel>()).results.map((c) => [c.code, c]));
  const roomIds = [...new Set(tasks.map((t) => t.room_type_id))];
  const rooms = await loadRooms(env, { ids: roomIds });
  const { results: maps } = await env.DB.prepare(`SELECT channel, room_type_id, external_name, external_code FROM channel_rooms WHERE room_type_id IN (${marks(roomIds.length)})`)
    .bind(...roomIds)
    .all<{ channel: string; room_type_id: number; external_name: string | null; external_code: string | null }>();

  const groups = new Map<string, TaskGroup & { _days: Set<string> }>();
  for (const t of tasks) {
    const key = `${t.channel}|${t.room_type_id}|${t.kind}`;
    const room = rooms.find((r) => r.id === t.room_type_id);
    if (!room) continue;
    let g = groups.get(key);
    if (!g) {
      const m = maps.find((x) => x.channel === t.channel && x.room_type_id === t.room_type_id);
      g = {
        ids: [], channel: channels.get(t.channel)!, hotel: room.hotel_name,
        room: { id: room.id, name: room.name, external_name: m?.external_name ?? null, external_code: m?.external_code ?? null },
        kind: t.kind, from: t.date_from, to: t.date_to, reasons: [], oldest: t.created_at, status: 'pending', last_error: null,
        lines: [], nights: [], _days: new Set(),
      };
      groups.set(key, g);
    }
    g.ids.push(t.id);
    if (t.date_from < g.from) g.from = t.date_from;
    if (t.date_to > g.to) g.to = t.date_to;
    if (t.reason && !g.reasons.includes(t.reason)) g.reasons.push(t.reason);
    if (t.status === 'failed') {
      g.status = 'failed';
      g.last_error = t.last_error;
    }
    for (let d = t.date_from; d <= t.date_to; d = addDays(d, 1)) g._days.add(d);
  }

  // One calendar read covering every group
  const allFrom = [...groups.values()].reduce((m, g) => (g.from < m ? g.from : m), '9999-12-31');
  const allTo = [...groups.values()].reduce((m, g) => (g.to > m ? g.to : m), '0000-01-01');
  const cal = await calendar(env, rooms, allFrom, addDays(allTo, 1));

  const out: TaskGroup[] = [];
  for (const g of groups.values()) {
    const ns = (cal.get(g.room.id) ?? []).filter((n: Night) => g._days.has(n.night));
    const pct = g.channel.rate_adjust_pct;
    g.nights = ns.map((n) => ({ date: n.night, available: n.otaLeft, price: partnerPrice(n.price, pct), closed: n.closed === 'all' }));
    if (g.kind === 'availability') {
      g.lines = runs(ns.map((n) => ({ night: n.night, value: n.closed === 'all' ? -1 : n.otaLeft }))).map((r) => ({
        from: r.from, to: r.to,
        text: r.value === -1 ? `${fmtRange(r.from, r.to)}: close (stop sell)` : `${fmtRange(r.from, r.to)}: set ${r.value} room${r.value === 1 ? '' : 's'} available`,
      }));
    } else {
      g.lines = runs(ns.map((n) => ({ night: n.night, value: partnerPrice(n.price, pct) }))).map((r) => ({
        from: r.from, to: r.to, text: r.value === null ? `${fmtRange(r.from, r.to)}: no price set here` : `${fmtRange(r.from, r.to)}: set price ₹${r.value.toLocaleString('en-IN')}`,
      }));
    }
    const { _days, ...rest } = g;
    void _days;
    out.push(rest);
  }
  return out.sort((a, b) => (a.oldest < b.oldest ? -1 : 1));
}

export const markTasks = (env: Env, ids: number[], status: 'done' | 'skipped', by: string) =>
  ids.length
    ? env.DB.prepare(`UPDATE channel_tasks SET status = ?, done_at = ?, done_by = ? WHERE id IN (${marks(ids.length)}) AND status IN ('pending','failed')`).bind(status, now(), by, ...ids).run()
    : null;

/**
 * Pushes open tasks of 'webhook' channels. Body (JSON):
 *   { channel, kind, hotel, room: { id, name, external_name, external_code }, nights: [{ date, available, price, closed }] }
 * with `Authorization: Bearer <CHANNEL_WEBHOOK_SECRET>`. A 2xx response marks the tasks done.
 * The receiving side (channel manager connector) maps this to its own API.
 */
export async function pushTasks(env: Env): Promise<{ pushed: number; failed: number }> {
  const groups = await openTaskGroups(env, { mode: 'webhook' });
  let pushed = 0;
  let failed = 0;
  for (const g of groups) {
    const ids = g.ids;
    let error: string | null = null;
    if (!g.channel.endpoint) error = 'No endpoint set for this channel';
    else {
      try {
        const res = await fetch(g.channel.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CHANNEL_WEBHOOK_SECRET ?? ''}` },
          body: JSON.stringify({ channel: g.channel.code, kind: g.kind, hotel: g.hotel, room: g.room, nights: g.nights }),
        });
        if (!res.ok) error = `HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`;
      } catch (e) {
        error = String((e as Error).message ?? e).slice(0, 200);
      }
    }
    if (error) {
      failed++;
      await env.DB.prepare(`UPDATE channel_tasks SET status = 'failed', attempts = attempts + 1, last_error = ? WHERE id IN (${marks(ids.length)})`).bind(error, ...ids).run();
    } else {
      pushed++;
      await env.DB.prepare(`UPDATE channel_tasks SET status = 'done', attempts = attempts + 1, done_at = ?, done_by = 'webhook' WHERE id IN (${marks(ids.length)})`).bind(now(), ...ids).run();
    }
  }
  return { pushed, failed };
}

/** Short "what to update on partners" text for staff alerts about one stay */
export async function syncHint(env: Env, roomTypeId: number, from: string, toIncl: string, exceptSource = ''): Promise<string> {
  const { results: chans } = await env.DB.prepare(`SELECT c.code, c.name, c.mode ${TARGETS.replace(/\?5/g, '?1')}`).bind(exceptSource).all<{ code: string; name: string; mode: string }>();
  const manual = chans.filter((c) => c.mode === 'manual');
  if (!manual.length) return '';
  const rooms = await loadRooms(env, { ids: [roomTypeId] });
  const cal = await calendar(env, rooms, from, addDays(toIncl, 1));
  const lines = runs((cal.get(roomTypeId) ?? []).map((n) => ({ night: n.night, value: n.closed === 'all' ? -1 : n.otaLeft }))).map((r) =>
    r.value === -1 ? `${fmtRange(r.from, r.to)}: close` : `${fmtRange(r.from, r.to)}: ${r.value} left`,
  );
  return `Update on ${manual.map((c) => c.name).join(', ')} (${rooms[0]?.name}): ${lines.join('; ')}`;
}
