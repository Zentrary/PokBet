-- The admin test arena reads tcg_game_lab straight from the browser, but the table was only granted
-- to postgres and service_role. RLS was configured correctly (policy tcg_game_lab_admin for role
-- authenticated, using tcg_is_admin()) yet no session could reach it: every admin saw
--   permission denied for table tcg_game_lab
-- and the page rendered nothing at all.
--
-- A table grant only lets the request reach RLS; tcg_is_admin() still decides which rows exist, so
-- non-admins keep seeing zero rows (verified: `set local role authenticated` reads 0 rows, no error).
-- Checked the rest of the schema for the same defect: tcg_game_lab was the only table with an
-- authenticated RLS policy and no authenticated grant.

grant select, insert, update, delete on public.tcg_game_lab to authenticated;
