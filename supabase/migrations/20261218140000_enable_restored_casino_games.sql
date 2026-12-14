-- Live DB audit, 2026-12-18.
--
-- tcg_game_enabled() treats a *missing* settings row as disabled ('0'), so three games whose
-- play RPC we just restored (น้ำเต้า ปู ปลา / ไฮโลไทย / แครปส์) still answered GAME_DISABLED on
-- a real account. Insert the enable flags at their shipped default; the admin Games screen can
-- turn them off again at any time.
insert into public.tcg_settings (key, value) values
  ('fpc_enabled', '1'::jsonb),
  ('hilothai_enabled', '1'::jsonb),
  ('craps_enabled', '1'::jsonb)
on conflict (key) do nothing;
