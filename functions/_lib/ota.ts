// Incoming partner bookings (MakeMyTrip, Goibibo, Booking.com, …): match hotel + room, then create, change or
// cancel the booking here. Partner bookings are facts: they are never refused, only flagged if they oversell.
// Anything we can't match with confidence goes to the admin "Needs review" list instead of being guessed.
import type { BookingRow, Env } from './types';
import { isActive } from './types';
import { isDay } from './dates';
import { changeStay, cleanEmail, cleanPhone, cleanText, createBooking, setStatus } from './bookings';
import { auditStmt } from './audit';

export type OtaBooking = {
  channel: string;
  ota_ref: string;
  action: 'new' | 'modify' | 'cancel';
  hotel_slug?: string | null;
  hotel_name?: string | null;
  hotel_code?: string | null;
  room_type_id?: number | null;
  room_name?: string | null;
  room_code?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  rooms?: number | null;
  adults?: number | null;
  children?: number | null;
  guest_name?: string | null;
  guest_phone?: string | null;
  guest_email?: string | null;
  amount?: number | null;
  notes?: string | null;
};

export type ApplyResult =
  | { status: 'applied'; booking: BookingRow; what: 'created' | 'changed' | 'cancelled' | 'unchanged' }
  | { status: 'duplicate'; booking: BookingRow }
  | { status: 'needs_review'; note: string };

const norm = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

async function matchHotel(env: Env, o: OtaBooking): Promise<string | null> {
  if (o.hotel_slug) {
    const h = await env.DB.prepare('SELECT slug FROM hotels WHERE slug = ?').bind(o.hotel_slug).first<{ slug: string }>();
    if (h) return h.slug;
  }
  const { results: maps } = await env.DB.prepare('SELECT hotel_slug, external_name, external_code FROM channel_hotels WHERE channel = ?').bind(o.channel).all<{ hotel_slug: string; external_name: string | null; external_code: string | null }>();
  if (o.hotel_code) {
    const m = maps.find((x) => x.external_code && x.external_code === o.hotel_code);
    if (m) return m.hotel_slug;
  }
  if (!o.hotel_name) return null;
  const n = norm(o.hotel_name);
  const m = maps.find((x) => x.external_name && norm(x.external_name) === n);
  if (m) return m.hotel_slug;
  const { results: hotels } = await env.DB.prepare('SELECT slug, name FROM hotels').all<{ slug: string; name: string }>();
  const exact = hotels.filter((h) => norm(h.name) === n);
  if (exact.length === 1) return exact[0].slug;
  // "Hotel Abhinandanam, Indore" contains "hotel abhinandanam"; pick the longest name contained, only if unique
  const contained = hotels.filter((h) => n.includes(norm(h.name))).sort((a, b) => b.name.length - a.name.length);
  if (contained.length && (contained.length === 1 || norm(contained[0].name).length > norm(contained[1].name).length)) return contained[0].slug;
  return null;
}

async function matchRoom(env: Env, o: OtaBooking, hotel: string): Promise<number | null> {
  const { results: rooms } = await env.DB.prepare('SELECT id, name FROM room_types WHERE hotel_slug = ?').bind(hotel).all<{ id: number; name: string }>();
  if (o.room_type_id && rooms.some((r) => r.id === o.room_type_id)) return o.room_type_id;
  const { results: maps } = await env.DB.prepare(
    'SELECT m.room_type_id, m.external_name, m.external_code FROM channel_rooms m JOIN room_types r ON r.id = m.room_type_id WHERE m.channel = ? AND r.hotel_slug = ?',
  )
    .bind(o.channel, hotel)
    .all<{ room_type_id: number; external_name: string | null; external_code: string | null }>();
  if (o.room_code) {
    const m = maps.find((x) => x.external_code === o.room_code);
    if (m) return m.room_type_id;
  }
  if (!o.room_name) return null;
  const n = norm(o.room_name);
  const m = maps.find((x) => x.external_name && norm(x.external_name) === n);
  if (m) return m.room_type_id;
  const exact = rooms.filter((r) => norm(r.name) === n);
  if (exact.length === 1) return exact[0].id;
  // "Executive Room with Breakfast" → "Executive Room": the longest of our names it starts with, if unique
  const prefix = rooms.filter((r) => n.startsWith(norm(r.name))).sort((a, b) => b.name.length - a.name.length);
  if (prefix.length && (prefix.length === 1 || prefix[0].name.length > prefix[1].name.length)) return prefix[0].id;
  return null;
}

export async function applyOta(env: Env, o: OtaBooking, actor: string): Promise<ApplyResult> {
  const ref = cleanText(o.ota_ref, 60);
  if (!ref) return { status: 'needs_review', note: 'No partner booking ID found' };
  const existing = await env.DB.prepare('SELECT * FROM bookings WHERE source = ? AND ota_ref = ?').bind(o.channel, ref).first<BookingRow>();
  const audit = (b: { ref: string; hotel_slug: string }, action: string) => auditStmt(env, actor, action, `booking:${b.ref}`, { hotel: b.hotel_slug, channel: o.channel, ota_ref: ref });

  if (o.action === 'cancel') {
    if (!existing) return { status: 'needs_review', note: `Cancellation for ${ref}, but that booking isn't in our system` };
    if (!isActive(existing.status)) return { status: 'duplicate', booking: existing };
    const b = await setStatus(env, existing, 'cancelled', actor, { reason: `Cancelled on ${o.channel}`, guard: 'none', extra: [audit(existing, 'booking.cancel')] });
    return { status: 'applied', booking: b, what: 'cancelled' };
  }

  const hotel = existing?.hotel_slug ?? (await matchHotel(env, o));
  if (!hotel) return { status: 'needs_review', note: `Couldn't tell which hotel "${o.hotel_name ?? o.hotel_code ?? '?'}" is. Set the partner's hotel name under Channels.` };
  const roomId = o.room_name || o.room_code || o.room_type_id ? await matchRoom(env, o, hotel) : existing?.room_type_id ?? null;
  if (!roomId) return { status: 'needs_review', note: `Couldn't match room "${o.room_name ?? o.room_code ?? '?'}". Set the partner's room names under Channels.` };
  if (!isDay(o.check_in) || !isDay(o.check_out) || o.check_out <= o.check_in) return { status: 'needs_review', note: 'Check-in / check-out dates missing or unclear' };
  const rooms = o.rooms && o.rooms > 0 && o.rooms <= 50 ? Math.floor(o.rooms) : 1;
  const adults = o.adults && o.adults > 0 ? Math.floor(o.adults) : 1;
  const children = o.children && o.children > 0 ? Math.floor(o.children) : 0;
  const amount = typeof o.amount === 'number' && o.amount >= 0 ? Math.round(o.amount) : null;

  if (existing) {
    if (o.action === 'new' && existing.check_in === o.check_in && existing.check_out === o.check_out && existing.room_type_id === roomId && existing.rooms === rooms) {
      return { status: 'duplicate', booking: existing };
    }
    if (!isActive(existing.status)) return { status: 'needs_review', note: `Change for ${ref}, but our copy is ${existing.status}` };
    const b = await changeStay(
      env, existing, { room_type_id: roomId, check_in: o.check_in, check_out: o.check_out, rooms }, 'none',
      { adults, children, ...(amount !== null ? { amount } : {}) },
      [audit(existing, 'booking.modify')],
    );
    return { status: 'applied', booking: b, what: 'changed' };
  }

  if (o.action === 'modify') {
    // A change for a booking we never saw: take it as new, it's the partner's current truth
  }
  const b = await createBooking(
    env,
    {
      hotel_slug: hotel, room_type_id: roomId, check_in: o.check_in, check_out: o.check_out, rooms, adults, children,
      source: o.channel, ota_ref: ref, guest_name: cleanText(o.guest_name, 100) ?? `${o.channel.toUpperCase()} guest`,
      guest_phone: cleanPhone(o.guest_phone), guest_email: cleanEmail(o.guest_email), amount, notes: cleanText(o.notes, 500), created_by: actor,
    },
    'none',
    [auditStmt(env, actor, 'booking.create', `channel:${o.channel}`, { hotel, ota_ref: ref })],
  );
  return { status: 'applied', booking: b, what: 'created' };
}

// ── Email parsing ──────────────────────────────────────────────────────────────
// Partner emails differ by partner and change over time. This reads the common "Label: value" layout.
// Every value it can't find makes the email go to review; staff fix it there and add the booking in one click.

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/** "12 Jan 2027", "Sat, 12 Jan '27", "12-01-2027", "2027-01-12", "Jan 12, 2027" → "2027-01-12" */
export function parseDate(s: string | undefined): string | null {
  if (!s) return null;
  const t = s.trim();
  let m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = t.match(/(\d{1,2})(?:st|nd|rd|th)?[\s\-/.]+([A-Za-z]{3,9})[\s\-/.,']+(\d{2,4})/);
  if (m && mon(m[2])) return ymd(year(m[3]), mon(m[2])!, +m[1]);
  m = t.match(/([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m && mon(m[1])) return ymd(+m[3], mon(m[1])!, +m[2]);
  m = t.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/); // Indian order: day first
  if (m) return ymd(year(m[3]), +m[2], +m[1]);
  return null;
}
const mon = (s: string): number | undefined => MONTHS[s.slice(0, 4).toLowerCase()] ?? MONTHS[s.slice(0, 3).toLowerCase()];
const year = (y: string) => (y.length === 2 ? 2000 + +y : +y);
const ymd = (y: number, mo: number, d: number) => {
  const s = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isDay(s) ? s : null;
};

const SENDERS: [RegExp, string][] = [
  [/goibibo/i, 'goibibo'],
  [/makemytrip|go-mmt|mmt\.com|ingo/i, 'mmt'],
  [/booking\.com/i, 'booking_com'],
  [/agoda/i, 'agoda'],
  [/expedia/i, 'expedia'],
  [/cleartrip/i, 'cleartrip'],
  [/airbnb/i, 'airbnb'],
];

export function channelFromSender(sender: string, subject = ''): string | null {
  for (const [re, code] of SENDERS) if (re.test(sender)) return code;
  for (const [re, code] of SENDERS) if (re.test(subject)) return code;
  return null;
}

/** Value after the first matching label, on the same line or the next non-empty one */
function field(lines: string[], labels: RegExp): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(new RegExp(`^\\s*(?:${labels.source})\\s*[:\\-–|]?\\s*(.*)$`, 'i'));
    if (!m) continue;
    const v = m[1].trim();
    if (v) return v;
    const next = lines.slice(i + 1).find((l) => l.trim());
    if (next) return next.trim();
  }
  return undefined;
}

const num = (s: string | undefined) => {
  const m = s?.replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};

export function parseOtaEmail(e: { sender: string; subject: string; body: string }): { parsed: Partial<OtaBooking>; missing: string[] } {
  const channel = channelFromSender(e.sender, e.subject);
  const text = `${e.subject}\n${e.body}`.replace(/\r/g, '').replace(/[ \t]+/g, ' ');
  const lines = text.split('\n');
  const subj = e.subject.toLowerCase();
  const action: OtaBooking['action'] = /cancel/.test(subj) ? 'cancel' : /modif|amend|change/.test(subj) ? 'modify' : 'new';

  const ota_ref =
    field(lines, /booking\s*(?:id|no\.?|number|ref(?:erence)?)|confirmation\s*(?:no\.?|number|id)|reservation\s*(?:id|no\.?|number)|bkg\s*id/)?.match(/[A-Z0-9][A-Z0-9-]{4,}/i)?.[0] ??
    e.subject.match(/\b([A-Z]{1,4}\d{6,}|\d{8,})\b/)?.[1];
  const ci = parseDate(field(lines, /check[\s-]*in(?:\s*date)?|arrival(?:\s*date)?/));
  const co = parseDate(field(lines, /check[\s-]*out(?:\s*date)?|departure(?:\s*date)?/));
  const hotel_name = field(lines, /hotel\s*name|property\s*name|property|hotel/);
  const room_name = field(lines, /room\s*(?:type|category|name)|room/);
  const rooms = num(field(lines, /no\.?\s*of\s*rooms|number\s*of\s*rooms|rooms|room\s*count/));
  const adults = num(field(lines, /no\.?\s*of\s*adults|adults?/));
  const children = num(field(lines, /no\.?\s*of\s*child(?:ren)?|child(?:ren)?|kids/));
  const guest_name = field(lines, /guest\s*name|primary\s*guest|lead\s*guest|customer\s*name|name\s*of\s*guest/);
  const guest_phone = field(lines, /guest\s*(?:phone|mobile|contact)|mobile(?:\s*no\.?)?|phone(?:\s*no\.?)?|contact\s*(?:no\.?|number)/);
  const guest_email = field(lines, /guest\s*email|e-?mail(?:\s*id)?/)?.match(/[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/)?.[0];
  const amount = num(field(lines, /total\s*(?:amount|price|payable)|net\s*(?:amount|payable)|amount\s*payable|booking\s*amount|grand\s*total|total/));

  const parsed: Partial<OtaBooking> = {
    channel: channel ?? undefined, action, ota_ref, check_in: ci, check_out: co, hotel_name, room_name: room_name?.slice(0, 120),
    rooms, adults, children, guest_name: guest_name?.slice(0, 100), guest_phone, guest_email, amount,
  };
  const missing: string[] = [];
  if (!channel) missing.push('partner');
  if (!ota_ref) missing.push('booking ID');
  if (action !== 'cancel') {
    if (!ci) missing.push('check-in');
    if (!co) missing.push('check-out');
    if (!hotel_name) missing.push('hotel');
    if (!room_name) missing.push('room type');
  }
  return { parsed, missing };
}
