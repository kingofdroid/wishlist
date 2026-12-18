import { BlockedError, NotPublicError, normalizeListUrl, syncMember } from '../lib/amazon.js';
import { db } from '../lib/db.js';
import { nameOf } from '../lib/family.js';
import { HttpError, body, route, str } from '../lib/http.js';

export const maxDuration = 60;

// POST { action: 'connect', url }   save the signed-in person's Amazon wishlist link and import it now
// POST { action: 'sync' }           re-import now
// POST { action: 'disconnect' }     stop syncing (imported items stay, as ordinary wishes)
export default route(async (req, _res, me) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const sql = await db();
  const b = body(req);

  if (b.action === 'connect') {
    const url = normalizeListUrl(str(b.url, 500));
    if (!url) throw new HttpError(400, 'That does not look like an Amazon wishlist link. It should contain /hz/wishlist/ls/ followed by the list id.');
    await sql`insert into members (key, name, amazon_url, amazon_synced_at, amazon_error, updated_at) values (${me}, ${nameOf(me)}, ${url}, null, null, ${Date.now()})
              on conflict (key) do update set amazon_url = excluded.amazon_url, amazon_synced_at = null, amazon_error = null, updated_at = excluded.updated_at`;
    return { ok: true, ...(await runSync(me)) };
  }
  if (b.action === 'sync') return { ok: true, ...(await runSync(me)) };
  if (b.action === 'disconnect') {
    await sql`update members set amazon_url = null, amazon_name = null, amazon_synced_at = null, amazon_error = null where key = ${me}`;
    await sql`update items set source = 'manual', ext_id = null, ext_purchased = false, removed_at = null where owner = ${me} and source = 'amazon' and removed_at is null`;
    await sql`delete from items where owner = ${me} and source = 'amazon' and removed_at is not null`;
    return { ok: true };
  }
  throw new HttpError(400, 'Unknown action');
});

async function runSync(me: string) {
  try {
    const s = await syncMember(me);
    return { summary: s };
  } catch (e: any) {
    if (e instanceof NotPublicError) throw new HttpError(422, e.message);
    if (e instanceof BlockedError) throw new HttpError(502, 'Amazon blocked the import this time (it does that to servers now and then). Your link is saved; try Refresh again in a few minutes, and the daily refresh will keep retrying.');
    throw new HttpError(502, 'Could not read the list: ' + (e?.message || 'unknown error'));
  }
}
