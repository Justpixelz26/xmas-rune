-- XMAS launch state. Lives in its own schema, closed to every API role. Only the xmas-launch function reads it.
create schema if not exists xmas;
revoke all on schema xmas from public, anon, authenticated;

create table xmas.config (
  id int primary key default 1 check (id = 1),
  rune_name text not null default 'XMAS' check (rune_name ~ '^[A-Z]{1,26}$'),
  target_block int not null default 981707,
  original_mint text, rune_mint text, rune_ticker text, wallet text,
  dev_buy_sol numeric not null default 0.5 check (dev_buy_sol >= 0),
  reservation_limit_sol numeric not null default 2 check (reservation_limit_sol >= 0),
  total_limit_sol numeric check (total_limit_sol >= 0),
  etchy_pair boolean, etchy_pair_note text,
  reservation_sig text, reservation_confirmed boolean not null default false, reservation_note text,
  launch_sig text,
  armed boolean not null default false, stopped boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into xmas.config default values;

create table xmas.state (
  id int primary key default 1 check (id = 1),
  facts jsonb not null default '{}', stage text not null default 'awaiting_unlock', halt text, reason text,
  reached jsonb not null default '{}', checked_at timestamptz, lease_until timestamptz
);
insert into xmas.state default values;

create table xmas.blocks (height int primary key, hash text not null, etched_index int, note text, scanned_at timestamptz not null default now());
create table xmas.events (id bigint generated always as identity primary key, at timestamptz not null default now(), kind text not null, title text not null, detail text, link text);
create table xmas.logs (id bigint generated always as identity primary key, at timestamptz not null default now(), source text not null, message text not null);
create table xmas.alerts (key text primary key, body text not null, created_at timestamptz not null default now(), sent_at timestamptz, attempts int not null default 0, last_error text);
create table xmas.dry_runs (id bigint generated always as identity primary key, at timestamptz not null default now(), passed boolean not null, result jsonb not null);
create table xmas.secrets (key text primary key, value text not null);
create table xmas.tokens (hash text primary key, kind text not null check (kind in ('login','session','pair')), expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now());
create index on xmas.events (at desc); create index on xmas.logs (at desc); create index on xmas.alerts (sent_at) where sent_at is null;

alter table xmas.config enable row level security; alter table xmas.state enable row level security; alter table xmas.blocks enable row level security;
alter table xmas.events enable row level security; alter table xmas.logs enable row level security; alter table xmas.alerts enable row level security;
alter table xmas.dry_runs enable row level security; alter table xmas.secrets enable row level security; alter table xmas.tokens enable row level security;
revoke all on all tables in schema xmas from public, anon, authenticated;

insert into xmas.secrets values ('cron', encode(extensions.gen_random_bytes(32),'hex')), ('webhook', encode(extensions.gen_random_bytes(24),'hex'));
