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
