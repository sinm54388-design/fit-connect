create table if not exists public.fit_weight_records (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.fit_members(id) on delete restrict,
 recorded_on date not null,
 weight_kg numeric(6,1) not null check (weight_kg > 0 and weight_kg <= 99999.9),
 version integer not null default 1 check (version > 0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(member_id, recorded_on)
);
alter table public.fit_weight_records enable row level security;
revoke all on public.fit_weight_records from public, anon, authenticated;
grant select, insert, update, delete on public.fit_weight_records to service_role;
