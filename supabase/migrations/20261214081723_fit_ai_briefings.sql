-- Applied in production 2026-12-14; aggregate text only, isolated from member data.
create table public.fit_ai_briefings (
  briefing_date date primary key,
  briefing text not null check (char_length(briefing) between 1 and 2000),
  generated_at timestamptz not null default now()
);
alter table public.fit_ai_briefings enable row level security;
revoke all on table public.fit_ai_briefings from public, anon, authenticated, service_role;
grant select on table public.fit_ai_briefings to service_role;
