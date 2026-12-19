import { expireHolds } from '../../_lib/payments';
// GET /api/admin/today?hotel= — front-desk overview: arrivals, departures, in house, and what needs attention.
import type { AdminHandler } from '../../_lib/types';
import { fail, json } from '../../_lib/http';
import { todayIST } from '../../_lib/dates';
import { canView } from '../../_lib/perm';
import { openTaskGroups } from '../../_lib/channels';

export const onRequestGet: AdminHandler = async ({ env, data, request }) => {
  await expireHolds(env);
  const a = data.admin;
  const hotel = new URL(request.url).searchParams.get('hotel') || a.hotel_slug || null;
  if (hotel && !canView(a, hotel)) return fail(403, 'Not your hotel');
  const day = todayIST();
  const h = hotel ? 'AND b.hotel_slug = ?2' : 'AND ?2 IS NULL';
  const sel = `SELECT b.ref, b.source, b.ota_ref, b.status, b.hotel_slug, h.name AS hotel_name, r.name AS room_name, b.rooms, b.check_in, b.check_out,
      b.adults, b.children, b.guest_name, b.guest_phone, b.amount, b.overbooked, b.notes
    FROM bookings b JOIN room_types r ON r.id = b.room_type_id JOIN hotels h ON h.slug = b.hotel_slug`;
  const [arrivals, departures, inHouse, overbooked, review] = await env.DB.batch([
    env.DB.prepare(`${sel} WHERE b.check_in = ?1 AND b.status IN ('confirmed','held','checked-in','no-show') ${h} ORDER BY h.sort_order, b.guest_name`).bind(day, hotel),
    env.DB.prepare(`${sel} WHERE b.check_out = ?1 AND b.status IN ('checked-in','checked-out','confirmed') ${h} ORDER BY h.sort_order, b.guest_name`).bind(day, hotel),
    env.DB.prepare(`SELECT COUNT(*) AS bookings, COALESCE(SUM(b.rooms),0) AS rooms FROM bookings b WHERE b.check_in <= ?1 AND b.check_out > ?1 AND b.status IN ('confirmed','checked-in') ${h}`).bind(day, hotel),
    env.DB.prepare(`${sel} WHERE b.overbooked = 1 AND b.check_out > ?1 AND b.status IN ('confirmed','held','checked-in') ${h} ORDER BY b.check_in`).bind(day, hotel),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM inbound_messages WHERE status = 'needs_review' AND ?1 = ?1 AND (?2 IS NULL OR ?2 = ?2)`).bind(day, hotel),
  ]);
  const groups = await openTaskGroups(env, { hotel });
  return json({
    today: day,
    arrivals: arrivals.results,
    departures: departures.results,
    in_house: inHouse.results[0],
    overbooked: overbooked.results,
    sync_todo: groups.filter((g) => g.channel.mode === 'manual').length,
    sync_failed: groups.filter((g) => g.status === 'failed').length,
    oldest_todo: groups.filter((g) => g.channel.mode === 'manual')[0]?.oldest ?? null,
    needs_review: (review.results[0] as { n: number }).n,
  });
};
