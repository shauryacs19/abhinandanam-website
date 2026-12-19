// /api/channels/*: machine-to-machine (Gmail script, channel manager). Needs `Authorization: Bearer <CHANNEL_INBOUND_SECRET>`.
import type { Env } from '../../_lib/types';
import { fail } from '../../_lib/http';

async function same(a: string, b: string) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}

export const onRequest: PagesFunction<Env> = async (ctx) => {
  const secret = ctx.env.CHANNEL_INBOUND_SECRET;
  if (!secret || secret.length < 24) return fail(503, 'Channel intake is not set up (CHANNEL_INBOUND_SECRET)');
  const got = ctx.request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!(await same(got, secret))) return fail(401, 'Bad secret');
  return ctx.next();
};
