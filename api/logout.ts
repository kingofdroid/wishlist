import { route, setSessionCookie } from '../lib/http.js';

export default route(async (_req, res) => {
  setSessionCookie(res, null);
  return { ok: true };
}, { auth: false });
