// POST /api/channels/email — a partner email forwarded by the Gmail script (scripts/ota-gmail-sync.gs).
// Body: { message_id, received_at, from, subject, body }  (body = plain text)
import type { Env } from '../../_lib/types';
import { fail, json, readJson } from '../../_lib/http';
import { parseOtaEmail } from '../../_lib/ota';
import { intake } from '../../_lib/intake';

export const onRequestPost: PagesFunction<Env> = async ({ env, request, waitUntil }) => {
  const m = await readJson<{ message_id?: string; received_at?: string; from?: string; subject?: string; body?: string }>(request);
  if (!m || typeof m.subject !== 'string' || typeof m.body !== 'string') return fail(400, 'Send { message_id, from, subject, body }');
  const { parsed, missing } = parseOtaEmail({ sender: m.from ?? '', subject: m.subject, body: m.body });
  const r = await intake(env, { channel: parsed.channel ?? null, message_id: m.message_id ?? null, received_at: m.received_at, sender: m.from, subject: m.subject, body: m.body }, parsed, missing, waitUntil);
  return json(r);
};
