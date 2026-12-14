-- LIVE BUG: the nightly purge at 03:17 has failed with FORBIDDEN since at least 2026-12-12, because
-- pg_cron runs as the database owner (postgres, not service_role) and the guard only accepted
-- tcg_is_admin() or current_user = 'service_role'. Lottery history was therefore never purged.
--
-- Owner-level roles are allowed now; admins still are, players still are not.
-- Verified live: select tcg_lottery_purge_history() returns counts instead of raising.

create or replace function public.tcg_lottery_purge_history(p_keep_days integer default 30, p_keep_wins_days integer default 180)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_cutoff timestamptz;
  v_win_cutoff timestamptz;
  v_losing bigint := 0;
  v_winning bigint := 0;
  v_draws bigint := 0;
begin
  if not public.tcg_is_admin()
     and current_user not in ('service_role', 'postgres', 'supabase_admin', 'supabase_read_only_user') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_cutoff := now() - (greatest(1, p_keep_days) || ' days')::interval;
  v_win_cutoff := now() - (greatest(1, p_keep_wins_days) || ' days')::interval;

  delete from public.tcg_lottery_tickets
   where status = 'settled'
     and updated_at < v_cutoff
     and coalesce((wins->>'payout')::bigint, 0) <= 0;
  get diagnostics v_losing = row_count;

  delete from public.tcg_lottery_tickets
   where status = 'settled'
     and updated_at < v_win_cutoff
     and coalesce((wins->>'payout')::bigint, 0) > 0;
  get diagnostics v_winning = row_count;

  delete from public.tcg_lottery_draws d
   where d.draws_at < v_cutoff
     and not exists (select 1 from public.tcg_lottery_tickets t where t.draw_key = d.key);
  get diagnostics v_draws = row_count;

  return jsonb_build_object('losing_slips', v_losing, 'winning_slips', v_winning, 'empty_draws', v_draws);
end; $$;
