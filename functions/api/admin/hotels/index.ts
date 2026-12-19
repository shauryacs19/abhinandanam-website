// Hotels + room types the signed-in admin may see, with their booking switches.
import type { AdminHandler } from '../../../_lib/types';
import { json } from '../../../_lib/http';
import { canManage, canView } from '../../../_lib/perm';

type HotelRow = { slug: string; name: string; booking_enabled: number; check_in: string | null; check_out: string | null; free_cancel_hours: number; payment_mode: string; deposit_pct: number; updated_at: string };
type RoomRow = {
  id: number; hotel_slug: string; name: string; total_rooms: number; web_buffer: number; max_guests: number | null; booking_enabled: number;
  base_price: number | null; weekend_price: number | null; base_occupancy: number; extra_adult_price: number; updated_at: string;
};

export const onRequestGet: AdminHandler = async ({ env, data }) => {
  const [hotels, rooms] = await env.DB.batch([
    env.DB.prepare('SELECT slug, name, booking_enabled, check_in, check_out, free_cancel_hours, payment_mode, deposit_pct, updated_at FROM hotels ORDER BY sort_order'),
    env.DB.prepare('SELECT id, hotel_slug, name, total_rooms, web_buffer, max_guests, booking_enabled, base_price, weekend_price, base_occupancy, extra_adult_price, updated_at FROM room_types ORDER BY sort_order'),
  ]);
  const a = data.admin;
  const list = (hotels.results as HotelRow[])
    .filter((h) => canView(a, h.slug))
    .map((h) => ({
      ...h,
      booking_enabled: !!h.booking_enabled,
      can_manage: canManage(a, h.slug),
      rooms: (rooms.results as RoomRow[]).filter((r) => r.hotel_slug === h.slug).map((r) => ({ ...r, booking_enabled: !!r.booking_enabled })),
    }));
  return json({ hotels: list, payments_ready: !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) });
};
