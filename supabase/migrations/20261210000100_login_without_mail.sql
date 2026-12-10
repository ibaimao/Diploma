-- Previously pending password accounts can now sign in. Activate only an
-- internal identifier: the old unverified mailbox must never become verified.
with activated as (
  update auth.users u
  set email = gen_random_uuid()::text || '@planner.invalid',
      email_confirmed_at = now(),
      raw_user_meta_data = (u.raw_user_meta_data - 'email') || '{"email_verified":true}'::jsonb,
      updated_at = now()
  from public.profiles p
  where u.id = p.id and u.email_confirmed_at is null
    and u.email is not null and coalesce(u.encrypted_password, '') <> ''
    and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email')
  returning u.id, u.email
)
update auth.identities i
set identity_data = i.identity_data || jsonb_build_object('email', a.email, 'email_verified', true),
    updated_at = now()
from activated a where i.user_id = a.id and i.provider = 'email';

-- Retire outstanding codes issued by the previous registration and reset flows.
update auth.users u set confirmation_token = '', recovery_token = ''
from public.profiles p where p.id = u.id
  and (coalesce(u.confirmation_token, '') <> '' or coalesce(u.recovery_token, '') <> '');

delete from auth.one_time_tokens t using public.profiles p
where t.user_id = p.id and t.token_type in ('confirmation_token', 'recovery_token');
