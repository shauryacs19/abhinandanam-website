// POST /api/channels/booking — structured booking event from a channel manager or partner API.
// Body (JSON): { event_id?, channel, action: "new"|"modify"|"cancel", ota_ref, hotel_code?|hotel_name?|hotel_slug?,
//   room_code?|room_name?|room_type_id?, check_in, check_out, rooms, adults, children, guest_name, guest_phone, guest_email, amount, notes }
import type { Env } from '../../_lib/types';
import { fail, json, readJson } from '../../_lib/http';
import type { OtaBooking } from '../../_lib/ota';
import { intake } from '../../_lib/intake';

export const onRequestPost: PagesFunction<Env> = async ({ env, request, waitUntil }) => {
  const b = await readJson<OtaBooking & { event_id?: string }>(request);
  if (!b || typeof b.channel !== 'string') return fail(400, 'Send JSON with channel, action, ota_ref, dates and room');
  const ch = await env.DB.prepare('SELECT code FROM channels WHERE code = ?').bind(b.channel).first();
  if (!ch) return fail(400, `Unknown channel "${b.channel}"`);
  if (!['new', 'modify', 'cancel'].includes(b.action)) return fail(400, 'action must be new, modify or cancel');
  const missing = b.ota_ref ? [] : ['booking ID'];
  const r = await intake(env, { channel: b.channel, message_id: b.event_id ? `${b.channel}:${b.event_id}` : null, subject: `${b.channel} ${b.action} ${b.ota_ref ?? ''}`, body: JSON.stringify(b) }, b, missing, waitUntil);
  return json(r, r.status === 'needs_review' ? 202 : 200);
};
