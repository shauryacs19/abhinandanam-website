// Last 100 changes (owner sees all; others see their hotel's).
import type { AdminHandler } from '../../_lib/types';
import { json } from '../../_lib/http';

export const onRequestGet: AdminHandler = async ({ env, data }) => {
  const h = data.admin.hotel_slug;
  const stmt = h
    ? env.DB.prepare("SELECT at, actor, action, target, detail FROM audit_log WHERE target = ? OR json_extract(detail, '$.hotel') = ? ORDER BY id DESC LIMIT 100").bind(`hotel:${h}`, h)
    : env.DB.prepare('SELECT at, actor, action, target, detail FROM audit_log ORDER BY id DESC LIMIT 100');
  const { results } = await stmt.all<{ at: string; actor: string; action: string; target: string; detail: string | null }>();
  return json({ entries: results.map((r) => ({ ...r, detail: r.detail ? JSON.parse(r.detail) : null })) });
};
