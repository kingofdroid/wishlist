// Celebration planning: one event per upcoming occasion (Christmas, each birthday).
// The default celebration date is Christmas Day, or the Sunday nearest a birthday.
// Rows in `events` only hold overrides (a moved date); `rsvps` hold each person's answer.
import { FAMILY } from './family.js';

export type Occasion = { id: string; kind: 'christmas' | 'birthday'; person: string | null; year: number; occasionDate: string; defaultDate: string; label: string };

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

function todayLocal(): Date {
  // Dates are family-local (Calgary). Serverless runs in UTC, so shift to America/Edmonton before taking the calendar day.
  const s = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Edmonton' }); // YYYY-MM-DD
  return fromIso(s);
}

export function nextOccurrence(month: number, day: number, today = todayLocal()): Date {
  let d = new Date(today.getFullYear(), month - 1, day);
  if (d < today) d = new Date(today.getFullYear() + 1, month - 1, day);
  return d;
}

/** Sunday nearest to d (Mon-Wed go back, Thu-Sat go forward); never earlier than today. */
export function nearestSunday(d: Date, today = todayLocal()): Date {
  const dow = d.getDay();
  const s = new Date(d);
  if (dow !== 0) s.setDate(d.getDate() + (dow <= 3 ? -dow : 7 - dow));
  if (s < today) s.setDate(s.getDate() + 7);
  return s;
}

export function upcomingOccasions(today = todayLocal()): Occasion[] {
  const xmas = nextOccurrence(12, 25, today);
  const out: Occasion[] = [{ id: `christmas-${xmas.getFullYear()}`, kind: 'christmas', person: null, year: xmas.getFullYear(), occasionDate: iso(xmas), defaultDate: iso(xmas), label: 'Christmas' }];
  for (const f of FAMILY) {
    const [, m, d] = f.birthday.split('-').map(Number);
    const b = nextOccurrence(m, d, today);
    out.push({ id: `birthday-${f.key}-${b.getFullYear()}`, kind: 'birthday', person: f.key, year: b.getFullYear(), occasionDate: iso(b), defaultDate: iso(nearestSunday(b, today)), label: `${f.name}'s birthday` });
  }
  return out;
}

export const isIsoDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(fromIso(s).getTime());
