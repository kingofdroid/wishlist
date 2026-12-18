import { db } from '../lib/db.js';
import { HttpError, body, route, str } from '../lib/http.js';
import { getItem } from '../lib/state.js';

// POST { itemId, status: 'reserved' | 'bought' }  reserve or update own reservation
// DELETE { itemId }                                release own reservation
export default route(async (req, _res, me) => {
  const sql = await db();
  const b = body(req);
  const itemId = str(b.itemId ?? req.query.itemId, 64);
  const item = itemId ? await getItem(itemId) : null;
  if (!item) throw new HttpError(404, 'That item is gone.');
  if (item.owner === me) throw new HttpError(403, 'You cannot reserve your own wish.');
  if (item.received) throw new HttpError(409, 'They already have this one.');
  if (item.extPurchased && req.method === 'POST') throw new HttpError(409, 'Amazon shows this was already bought.');
  const existing = (await sql`select by_key from reservations where item_id = ${itemId}`)[0];

  if (req.method === 'POST') {
    const status = b.status === 'bought' ? 'bought' : 'reserved';
    if (existing && existing.by_key !== me) throw new HttpError(409, 'Someone else already reserved this.');
    await sql`insert into reservations (item_id, by_key, status, at) values (${itemId}, ${me}, ${status}, ${Date.now()})
              on conflict (item_id) do update set status = excluded.status, at = excluded.at`;
    return { ok: true };
  }
  if (req.method === 'DELETE') {
    if (existing && existing.by_key !== me) throw new HttpError(403, 'That reservation is not yours.');
    await sql`delete from reservations where item_id = ${itemId} and by_key = ${me}`;
    return { ok: true };
  }
  throw new HttpError(405, 'Unsupported method');
});
