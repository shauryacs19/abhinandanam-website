// Verifies the Cloudflare Access login token (RS256 JWT) sent with every request to a
// protected path. Docs: developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/
import type { Env } from './types';

type Jwk = JsonWebKey & { kid: string };
let keyCache: { domain: string; at: number; keys: Map<string, CryptoKey> } | null = null;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const decodePart = (s: string) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function keys(domain: string): Promise<Map<string, CryptoKey>> {
  if (keyCache && keyCache.domain === domain && Date.now() - keyCache.at < 3_600_000) return keyCache.keys;
  const res = await fetch(`https://${domain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Access certs: HTTP ${res.status}`);
  const { keys: jwks } = (await res.json()) as { keys: Jwk[] };
  const map = new Map<string, CryptoKey>();
  for (const k of jwks) {
    map.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  keyCache = { domain, at: Date.now(), keys: map };
  return map;
}

function tokenFrom(request: Request): string | null {
  const header = request.headers.get('cf-access-jwt-assertion');
  if (header) return header;
  const cookie = request.headers.get('cookie')?.match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return cookie ? cookie[1] : null;
}

/** The signed-in email, or null if there is no valid Access token. */
export async function accessEmail(request: Request, env: Env): Promise<string | null> {
  const host = new URL(request.url).hostname;
  if (env.DEV_ADMIN_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return env.DEV_ADMIN_EMAIL;

  const domain = env.ACCESS_TEAM_DOMAIN;
  const aud = env.ACCESS_AUD;
  const token = tokenFrom(request);
  if (!domain || !aud || !token) return null;

  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  try {
    const header = decodePart(h) as { alg: string; kid: string };
    const payload = decodePart(p) as { aud: string | string[]; exp: number; nbf?: number; iss: string; email?: string };
    if (header.alg !== 'RS256') return null;
    const key = (await keys(domain)).get(header.kid);
    if (!key) return null;
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(s), new TextEncoder().encode(`${h}.${p}`));
    const t = Date.now() / 1000;
    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!ok || payload.exp < t || (payload.nbf && payload.nbf > t + 60) || payload.iss !== `https://${domain}` || !auds.includes(aud)) return null;
    return payload.email ?? null;
  } catch {
    return null;
  }
}
