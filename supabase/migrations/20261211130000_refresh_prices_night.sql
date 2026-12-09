-- Home 504s follow-up (owner 2026-12-09): the daily price refresh moves from 07:00 IST
-- (01:30 UTC), when people open Home in the morning, to 03:00 IST (21:30 UTC), so its
-- ~800-row instrument upserts never compete with app requests on the free tier.
--
-- Same file either way: refresh-prices takes the previous India (Asia/Kolkata) day's BSE
-- closes, and at 03:00 IST that is the same day as at 07:00; AMFI publishes the day's NAVs
-- by late evening. pg_cron on Supabase runs in UTC. Only the schedule changes (the job's
-- command, Vault secrets and the function are untouched). Nothing is done if the job is
-- missing (a project where 20261027180000's job was removed by hand).

do $$
declare
  v_job bigint := (select jobid from cron.job where jobname = 'refresh-prices-daily');
begin
  if v_job is not null then
    perform cron.alter_job(v_job, schedule := '30 21 * * *');
  end if;
end;
$$;
