-- The lobby only lists games that passed the test arena.
--
-- `tcg_settings` keeps the `*_enabled` switch for every game, but the public read policy on that
-- table only exposes a small whitelist, so the browser could not see them. This RPC exposes the
-- booleans alone (no values, no voucher or wallet settings), which is what the lobby needs:
-- "ถอดออกจากเว็บ" in /admin/lab flips the switch and the tile disappears on the next load, instead
-- of leaving a half-finished game in front of players until a deploy.
--
-- A game with no row is treated as visible, so existing behaviour is unchanged: all 51 flags are
-- currently true and nothing is hidden.

create or replace function public.tcg_public_game_flags()
returns jsonb
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select coalesce(jsonb_object_agg(replace(key, '_enabled', ''),
           coalesce(value #>> '{}', '') in ('1','true')), '{}'::jsonb)
    from public.tcg_settings
   where key like '%\_enabled' escape '\'
     and key not in ('shipping_enabled','withdrawal_enabled','buyback_fee_enabled','site_fx_enabled',
                     'slots_public_enabled','slots_real_play_enabled');
$$;

grant execute on function public.tcg_public_game_flags() to anon, authenticated;
