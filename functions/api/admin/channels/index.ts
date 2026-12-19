// GET /api/admin/channels — partners, how each is kept in sync, and the names they use for our hotels/rooms.
import type { AdminHandler } from '../../../_lib/types';
import { json } from '../../../_lib/http';
import { canConfigure } from '../../../_lib/perm';
import type { Channel } from '../../../_lib/channels';

export const onRequestGet: AdminHandler = async ({ env, data }) => {
  const [chans, hotels, rooms, stats] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM channels ORDER BY sort_order'),
    env.DB.prepare('SELECT channel, hotel_slug, external_name, external_code FROM channel_hotels'),
    env.DB.prepare('SELECT channel, room_type_id, external_name, external_code FROM channel_rooms'),
    env.DB.prepare(
      `SELECT source AS channel, COUNT(*) AS bookings, MAX(created_at) AS last_booking FROM bookings GROUP BY source`,
    ),
  ]);
  return json({
    can_configure: canConfigure(data.admin),
    intake_ready: !!(env.CHANNEL_INBOUND_SECRET && env.CHANNEL_INBOUND_SECRET.length >= 24),
    webhook_secret_set: !!env.CHANNEL_WEBHOOK_SECRET,
    channels: (chans.results as Channel[]).map((c) => ({
      ...c,
      stats: (stats.results as { channel: string; bookings: number; last_booking: string }[]).find((s) => s.channel === c.code) ?? null,
      hotels: (hotels.results as { channel: string }[]).filter((h) => h.channel === c.code),
      rooms: (rooms.results as { channel: string }[]).filter((r) => r.channel === c.code),
    })),
  });
};
