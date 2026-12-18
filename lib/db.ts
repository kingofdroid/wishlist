// One tagged-template `sql` function for both Neon (production) and PGlite (local dev).
// Usage: const rows = await sql`select * from items where owner = ${owner}`;

export type Row = Record<string, any>;
export type Sql = (strings: TemplateStringsArray, ...values: any[]) => Promise<Row[]>;

let cached: Promise<Sql> | null = null;

async function connect(): Promise<Sql> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  let sql: Sql;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    const q = neon(url);
    sql = (s, ...v) => q(s, ...v) as Promise<Row[]>;
  } else if (process.env.VERCEL) {
    throw new Error('DATABASE_URL is not set. Add the Neon Postgres integration to this Vercel project.');
  } else {
    // Local development: in-memory Postgres, wiped on restart.
    const modName = '@electric-sql/pglite';
    const { PGlite } = await import(/* webpackIgnore: true */ modName);
    const pg = new PGlite();
    sql = async (s, ...v) => (await pg.sql(s, ...v)).rows as Row[];
    console.log('[db] DATABASE_URL not set, using in-memory PGlite');
  }
  await migrate(sql);
  return sql;
}

async function migrate(sql: Sql) {
  await sql`create table if not exists members (
    key text primary key,
    name text not null,
    birthday text,
    updated_at bigint
  )`;
  await sql`create table if not exists items (
    id text primary key,
    owner text not null,
    title text not null,
    url text not null default '',
    price text not null default '',
    notes text not null default '',
    occasion text not null default 'any',
    priority int not null default 2,
    secret boolean not null default false,
    added_by text not null,
    received boolean not null default false,
    received_at bigint,
    created_at bigint not null
  )`;
  await sql`create table if not exists reservations (
    item_id text primary key references items(id) on delete cascade,
    by_key text not null,
    status text not null default 'reserved',
    at bigint not null
  )`;
  // Amazon wishlist import (added later; safe to re-run)
  await sql`alter table members add column if not exists amazon_url text`;
  await sql`alter table members add column if not exists amazon_name text`;
  await sql`alter table members add column if not exists amazon_synced_at bigint`;
  await sql`alter table members add column if not exists amazon_error text`;
  await sql`alter table items add column if not exists source text not null default 'manual'`;
  await sql`alter table items add column if not exists ext_id text`;
  await sql`alter table items add column if not exists image text not null default ''`;
  await sql`alter table items add column if not exists ext_purchased boolean not null default false`;
  await sql`alter table items add column if not exists removed_at bigint`;
  await sql`alter table items add column if not exists hidden boolean not null default false`;
  await sql`create index if not exists items_owner_ext on items(owner, ext_id)`;
  // Celebration planning
  await sql`create table if not exists events (
    id text primary key,
    date text not null,
    set_by text,
    updated_at bigint
  )`;
  await sql`create table if not exists rsvps (
    event_id text not null,
    by_key text not null,
    status text,
    alt_date text,
    note text not null default '',
    home_from text,
    home_to text,
    at bigint not null,
    primary key (event_id, by_key)
  )`;
  // Pitching in on bigger gifts
  await sql`create table if not exists pitches (
    id text primary key,
    item_id text not null references items(id) on delete cascade,
    asked_by text not null,
    asked_key text not null,
    amount text not null default '',
    note text not null default '',
    status text not null default 'asked',
    at bigint not null,
    answered_at bigint
  )`;
}

export function db(): Promise<Sql> {
  if (!cached) cached = connect().catch((e) => { cached = null; throw e; });
  return cached;
}
