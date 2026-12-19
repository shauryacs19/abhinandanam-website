// Guest emails (Resend) and staff alerts (Telegram + email). All optional: with no keys set, nothing is sent
// and bookings still work. Failures are logged, never shown to the guest.
import type { BookingRow, Env } from './types';
import { fmtDay } from './dates';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export const rupees = (n: number | null) => (n === null ? '—' : `₹${n.toLocaleString('en-IN')}`);

export async function sendEmail(env: Env, to: string | string[], subject: string, html: string) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return;
  const list = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!list.length) return;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: list, subject, html }),
    });
    if (!res.ok) console.error('email failed', res.status, await res.text());
  } catch (e) {
    console.error('email failed', e);
  }
}

export async function alertStaff(env: Env, text: string) {
  const jobs: Promise<unknown>[] = [];
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    jobs.push(
      fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
      }).catch((e) => console.error('telegram failed', e)),
    );
  }
  if (env.STAFF_EMAILS) {
    const [subject, ...rest] = text.split('\n');
    jobs.push(sendEmail(env, env.STAFF_EMAILS.split(',').map((s) => s.trim()), subject, `<pre style="font:14px/1.5 system-ui,sans-serif;white-space:pre-wrap">${esc([subject, ...rest].join('\n'))}</pre>`));
  }
  await Promise.all(jobs);
}

type Ctx = { hotelName: string; roomName: string; manageUrl?: string; hotelPhone?: string };

export function bookingSummary(b: BookingRow, c: Ctx) {
  return [
    `${b.ref} · ${c.hotelName}`,
    `${c.roomName} × ${b.rooms}`,
    `${fmtDay(b.check_in)} → ${fmtDay(b.check_out)}`,
    `${b.adults} adult${b.adults === 1 ? '' : 's'}${b.children ? `, ${b.children} child${b.children === 1 ? '' : 'ren'}` : ''}`,
    `${b.guest_name}${b.guest_phone ? ` · ${b.guest_phone}` : ''}${b.guest_email ? ` · ${b.guest_email}` : ''}`,
    `Total ${rupees(b.amount)} (pay at hotel)`,
  ].join('\n');
}

export function guestEmail(b: BookingRow, c: Ctx, kind: 'confirmed' | 'cancelled') {
  const rows: [string, string][] = [
    ['Booking code', b.ref],
    ['Hotel', c.hotelName],
    ['Room', `${c.roomName} × ${b.rooms}`],
    ['Check-in', fmtDay(b.check_in)],
    ['Check-out', fmtDay(b.check_out)],
    ['Guests', `${b.adults} adult${b.adults === 1 ? '' : 's'}${b.children ? `, ${b.children} child${b.children === 1 ? '' : 'ren'}` : ''}`],
    ['Total', `${rupees(b.amount)} incl. taxes, pay at the hotel`],
  ];
  const head = kind === 'confirmed' ? `Your stay at ${c.hotelName} is confirmed` : `Your booking ${b.ref} is cancelled`;
  const html = `<div style="font:15px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;color:#181512;max-width:560px">
<h1 style="font:600 22px Georgia,serif;margin:0 0 12px">${esc(head)}</h1>
<p>Dear ${esc(b.guest_name)},</p>
<p>${kind === 'confirmed' ? 'Thank you for booking with us. Here are your details:' : 'As requested, this booking has been cancelled. No charge applies.'}</p>
<table style="border-collapse:collapse;width:100%">${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:#57625C;width:40%">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`).join('')}</table>
${kind === 'confirmed' && c.manageUrl ? `<p style="margin-top:18px"><a href="${esc(c.manageUrl)}" style="background:#26221E;color:#ECDEC4;padding:10px 16px;border-radius:4px;text-decoration:none">View or cancel your booking</a></p>` : ''}
${c.hotelPhone ? `<p>Questions? Call the front desk: <a href="tel:${esc(c.hotelPhone)}">${esc(c.hotelPhone)}</a></p>` : ''}
<p style="color:#57625C;font-size:13px">Abhinandanam Hospitality Pvt. Ltd., Indore</p></div>`;
  return { subject: kind === 'confirmed' ? `Booking confirmed: ${b.ref} · ${c.hotelName}` : `Booking cancelled: ${b.ref}`, html };
}
