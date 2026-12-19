// GET  /api/admin/channel-tasks?hotel=  — what partners still need to receive, with the exact values to set
// POST /api/admin/channel-tasks  { action: 'done' | 'skip' | 'push', ids?: number[] }
//   done = staff updated the partner extranet; skip = not needed; push = retry automatic pushes now
import type { AdminHandler } from '../../_lib/types';
import { fail, json, readJson } from '../../_lib/http';
import { canView } from '../../_lib/perm';
import { markTasks, openTaskGroups, pushTasks } from '../../_lib/channels';
import { auditStmt } from '../../_lib/audit';
import { marks } from '../../_lib/inventory';

export const onRequestGet: AdminHandler = async ({ env, data, request }) => {
  const hotel = new URL(request.url).searchParams.get('hotel') || data.admin.hotel_slug || null;
  if (hotel && !canView(data.admin, hotel)) return fail(403, 'Not your hotel');
  return json({ groups: await openTaskGroups(env, { hotel }) });
};

export const onRequestPost: AdminHandler = async ({ env, data, request }) => {
  const b = await readJson<{ action?: string; ids?: unknown }>(request);
  if (!b) return fail(400, 'Send JSON');
  if (b.action === 'push') return json(await pushTasks(env));
  if (b.action !== 'done' && b.action !== 'skip') return fail(400, 'action must be done, skip or push');
  const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is number => Number.isInteger(x)).slice(0, 500) : [];
  if (!ids.length) return fail(400, 'No tasks given');
  // Only tasks of hotels this admin can see
  const { results } = await env.DB.prepare(`SELECT t.id, r.hotel_slug FROM channel_tasks t JOIN room_types r ON r.id = t.room_type_id WHERE t.id IN (${marks(ids.length)})`).bind(...ids).all<{ id: number; hotel_slug: string }>();
  const mine = results.filter((t) => canView(data.admin, t.hotel_slug)).map((t) => t.id);
  await markTasks(env, mine, b.action === 'skip' ? 'skipped' : 'done', data.admin.email);
  await auditStmt(env, data.admin.email, `channel_task.${b.action}`, 'channel_tasks', { ids: mine, hotel: results[0]?.hotel_slug }).run();
  return json({ updated: mine.length });
};
