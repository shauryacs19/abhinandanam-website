// PATCH /api/admin/channels/:code (owner) — any of:
//   { mode: off|manual|webhook, sync_rates, rate_adjust_pct, endpoint, extranet_url,
//     hotels: [{ hotel_slug, external_name, external_code }], rooms: [{ room_type_id, external_name, external_code }] }
import type { AdminHandler } from '../../../_lib/types';
import { fail, json, now, readJson } from '../../../_lib/http';
import { canConfigure } from '../../../_lib/perm';
import { auditStmt } from '../../../_lib/audit';
import { taskStmts, type Channel } from '../../../_lib/channels';
import { addDays, todayIST } from '../../../_lib/dates';

type Map_ = { external_name?: unknown; external_code?: unknown };
const txt = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);

export const onRequestPatch: AdminHandler = async ({ env, data, params, request }) => {
  if (!canConfigure(data.admin)) return fail(403, 'Only the owner can change partner settings');
  const code = String(params.code);
  const c = await env.DB.prepare('SELECT * FROM channels WHERE code = ?').bind(code).first<Channel>();
  if (!c) return fail(404, 'No such channel');
  const b = await readJson<Record<string, unknown>>(request);
  if (!b) return fail(400, 'Send JSON');

  const next = { ...c };
  if ('mode' in b) {
    if (!['off', 'manual', 'webhook'].includes(b.mode as string)) return fail(400, 'mode must be off, manual or webhook');
    next.mode = b.mode as Channel['mode'];
  }
  if ('sync_rates' in b) next.sync_rates = b.sync_rates ? 1 : 0;
  if ('rate_adjust_pct' in b) {
    if (!(Number.isInteger(b.rate_adjust_pct) && (b.rate_adjust_pct as number) >= -50 && (b.rate_adjust_pct as number) <= 100)) return fail(400, 'Price adjustment must be −50 to 100 %');
    next.rate_adjust_pct = b.rate_adjust_pct as number;
  }
  if ('endpoint' in b) {
    const e = txt(b.endpoint, 500);
    if (e && !/^https:\/\//.test(e)) return fail(400, 'Endpoint must start with https://');
    next.endpoint = e;
  }
  if ('extranet_url' in b) next.extranet_url = txt(b.extranet_url, 500);
  if (next.mode === 'webhook' && !next.endpoint) return fail(400, 'Set the endpoint before switching to automatic push');

  const stmts: D1PreparedStatement[] = [
    env.DB.prepare('UPDATE channels SET mode = ?, sync_rates = ?, rate_adjust_pct = ?, endpoint = ?, extranet_url = ?, updated_at = ? WHERE code = ?').bind(
      next.mode, next.sync_rates, next.rate_adjust_pct, next.endpoint, next.extranet_url, now(), code,
    ),
  ];
  if (Array.isArray(b.hotels)) {
    for (const h of b.hotels as (Map_ & { hotel_slug?: unknown })[]) {
      if (typeof h.hotel_slug !== 'string') continue;
      const n = txt(h.external_name, 200);
      const k = txt(h.external_code, 100);
      stmts.push(
        n || k
          ? env.DB.prepare('INSERT INTO channel_hotels (channel, hotel_slug, external_name, external_code) VALUES (?, ?, ?, ?) ON CONFLICT (channel, hotel_slug) DO UPDATE SET external_name = excluded.external_name, external_code = excluded.external_code').bind(code, h.hotel_slug, n, k)
          : env.DB.prepare('DELETE FROM channel_hotels WHERE channel = ? AND hotel_slug = ?').bind(code, h.hotel_slug),
      );
    }
  }
  if (Array.isArray(b.rooms)) {
    for (const r of b.rooms as (Map_ & { room_type_id?: unknown })[]) {
      if (!Number.isInteger(r.room_type_id)) continue;
      const n = txt(r.external_name, 200);
      const k = txt(r.external_code, 100);
      stmts.push(
        n || k
          ? env.DB.prepare('INSERT INTO channel_rooms (channel, room_type_id, external_name, external_code) VALUES (?, ?, ?, ?) ON CONFLICT (channel, room_type_id) DO UPDATE SET external_name = excluded.external_name, external_code = excluded.external_code').bind(code, r.room_type_id, n, k)
          : env.DB.prepare('DELETE FROM channel_rooms WHERE channel = ? AND room_type_id = ?').bind(code, r.room_type_id),
      );
    }
  }
  // A partner just switched on: queue a full refresh of the next 90 days for it
  if (c.mode === 'off' && next.mode !== 'off') {
    const { results } = await env.DB.prepare('SELECT id FROM room_types WHERE total_rooms > 0').all<{ id: number }>();
    for (const r of results) {
      stmts.push(
        env.DB.prepare(`INSERT INTO channel_tasks (channel, room_type_id, kind, date_from, date_to, reason) VALUES (?, ?, 'availability', ?, ?, 'Partner switched on: full refresh')`).bind(code, r.id, todayIST(), addDays(todayIST(), 89)),
      );
    }
  }
  if (c.sync_rates === 0 && next.sync_rates === 1 && next.mode !== 'off') {
    const { results } = await env.DB.prepare('SELECT id FROM room_types WHERE total_rooms > 0').all<{ id: number }>();
    for (const r of results) stmts.push(env.DB.prepare(`INSERT INTO channel_tasks (channel, room_type_id, kind, date_from, date_to, reason) VALUES (?, ?, 'rate', ?, ?, 'Price sync switched on')`).bind(code, r.id, todayIST(), addDays(todayIST(), 89)));
  }
  void taskStmts;
  stmts.push(auditStmt(env, data.admin.email, 'channel.update', `channel:${code}`, { from: c, to: next, hotels: b.hotels, rooms: b.rooms }));
  await env.DB.batch(stmts);
  return json({ channel: next });
};
