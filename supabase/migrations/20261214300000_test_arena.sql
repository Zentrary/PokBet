-- สนามทดสอบ (test arena) — nothing reaches players until it has been played and signed off here.
--
-- The owner's rule: a game that is not finished (e.g. a loot box with missing artwork) must not be
-- listed for everybody while it is still being built. Every game therefore enters the back office
-- disabled, collects a four-point checklist (plays a full round / payout matches the stated odds /
-- works on a phone / artwork and copy complete) plus a free-text note, and only when all four are
-- ticked can it be published. Publishing flips the game's own `*_enabled` setting, so the lobby
-- and the RPCs agree immediately — no deploy, and "ถอดออก" reverses it in one click.
--
-- tcg_game_lab keeps the state (admin-only through RLS + the two RPCs below), so the reason a game
-- is still held is stored with the game instead of living in a chat thread.

create table if not exists public.tcg_game_lab (
  game_id text primary key,
  game_name text not null,
  status text not null default 'testing' check (status in ('testing','approved','live','pulled')),
  checks jsonb not null default '{"playable":false,"money":false,"mobile":false,"art":false}'::jsonb,
  note text,
  tested_by uuid references auth.users(id) on delete set null,
  tested_at timestamptz,
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.tcg_game_lab enable row level security;

drop policy if exists tcg_game_lab_admin on public.tcg_game_lab;
create policy tcg_game_lab_admin on public.tcg_game_lab
  for all to authenticated using (public.tcg_is_admin()) with check (public.tcg_is_admin());

create or replace function public.tcg_game_lab_upsert(
  p_game_id text, p_game_name text, p_status text, p_checks jsonb, p_note text)
returns public.tcg_game_lab
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_row public.tcg_game_lab;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_status not in ('testing','approved','live','pulled') then raise exception 'BAD_STATUS'; end if;
  insert into public.tcg_game_lab (game_id, game_name, status, checks, note, tested_by, tested_at, published_at)
  values (p_game_id, p_game_name, p_status, coalesce(p_checks, '{}'::jsonb), p_note, auth.uid(), now(),
          case when p_status = 'live' then now() else null end)
  on conflict (game_id) do update set
    game_name = excluded.game_name,
    status = excluded.status,
    checks = excluded.checks,
    note = excluded.note,
    tested_by = auth.uid(),
    tested_at = now(),
    published_at = case when excluded.status = 'live'
                        then coalesce(public.tcg_game_lab.published_at, now()) else null end,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.tcg_lab_publish(p_game_id text, p_enabled_key text, p_publish boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_checks jsonb; v_status text;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select checks, status into v_checks, v_status from public.tcg_game_lab where game_id = p_game_id;
  if v_status is null then raise exception 'GAME_NOT_IN_LAB'; end if;
  if p_publish then
    if not (coalesce((v_checks->>'playable')::boolean, false)
        and coalesce((v_checks->>'money')::boolean, false)
        and coalesce((v_checks->>'mobile')::boolean, false)
        and coalesce((v_checks->>'art')::boolean, false)) then
      raise exception 'LAB_CHECKS_INCOMPLETE';
    end if;
    perform public.tcg_admin_upsert_setting(p_enabled_key, 'true'::jsonb);
    update public.tcg_game_lab
       set status = 'live', published_at = coalesce(published_at, now()), updated_at = now()
     where game_id = p_game_id;
  else
    perform public.tcg_admin_upsert_setting(p_enabled_key, 'false'::jsonb);
    update public.tcg_game_lab
       set status = 'pulled', published_at = null, updated_at = now()
     where game_id = p_game_id;
  end if;
  return jsonb_build_object('game_id', p_game_id, 'published', p_publish);
end;
$$;
