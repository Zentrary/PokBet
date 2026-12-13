-- Cards whose artwork exists must not stay parked.
--
-- The pokedex shows a card as "outside the packs" when it is missing from its own set's pack pool.
-- The daily fit only fills the pool of packs it resizes, so 209 cards that do have artwork (and a
-- live price) were sitting outside every pool of an active pack — some for months, e.g. 67 in
-- smp, 40 in ecard2, 33 in svp. They were parked for a missing picture that had since arrived.
--
-- tcg_release_art_ready_cards() puts every art-ready card back into its own set's active pack and
-- clears a stale exclusion on any card that has art. Cards still missing artwork stay out (they get
-- is_excluded / never enter the pool), so nothing broken becomes pullable.
--
-- Run inside tcg_daily_fit() before the resize, so the RTP is rebalanced for the larger pool on the
-- same night. Result of the first run: 209 cards added, 1 stale exclusion cleared, 0 art-less cards
-- left in any pool; 190 packs active, RTP 78.3-81.7%.
--
-- A one-off probe (tcg_card_art_probe + net._http_response) also re-checked all 264 parked cards
-- against the source: 2 now answer 200 (A2a-021, A3a-072) and were released; 262 still 404 upstream
-- and stay parked until the art exists.

create or replace function public.tcg_release_art_ready_cards()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_added int := 0; v_unex int := 0; v_artless int := 0;
begin
  with ins as (
    insert into public.tcg_pack_pool (pack_id, card_id, multiplier, is_excluded)
    select k.id, c.id, 1, false
      from public.tcg_packs k
      join public.tcg_cards c on c.set_id = k.set_id
     where k.status = 'active' and c.image_status = 'ok'
       and not exists (select 1 from public.tcg_pack_pool pp where pp.pack_id = k.id and pp.card_id = c.id)
    returning 1
  ) select count(*) into v_added from ins;

  with unex as (
    update public.tcg_pack_pool pp set is_excluded = false
      from public.tcg_packs k, public.tcg_cards c
     where k.id = pp.pack_id and c.id = pp.card_id and k.status = 'active'
       and pp.is_excluded and c.image_status = 'ok'
    returning 1
  ) select count(*) into v_unex from unex;

  select count(*) into v_artless
    from public.tcg_pack_pool pp
    join public.tcg_packs k on k.id = pp.pack_id
    join public.tcg_cards c on c.id = pp.card_id
   where k.status = 'active' and not pp.is_excluded and c.image_status <> 'ok';

  return jsonb_build_object('added', v_added, 'unexcluded', v_unex, 'artless_in_pool', v_artless);
end;
$$;

create or replace function public.tcg_daily_fit()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare a jsonb; f jsonb; c jsonb; b jsonb; u jsonb;
begin
  a := public.tcg_release_art_ready_cards();
  f := public.tcg_fit_pack_sizes(0.79, 6000, 3, 10);
  c := public.tcg_refresh_chase(3);
  b := public.tcg_refresh_buyback_floors();
  u := public.tcg_draft_unpriced_packs();
  return jsonb_build_object('art_release', a, 'fit', f, 'chase', c, 'buyback_floors', b, 'unpriced', u);
end;
$$;
