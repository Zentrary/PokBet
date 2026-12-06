-- Round 5 — lottery lifecycle: automatic draw + automatic settlement.
--
-- Before this migration the lottery only produced results when a visitor had the
-- /lottery page open (a client-side timer called tcg_lottery_trigger_draw, which
-- drew numbers but never settled tickets). Tickets were only marked settled — and
-- winners only paid — when the owner pressed «รับรางวัล» (tcg_lottery_claim). Anyone
-- who never pressed the button stayed "รอผล" forever, winners never appeared in the
-- feed, and results fired late (the 2026-12-07 00:00 draw only fired at 00:53 when
-- somebody opened the page).
--
-- After this migration:
--   * pg_cron runs tcg_lottery_run_due() every minute. It draws every overdue draw
--     and settles every ticket of it (paying winners idempotently).
--   * tcg_lottery_trigger_draw also settles after drawing, so the browser-lazy
--     fallback path behaves identically.
--   * tcg_lottery_settle_draw is self-healing: re-running it only touches tickets
--     that are still 'active', and payouts are keyed on idempotency
--     'lottery-win:<ticket_id>', so a double-run can never double-pay.
--   * tcg_lottery_claim stays in place as a manual fallback (idempotent no-op once
--     the auto-settle has run).

-- ---------------------------------------------------------------------------
-- 1. Settle every active ticket of a drawn draw. Idempotent.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_lottery_settle_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_row public.tcg_lottery_draws;
  v_ticket record;
  v_wins jsonb;
  v_settled integer := 0;
  v_winners integer := 0;
  v_paid bigint := 0;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found or v_row.status <> 'drawn' or v_row.numbers is null then
    return jsonb_build_object('ok', false, 'reason', 'not_drawn', 'draw_key', p_key);
  end if;

  for v_ticket in
    select * from public.tcg_lottery_tickets t
    where t.draw_key = p_key and t.status = 'active'
    order by t.created_at
    for update
  loop
    v_wins := public.tcg_lottery_wins(v_row.numbers, v_ticket.numbers);
    if coalesce((v_wins->>'payout')::bigint, 0) > 0 then
      perform public.tcg_payout_points(v_ticket.user_id, (v_wins->>'payout')::bigint, 'lottery',
        'lottery-win:' || v_ticket.id, 'รางวัลหวย ' || coalesce(v_wins->>'tier', '?'));
      v_winners := v_winners + 1;
      v_paid := v_paid + (v_wins->>'payout')::bigint;
    end if;
    update public.tcg_lottery_tickets
      set status = 'settled',
          payout_points = coalesce((v_wins->>'payout')::bigint, 0),
          wins = v_wins,
          updated_at = now()
      where id = v_ticket.id;
    v_settled := v_settled + 1;
  end loop;

  return jsonb_build_object('ok', true, 'draw_key', p_key,
    'settled', v_settled, 'winners', v_winners, 'paid', v_paid);
end $function$;

revoke all on function public.tcg_lottery_settle_draw(text) from public, anon, authenticated;
grant execute on function public.tcg_lottery_settle_draw(text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. The cron target: draw everything overdue, and settle anything left over.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_lottery_run_due()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_key text;
  v_res jsonb;
  v_out jsonb := '[]'::jsonb;
begin
  -- Draws that are due but never produced a result.
  for v_key in
    select d.key from public.tcg_lottery_draws d
    where d.draws_at <= now() and d.status <> 'drawn'
    order by d.draws_at
  loop
    perform public.tcg_lottery_ensure_draw(v_key);
    perform public.tcg_lottery_trigger_draw(v_key);
    v_res := public.tcg_lottery_settle_draw(v_key);
    v_out := v_out || v_res;
  end loop;

  -- Already-drawn draws that still hold active tickets (settle crashed or was
  -- never run). Self-healing; a no-op when there is nothing to do.
  for v_key in
    select distinct t.draw_key
    from public.tcg_lottery_tickets t
    join public.tcg_lottery_draws d on d.key = t.draw_key
    where t.status = 'active' and d.status = 'drawn'
  loop
    v_res := public.tcg_lottery_settle_draw(v_key);
    v_out := v_out || v_res;
  end loop;

  return v_out;
end $function$;

revoke all on function public.tcg_lottery_run_due() from public, anon, authenticated;
grant execute on function public.tcg_lottery_run_due() to postgres, service_role;

-- ---------------------------------------------------------------------------
-- 3. The lazy trigger path settles too (replaces the live definition, which is
--    identical to 20261206200000_lottery_timezone_and_reprice_fix.sql §3 except
--    for the two tcg_lottery_settle_draw() calls).
-- ---------------------------------------------------------------------------
create or replace function public.tcg_lottery_trigger_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_row public.tcg_lottery_draws;
  v_digits text[];
  i integer;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found then
    perform public.tcg_lottery_ensure_draw(p_key);
    select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  end if;
  if v_row.status = 'drawn' then
    perform public.tcg_lottery_settle_draw(p_key);
    return to_jsonb(v_row);
  end if;
  if now() < v_row.draws_at then
    raise exception 'DRAW_NOT_DUE' using errcode = '22023';
  end if;

  v_digits := array[]::text[];
  for i in 1..6 loop
    v_digits := v_digits || (public.tcg_rand_int(10) - 1)::text;
  end loop;

  update public.tcg_lottery_draws
    set numbers = v_digits, status = 'drawn', updated_at = now()
    where key = p_key
    returning * into v_row;
  perform public.tcg_lottery_settle_draw(p_key);
  return to_jsonb(v_row);
end $function$;

revoke all on function public.tcg_lottery_trigger_draw(text) from public, anon, authenticated;
grant execute on function public.tcg_lottery_trigger_draw(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. pg_cron: run every minute. Idempotent re-registration.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from cron.job where jobname = 'lottery-run-due') then
    perform cron.unschedule('lottery-run-due');
  end if;
  perform cron.schedule('lottery-run-due', '* * * * *', $cron$select public.tcg_lottery_run_due()$cron$);
end $$;
