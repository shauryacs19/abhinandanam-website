// Records an incoming partner message, applies it if we understood it, and alerts staff.
import type { Env } from './types';
import { applyOta, type OtaBooking } from './ota';
import { alertStaff, bookingSummary } from './notify';
import { pushTasks, syncHint } from './channels';
import { addDays } from './dates';
import { sourceLabel } from './bookings';

export async function intake(
  env: Env,
  msg: { channel: string | null; message_id: string | null; received_at?: string | null; sender?: string | null; subject?: string | null; body?: string | null },
  parsed: Partial<OtaBooking>,
  missing: string[],
  waitUntil: (p: Promise<unknown>) => void,
) {
  if (msg.message_id) {
    const seen = await env.DB.prepare('SELECT id, status, booking_ref FROM inbound_messages WHERE message_id = ?').bind(msg.message_id).first<{ id: number; status: string; booking_ref: string | null }>();
    if (seen) return { id: seen.id, status: 'duplicate' as const, booking_ref: seen.booking_ref, note: 'Already received' };
  }

  let status: 'applied' | 'needs_review' | 'duplicate' = 'needs_review';
  let note: string | null = missing.length ? `Couldn't read: ${missing.join(', ')}` : null;
  let ref: string | null = null;
  if (!missing.length && parsed.channel) {
    const r = await applyOta(env, parsed as OtaBooking, `channel:${parsed.channel}`);
    status = r.status;
    if (r.status === 'needs_review') note = r.note;
    else {
      ref = r.booking.ref;
      if (r.status === 'applied') {
        const b = r.booking;
        const names = await env.DB.prepare('SELECT h.name AS hotel, r.name AS room FROM room_types r JOIN hotels h ON h.slug = r.hotel_slug WHERE r.id = ?').bind(b.room_type_id).first<{ hotel: string; room: string }>();
        waitUntil(
          (async () => {
            const hint = await syncHint(env, b.room_type_id, b.check_in, addDays(b.check_out, -1), b.source);
            const head = `${sourceLabel(b.source)} booking ${r.what}${b.overbooked ? ' — OVERBOOKED, act now' : ''}`;
            await alertStaff(env, `${head}\n${bookingSummary(b, { hotelName: names?.hotel ?? b.hotel_slug, roomName: names?.room ?? '' })}${hint ? `\n\n${hint}` : ''}`);
            await pushTasks(env);
          })().catch((e) => console.error('intake jobs', e)),
        );
      }
    }
  }
  if (status === 'needs_review') waitUntil(alertStaff(env, `Partner message needs review\n${msg.subject ?? ''}\n${note ?? ''}`));

  const row = await env.DB.prepare(
    `INSERT INTO inbound_messages (channel, message_id, received_at, sender, subject, body, parsed, status, booking_ref, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
  )
    .bind(parsed.channel ?? msg.channel, msg.message_id, msg.received_at ?? null, msg.sender ?? null, msg.subject?.slice(0, 300) ?? null, msg.body?.slice(0, 20000) ?? null, JSON.stringify(parsed), status, ref, note)
    .first<{ id: number }>();
  return { id: row?.id, status, booking_ref: ref, note };
}
