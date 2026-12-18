import { randomUUID } from 'node:crypto';
import { db } from '../lib/db.js';
import { OCCASIONS, isKey } from '../lib/family.js';
import { HttpError, body, httpsOnly, route, str } from '../lib/http.js';
import { getItem } from '../lib/state.js';

function fields(b: any) {
  const title = str(b.title, 200);
  if (!title) throw new HttpError(400, 'Give the gift a name.');
  const occasion = OCCASIONS.includes(b.occasion) ? b.occasion : 'any';
  const priority = [1, 2, 3].includes(Number(b.priority)) ? Number(b.priority) : 2;
  return { title, url: httpsOnly(str(b.url, 1000)), price: str(b.price, 60), notes: str(b.notes, 1000), occasion, priority, image: httpsOnly(str(b.image, 1000)) };
}

export default route(async (req, _res, me) => {
  const sql = await db();
  const b = body(req);

  if (req.method === 'POST') {
    // Own wish: owner = me, secret = false.  Surprise for someone else: owner = them, secret = true, auto-reserved to me.
    const owner = isKey(b.owner) ? b.owner : me;
    const secret = owner !== me;
    const f = fields(b);
    const id = randomUUID();
    await sql`insert into items (id, owner, title, url, price, notes, occasion, priority, secret, added_by, received, created_at, image)
              values (${id}, ${owner}, ${f.title}, ${f.url}, ${f.price}, ${f.notes}, ${f.occasion}, ${f.priority}, ${secret}, ${me}, false, ${Date.now()}, ${f.image})`;
    if (secret) await sql`insert into reservations (item_id, by_key, status, at) values (${id}, ${me}, 'reserved', ${Date.now()})`;
    return { ok: true, id };
  }

  const id = str(b.id ?? req.query.id, 64);
  const item = id ? await getItem(id) : null;
  if (!item) throw new HttpError(404, 'That item is gone.');
  const canEdit = item.secret ? item.addedBy === me : item.owner === me;
  if (!canEdit) throw new HttpError(403, 'Only the person who added this can change it.');

  if (req.method === 'PATCH') {
    if (typeof b.received === 'boolean' && Object.keys(b).length <= 2) {
      await sql`update items set received = ${b.received}, received_at = ${b.received ? Date.now() : null} where id = ${id}`;
      return { ok: true };
    }
    const f = fields({ ...item, ...b });
    await sql`update items set title = ${f.title}, url = ${f.url}, price = ${f.price}, notes = ${f.notes}, occasion = ${f.occasion}, priority = ${f.priority}, image = ${b.image === undefined ? item.image : f.image} where id = ${id}`;
    return { ok: true };
  }
  if (req.method === 'DELETE') {
    if (item.source === 'amazon') {
      // Hide rather than delete, otherwise the next Amazon refresh would bring it straight back.
      await sql`update items set hidden = true where id = ${id}`;
      await sql`delete from reservations where item_id = ${id}`;
    } else {
      await sql`delete from items where id = ${id}`;
    }
    return { ok: true };
  }
  throw new HttpError(405, 'Unsupported method');
});
