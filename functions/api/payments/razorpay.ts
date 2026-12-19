// POST /api/payments/razorpay — Razorpay webhook (Dashboard → Webhooks: this URL, secret = RAZORPAY_WEBHOOK_SECRET,
// events: payment.captured, order.paid, payment.failed, refund.processed). Confirms paid bookings even when the
// guest closed the page before returning.
import type { Env } from '../../_lib/types';
import { fail, json } from '../../_lib/http';
import { afterWebsiteBooking, markPaid, verifyWebhook } from '../../_lib/payments';
import { alertStaff } from '../../_lib/notify';

type Entity = { id: string; order_id?: string; payment_id?: string; amount: number; status?: string; notes?: Record<string, string> };
type Hook = { event: string; payload: { payment?: { entity: Entity }; order?: { entity: Entity }; refund?: { entity: Entity } } };

export const onRequestPost: PagesFunction<Env> = async ({ env, request, waitUntil }) => {
  const raw = await request.text();
  if (!(await verifyWebhook(env, raw, request.headers.get('x-razorpay-signature') ?? ''))) return fail(401, 'Bad signature');
  const hook = JSON.parse(raw) as Hook;
  const eventId = request.headers.get('x-razorpay-event-id') ?? `${hook.event}:${hook.payload.payment?.entity.id ?? hook.payload.refund?.entity.id ?? ''}`;
  const pay = hook.payload.payment?.entity;
  const orderId = pay?.order_id ?? hook.payload.order?.entity.id;
  const b = orderId ? await env.DB.prepare('SELECT ref, amount_due_online FROM bookings WHERE razorpay_order_id = ?').bind(orderId).first<{ ref: string; amount_due_online: number | null }>() : null;

  const ins = await env.DB.prepare('INSERT OR IGNORE INTO payment_events (event_id, event, booking_ref, payment_id, amount, payload) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(eventId, hook.event, b?.ref ?? null, pay?.id ?? hook.payload.refund?.entity.payment_id ?? null, Math.round((pay?.amount ?? hook.payload.refund?.entity.amount ?? 0) / 100), raw.slice(0, 8000))
    .run();
  if (!ins.meta.changes) return json({ ok: true, duplicate: true });

  if ((hook.event === 'payment.captured' || hook.event === 'order.paid') && pay && b) {
    const r = await markPaid(env, b.ref, pay.id, Math.round(pay.amount / 100));
    if (r?.confirmedNow) waitUntil(afterWebsiteBooking(env, r.booking, new URL(request.url).origin).catch((e) => console.error('webhook jobs', e)));
  } else if ((hook.event === 'payment.captured' || hook.event === 'order.paid') && pay && !b) {
    waitUntil(alertStaff(env, `Razorpay payment ${pay.id} (₹${pay.amount / 100}) has no matching booking. Check the Razorpay dashboard.`));
  }
  return json({ ok: true });
};
