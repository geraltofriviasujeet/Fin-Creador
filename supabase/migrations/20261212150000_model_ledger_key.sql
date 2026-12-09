-- Model ledger writes from the server only (owner brief 2026-12-10, follow-up to 15a-2c review).
--
-- Until now a signed-in person could call the ledger functions themselves (the web server calls
-- them under the person's own token): settle their own reservation with any tokens, cost or
-- outcome, release one, or open reservations. Now only the web server can, without a
-- service-role key: it holds a server-only secret (env MODEL_LEDGER_KEY, a Vercel secret) and
-- sends it with each call; the database keeps only its SHA-256 (model_ledger_keys, no client
-- access), as roma_eval_writers does for eval runs.
--
-- The nine ledger functions keep their bodies (not repeated here) and lose EXECUTE for clients:
--   Roma questions      roma_begin_request, roma_settle_request, roma_release_request
--   UPI categorising    import_categories_begin, import_categories_settle, import_categories_release
--   web lookups         roma_search_begin, roma_search_settle, roma_search_release
-- Each has a server_* twin taking p_server_key first, then the same arguments. The twin checks
-- the key (FC093 otherwise) and calls the original. It still runs under the person's token, so
-- every rule inside (auth.uid(), opt-in, kill switch, monthly and daily caps, own rows only,
-- once only) is unchanged, and so is the cap accounting.
--
-- Not changed: roma_knowledge_embed (called by the embed Edge Function under the person's
-- token; it only counts a person's own embeddings toward the caps, never cost or tokens).
--
-- The owner adds the key's hash on each project (the hash made on their own machine):
--   printf %s "$MODEL_LEDGER_KEY" | shasum -a 256
--   insert into public.model_ledger_keys (secret_sha256) values ('<the 64 hex characters>');
-- Two rows may exist while a key is rotated; delete the old one after the new is deployed.
--
-- New error code: FC093 not the server (no key, or not a known key).

create table public.model_ledger_keys (
  secret_sha256 text primary key,
  created_at    timestamptz not null default now(),

  constraint model_ledger_keys_hash check (secret_sha256 ~ '^[0-9a-f]{64}$')
);

comment on table public.model_ledger_keys is
  'SHA-256 of the server-only key (MODEL_LEDGER_KEY) the web server sends to the server_* ledger functions. Added by the owner in the SQL editor. No client access.';

revoke all on table public.model_ledger_keys from anon, authenticated;
alter table public.model_ledger_keys enable row level security;

-- FC093 unless p_key hashes to a row in model_ledger_keys. Not callable by clients.
create function public.server_key_assert(p_key text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_key is null
     or pg_catalog.length(p_key) not between 32 and 200
     or not exists (
       select 1 from public.model_ledger_keys as k
        where k.secret_sha256 = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_key, 'UTF8')), 'hex')
     ) then
    raise exception 'Not allowed' using errcode = 'FC093';
  end if;
end;
$$;

revoke execute on function public.server_key_assert(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Clients can no longer call the ledger functions themselves
-- ---------------------------------------------------------------------------

revoke execute on function public.roma_begin_request(text, text) from public, anon, authenticated;
revoke execute on function public.roma_settle_request(uuid, integer, integer, numeric, text) from public, anon, authenticated;
revoke execute on function public.roma_release_request(uuid) from public, anon, authenticated;
revoke execute on function public.import_categories_begin(text, text) from public, anon, authenticated;
revoke execute on function public.import_categories_settle(uuid, integer, integer, numeric) from public, anon, authenticated;
revoke execute on function public.import_categories_release(uuid) from public, anon, authenticated;
revoke execute on function public.roma_search_begin(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.roma_search_settle(uuid, integer) from public, anon, authenticated;
revoke execute on function public.roma_search_release(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The server's twins
-- ---------------------------------------------------------------------------

create function public.server_roma_begin_request(p_server_key text, p_provider text, p_model text)
returns table (outcome text, request_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return query select b.outcome, b.request_id from public.roma_begin_request(p_provider, p_model) as b;
end;
$$;

create function public.server_roma_settle_request(
  p_server_key text,
  p_request_id uuid,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_usd numeric,
  p_outcome text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return public.roma_settle_request(p_request_id, p_input_tokens, p_output_tokens, p_cost_usd, p_outcome);
end;
$$;

create function public.server_roma_release_request(p_server_key text, p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return public.roma_release_request(p_request_id);
end;
$$;

create function public.server_import_categories_begin(p_server_key text, p_provider text, p_model text)
returns table (outcome text, request_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return query select b.outcome, b.request_id from public.import_categories_begin(p_provider, p_model) as b;
end;
$$;

create function public.server_import_categories_settle(
  p_server_key text,
  p_request_id uuid,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_usd numeric
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return public.import_categories_settle(p_request_id, p_input_tokens, p_output_tokens, p_cost_usd);
end;
$$;

create function public.server_import_categories_release(p_server_key text, p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return public.import_categories_release(p_request_id);
end;
$$;

create function public.server_roma_search_begin(p_server_key text, p_request_id uuid, p_provider text, p_plan boolean default false)
returns table (outcome text, credits integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return query select b.outcome, b.credits from public.roma_search_begin(p_request_id, p_provider, p_plan) as b;
end;
$$;

create function public.server_roma_search_settle(p_server_key text, p_request_id uuid, p_credits integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return public.roma_search_settle(p_request_id, p_credits);
end;
$$;

create function public.server_roma_search_release(p_server_key text, p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.server_key_assert(p_server_key);
  return public.roma_search_release(p_request_id);
end;
$$;

revoke execute on function public.server_roma_begin_request(text, text, text) from public, anon;
revoke execute on function public.server_roma_settle_request(text, uuid, integer, integer, numeric, text) from public, anon;
revoke execute on function public.server_roma_release_request(text, uuid) from public, anon;
revoke execute on function public.server_import_categories_begin(text, text, text) from public, anon;
revoke execute on function public.server_import_categories_settle(text, uuid, integer, integer, numeric) from public, anon;
revoke execute on function public.server_import_categories_release(text, uuid) from public, anon;
revoke execute on function public.server_roma_search_begin(text, uuid, text, boolean) from public, anon;
revoke execute on function public.server_roma_search_settle(text, uuid, integer) from public, anon;
revoke execute on function public.server_roma_search_release(text, uuid) from public, anon;

grant execute on function public.server_roma_begin_request(text, text, text) to authenticated;
grant execute on function public.server_roma_settle_request(text, uuid, integer, integer, numeric, text) to authenticated;
grant execute on function public.server_roma_release_request(text, uuid) to authenticated;
grant execute on function public.server_import_categories_begin(text, text, text) to authenticated;
grant execute on function public.server_import_categories_settle(text, uuid, integer, integer, numeric) to authenticated;
grant execute on function public.server_import_categories_release(text, uuid) to authenticated;
grant execute on function public.server_roma_search_begin(text, uuid, text, boolean) to authenticated;
grant execute on function public.server_roma_search_settle(text, uuid, integer) to authenticated;
grant execute on function public.server_roma_search_release(text, uuid) to authenticated;
