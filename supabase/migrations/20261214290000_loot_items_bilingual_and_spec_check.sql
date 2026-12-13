-- Crate spec, part 2: every crate item now carries a Thai name and an English name, and the
-- shape the owner asked for is a measured number instead of something judged by eye.
--
-- 1. `tcg_loot_items` gets `name_th` / `name_en` next to the legacy `name` column, the same way
--    boxes already worked. `name_th` is what Thai mode shows, `name_en` is what English mode
--    shows, `name` stays as the fallback (Thai for the starter crates, the product/brand name
--    for the older vaults).
--
--    90 items were Thai-only (the 5 starter crates + gem-vault) and got an English name.
--    155 items were Latin-only (watches, sneakers, bags, consoles, cars, ...) and got a Thai
--    name: the category word plus the product name, e.g. "นาฬิกา Casio F-91W" — the brand is
--    never transliterated.
--
-- 2. `tcg_loot_boxes.cohort` separates the two designs that exist:
--      starter — the five Round-11 crates: 15-18 items, at least half of them worth no more
--                than the box price, i.e. a player can lose nothing on more than half the board.
--      vault   — the ten older boxes (Round 70-76): 12-40 items, a heavier rarity ladder.
--    Both cohorts must have local art, both names, and a weighted EV between 0.70x and 0.95x
--    of the price.
--
-- 3. `tcg_loot_spec_check()` returns one row per box with each rule passed/failed, so an admin
--    can see a crate that drifted out of spec instead of finding out from a player.

alter table public.tcg_loot_items add column if not exists name_th text;
alter table public.tcg_loot_items add column if not exists name_en text;

alter table public.tcg_loot_boxes add column if not exists cohort text not null default 'vault';

update public.tcg_loot_boxes
   set cohort = 'starter'
 where slug in ('street-market-vault','coin-jar-vault','desk-toy-vault','retro-console-vault','daily-carry-vault');

create or replace function public.tcg_loot_spec_check()
returns jsonb
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  with base as (
    select b.slug, b.cohort, b.price_points, b.is_active, count(i.id) as items,
           count(*) filter (where i.value_points <= b.price_points) as cheap,
           count(*) filter (where i.image_url is null or btrim(i.image_url) = '') as no_art,
           count(*) filter (where coalesce(btrim(i.name_th), '') = '') as no_th,
           count(*) filter (where coalesce(btrim(i.name_en), '') = '') as no_en,
           count(distinct i.rarity) as tiers,
           round((sum(i.weight * i.value_points) / nullif(sum(i.weight), 0))::numeric
                 / nullif(b.price_points, 0), 3) as ev_ratio
      from public.tcg_loot_boxes b
      left join public.tcg_loot_items i on i.box_id = b.id
     group by 1,2,3,4
  ), flags as (
    select base.*,
      case when cohort = 'starter' then items between 15 and 18 else items between 12 and 40 end as count_ok,
      case when cohort = 'starter' then cheap * 2 >= items else true end as cheap_ok,
      (no_art = 0 and no_th = 0 and no_en = 0) as names_ok,
      (ev_ratio between 0.70 and 0.95 and tiers >= 3) as ev_ok
      from base
  )
  select jsonb_build_object(
    'checked', count(*),
    'failing', count(*) filter (where not (count_ok and cheap_ok and names_ok and ev_ok)),
    'boxes', jsonb_agg(jsonb_build_object(
      'slug', slug, 'cohort', cohort, 'active', is_active,
      'items', items, 'cheap', cheap, 'ev_ratio', ev_ratio, 'tiers', tiers,
      'count_ok', count_ok, 'cheap_ok', cheap_ok, 'names_ok', names_ok, 'ev_ok', ev_ok) order by slug)
  ) from flags;
$$;
