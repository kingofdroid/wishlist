// Product lookup: given a product URL, pull title, price, description and image.
// Amazon product pages get specific selectors; everything else falls back to Open Graph / JSON-LD metadata.
import { load } from 'cheerio';

export type Lookup = { title: string; price: string; notes: string; image: string; url: string; source: 'amazon' | 'web' };

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const clean = (s: string | undefined) => (s || '').replace(/\s+/g, ' ').trim();

function pickPrice(s: string | undefined): string {
  const t = clean(s);
  const m = t.match(/((?:CDN|CA|US|AU|NZ|MX)?\$|£|€)\s?(\d[\d,]*(?:\.\d{2})?)/);
  return m ? `${m[1]}${m[2]}` : '';
}

export function canonicalProductUrl(input: string): string | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  if (/(^|\.)amazon\.[a-z.]+$/i.test(u.hostname)) {
    const m = u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
    if (m) return `${u.origin}/dp/${m[1].toUpperCase()}`;
  }
  return u.toString();
}

export function parseProductPage(html: string, finalUrl: string): Lookup {
  const $ = load(html);
  const host = (() => { try { return new URL(finalUrl).hostname; } catch { return ''; } })();
  const isAmazon = /(^|\.)amazon\.[a-z.]+$/i.test(host);
  const meta = (p: string) => clean($(`meta[property="${p}"], meta[name="${p}"]`).first().attr('content'));

  // JSON-LD Product, when present
  let ld: any = null;
  $('script[type="application/ld+json"]').each((_, s) => {
    if (ld) return;
    try {
      const j = JSON.parse($(s).text());
      const arr = Array.isArray(j) ? j : j && Array.isArray(j['@graph']) ? j['@graph'] : [j];
      ld = arr.find((x: any) => x && /Product/i.test(String(x['@type']))) || null;
    } catch { /* ignore */ }
  });
  const ldOffer = ld && (Array.isArray(ld.offers) ? ld.offers[0] : ld.offers);

  let title = '', price = '', notes = '', image = '';
  if (isAmazon) {
    title = clean($('#productTitle').text()) || clean($('#title').text());
    price = pickPrice($('#corePriceDisplay_desktop_feature_div .a-price .a-offscreen, #corePrice_feature_div .a-price .a-offscreen, #apex_desktop .a-price .a-offscreen').first().text())
      || pickPrice($('#priceblock_ourprice, #priceblock_dealprice, #price_inside_buybox, #tp_price_block_total_price_ww .a-offscreen').first().text())
      || pickPrice($('.a-price .a-offscreen').first().text())
      || pickPrice($('#kindle-price, #price').first().text());
    const bullets = $('#feature-bullets li:not(.aok-hidden) span.a-list-item').map((_, e) => clean($(e).text())).get().filter((t) => t && !/^›/.test(t)).slice(0, 5);
    notes = bullets.join('\n');
    image = $('#landingImage').attr('data-old-hires') || $('#landingImage').attr('src') || $('#imgTagWrapperId img').attr('src') || $('#ebooksImgBlkFront').attr('src') || '';
    if (!image) { const dyn = $('#landingImage').attr('data-a-dynamic-image'); if (dyn) { try { image = Object.keys(JSON.parse(dyn))[0] || ''; } catch { /* ignore */ } } }
  }
  title = title || clean(ld?.name) || meta('og:title') || meta('twitter:title') || clean($('title').text());
  title = title.replace(/\s*[|:-]\s*amazon(\.[a-z.]+)?\s*$/i, '').trim();
  if (!price) {
    const amt = ldOffer?.price ?? ldOffer?.lowPrice ?? ldOffer?.priceSpecification?.price;
    const cur = ldOffer?.priceCurrency || meta('product:price:currency') || meta('og:price:currency');
    const metaAmt = meta('product:price:amount') || meta('og:price:amount');
    const a = amt != null ? String(amt) : metaAmt;
    if (a && /^\d/.test(a)) price = (cur === 'CAD' ? 'CA$' : cur === 'USD' ? 'US$' : cur === 'GBP' ? '£' : cur === 'EUR' ? '€' : cur ? cur + ' ' : '$') + Number(a).toFixed(2).replace(/\.00$/, '');
    if (!price) price = pickPrice($('[itemprop="price"]').attr('content') || $('[itemprop="price"]').text()) || pickPrice($('.price, .product-price, [class*="price"]').first().text());
  }
  if (!notes) notes = clean(ld?.description) || meta('og:description') || meta('description');
  if (notes.length > 600) notes = notes.slice(0, 597).replace(/\s+\S*$/, '') + '…';
  if (!image) image = clean(ld?.image && (Array.isArray(ld.image) ? ld.image[0] : typeof ld.image === 'object' ? ld.image.url : ld.image)) || meta('og:image') || meta('twitter:image');
  if (image && !/^https?:\/\//i.test(image)) { try { image = new URL(image, finalUrl).toString(); } catch { image = ''; } }
  return { title: title.slice(0, 200), price: price.slice(0, 60), notes: notes.slice(0, 1000), image: image.slice(0, 1000), url: finalUrl, source: isAmazon ? 'amazon' : 'web' };
}

export class LookupBlocked extends Error {}

async function fetchPage(url: string, mobile = false) {
  const r = await fetch(url, { redirect: 'follow', headers: {
    'User-Agent': mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' : UA,
    'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-CA,en;q=0.9' } });
  const html = await r.text();
  const blocked = r.status === 503 || /Robot Check|api-services-support@amazon\.com|automated access|Enter the characters you see below/i.test(html.slice(0, 30000));
  return { r, html, blocked };
}

export async function lookupProduct(input: string): Promise<Lookup> {
  const url = canonicalProductUrl(input);
  if (!url) throw new Error('That does not look like a web link.');
  const isAmazon = /(^|\.)amazon\.[a-z.]+\//i.test(url);
  let last: { r: Response; html: string; blocked: boolean } | null = null;
  const attempts = isAmazon ? [url, url.replace('/dp/', '/gp/aw/d/')] : [url];
  for (let i = 0; i < attempts.length; i++) {
    try { last = await fetchPage(attempts[i], i === 1); } catch (e: any) { throw new Error('Could not reach that site: ' + (e?.message || e)); }
    if (!last.blocked && last.r.ok) {
      const out = parseProductPage(last.html, last.r.url || attempts[i]);
      if (out.title) return { ...out, url };
    }
  }
  if (last && !last.blocked && !last.r.ok) throw new Error(`The site answered ${last.r.status}.`);
  if (last?.blocked) throw new LookupBlocked('Amazon blocked the lookup this time.');
  throw new Error('Could not read a product title from that page.');
}
