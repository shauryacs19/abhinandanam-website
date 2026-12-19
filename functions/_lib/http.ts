const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
export const fail = (status: number, error: string) => json({ error }, status);

/** Reads a JSON body. Requiring the JSON content type also blocks cross-site form posts (CSRF). */
export async function readJson<T>(request: Request): Promise<T | null> {
  if (!request.headers.get('content-type')?.includes('application/json')) return null;
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
