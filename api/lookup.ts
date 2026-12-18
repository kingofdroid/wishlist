import Anthropic from '@anthropic-ai/sdk';
import { HttpError, body, route, str } from '../lib/http.js';
import { LookupBlocked, canonicalProductUrl, lookupProduct, type Lookup } from '../lib/lookup.js';

export const maxDuration = 60;

// POST { url } -> { title, price, notes, image, url, source }
// Direct fetch first; if the store blocks us, ask Claude (web search) to identify the product from the link.
export default route(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const url = str(body(req).url, 1000);
  if (!url) throw new HttpError(400, 'Paste a link first.');
  try {
    return await lookupProduct(url);
  } catch (e: any) {
    if (!(e instanceof LookupBlocked) || !process.env.ANTHROPIC_API_KEY) throw new HttpError(502, e?.message || 'Could not read that page.');
  }
  const canon = canonicalProductUrl(url) || url;
  const asin = canon.match(/\/dp\/([A-Z0-9]{10})/i)?.[1];
  const client = new Anthropic();
  let msg;
  try {
    msg = await client.messages.create({
      model: process.env.FINDER_MODEL || 'claude-sonnet-5-5',
      max_tokens: 800,
      messages: [{ role: 'user', content: `Identify the product at this link: ${canon}${asin ? ` (Amazon ASIN ${asin})` : ''}.
Search the web for it. Return ONLY JSON, no prose: {"title":"exact product name as the store lists it","price":"current price with currency symbol, or empty string if unknown","description":"two or three short lines of the key specs or features, separated by \\n","image":"https URL of the main product image if you found one, else empty string"}` }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 } as any],
    });
  } catch (e: any) {
    throw new HttpError(502, 'Amazon blocked the lookup and the Claude fallback failed: ' + (e?.message || 'unknown error'));
  }
  const text = msg.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  let v: any = null;
  try { v = a >= 0 ? JSON.parse(text.slice(a, z + 1)) : null; } catch { v = null; }
  if (!v?.title) throw new HttpError(502, 'Amazon blocked the lookup and Claude could not identify the product. Fill the fields in by hand.');
  const out: Lookup = {
    title: String(v.title).slice(0, 200),
    price: String(v.price || '').slice(0, 60),
    notes: String(v.description || '').replace(/\\n/g, '\n').slice(0, 1000),
    image: /^https:\/\//i.test(String(v.image || '')) ? String(v.image).slice(0, 1000) : '',
    url: canon, source: /amazon\./i.test(canon) ? 'amazon' : 'web',
  };
  return { ...out, via: 'claude' };
});
