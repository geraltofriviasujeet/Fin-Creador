-- Admin recent sign-in (owner, 2026-12-09, review of #147): 60 minutes, not 15, measured from
-- THIS session's sign-in (session_signed_in_at(), the JWT's amr; see
-- 20261210130000_session_sign_in.sql), not auth.users.last_sign_in_at, which a sign-in on
-- another device would refresh. Same codes: FC087 not an admin, FC088 sign in again.
-- admin_gate() and every admin function call this check, so they change with it.

create or replace function public.admin_assert()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (select 1 from public.admins as a where a.user_id = v_user) then
    raise exception 'Not found' using errcode = 'FC087';
  end if;
  if coalesce(public.session_signed_in_at(), '-infinity') < pg_catalog.now() - interval '60 minutes' then
    raise exception 'Please sign in again' using errcode = 'FC088';
  end if;
end;
$$;

revoke execute on function public.admin_assert() from public, anon, authenticated;
