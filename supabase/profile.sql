-- Run this in Supabase Dashboard -> SQL Editor

create table if not exists public.profiles (
  -- Exact Supabase Auth user UUID is the primary key (no separate PK generated)
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  cyber_cafe_name text not null,
  mobile_number text not null,
  master_pin text,
  user_pin text,
  location jsonb not null default '{}'::jsonb,
  system_info jsonb not null default '{}'::jsonb,
  selected_apps jsonb not null default '[]'::jsonb,
  tos_accepted boolean not null default false,
  tos_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_profiles_pins_distinct check (
    user_pin is null or master_pin is null or user_pin <> master_pin
  )
);

create or replace function public.set_profiles_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_profiles_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Safe migration if table was created earlier (migrates old `pin` -> `master_pin`)
alter table public.profiles
  add column if not exists selected_apps jsonb not null default '[]'::jsonb;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'pin'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'master_pin'
  ) then
    alter table public.profiles rename column pin to master_pin;
  end if;
end $$;

alter table public.profiles
  add column if not exists master_pin text,
  add column if not exists user_pin text;

update public.profiles
  set user_pin = null
  where user_pin is not null
    and master_pin is not null
    and user_pin = master_pin;

alter table public.profiles
  drop constraint if exists chk_profiles_pins_distinct;

alter table public.profiles
  add constraint chk_profiles_pins_distinct
  check (user_pin is null or master_pin is null or user_pin <> master_pin);
