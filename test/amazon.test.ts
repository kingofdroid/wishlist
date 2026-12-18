import assert from 'node:assert/strict';
import { parseWishlistPage, normalizeListUrl, syncMember, fetchWishlist } from '../lib/amazon.js';
import { db } from '../lib/db.js';
import { visibleState } from '../lib/state.js';

const item = (id: string, asin: string, title: string, price: string, opts: { purchased?: number; requested?: number; prio?: string; comment?: string } = {}) => `
<li data-id="L1" data-itemid="${id}" class="a-spacing-none g-item-sortable" data-price="${price.replace('$', '') || '-Infinity'}" data-reposition-action-params="{&quot;itemExternalId&quot;:&quot;ASIN:${asin}|ATVPDKIKX0DER&quot;}">
  <div id="itemImage_${id}"><a href="/dp/${asin}/?coliid=${id}"><img alt="${title}" src="https://m.media-amazon.com/images/I/${asin}._SS135_.jpg"></a></div>
  <h2 class="a-size-base"><a id="itemName_${id}" class="a-link-normal" title="${title}" href="/dp/${asin}/?coliid=${id}&amp;colid=ABC">${title}</a></h2>
  <div class="price-section"><span id="itemPrice_${id}" class="a-price"><span class="a-offscreen">${price}</span><span aria-hidden="true">${price}</span></span></div>
  <span id="itemComment_${id}" class="a-size-small">${opts.comment || ''}</span>
  <span id="itemPriorityLabel_${id}">Priority:</span><span id="itemPriority_${id}" class="a-hidden">${opts.prio || 'medium'}</span>
  <span id="itemRequested_${id}">${opts.requested ?? 1}</span><span id="itemPurchased_${id}">${opts.purchased ?? 0}</span>
</li>`;

const page = (items: string, next: string | null) => `<!DOCTYPE html><html><head><title>Amazon.ca</title></head><body>
<span id="profile-list-name">Max's Christmas list</span>
<ul id="g-items" class="a-unordered-list">${items}</ul>
${next ? `<input type="hidden" class="showMoreUrl" name="showMoreUrl" value="${next}">` : '<div id="endOfListMarker"></div>'}
</body></html>`;

// ---- parser
const p1 = parseWishlistPage(page(item('I1', 'B00ABCDEF1', 'Shoei RF-1400 Helmet, Matte Black, M', '$649.99', { prio: 'highest', comment: 'Size M please' }) + item('I2', 'B00ABCDEF2', 'Espresso Tamper 58mm', '$39.99', { purchased: 1 }), '/hz/wishlist/ls/ABC?lek=xyz&type=wishlist'), 'https://www.amazon.ca/hz/wishlist/ls/ABC');
assert.equal(p1.items.length, 2);
assert.equal(p1.title, "Max's Christmas list");
assert.equal(p1.items[0].asin, 'B00ABCDEF1');
assert.equal(p1.items[0].url, 'https://www.amazon.ca/dp/B00ABCDEF1/');
assert.equal(p1.items[0].price, '$649.99');
assert.equal(p1.items[0].priority, 3);
assert.equal(p1.items[0].comment, 'Size M please');
assert.equal(p1.items[1].purchased, 1);
assert.equal(p1.next, 'https://www.amazon.ca/hz/wishlist/ls/ABC?lek=xyz&type=wishlist');
assert.ok(p1.items[0].image.startsWith('https://m.media-amazon.com/'));

// ---- url normalisation
assert.equal(normalizeListUrl('https://www.amazon.ca/hz/wishlist/ls/2ABCDEFGHIJKL?ref_=wl_share'), 'https://www.amazon.ca/hz/wishlist/ls/2ABCDEFGHIJKL');
assert.equal(normalizeListUrl('amazon.co.uk/hz/wishlist/ls/1A2B3C4D5E6F7'), 'https://www.amazon.co.uk/hz/wishlist/ls/1A2B3C4D5E6F7');
assert.equal(normalizeListUrl('https://amzn.to/3xYz'), 'https://amzn.to/3xYz');
assert.equal(normalizeListUrl('https://evil.com/hz/wishlist/ls/1A2B3C4D5E6F7'), null);
assert.equal(normalizeListUrl('not a url at all'), null);

// ---- fetch + sync with a fake Amazon
let round = 1;
(globalThis as any).fetch = async (url: string) => {
  const u = String(url);
  let html: string;
  if (round === 1) {
    html = u.includes('lek=')
      ? page(item('I3', 'B00ABCDEF3', 'Moto Camping Stove', '$89.00'), null)
      : page(item('I1', 'B00ABCDEF1', 'Shoei RF-1400 Helmet, Matte Black, M', '$649.99', { prio: 'highest' }) + item('I2', 'B00ABCDEF2', 'Espresso Tamper 58mm', '$39.99', { purchased: 1 }), '/hz/wishlist/ls/ABC?lek=xyz');
  } else if (round === 2) {
    // I2 removed from Amazon, I3 now bought, I1 price changed, I4 new
    html = page(item('I1', 'B00ABCDEF1', 'Shoei RF-1400 Helmet, Matte Black, M', '$599.99', { prio: 'highest' }) + item('I3', 'B00ABCDEF3', 'Moto Camping Stove', '$89.00', { purchased: 1 }) + item('I4', 'B00ABCDEF4', 'Merino Base Layer', '$120.00'), null);
  } else {
    html = '<html><body><h4>Robot Check</h4><p>Sorry, we just need to make sure you\'re not a robot. api-services-support@amazon.com</p></body></html>';
  }
  return { ok: true, status: 200, url: u, text: async () => html } as any;
};

const f = await fetchWishlist('https://www.amazon.ca/hz/wishlist/ls/ABC');
assert.equal(f.items.length, 3, 'follows pagination');

const sql = await db();
await sql`insert into members (key, name, amazon_url, updated_at) values ('max', 'Max', 'https://www.amazon.ca/hz/wishlist/ls/ABC', 0)`;
const s1 = await syncMember('max');
assert.deepEqual([s1.added, s1.updated, s1.removed, s1.purchased, s1.total], [3, 0, 0, 1, 3]);

// Amanda reserves the stove, then round 2
const stove = (await sql`select id from items where ext_id = 'I3'`)[0].id;
await sql`insert into reservations (item_id, by_key, status, at) values (${stove}, 'amanda', 'reserved', 1)`;
round = 2;
const s2 = await syncMember('max');
assert.deepEqual([s2.added, s2.updated, s2.removed, s2.purchased, s2.total], [1, 2, 1, 1, 3]);

const max = await visibleState('max');
const maxItems = max.items.filter((i) => i.owner === 'max');
assert.equal(maxItems.length, 3, 'owner no longer sees the removed tamper');
assert.ok(maxItems.every((i) => i.extPurchased === false), 'owner never sees Amazon purchase state');
assert.equal(maxItems.find((i) => i.title.startsWith('Shoei'))!.price, '$599.99');

const amanda = await visibleState('amanda');
const aItems = amanda.items.filter((i) => i.owner === 'max');
assert.equal(aItems.length, 3, 'removed item gone for Amanda too (she reserved the stove, not the tamper)');
assert.equal(aItems.find((i) => i.title.startsWith('Moto'))!.extPurchased, true, 'Amanda sees stove as bought on Amazon');
assert.equal(aItems.find((i) => i.title.startsWith('Merino'))!.extPurchased, false);

// Scott had reserved the tamper before it vanished: he still sees it, flagged
await sql`update items set removed_at = null where ext_id = 'I2'`;
const tamper = (await sql`select id from items where ext_id = 'I2'`)[0].id;
await sql`insert into reservations (item_id, by_key, status, at) values (${tamper}, 'scott', 'reserved', 1)`;
await sql`update items set removed_at = ${Date.now()} where ext_id = 'I2'`;
const scott = await visibleState('scott');
assert.ok(scott.items.some((i) => i.title.startsWith('Espresso') && i.removedAt), 'reserver keeps seeing removed item');
assert.ok(!(await visibleState('hugo')).items.some((i) => i.title.startsWith('Espresso')), 'others do not');

// Robot check: error recorded, data kept
round = 3;
await assert.rejects(() => syncMember('max'), /blocked/i);
const m = (await sql`select amazon_error, amazon_synced_at from members where key = 'max'`)[0];
assert.match(m.amazon_error, /blocked/i);
assert.ok(Number(m.amazon_synced_at) > 0, 'last good sync time kept');
assert.equal((await sql`select count(*)::int as c from items where source = 'amazon'`)[0].c, 4);

console.log('amazon tests passed');
