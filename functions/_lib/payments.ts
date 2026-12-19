// Razorpay online payments: orders, signature checks, refunds, and the held → confirmed booking lifecycle.
// Docs: razorpay.com/docs/payments/server-integration/  ·  razorpay.com/docs/webhooks/
//
// Flow: guest confirms → booking 'held' (rooms reserved ~15 min) + Razorpay order → Razorpay Checkout →
//   (a) the page posts the signed result to /api/bookings/:ref/pay, and/or
//   (b) Razorpay calls /api/payments/razorpay (webhook, works even if the guest closed the page)
// Either one marks it paid and confirms it; the other is then a no-op. Unpaid holds expire and free the rooms.
import type { BookingRow, Env } from './types';
import { now } from './http';
import { getBooking, occupyStmts, overbookedStmt, runBatch, sha256 } from './inventory';
import { stayTaskStmt, pushTasks, syncHint } from './channels';
import { alertStaff, bookingSummary, guestEmail, rupees, sendEmail } from './notify';
import { addDays } from './dates';

export const HOLD_MINUTES = 15;

export const razorpayReady = (env: Env) => !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

const auth = (env: Env) => 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);

async function rzp<T>(env: Env, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: auth(env), 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
  if (!res.ok) throw new Error(`Razorpay: ${data.error?.description ?? `HTTP ${res.status}`}`);
  return data;
}

export const createOrder = (env: Env, o: { rupees: number; receipt: string; notes: Record<string, string> }) =>
  rzp<{ id: string; amount: number; currency: string; status: string }>(env, 'orders', { amount: o.rupees * 100, currency: 'INR', receipt: o.receipt, notes: o.notes });

export const refundPayment = (env: Env, paymentId: string, rupees: number, notes: Record<string, string>) =>
  rzp<{ id: string; amount: number; status: string }>(env, `payments/${encodeURIComponent(paymentId)}/refund`, { amount: rupees * 100, speed: 'normal', notes });

async function hmacHex(secret: string, msg: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
/** Constant-time comparison of two strings (via hashing, so lengths don't leak) */
async function same(a: string, b: string) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

/** Checkout success handler: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret) */
export const verifyCheckout = async (env: Env, orderId: string, paymentId: string, signature: string) =>
  !!env.RAZORPAY_KEY_SECRET && (await same(await hmacHex(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature));

/** Webhook: X-Razorpay-Signature = HMAC_SHA256(raw body, webhook secret) */
export const verifyWebhook = async (env: Env, rawBody: string, signature: string) =>
  !!env.RAZORPAY_WEBHOOK_SECRET && (await same(await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature));

/** Releases website holds whose payment time ran out (called on every availability check and booking) */
export async function expireHolds(env: Env) {
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE status = 'held' AND hold_expires_at < ? LIMIT 25").bind(now()).all<BookingRow>();
  if (!results.length) return 0;
  const stmts: D1PreparedStatement[] = [];
  for (const b of results) {
    stmts.push(
      env.DB.prepare(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = ?, cancel_reason = 'Payment not completed in time',
           payment_status = CASE WHEN payment_status = 'pending' THEN 'failed' ELSE payment_status END, updated_at = ?
         WHERE id = ? AND status = 'held'`,
      ).bind(now(), now(), b.id),
      ...occupyStmts(env, b, -1), // never announced to partners, so no partner task
    );
  }
  await env.DB.batch(stmts);
  return results.length;
}

/** Amount to take online for a total, by the hotel's payment mode */
export const dueOnline = (mode: string, pct: number, total: number) => (mode === 'full' ? total : mode === 'deposit' ? Math.max(1, Math.ceil((total * pct) / 100)) : 0);

/**
 * Records a successful payment and confirms the booking. Safe to call twice (checkout callback + webhook).
 * If the hold had already expired, the booking is reinstated (flagged overbooked if its room was resold).
 */
export async function markPaid(env: Env, ref: string, paymentId: string, rupees: number) {
  const b = await getBooking(env, ref);
  if (!b) return null;
  if (b.payment_status === 'paid' || b.payment_status === 'refunded' || b.payment_status === 'partly_refunded') return { booking: b, confirmedNow: false };

  const pay = env.DB.prepare("UPDATE bookings SET payment_status = 'paid', paid_amount = ?, razorpay_payment_id = ?, updated_at = ? WHERE id = ?").bind(rupees, paymentId, now(), b.id);
  if (b.status === 'held') {
    // Atomic: only the first caller flips held → confirmed
    const r = await env.DB.batch([
      pay,
      env.DB.prepare("UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL WHERE id = ? AND status = 'held'").bind(b.id),
      stayTaskStmt(env, b, `New website booking ${b.ref} (paid)`, b.ref, 'website'),
      overbookedStmt(env, b.ref),
    ]);
    return { booking: (await getBooking(env, ref))!, confirmedNow: (r[1].meta.changes ?? 0) > 0 };
  }
  if (b.status === 'cancelled' && b.cancel_reason === 'Payment not completed in time') {
    // Paid after the hold ran out: take the rooms back regardless and let staff sort out any clash
    await runBatch(env, [
      pay,
      env.DB.prepare("UPDATE bookings SET status = 'confirmed', cancelled_at = NULL, cancel_reason = NULL, hold_expires_at = NULL WHERE id = ?").bind(b.id),
      ...occupyStmts(env, b, 1),
      overbookedStmt(env, b.ref),
      stayTaskStmt(env, b, `New website booking ${b.ref} (paid late)`, b.ref, 'website'),
    ]);
    return { booking: (await getBooking(env, ref))!, confirmedNow: true };
  }
  await pay.run();
  return { booking: (await getBooking(env, ref))!, confirmedNow: false };
}

/** Staff alert, guest email and partner push once a website booking is confirmed */
export async function afterWebsiteBooking(env: Env, b: BookingRow, origin: string, token?: string | null) {
  const x = await env.DB.prepare('SELECT h.name AS hotel, h.phone, r.name AS room FROM room_types r JOIN hotels h ON h.slug = r.hotel_slug WHERE r.id = ?')
    .bind(b.room_type_id)
    .first<{ hotel: string; phone: string | null; room: string }>();
  const tok = token ?? (await env.DB.prepare('SELECT pending_token FROM bookings WHERE id = ?').bind(b.id).first<{ pending_token: string | null }>())?.pending_token;
  const site = env.SITE_URL || origin;
  const ctx = { hotelName: x?.hotel ?? b.hotel_slug, roomName: x?.room ?? '', hotelPhone: x?.phone ?? undefined, manageUrl: tok ? `${site}/booking/?ref=${b.ref}&t=${tok}` : undefined };
  const hint = await syncHint(env, b.room_type_id, b.check_in, addDays(b.check_out, -1));
  const paid = b.paid_amount ? `\nPaid online ${rupees(b.paid_amount)} (Razorpay ${b.razorpay_payment_id ?? ''})` : '';
  await alertStaff(env, `New website booking ${b.ref}${b.overbooked ? ' — OVERBOOKED, act now' : ''}\n${bookingSummary(b, ctx)}${paid}${hint ? `\n\n${hint}` : ''}`);
  if (b.guest_email) {
    const m = guestEmail(b, ctx, 'confirmed');
    await sendEmail(env, b.guest_email, m.subject, m.html);
  }
  await env.DB.prepare('UPDATE bookings SET pending_token = NULL WHERE id = ?').bind(b.id).run();
  await pushTasks(env);
}

/** Refunds up to the paid amount; records it. Returns the refunded rupees, or throws. */
export async function refundBooking(env: Env, b: BookingRow, rupeesWanted: number, actor: string) {
  const left = b.paid_amount - b.refunded_amount;
  const amount = Math.min(Math.max(0, Math.floor(rupeesWanted)), left);
  if (!amount || !b.razorpay_payment_id) return 0;
  const r = await refundPayment(env, b.razorpay_payment_id, amount, { booking: b.ref, by: actor });
  const total = b.refunded_amount + amount;
  await env.DB.batch([
    env.DB.prepare('UPDATE bookings SET refunded_amount = ?, payment_status = ?, updated_at = ? WHERE id = ?').bind(total, total >= b.paid_amount ? 'refunded' : 'partly_refunded', now(), b.id),
    env.DB.prepare("INSERT OR IGNORE INTO payment_events (event_id, event, booking_ref, payment_id, amount, payload) VALUES (?, 'refund.created', ?, ?, ?, ?)").bind(`refund:${r.id}`, b.ref, b.razorpay_payment_id, amount, JSON.stringify({ refund: r.id, by: actor })),
  ]);
  return amount;
}
