// Every /api/admin/* request: valid Cloudflare Access login AND an active row in admin_users.
import type { Admin, Env } from '../../_lib/types';
import { accessEmail } from '../../_lib/access';
import { fail } from '../../_lib/http';

export const onRequest: PagesFunction<Env, string, { admin: Admin }> = async (ctx) => {
  const email = await accessEmail(ctx.request, ctx.env);
  if (!email) return fail(401, 'Not signed in');
  const admin = await ctx.env.DB.prepare('SELECT email, name, role, hotel_slug FROM admin_users WHERE email = ? AND active = 1')
    .bind(email)
    .first<Admin>();
  if (!admin) return fail(403, `${email} is not an admin. Ask the owner to add you.`);
  ctx.data.admin = admin;
  return ctx.next();
};
