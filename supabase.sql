-- Run once in Supabase: SQL Editor -> New query -> paste -> Run
create table if not exists public.scores (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 16),
  time_s real not null check (time_s > 30 and time_s < 36000),
  created_at timestamptz not null default now()
);
alter table public.scores enable row level security;
create policy "anyone can read scores" on public.scores for select to anon using (true);
create policy "anyone can add a score" on public.scores for insert to anon with check (true);
grant select, insert on public.scores to anon;

-- Update 2: allow partial runs (ranked by apples, then time). Run once.
alter table public.scores add column if not exists apples int not null default 25 check (apples between 1 and 25);
alter table public.scores drop constraint if exists scores_time_s_check;
alter table public.scores add constraint scores_time_s_check check (time_s > apples and time_s < 36000);

-- Update 3: a full run is now 30 apples. Run once.
alter table public.scores drop constraint if exists scores_apples_check;
alter table public.scores add constraint scores_apples_check check (apples between 1 and 30);
