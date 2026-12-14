-- Prices move every minute; the fit that keeps packs inside the 78-90% payout band runs once a day.
-- In between, a pack can drift out of band and keep selling at a stale price. This guard drafts any
-- active pack whose payout has left the band, twice an hour, without repricing anything - the 05:10
-- fit brings it back properly.

create or replace function public.tcg_pack_band_guard()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v int := 0;
begin
  with off as (
    select p.id from public.tcg_packs p
      join public.tcg_pack_market_ev_table() e on e.pack_id = p.id
     where p.status = 'active' and (e.market_pct is null or e.market_pct < 78 or e.market_pct > 90)
  ), upd as (
    update public.tcg_packs p set status = 'draft', updated_at = now()
      from off where p.id = off.id
    returning 1
  ) select count(*) into v from upd;
  return jsonb_build_object('drafted', v, 'checked_at', now());
end; $$;

revoke execute on function public.tcg_pack_band_guard() from public, anon, authenticated;
grant execute on function public.tcg_pack_band_guard() to service_role;

select cron.schedule('tcg-pack-band-guard', '*/30 * * * *', $$select public.tcg_pack_band_guard();$$);
