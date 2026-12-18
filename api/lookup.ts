import { HttpError, body, route, str } from '../lib/http.js';
import { lookupProduct } from '../lib/lookup.js';

export const maxDuration = 30;

// POST { url } -> { title, price, notes, image, url, source }
export default route(async (req) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const url = str(body(req).url, 1000);
  if (!url) throw new HttpError(400, 'Paste a link first.');
  try {
    return await lookupProduct(url);
  } catch (e: any) {
    throw new HttpError(502, e?.message || 'Could not read that page.');
  }
});
