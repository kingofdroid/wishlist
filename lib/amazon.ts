// Amazon public wishlist import.
// Amazon has no wishlist API, so this fetches the shared list page and parses it.
// The list must be set to "Shared" (anyone with the link). Amazon sometimes serves a
// robot check to cloud servers; that surfaces as a BlockedError and the last good
// import is kept.
import { load, type CheerioAPI } from 'cheerio';
import { randomUUID } from 'node:crypto';
import { db } from './db.js';
import { nameOf } from './family.js';

export const SYNC_EVERY_MS = 5 * 24 * 60 * 60 * 1000; // 5 days

export class BlockedError extends Error { constructor(msg = 'Amazon blocked the request (robot check).') { super(msg); } }
export class NotPublicError extends Error { constructor(msg = 'That list is private or the link is wrong. On Amazon, open the list, choose "Send list to others" or "Share", and set it to anyone with the link.') { super(msg); } }

export type AmazonItem = {
  extId: string; asin: string; title: string; url: string; price: string; image: string;
  priority: number; comment: string; requested: number; purchased: number;
};

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';

/** Accepts full wishlist links, short links (amzn.to, a.co), or just the list id. Returns a canonical https URL or null. */
export function normalizeListUrl(input: string): string | null {
  const s = (input || '').trim();
  if (!s) return null;
  if (/^[A-Z0-9]{10,16}$/i.test(s)) return `https://www.amazon.ca/hz/wishlist/ls/${s.toUpperCase()}`;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (/^(www\.)?(amzn\.to|a\.co|amzn\.eu|amzn\.asia)$/.test(host)) return u.toString();
  if (!/(^|\.)amazon\.[a-z.]+$/.test(host)) return null;
  const m = u.pathname.match(/\/(?:hz\/wishlist\/ls|gp\/registry\/wishlist|registry\/wishlist|wishlist)\/([A-Z0-9]{10,16})/i);
  if (!m) return null;
  return `https://${host.replace(/^(?!www\.)/, 'www.')}/hz/wishlist/ls/${m[1].toUpperCase()}`;
}

async function get(url: string): Promise<{ html: string; finalUrl: string }> {
  const r = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-CA,en;q=0.9',
      'Cache-Control': 'no-cache',
    },
  });
  const html = await r.text();
  if (r.status === 503 || /Robot Check|api-services-support@amazon\.com|captcha|automated access/i.test(html.slice(0, 20000))) throw new BlockedError();
  if (r.status === 404) throw new NotPublicError();
  if (!r.ok) throw new Error(`Amazon answered ${r.status}`);
  return { html, finalUrl: r.url || url };
}

/** Normalise a price-ish string to e.g. "$29.97" or "CDN$ 29.97"; empty when there is no amount in it. */
function pickPrice(s: string | undefined): string {
  const t = (s || '').replace(/\s+/g, ' ').trim();
  const m = t.match(/((?:CDN|CA|US|AU|NZ|MX)?\$|£|€)\s?(\d[\d,]*(?:\.\d{2})?)/);
  if (!m) return '';
  return `${m[1]}${m[2]}`;
}
function num(s: string | undefined) { const m = (s || '').replace(/,/g, '').match(/\d+/); return m ? +m[0] : 0; }
function prio(s: string) { const t = (s || '').toLowerCase(); if (/highest|must/.test(t)) return 3; if (/high/.test(t)) return 3; if (/lowest|low/.test(t)) return 1; return 2; }

export function parseWishlistPage(html: string, baseUrl: string): { items: AmazonItem[]; next: string | null; title: string; looksLikeList: boolean } {
  const $: CheerioAPI = load(html);
  const origin = new URL(baseUrl).origin;
  const items: AmazonItem[] = [];
  $('li[data-itemid]').each((_, li) => {
    const el = $(li);
    const id = String(el.attr('data-itemid') || '').trim();
    if (!id) return;
    const name = el.find(`#itemName_${id}`).first();
    const title = (name.attr('title') || name.text() || el.find('a[id^="itemName_"]').first().text() || '').replace(/\s+/g, ' ').trim();
    if (!title) return;
    let href = name.attr('href') || el.find('a[id^="itemName_"]').attr('href') || '';
    if (href && !/^https?:/i.test(href)) href = origin + href;
    href = href.replace(/\?.*$/, '');
    const asin = (href.match(/\/dp\/([A-Z0-9]{10})/i) || el.attr('data-reposition-action-params')?.match(/ASIN:([A-Z0-9]{10})/i) || [])[1] || '';
    let price = pickPrice(el.find(`#itemPrice_${id} .a-offscreen`).first().text())
      || pickPrice(el.find(`[id^="itemPrice_${id}"] .a-offscreen, [id^="itemPrice_${id}"] .a-price .a-offscreen`).first().text())
      || pickPrice(el.find(`#itemPrice_${id}`).first().text())
      || (() => { const w = el.find(`[id^="itemPrice_${id}"] .a-price-whole`).first().text().replace(/[^\d]/g, ''); const f = el.find(`[id^="itemPrice_${id}"] .a-price-fraction`).first().text().replace(/[^\d]/g, ''); const sym = el.find(`[id^="itemPrice_${id}"] .a-price-symbol`).first().text().trim() || '$'; return w ? `${sym}${w}${f ? '.' + f : ''}` : ''; })()
      || pickPrice(el.find('.a-price .a-offscreen').first().text())
      || pickPrice(el.find('[data-a-color="price"], .a-color-price').first().text());
    if (!price) { const dp = el.attr('data-price'); if (dp && isFinite(+dp) && +dp > 0) price = '$' + (+dp).toFixed(2); }
    const image = el.find(`#itemImage_${id} img, img[id^="itemImage"]`).first().attr('src') || '';
    const comment = el.find(`#itemComment_${id}`).first().text().replace(/\s+/g, ' ').trim();
    const priority = prio(el.find(`#itemPriority_${id}`).first().text() || el.find(`[id^="itemPriorityLabel_${id}"]`).first().text());
    const requested = num(el.find(`#itemRequested_${id}`).first().text()) || 1;
    const purchased = num(el.find(`#itemPurchased_${id}`).first().text());
    const purchasedBadge = /purchased/i.test(el.find('.a-badge-text, .wl-item-purchased, [id^="itemPurchasedSection"]').text());
    items.push({ extId: id, asin, title, url: href, price, image, priority, comment, requested, purchased: Math.max(purchased, purchasedBadge && purchased === 0 ? requested : 0) });
  });
  const showMore = $('input.showMoreUrl, input[name="showMoreUrl"]').attr('value') || '';
  const end = $('#endOfListMarker').length > 0;
  const next = !end && showMore ? (showMore.startsWith('http') ? showMore : origin + showMore) : null;
  const title = ($('#profile-list-name').text() || $('span[id^="wl-list-name"]').text() || $('title').text() || '').replace(/\s*[-|].*amazon.*$/i, '').trim();
  const looksLikeList = $('#g-items, #wl-item-view, [data-itemid]').length > 0 || /wishlist|wish list/i.test(html.slice(0, 50000));
  return { items, next, title, looksLikeList };
}

export async function fetchWishlist(listUrl: string): Promise<{ items: AmazonItem[]; title: string }> {
  const seen = new Map<string, AmazonItem>();
  let url: string | null = listUrl.includes('?') ? listUrl : listUrl + '?filter=all&viewType=list&sort=default';
  let title = '';
  for (let page = 0; url && page < 15; page++) {
    const { html, finalUrl } = await get(url);
    const parsed = parseWishlistPage(html, finalUrl);
    if (page === 0) {
      title = parsed.title;
      if (!parsed.looksLikeList) throw new NotPublicError();
    }
    for (const it of parsed.items) if (!seen.has(it.extId)) seen.set(it.extId, it);
    if (!parsed.items.length) break;
    url = parsed.next;
  }
  return { items: [...seen.values()], title };
}

/** Pull one person's Amazon list and merge it into their wishlist. Returns a short summary. */
export async function syncMember(key: string): Promise<{ added: number; updated: number; removed: number; purchased: number; total: number }> {
  const sql = await db();
  const m = (await sql`select amazon_url from members where key = ${key}`)[0];
  if (!m?.amazon_url) throw new Error('No Amazon list connected.');
  let fetched;
  try {
    fetched = await fetchWishlist(m.amazon_url);
  } catch (e: any) {
    await sql`update members set amazon_error = ${String(e?.message || e).slice(0, 300)} where key = ${key}`;
    throw e;
  }
  const now = Date.now();
  const existing = await sql`select id, ext_id, title, url, price, image, ext_purchased, removed_at, hidden from items where owner = ${key} and source = 'amazon'`;
  const byExt = new Map(existing.map((r: any) => [r.ext_id, r]));
  let added = 0, updated = 0, purchased = 0;
  const seen = new Set<string>();
  for (const it of fetched.items) {
    seen.add(it.extId);
    const isBought = it.purchased >= it.requested && it.purchased > 0;
    if (isBought) purchased++;
    const cur: any = byExt.get(it.extId);
    if (!cur) {
      await sql`insert into items (id, owner, title, url, price, notes, occasion, priority, secret, added_by, received, created_at, source, ext_id, image, ext_purchased)
                values (${randomUUID()}, ${key}, ${it.title.slice(0, 200)}, ${it.url.slice(0, 1000)}, ${it.price.slice(0, 60)}, ${it.comment.slice(0, 1000)}, 'any', ${it.priority}, false, ${key}, false, ${now}, 'amazon', ${it.extId}, ${it.image.slice(0, 1000)}, ${isBought})`;
      added++;
    } else if (cur.title !== it.title || cur.url !== it.url || cur.price !== it.price || cur.image !== it.image || !!cur.ext_purchased !== isBought || cur.removed_at != null) {
      await sql`update items set title = ${it.title.slice(0, 200)}, url = ${it.url.slice(0, 1000)}, price = ${it.price.slice(0, 60)}, image = ${it.image.slice(0, 1000)}, ext_purchased = ${isBought}, removed_at = null where id = ${cur.id}`;
      updated++;
    }
  }
  let removed = 0;
  for (const r of existing as any[]) {
    if (!seen.has(r.ext_id) && r.removed_at == null) { await sql`update items set removed_at = ${now} where id = ${r.id}`; removed++; }
  }
  await sql`update members set amazon_synced_at = ${now}, amazon_error = null, amazon_name = ${(fetched.title || '').slice(0, 120)}, name = ${nameOf(key)} where key = ${key}`;
  return { added, updated, removed, purchased, total: fetched.items.length };
}

/** Sync every connected list that is older than SYNC_EVERY_MS. Used by the daily cron. */
export async function syncDue(force = false) {
  const sql = await db();
  const rows = await sql`select key, amazon_synced_at from members where amazon_url is not null`;
  const out: Record<string, string> = {};
  for (const r of rows as any[]) {
    const age = Date.now() - Number(r.amazon_synced_at || 0);
    if (!force && age < SYNC_EVERY_MS) { out[r.key] = 'fresh'; continue; }
    try { const s = await syncMember(r.key); out[r.key] = `ok +${s.added} ~${s.updated} -${s.removed} bought ${s.purchased}`; }
    catch (e: any) { out[r.key] = 'error: ' + (e?.message || e); }
  }
  return out;
}
