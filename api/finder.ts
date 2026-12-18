import Anthropic from '@anthropic-ai/sdk';
import { OCC_LABEL, isKey, nameOf, type Occasion } from '../lib/family.js';
import { HttpError, body, route, str } from '../lib/http.js';
import { visibleState, type Item } from '../lib/state.js';

export const maxDuration = 120;

const MODEL = process.env.FINDER_MODEL || 'claude-sonnet-5-5';

type Idea = { title: string; url: string; price: string; store: string; why: string };

function line(i: Item) {
  const bits = [i.title];
  if (i.price) bits.push(`(${i.price})`);
  if (i.occasion !== 'any') bits.push(`[${OCC_LABEL[i.occasion as Occasion]}]`);
  if (i.priority === 3) bits.push('[really wants]');
  if (i.priority === 1) bits.push('[nice to have]');
  const s = '- ' + bits.join(' ');
  return i.notes ? s + ': ' + i.notes.replace(/\s+/g, ' ').slice(0, 160) : s;
}

function nextOccurrence(month: number, day: number) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  let d = new Date(t.getFullYear(), month - 1, day);
  if (d < t) d = new Date(t.getFullYear() + 1, month - 1, day);
  return { date: d, days: Math.round((d.getTime() - t.getTime()) / 86400000) };
}

export default route(async (req, _res, me) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, 'The gift finder is not set up yet (ANTHROPIC_API_KEY is missing).');
  const b = body(req);
  const forKey = isKey(b.forKey) ? b.forKey : me;
  const occasion: Occasion = (['any', 'birthday', 'christmas'] as const).includes(b.occasion) ? b.occasion : 'any';
  const brief = str(b.brief, 1500), budget = str(b.budget, 80), ship = str(b.ship, 60) || 'Canada';
  const itemId = str(b.itemId, 64);
  const mode = b.mode === 'where' ? 'where' : 'similar';

  // Same visibility rules as the page: the viewer's own surprises and reservations are never in the prompt.
  const state = await visibleState(me);
  const forMe = forKey === me;
  const who = nameOf(forKey);
  const items = state.items.filter((i) => i.owner === forKey);
  const res = new Map(state.reservations.map((r) => [r.itemId, r]));
  const claimed = (i: Item) => res.has(i.id) || i.extPurchased;
  const open = items.filter((i) => !i.received && !i.secret && (forMe || !claimed(i)));
  const taken = forMe ? [] : items.filter((i) => !i.received && !i.secret && claimed(i));
  const surprises = forMe ? [] : items.filter((i) => !i.received && i.secret);
  const got = items.filter((i) => i.received);
  const focus = itemId ? items.find((i) => i.id === itemId) : null;
  if (itemId && !focus) throw new HttpError(404, 'That item is gone.');
  if (!focus && !items.length && !brief) throw new HttpError(400, `${who}'s list is empty, so add a sentence about them first.`);

  const m = state.members.find((x) => x.key === forKey);
  let bday = '';
  if (m?.birthday) {
    const mm = m.birthday.length === 5 ? m.birthday : m.birthday.slice(5);
    const year = m.birthday.length === 10 ? +m.birthday.slice(0, 4) : null;
    const { date, days } = nextOccurrence(+mm.slice(0, 2), +mm.slice(3));
    bday = ` (their birthday is in ${days} days${year ? `, turning ${date.getFullYear() - year}` : ''})`;
  }

  const ctx = [
    open.length ? `On their wishlist, still unclaimed (strongest taste signals; do not repeat these):\n${open.map(line).join('\n')}` : '',
    taken.length ? `Already being bought by someone else (avoid anything similar):\n${taken.map(line).join('\n')}` : '',
    surprises.length ? `Surprise gifts the family already has planned (avoid duplicates):\n${surprises.map(line).join('\n')}` : '',
    got.length ? `Things they already received (they own these now):\n${got.map((i) => '- ' + i.title).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');

  const JSON_SHAPE = 'Respond with ONLY a JSON object, no prose before or after, in this exact shape:\n{"ideas":[{"title":"product name","url":"https://product page","price":"approximate price with currency","store":"retailer","why":"one sentence on why it fits"}]}';
  const desc = focus ? `- ${focus.title}${focus.price ? ` (${focus.price})` : ''}${focus.url ? ' ' + focus.url : ''}${focus.notes ? '\n  Notes: ' + focus.notes.replace(/\s+/g, ' ').slice(0, 300) : ''}` : '';
  const prompt = focus && mode === 'where'
? `Find where to buy this exact product right now. ${who} has it on their wishlist:
${desc}

Search the web and return up to 5 retailer listings for the SAME product (same brand and model; colour or size variants are fine) that ship to ${ship}. Prefer reputable retailers and the manufacturer. Lowest total price first. In "why", note stock, shipping or sale details you found. Use the exact product page URL. If you cannot find the exact product, return an empty list rather than substitutes.

${JSON_SHAPE.replace('"title":"product name"', '"title":"product name as listed"')}`
: focus
? `You are a thoughtful gift finder for a family. ${who} has this on their wishlist:
- ${focus.title}${focus.price ? ` (${focus.price})` : ''}${focus.url ? ' ' + focus.url : ''}${focus.notes ? '\n  Notes: ' + focus.notes.replace(/\s+/g, ' ').slice(0, 300) : ''}

Find 5 specific, currently purchasable ideas tied to THIS item: 1 or 2 alternatives (other brands or models at a similar or lower price, in case this exact one is unavailable or overpriced), 2 or 3 complementary add-ons or accessories that go with it, and 1 upgrade. Never suggest the identical product. Must ship to: ${ship}.
${ctx ? 'For taste and to avoid duplicates, the rest of their list:\n' + ctx + '\n\n' : ''}Search the web for real products from reputable retailers that ship to ${ship}. Prefer a product page URL over a search page.

${JSON_SHAPE}`
: `You are a thoughtful gift finder for a family. Find 6 specific, currently purchasable gift ideas for ${who}.
Occasion: ${OCC_LABEL[occasion]}${bday}. Budget: ${budget || 'not specified'}. Must ship to: ${ship}.

${ctx ? ctx + '\n\n' : ''}${brief ? 'Extra context from the family: ' + brief + '\n\n' : ''}Infer their taste, hobbies and price comfort from the list above and suggest things in the same spirit, not the same items. Search the web for real products from reputable retailers that ship to ${ship}. Prefer a product page URL over a search page. Vary price points within budget and avoid generic suggestions.

${JSON_SHAPE}`;

  const client = new Anthropic();
  let msg;
  try {
    msg = await client.messages.create({
      model: MODEL,
      max_tokens: 3000,
      messages: [{ role: 'user', content: prompt }],
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6, user_location: { type: 'approximate', country: countryCode(ship), timezone: 'America/Edmonton' } } as any],
    });
  } catch (e: any) {
    const status = e?.status;
    if (status === 401) throw new HttpError(503, 'The Anthropic API key is invalid.');
    if (status === 429) throw new HttpError(429, 'Claude is rate-limited right now. Try again in a minute.');
    if (status === 400 && /credit|billing/i.test(e?.message || '')) throw new HttpError(503, 'The Anthropic account is out of credit.');
    throw new HttpError(502, 'Claude could not run the search: ' + (e?.message || 'unknown error'));
  }

  const text = msg.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
  const ideas = parseIdeas(text);
  const searches = (msg.usage as any)?.server_tool_use?.web_search_requests ?? 0;
  return { ideas, searches, model: msg.model };
});

function parseIdeas(text: string): Idea[] {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) return [];
  let v: any;
  try { v = JSON.parse(text.slice(start, end + 1)); } catch { return []; }
  const arr = Array.isArray(v) ? v : Array.isArray(v?.ideas) ? v.ideas : [];
  return arr.filter((x: any) => x && typeof x === 'object' && x.title).slice(0, 8).map((x: any) => ({
    title: String(x.title).slice(0, 200),
    url: typeof x.url === 'string' && /^https?:\/\//i.test(x.url) ? x.url.slice(0, 1000) : '',
    price: x.price == null ? '' : String(x.price).slice(0, 60),
    store: x.store == null ? '' : String(x.store).slice(0, 80),
    why: x.why == null ? '' : String(x.why).slice(0, 400),
  }));
}

function countryCode(ship: string) {
  const s = ship.toLowerCase();
  if (/canada/.test(s)) return 'CA';
  if (/\b(us|usa|united states|america)\b/.test(s)) return 'US';
  if (/\b(uk|united kingdom|england|britain|scotland|wales)\b/.test(s)) return 'GB';
  if (/australia/.test(s)) return 'AU';
  return 'CA';
}
