import { db } from './db.js';
import { FAMILY, type Key } from './family.js';

export type Item = {
  id: string; owner: string; title: string; url: string; price: string; notes: string;
  occasion: string; priority: number; secret: boolean; addedBy: string;
  received: boolean; receivedAt: number | null; createdAt: number;
  source: 'manual' | 'amazon'; image: string; extPurchased: boolean; removedAt: number | null; hidden: boolean;
};
export type Reservation = { itemId: string; by: string; status: 'reserved' | 'bought'; at: number };
export type Member = {
  key: string; name: string; birthday: string | null;
  amazon: null | { url: string | null; name: string; syncedAt: number | null; error: string | null };
};

const toItem = (r: any): Item => ({
  id: r.id, owner: r.owner, title: r.title, url: r.url, price: r.price, notes: r.notes,
  occasion: r.occasion, priority: Number(r.priority), secret: !!r.secret, addedBy: r.added_by,
  received: !!r.received, receivedAt: r.received_at == null ? null : Number(r.received_at), createdAt: Number(r.created_at),
  source: r.source === 'amazon' ? 'amazon' : 'manual', image: r.image || '', extPurchased: !!r.ext_purchased,
  removedAt: r.removed_at == null ? null : Number(r.removed_at), hidden: !!r.hidden,
});

/**
 * Everything the viewer `me` is allowed to see. The rules live here, on the server:
 *  - a person never sees surprise gifts added for them
 *  - a person never sees who reserved (or whether anyone reserved) items on their own list
 *  - a person never sees that Amazon reports one of their own items as purchased
 *  - items removed from an Amazon list disappear, except for whoever reserved them
 */
export async function visibleState(me: Key) {
  const sql = await db();
  const [mrows, irows, rrows] = await Promise.all([
    sql`select key, name, amazon_url, amazon_name, amazon_synced_at, amazon_error from members`,
    sql`select * from items where hidden = false order by created_at`,
    sql`select * from reservations`,
  ]);
  const byKey = new Map(mrows.map((m: any) => [m.key, m]));
  const members: Member[] = FAMILY.map((f) => {
    const m: any = byKey.get(f.key);
    return {
      key: f.key, name: f.name, birthday: f.birthday,
      amazon: m?.amazon_url ? {
        url: f.key === me ? m.amazon_url : null,
        name: m.amazon_name || '',
        syncedAt: m.amazon_synced_at == null ? null : Number(m.amazon_synced_at),
        error: f.key === me ? (m.amazon_error || null) : null,
      } : null,
    };
  });
  const resByItem = new Map(rrows.map((r: any) => [r.item_id, r]));
  const items = irows.map(toItem)
    .filter((i) => !(i.owner === me && i.secret))
    .filter((i) => i.removedAt == null || resByItem.get(i.id)?.by_key === me)
    .map((i) => (i.owner === me ? { ...i, extPurchased: false } : i));
  const ownerOf = new Map(items.map((i) => [i.id, i.owner]));
  const reservations: Reservation[] = rrows
    .filter((r: any) => ownerOf.has(r.item_id) && ownerOf.get(r.item_id) !== me)
    .map((r: any) => ({ itemId: r.item_id, by: r.by_key, status: r.status, at: Number(r.at) }));
  return { me, members, items, reservations };
}

export async function getItem(id: string): Promise<Item | null> {
  const sql = await db();
  const rows = await sql`select * from items where id = ${id}`;
  return rows[0] ? toItem(rows[0]) : null;
}
