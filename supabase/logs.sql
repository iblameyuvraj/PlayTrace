-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.logs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete cascade,
  level text not null check (level in ('info', 'warn', 'error', 'success', 'debug')),
  tag text not null,
  tag_color text not null default '#FF6A00',
  message text not null,
  meta jsonb not null default '{}'::jsonb,
  -- Populated and prioritized ONLY for error events
  error_logs jsonb,
  priority smallint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_logs_profile_created_at
  on public.logs (profile_id, created_at desc);

create index if not exists idx_logs_priority_created_at
  on public.logs (priority desc, created_at desc);

create index if not exists idx_logs_error_only
  on public.logs (created_at desc)
  where error_logs is not null;

alter table public.logs enable row level security;

drop policy if exists "Users can view own logs" on public.logs;
create policy "Users can view own logs"
  on public.logs
  for select
  using (auth.uid() = profile_id);

drop policy if exists "Users can insert own logs" on public.logs;
create policy "Users can insert own logs"
  on public.logs
  for insert
  with check (auth.uid() = profile_id);

drop policy if exists "Users can delete own logs" on public.logs;
create policy "Users can delete own logs"
  on public.logs
  for delete
  using (auth.uid() = profile_id);
