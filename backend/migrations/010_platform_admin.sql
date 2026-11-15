-- Platform administrators are independent of restaurant profiles. Provision rows
-- only through a trusted SQL operation or backend setup process.
create table if not exists public.platform_admins (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_platform_admin_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger platform_admins_updated_at
before update on public.platform_admins
for each row execute function public.set_platform_admin_updated_at();

create table if not exists public.platform_activity (
  id bigint generated always as identity primary key,
  actor_user_id uuid references public.users(id) on delete set null,
  actor_platform_admin_id uuid references public.platform_admins(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists platform_activity_created_at_idx
  on public.platform_activity(created_at desc);

alter table public.platform_admins enable row level security;
alter table public.platform_activity enable row level security;

-- Explicit deny policies plus revoked client grants prevent self-provisioning.
create policy platform_admins_deny_client_access
  on public.platform_admins for all to anon, authenticated
  using (false) with check (false);
create policy platform_activity_deny_client_access
  on public.platform_activity for all to anon, authenticated
  using (false) with check (false);

revoke all on table public.platform_admins, public.platform_activity from public, anon, authenticated;
grant select, insert, update, delete on table public.platform_admins, public.platform_activity to service_role;
revoke all on function public.set_platform_admin_updated_at() from public, anon, authenticated;
grant execute on function public.set_platform_admin_updated_at() to service_role;
