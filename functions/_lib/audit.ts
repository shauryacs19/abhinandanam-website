import type { Env } from './types';

export const auditStmt = (env: Env, actor: string, action: string, target: string, detail: unknown) =>
  env.DB.prepare('INSERT INTO audit_log (actor, action, target, detail) VALUES (?, ?, ?, ?)').bind(actor, action, target, JSON.stringify(detail));
