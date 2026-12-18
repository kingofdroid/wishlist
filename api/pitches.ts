import { randomUUID } from 'node:crypto';
import { db } from '../lib/db.js';
import { isKey } from '../lib/family.js';
import { HttpError, body, route, str } from '../lib/http.js';
import { getItem } from '../lib/state.js';

// POST { action: 'ask', itemId, to: [keys], amount?, note? }      ask people to pitch in on a gift
// POST { action: 'respond', pitchId, status: 'in' | 'declined' }   answer a request made to you
// POST { action: 'cancel', pitchId }                                withdraw a request you made
export default route(async (req, _res, me) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const sql = await db();
  const b = body(req);
  const now = Date.now();

  if (b.action === 'ask') {
    const item = await getItem(str(b.itemId, 64));
    if (!item) throw new HttpError(404, 'That item is gone.');
    if (item.owner === me) throw new HttpError(403, 'You cannot ask people to pitch in on your own wish.');
    const to = Array.isArray(b.to) ? [...new Set(b.to.filter((k: unknown) => isKey(k) && k !== item.owner && k !== me))] : [];
    if (!to.length) throw new HttpError(400, 'Pick at least one person.');
    const amount = str(b.amount, 60), note = str(b.note, 300);
    const existing = await sql`select asked_key, status from pitches where item_id = ${item.id}`;
    let created = 0;
    for (const k of to) {
      const prev = existing.find((e: any) => e.asked_key === k);
      if (prev && prev.status !== 'declined') continue; // already asked or already in
      if (prev) await sql`delete from pitches where item_id = ${item.id} and asked_key = ${k}`;
      await sql`insert into pitches (id, item_id, asked_by, asked_key, amount, note, status, at) values (${randomUUID()}, ${item.id}, ${me}, ${k}, ${amount}, ${note}, 'asked', ${now})`;
      created++;
    }
    return { ok: true, created };
  }

  const id = str(b.pitchId, 64);
  const p = (await sql`select * from pitches where id = ${id}`)[0];
  if (!p) throw new HttpError(404, 'That request is gone.');

  if (b.action === 'respond') {
    if (p.asked_key !== me) throw new HttpError(403, 'That request was not sent to you.');
    const status = b.status === 'in' ? 'in' : 'declined';
    await sql`update pitches set status = ${status}, answered_at = ${now} where id = ${id}`;
    return { ok: true };
  }
  if (b.action === 'cancel') {
    if (p.asked_by !== me && p.asked_key !== me) throw new HttpError(403, 'Only the asker or the person asked can remove this.');
    await sql`delete from pitches where id = ${id}`;
    return { ok: true };
  }
  throw new HttpError(400, 'Unknown action');
});
