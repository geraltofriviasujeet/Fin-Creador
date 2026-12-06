-- In-app account deletion (Sprint 14.2; Apple requires it for apps with sign-up).
--
-- delete_my_account('DELETE') deletes the caller's Auth user. Every table that holds the
-- person's data references auth.users with ON DELETE CASCADE (profiles, accounts, ledger,
-- goals, budgets, loans, investments, Roma conversations, feedback, app signals, ...), and Auth's
-- own identities, sessions and refresh tokens cascade too, so this one delete removes all of it
-- and ends every session. The cost ledgers (roma_usage, roma_search_usage,
-- import_category_usage) keep their rows with user_id set to null: they hold no personal data,
-- only provider, model, tokens and cost.
--
-- The confirmation word is checked here as well as in the apps, so a stray call can't delete
-- anyone. The caller must also have signed in within the last 15 minutes (auth.users
-- last_sign_in_at; a token refresh doesn't change it), so a phone or browser left signed in
-- can't be used to delete the account: FC080 asks the apps to sign the person in again
-- (password, or Google) and retry. auth.uid() only: nobody can delete another person.
-- SECURITY DEFINER because clients have no privilege on auth.users; fixed search_path.

create function public.delete_my_account(p_confirm text)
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
  if coalesce((select u.last_sign_in_at from auth.users as u where u.id = v_user), '-infinity')
       < pg_catalog.now() - interval '15 minutes' then
    raise exception 'Please sign in again to delete your account' using errcode = 'FC080';
  end if;
  delete from auth.users where id = v_user;
end;
$$;

comment on function public.delete_my_account(text) is
  'Deletes the caller''s account and all their data (cascade from auth.users). Needs p_confirm = ''DELETE'' and a sign-in within the last 15 minutes.';

revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
