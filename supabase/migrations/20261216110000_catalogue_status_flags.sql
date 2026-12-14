-- 85 sets advertise a card count the source never publishes a card list for, and a few are short of
-- their declared total. Players should not meet an empty set as if it were a bug on our side, so
-- each set carries its own state: complete / partial / unavailable. Recomputed nightly at 05:20.

alter table public.tcg_sets add column if not exists catalogue_cards integer;
alter table public.tcg_sets add column if not exists catalogue_status text;

create or replace function public.tcg_catalogue_sync_status()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_complete int := 0; v_partial int := 0; v_unavailable int := 0;
begin
  with counts as (
    select s.id, coalesce(s.total, 0) as expected, count(c.id) as have
      from public.tcg_sets s
      left join public.tcg_cards c on c.set_id = s.id
     group by s.id, s.total
  ), upd as (
    update public.tcg_sets s
       set catalogue_cards = k.have,
           catalogue_status = case
             when k.have = 0 then 'unavailable'
             when k.expected > 0 and k.have < k.expected then 'partial'
             else 'complete' end
      from counts k
     where s.id = k.id
    returning s.catalogue_status
  ) select count(*) filter (where catalogue_status = 'complete'),
           count(*) filter (where catalogue_status = 'partial'),
           count(*) filter (where catalogue_status = 'unavailable')
      into v_complete, v_partial, v_unavailable
      from upd;
  return jsonb_build_object('complete', v_complete, 'partial', v_partial, 'unavailable', v_unavailable);
end; $$;

revoke execute on function public.tcg_catalogue_sync_status() from public, anon, authenticated;
grant execute on function public.tcg_catalogue_sync_status() to service_role;

select cron.schedule('tcg-catalogue-status', '20 5 * * *', $$select public.tcg_catalogue_sync_status();$$);
