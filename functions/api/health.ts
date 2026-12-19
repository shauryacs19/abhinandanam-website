import type { Env } from '../_lib/types';
import { json } from '../_lib/http';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const row = await env.DB.prepare('SELECT COUNT(*) AS hotels FROM hotels').first<{ hotels: number }>();
  return json({ ok: true, hotels: row?.hotels ?? 0 });
};
