-- EON Launcher account profiles (Discord sign-in via Supabase Auth)
-- Run this migration in the Supabase SQL Editor for project psliqrenbdbwhdymaddr.

create table if not exists public.eon_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'EON Player',
  owned_cosmetics jsonb not null default '[]'::jsonb,
  locker jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.eon_profiles enable row level security;
grant select, insert, update on public.eon_profiles to authenticated;

drop policy if exists "Users can read their own EON profile" on public.eon_profiles;
create policy "Users can read their own EON profile"
  on public.eon_profiles for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own EON profile" on public.eon_profiles;
create policy "Users can create their own EON profile"
  on public.eon_profiles for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own EON profile" on public.eon_profiles;
create policy "Users can update their own EON profile"
  on public.eon_profiles for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create or replace function public.set_eon_profile_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_eon_profile_updated_at on public.eon_profiles;
create trigger set_eon_profile_updated_at
  before update on public.eon_profiles
  for each row execute function public.set_eon_profile_updated_at();
