import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isKey, type Key } from './family.js';

export const COOKIE = 'fw_session';
const YEAR = 60 * 60 * 24 * 365;

function secret(): string {
  const s = process.env.SESSION_SECRET || process.env.FAMILY_PASSWORD;
  if (!s) throw new Error('FAMILY_PASSWORD is not set');
  return 'fw-session:' + s;
}
const sign = (payload: string) => createHmac('sha256', secret()).update(payload).digest('base64url');

export function makeSession(me: Key): string {
  const payload = Buffer.from(JSON.stringify({ me, t: Date.now() })).toString('base64url');
  return payload + '.' + sign(payload);
}

export function readSession(req: VercelRequest): Key | null {
  const raw = req.headers.cookie || '';
  const m = raw.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const token = decodeURIComponent(m.slice(COOKIE.length + 1));
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const want = sign(payload);
  if (want.length !== sig.length || !timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  try {
    const { me } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return isKey(me) ? me : null;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: VercelResponse, token: string | null) {
  const secure = process.env.VERCEL ? '; Secure' : '';
  res.setHeader('Set-Cookie', token
    ? `${COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Lax${secure}`
    : `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
}

export function passwordOk(given: unknown): boolean {
  const want = process.env.FAMILY_PASSWORD;
  if (!want || typeof given !== 'string') return false;
  const a = Buffer.from(given.trim()), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Parse the JSON body whether or not Vercel already parsed it. */
export function body(req: VercelRequest): any {
  const b = (req as any).body;
  if (b == null) return {};
  if (typeof b === 'string') { try { return JSON.parse(b); } catch { return {}; } }
  return b;
}

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

type Handler = (req: VercelRequest, res: VercelResponse, me: Key) => Promise<unknown>;

/** Wrap a handler: requires a session, serialises JSON, maps errors to status codes. */
export function route(h: Handler, opts: { auth?: boolean } = {}) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const me = readSession(req);
      if (opts.auth !== false && !me) throw new HttpError(401, 'Sign in first');
      const out = await h(req, res, me as Key);
      if (!res.headersSent) res.status(200).json(out ?? { ok: true });
    } catch (e: any) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) res.status(status).json({ error: e?.message || 'Something went wrong' });
    }
  };
}

export const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const httpsOnly = (u: string) => (/^https?:\/\//i.test(u) ? u : '');
