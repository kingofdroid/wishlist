import { FAMILY, isKey } from '../lib/family.js';
import { HttpError, body, makeSession, passwordOk, route, setSessionCookie } from '../lib/http.js';

export default route(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const { password, me } = body(req);
  if (!passwordOk(password)) throw new HttpError(401, 'That family password is not right.');
  if (!isKey(me)) throw new HttpError(400, 'Pick a name.');
  setSessionCookie(res, makeSession(me));
  return { ok: true, me, family: FAMILY };
}, { auth: false });
