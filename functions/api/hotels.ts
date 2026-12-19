// Public: which hotels and room types can be booked on the website right now.
// A room type is sellable when it and its hotel are switched on and it has rooms beyond the web buffer.
import type { Env } from '../_lib/types';
import { json } from '../_lib/http';

type Row = { slug: string; name: string; check_in: string | null; check_out: string | null; room_id: number | null; room_name: string | null; max_guests: number | null };

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT h.slug, h.name, h.check_in, h.check_out, r.id AS room_id, r.name AS room_name, r.max_guests
       FROM hotels h
       LEFT JOIN room_types r ON r.hotel_slug = h.slug AND r.booking_enabled = 1 AND r.total_rooms > r.web_buffer
      WHERE h.booking_enabled = 1
      ORDER BY h.sort_order, r.sort_order`,
  ).all<Row>();

  const hotels = new Map<string, { slug: string; name: string; checkIn: string | null; checkOut: string | null; rooms: { id: number; name: string; maxGuests: number | null }[] }>();
  for (const r of results) {
    if (!hotels.has(r.slug)) hotels.set(r.slug, { slug: r.slug, name: r.name, checkIn: r.check_in, checkOut: r.check_out, rooms: [] });
    if (r.room_id !== null) hotels.get(r.slug)!.rooms.push({ id: r.room_id, name: r.room_name!, maxGuests: r.max_guests });
  }
  const list = [...hotels.values()].filter((h) => h.rooms.length > 0);
  return new Response(JSON.stringify({ hotels: list }), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
};
