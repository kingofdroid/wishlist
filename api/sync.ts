import type { VercelRequest, VercelResponse } from '@vercel/node';
import { syncDue } from '../lib/amazon.js';

export const maxDuration = 300;

// Daily cron (see vercel.json). Re-imports every connected Amazon list that is more than 5 days old.
// Vercel sends Authorization: Bearer <CRON_SECRET> when that env var is set.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const result = await syncDue(req.query.force === '1');
    res.status(200).json({ ok: true, result });
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: e?.message || 'sync failed' });
  }
}
