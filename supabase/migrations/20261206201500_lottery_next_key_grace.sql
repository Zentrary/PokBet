-- ============================================================================
-- Lottery — next_key keeps the round that just closed (30 min grace)
-- ============================================================================
-- The page asks "which draw should I show?" and the previous version answered
-- "the next one that has not started yet". At 20:05 Bangkok with 4 draws a day
-- (00:00 / 06:00 / 12:00 / 18:00) that returned tomorrow's d0, so the 18:00 round
-- the player had just watched finish disappeared from the page instead of showing
-- its number and a claim button. Symptom on the live site: "ผลออกแล้วแต่หน้าไม่ขึ้น".
--
-- New behaviour: walk today + the next two days; the first slot still in the
-- future is the current round, unless the slot immediately before it closed less
-- than `grace` (30) minutes ago — then that one is returned so a freshly drawn
-- round stays on screen, and a late-night call correctly rolls the date.
-- ============================================================================
create or replace function public.tcg_lottery_next_key(p_now timestamptz default now())
returns text language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_bkk timestamp; v_today date; v_n int; v_slot int; v_t timestamptz;
  v_grace int := 30;
  v_day date; v_idx int; v_prev timestamptz;
begin
  v_bkk := p_now at time zone 'Asia/Bangkok';
  v_today := v_bkk::date;
  v_n := public.tcg_lottery_draws_per_day();

  -- walk today + the next two days; keys are (date, slot index) pairs
  for v_slot in 0..(v_n * 3 - 1) loop
    v_day := v_today + (v_slot / v_n);
    v_idx := v_slot % v_n;
    v_t := (v_day::timestamp at time zone 'Asia/Bangkok')
             + make_interval(secs => v_idx * 86400.0 / v_n);

    if v_t > p_now then
      -- a slot that closed less than `grace` minutes ago is still the "current
      -- round" the player was just watching; show it instead of skipping ahead
      v_prev := v_t - make_interval(secs => 86400.0 / v_n);
      if p_now < v_prev + make_interval(mins => v_grace) then
        -- the previous slot can be yesterday's last one
        if v_idx = 0 then
          return (v_day - 1)::text || '-d' || (v_n - 1)::text;
        end if;
        return v_day::text || '-d' || (v_idx - 1)::text;
      end if;
      return v_day::text || '-d' || v_idx::text;
    end if;
  end loop;

  return (v_today + 3)::text || '-d0';
end $function$;

revoke all on function public.tcg_lottery_next_key(timestamptz) from public, anon, authenticated;
grant execute on function public.tcg_lottery_next_key(timestamptz) to anon, authenticated;
