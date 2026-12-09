-- Recent sign-in checks use THIS session's sign-in time (owner, 2026-12-09, review of #147).
--
-- auth.users.last_sign_in_at is account-wide: a fresh sign-in on the phone made an old,
-- left-open web session pass the "signed in recently" check too. The check now reads the
-- session's own authentication time from its JWT: auth.jwt() -> 'amr', a list of
-- {method, timestamp} for how this session signed in (password, oauth, otp, ...; Supabase
-- keeps it on every token refresh, so refreshing doesn't make a session "recent"). The latest
-- timestamp counts. A token with no amr (or no number in it) is refused: sign in again.
--
-- session_signed_in_at(): that time, or null. Called by the SECURITY DEFINER checks only.
--
-- delete_my_account (14.2, 20261206120000, already on prod and not edited) is replaced here
-- with the same body and window (15 minutes, FC080); only the source of the sign-in time
-- changes. The admin check moves in 20261210140000_admin_session_sign_in.sql.

create function public.session_signed_in_at()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select pg_catalog.to_timestamp(max((e ->> 'timestamp')::double precision))
    from pg_catalog.jsonb_array_elements(
           case when pg_catalog.jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end
         ) as e
   where pg_catalog.jsonb_typeof(e -> 'timestamp') = 'number';
$$;

comment on function public.session_signed_in_at() is
  'When the calling session signed in: the latest amr timestamp in its JWT, or null. For recent-sign-in checks.';

revoke execute on function public.session_signed_in_at() from public, anon, authenticated;

create or replace function public.delete_my_account(p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_confirm is distinct from 'DELETE' then
    raise exception 'Type DELETE to confirm' using errcode = 'FC079';
  end if;
  if coalesce(public.session_signed_in_at(), '-infinity') < pg_catalog.now() - interval '15 minutes' then
    raise exception 'Please sign in again to delete your account' using errcode = 'FC080';
  end if;
  delete from auth.users where id = v_user;
end;
$$;

comment on function public.delete_my_account(text) is
  'Deletes the caller''s account and all their data (cascade from auth.users). Needs p_confirm = ''DELETE'' and this session signed in within the last 15 minutes (JWT amr).';
