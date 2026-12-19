// GET  /api/admin/inbound?status=needs_review   partner messages (latest 100)
// POST /api/admin/inbound  { id, action: 'ignore' }  or  { id, action: 'apply', booking: { ...OtaBooking fields, corrected by staff } }
import type { AdminHandler } from '../../_lib/types';
import { fail, json, now, readJson } from '../../_lib/http';
import { applyOta, type OtaBooking } from '../../_lib/ota';
import { pushTasks } from '../../_lib/channels';

export const onRequestGet: AdminHandler = async ({ env, request }) => {
  const status = new URL(request.url).searchParams.get('status');
  const { results } = await env.DB.prepare(
    `SELECT id, channel, message_id, received_at, sender, subject, body, parsed, status, booking_ref, note, resolved_by, resolved_at, created_at
       FROM inbound_messages ${status ? 'WHERE status = ?' : 'WHERE ? IS NULL'} ORDER BY id DESC LIMIT 100`,
  )
    .bind(status)
    .all<{ parsed: string | null }>();
  return json({ messages: results.map((m) => ({ ...m, parsed: m.parsed ? JSON.parse(m.parsed) : null })) });
};

export const onRequestPost: AdminHandler = async ({ env, data, request, waitUntil }) => {
  if (data.admin.role === 'frontdesk' && data.admin.hotel_slug) return fail(403, 'Ask a manager to resolve partner messages');
  const b = await readJson<{ id?: number; action?: string; booking?: OtaBooking }>(request);
  if (!b || !Number.isInteger(b.id)) return fail(400, 'Send { id, action }');
  const m = await env.DB.prepare('SELECT id, status FROM inbound_messages WHERE id = ?').bind(b.id).first<{ id: number; status: string }>();
  if (!m) return fail(404, 'No such message');
  if (b.action === 'ignore') {
    await env.DB.prepare("UPDATE inbound_messages SET status = 'ignored', resolved_by = ?, resolved_at = ? WHERE id = ?").bind(data.admin.email, now(), m.id).run();
    return json({ ok: true });
  }
  if (b.action !== 'apply' || !b.booking) return fail(400, 'action must be ignore or apply');
  const r = await applyOta(env, b.booking, data.admin.email);
  if (r.status === 'needs_review') return fail(400, r.note);
  await env.DB.prepare('UPDATE inbound_messages SET status = ?, booking_ref = ?, parsed = ?, resolved_by = ?, resolved_at = ?, note = NULL WHERE id = ?')
    .bind(r.status, r.booking.ref, JSON.stringify(b.booking), data.admin.email, now(), m.id)
    .run();
  waitUntil(pushTasks(env).catch((e) => console.error('push', e)));
  return json({ status: r.status, booking_ref: r.booking.ref });
};
