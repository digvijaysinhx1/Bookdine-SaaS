-- Trusted first-admin provisioning only. Run in Supabase SQL Editor as postgres
-- after creating and confirming the account in Supabase Auth.
-- Replace the UUID, name, and email; the UUID/email pair must match auth.users.
insert into public.platform_admins (id, name, email)
select id, '<ADMIN_NAME>', email
from auth.users
where id = '<AUTH_USER_UUID>'::uuid
  and email = '<ADMIN_EMAIL>'
on conflict (id) do nothing;

-- Verify that exactly one active profile exists:
-- select id, name, email, is_active from public.platform_admins
-- where id = '<AUTH_USER_UUID>'::uuid;
