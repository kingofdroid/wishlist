export const FAMILY = [
  { key: 'amanda', name: 'Amanda', birthday: '1966-02-27' },
  { key: 'robin', name: 'Robin', birthday: '1964-09-05' },
  { key: 'max', name: 'Max', birthday: '2000-12-09' },
  { key: 'scott', name: 'Scott', birthday: '2003-09-25' },
  { key: 'hugo', name: 'Hugo', birthday: '2005-10-20' },
] as const;

export type Key = (typeof FAMILY)[number]['key'];

export const isKey = (k: unknown): k is Key => typeof k === 'string' && FAMILY.some((f) => f.key === k);
export const nameOf = (k: string) => FAMILY.find((f) => f.key === k)?.name ?? 'Someone';

export const OCCASIONS = ['any', 'birthday', 'christmas'] as const;
export type Occasion = (typeof OCCASIONS)[number];
export const OCC_LABEL: Record<Occasion, string> = { any: 'Any occasion', birthday: 'Birthday', christmas: 'Christmas' };
