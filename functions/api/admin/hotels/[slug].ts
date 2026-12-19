// PATCH { booking_enabled?: boolean, free_cancel_hours?: number }: list / delist a hotel, set the guest cancellation window.
import type { AdminHandler } from '../../../_lib/types';
import { fail, json, now, readJson } from '../../../_lib/http';
import { canManage } from '../../../_lib/perm';
import { auditStmt } from '../../../_lib/audit';
import { razorpayReady } from '../../../_lib/payments';

export const onRequestPatch: AdminHandler = async ({ env, data, params, request }) => {
  const slug = String(params.slug);
  const body = await readJson<{ booking_enabled?: unknown; free_cancel_hours?: unknown; payment_mode?: unknown; deposit_pct?: unknown }>(request);
  if (!body) return fail(400, 'Send JSON');
  if ('booking_enabled' in body && typeof body.booking_enabled !== 'boolean') return fail(400, 'booking_enabled must be true or false');
  if ('free_cancel_hours' in body && !(Number.isInteger(body.free_cancel_hours) && (body.free_cancel_hours as number) >= 0 && (body.free_cancel_hours as number) <= 720)) {
    return fail(400, 'Cancellation window must be 0–720 hours');
  }
  if ('payment_mode' in body && !['pay_at_hotel', 'full', 'deposit'].includes(body.payment_mode as string)) return fail(400, 'Unknown payment option');
  if ('payment_mode' in body && body.payment_mode !== 'pay_at_hotel' && !razorpayReady(env)) return fail(400, 'Online payment needs Razorpay keys first (BOOKING-SETUP.md → Online payments)');
  if ('deposit_pct' in body && !(Number.isInteger(body.deposit_pct) && (body.deposit_pct as number) >= 1 && (body.deposit_pct as number) <= 100)) return fail(400, 'Deposit must be 1–100 %');
  if (!canManage(data.admin, slug)) return fail(403, 'You cannot change this hotel');

  const hotel = await env.DB.prepare('SELECT booking_enabled, free_cancel_hours, payment_mode, deposit_pct FROM hotels WHERE slug = ?').bind(slug).first<{ booking_enabled: number; free_cancel_hours: number; payment_mode: string; deposit_pct: number }>();
  if (!hotel) return fail(404, 'No such hotel');
  const next = {
    booking_enabled: 'booking_enabled' in body ? (body.booking_enabled ? 1 : 0) : hotel.booking_enabled,
    free_cancel_hours: 'free_cancel_hours' in body ? (body.free_cancel_hours as number) : hotel.free_cancel_hours,
    payment_mode: 'payment_mode' in body ? (body.payment_mode as string) : hotel.payment_mode,
    deposit_pct: 'deposit_pct' in body ? (body.deposit_pct as number) : hotel.deposit_pct,
  };
  const stmts = [];
  if (next.booking_enabled !== hotel.booking_enabled) stmts.push(auditStmt(env, data.admin.email, 'hotel.booking_enabled', `hotel:${slug}`, { from: !!hotel.booking_enabled, to: !!next.booking_enabled }));
  if (next.free_cancel_hours !== hotel.free_cancel_hours) stmts.push(auditStmt(env, data.admin.email, 'hotel.free_cancel_hours', `hotel:${slug}`, { from: hotel.free_cancel_hours, to: next.free_cancel_hours }));
  if (next.payment_mode !== hotel.payment_mode || next.deposit_pct !== hotel.deposit_pct) {
    stmts.push(auditStmt(env, data.admin.email, 'hotel.payment', `hotel:${slug}`, { from: { mode: hotel.payment_mode, pct: hotel.deposit_pct }, to: { mode: next.payment_mode, pct: next.deposit_pct } }));
  }
  if (stmts.length) {
    await env.DB.batch([
      env.DB.prepare('UPDATE hotels SET booking_enabled = ?, free_cancel_hours = ?, payment_mode = ?, deposit_pct = ?, updated_at = ? WHERE slug = ?').bind(
        next.booking_enabled, next.free_cancel_hours, next.payment_mode, next.deposit_pct, now(), slug,
      ),
      ...stmts,
    ]);
  }
  return json({ slug, ...next, booking_enabled: !!next.booking_enabled });
};
