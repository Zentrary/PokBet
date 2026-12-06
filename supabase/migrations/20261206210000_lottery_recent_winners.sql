-- ---------------------------------------------------------------------------
-- Public "ผู้ชนะ" (winners) feed for the lottery page.
--
-- tcg_lottery_tickets is revoked from anon/authenticated, so the winners list
-- is served through a security definer function — the same pattern as
-- tcg_leaderboard. Only *settled winning* tickets from *active customer*
-- accounts are published, with the draw numbers included so the UI can
-- highlight which digit positions matched.
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_recent_winners(p_limit int default 12)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(x order by x.settled_at desc), '[]'::jsonb)
  from (
    select
      d.key                        as draw_key,
      d.draws_at,
      d.numbers                    as draw_numbers,
      p.username,
      p.display_name,
      p.avatar_url,
      t.numbers                    as ticket_numbers,
      t.wins->>'tier'              as tier,
      coalesce((t.wins->>'payout')::bigint, 0) as payout,
      t.updated_at                 as settled_at
    from public.tcg_lottery_tickets t
    join public.tcg_lottery_draws d on d.key = t.draw_key
    join public.tcg_profiles      p on p.id  = t.user_id
    where t.status = 'settled'
      and coalesce((t.wins->>'payout')::bigint, 0) > 0
      and p.status = 'active'
      and p.role = 'customer'
    order by t.updated_at desc
    limit greatest(1, least(50, coalesce(p_limit, 12)))
  ) x;
$$;

revoke all on function public.tcg_lottery_recent_winners(int) from public;
revoke all on function public.tcg_lottery_recent_winners(int) from anon, authenticated;
grant execute on function public.tcg_lottery_recent_winners(int) to anon, authenticated;
