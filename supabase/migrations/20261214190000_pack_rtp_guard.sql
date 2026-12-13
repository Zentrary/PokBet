-- A pack can no longer be *opened* at a broken return rate.
--
-- fut2020 (one very expensive card, 1,137-point pack) computed to 913 % RTP. It is drafted now,
-- but nothing stopped an admin from flipping it live again, and the nightly fit deliberately
-- re-opens every pack before it re-sizes it, so a guard on `tcg_packs.status` would also block
-- the pipeline (verified: it did).
--
-- The guard therefore sits on the money path: every row written into tcg_pack_opens is checked
-- against the pack's live RTP, so no code path can sell an out-of-band pack even if its status
-- is wrong. 55 % – 95 % is a sanity band, not a target: the pipeline keeps packs at 78–80 %.

create or replace function public.tcg_pack_rtp(p_pack uuid)
returns numeric
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  with pool as (
    select c.rarity_tier as tier, avg(coalesce(c.buyback_points, 1)) as av
    from public.tcg_pack_pool pp join public.tcg_cards c on c.id = pp.card_id
    where pp.pack_id = p_pack and coalesce(pp.is_excluded, false) = false
    group by 1
  ), tiers as (
    select t.tier, t.weight from public.tcg_pack_tiers t
    join pool p on p.tier = t.tier where t.pack_id = p_pack and t.weight > 0
  ), wsum as (select sum(weight) as sw from tiers)
  select round(sum((t.weight / w.sw) * p.av) * pk.cards_per_pack / greatest(pk.price_points,1), 4)
  from public.tcg_packs pk, tiers t, wsum w, pool p
  where pk.id = p_pack and p.tier = t.tier and w.sw > 0
  group by pk.cards_per_pack, pk.price_points;
$$;

create or replace function public.tcg_guard_open_rtp()
returns trigger
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare r numeric;
begin
  r := public.tcg_pack_rtp(new.pack_id);
  if r is not null and (r > 0.95 or r < 0.55) then
    raise exception 'PACK_RTP_OUT_OF_BAND' using errcode = 'check_violation',
      detail = format('pack %s would open at RTP %s', new.pack_id, round(r * 100, 1));
  end if;
  return new;
end;
$$;

drop trigger if exists tcg_pack_opens_rtp_guard on public.tcg_pack_opens;
create trigger tcg_pack_opens_rtp_guard
  before insert on public.tcg_pack_opens
  for each row execute function public.tcg_guard_open_rtp();
