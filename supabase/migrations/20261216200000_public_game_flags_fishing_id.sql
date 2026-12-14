-- The lobby catalogue (src/lib/games.ts) calls the fish game `fishing`; its flag row is
-- `fish_enabled`, and this RPC only stripped the `_enabled` suffix — so it published the key `fish`,
-- which no lobby tile uses. Result: the fishing tile could never be hidden, and the arena's
-- "pull from site" button on that game looked like it did nothing.
--
-- The flag is now published under the catalogue id. Verified live: tcg_public_game_flags()->>'fishing'
-- = true and the old `fish` key is gone.

create or replace function public.tcg_public_game_flags()
returns jsonb
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(jsonb_object_agg(id, on_), '{}'::jsonb)
    from (
      select case when key = 'fish_enabled' then 'fishing'
                  else replace(key, '_enabled', '') end as id,
             coalesce(value #>> '{}', '') in ('1','true') as on_
        from public.tcg_settings
       where key like '%\_enabled' escape '\'
         and key not in ('shipping_enabled','withdrawal_enabled','buyback_fee_enabled','site_fx_enabled',
                         'slots_public_enabled','slots_real_play_enabled')
    ) t;
$$;
