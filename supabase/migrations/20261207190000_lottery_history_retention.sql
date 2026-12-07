-- Lottery history retention.
--
-- tcg_lottery_tickets grows without bound: every slip ever bought stays in the
-- table forever, and the page fetches the whole list. Settle is idempotent, so
-- old settled slips are no longer needed for correctness — only for the
-- "ผู้ชนะ" feed, which reads winning slips.
--
-- Policy:
--   * settled slips that won nothing are dropped after p_keep_days (default 30);
--   * settled winning slips are kept longer (p_keep_wins_days, default 180) so the
--     public winners feed keeps a meaningful history;
--   * draws older than p_keep_days with no remaining tickets are removed
--     (their tickets cascade away) — the draw-history rail stops accumulating
--     empty rounds.

create or replace function public.tcg_lottery_purge_history(
  p_keep_days int default 30,
  p_keep_wins_days int default 180
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_cutoff timestamptz;
  v_win_cutoff timestamptz;
  v_losing bigint := 0;
  v_winning bigint := 0;
  v_draws bigint := 0;
begin
  if not public.tcg_is_admin() and current_user <> 'service_role' and current_setting('role') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_cutoff := now() - (greatest(1, p_keep_days) || ' days')::interval;
  v_win_cutoff := now() - (greatest(1, p_keep_wins_days) || ' days')::interval;

  -- 1. losing settled slips past the short window
  delete from public.tcg_lottery_tickets
   where status = 'settled'
     and updated_at < v_cutoff
     and coalesce((wins->>'payout')::bigint, 0) <= 0;
  get diagnostics v_losing = row_count;

  -- 2. winning settled slips past the long window
  delete from public.tcg_lottery_tickets
   where status = 'settled'
     and updated_at < v_win_cutoff
     and coalesce((wins->>'payout')::bigint, 0) > 0;
  get diagnostics v_winning = row_count;

  -- 3. draws with nothing left to show
  delete from public.tcg_lottery_draws d
   where d.draws_at < v_cutoff
     and not exists (select 1 from public.tcg_lottery_tickets t where t.draw_key = d.key);
  get diagnostics v_draws = row_count;

  return jsonb_build_object(
    'losing_slips', v_losing,
    'winning_slips', v_winning,
    'empty_draws', v_draws
  );
end;
$function$;

revoke all on function public.tcg_lottery_purge_history(int, int) from public, anon, authenticated;
grant execute on function public.tcg_lottery_purge_history(int, int) to service_role;

-- Run nightly at 03:17 (off the minute the draw/settle cron uses).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'lottery-purge-history') then
    perform cron.unschedule('lottery-purge-history');
  end if;
  perform cron.schedule('lottery-purge-history', '17 3 * * *', $cron$select public.tcg_lottery_purge_history()$cron$);
end $$;
