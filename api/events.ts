import { db } from '../lib/db.js';
import { isIsoDate, upcomingOccasions } from '../lib/events.js';
import { HttpError, body, route, str } from '../lib/http.js';

// POST { action: 'rsvp', eventId, status: 'in'|'out'|null, altDate?, note?, homeFrom?, homeTo? }
// POST { action: 'move', eventId, date }   move the celebration to another day (anyone in the family)
export default route(async (req, _res, me) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const b = body(req);
  const occ = upcomingOccasions().find((o) => o.id === str(b.eventId, 80));
  if (!occ) throw new HttpError(404, 'That occasion is not on the calendar.');
  const sql = await db();
  const now = Date.now();

  if (b.action === 'move') {
    if (!isIsoDate(b.date)) throw new HttpError(400, 'Pick a date.');
    await sql`insert into events (id, date, set_by, updated_at) values (${occ.id}, ${b.date}, ${me}, ${now})
              on conflict (id) do update set date = excluded.date, set_by = excluded.set_by, updated_at = excluded.updated_at`;
    return { ok: true };
  }
  if (b.action === 'rsvp') {
    const status = b.status === 'in' ? 'in' : b.status === 'out' ? 'out' : null;
    const altDate = isIsoDate(b.altDate) ? b.altDate : null;
    const homeFrom = isIsoDate(b.homeFrom) ? b.homeFrom : null;
    const homeTo = isIsoDate(b.homeTo) ? b.homeTo : null;
    if (homeFrom && homeTo && homeTo < homeFrom) throw new HttpError(400, 'Home-until must be after home-from.');
    const note = str(b.note, 300);
    await sql`insert into events (id, date, set_by, updated_at) values (${occ.id}, ${occ.defaultDate}, null, ${now}) on conflict (id) do nothing`;
    await sql`insert into rsvps (event_id, by_key, status, alt_date, note, home_from, home_to, at)
              values (${occ.id}, ${me}, ${status}, ${altDate}, ${note}, ${homeFrom}, ${homeTo}, ${now})
              on conflict (event_id, by_key) do update set status = excluded.status, alt_date = excluded.alt_date, note = excluded.note, home_from = excluded.home_from, home_to = excluded.home_to, at = excluded.at`;
    return { ok: true };
  }
  throw new HttpError(400, 'Unknown action');
});
