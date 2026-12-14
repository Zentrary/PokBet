-- Two more RPCs the browser calls were missing from the live project.
--
--   1. tcg_create_support_ticket — the /help form. Neither the table nor the RPC from
--      20261210000000_support_tickets reached production, so every submission failed.
--      Only the table and the insert RPC are recreated here: tcg_notify_dispatch and
--      tcg_admin_notify_save already exist at a newer version in production and are
--      deliberately left untouched.
--   2. tcg_casino_audit — the /admin/audit feed. Definition copied verbatim from
--      20261213090000_five_new_casino_games.sql, which applied only partially.

create table if not exists public.tcg_support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  username_snapshot text,
  email_snapshot text,
  category text not null,
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open','replied','closed')),
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
alter table public.tcg_support_tickets enable row level security;
-- No direct client policies: inserts only via the SECURITY DEFINER RPC below.
create index if not exists tcg_support_tickets_created_idx on public.tcg_support_tickets (created_at desc);
create index if not exists tcg_support_tickets_user_idx on public.tcg_support_tickets (user_id, created_at desc);

create or replace function public.tcg_create_support_ticket(
  p_category text,
  p_subject text,
  p_message text,
  p_honeypot text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_user uuid := auth.uid();
  v_category text := lower(trim(coalesce(p_category, '')));
  v_subject text := trim(coalesce(p_subject, ''));
  v_message text := trim(coalesce(p_message, ''));
  v_honeypot text := trim(coalesce(p_honeypot, ''));
  v_allowed text[] := array['bug','payment','shipping','account','other'];
  v_ip text := '';
  v_ua text := '';
  v_headers jsonb;
  v_username text;
  v_email text;
  v_count integer;
  v_id uuid;
begin
  -- honeypot: if filled, silently pretend success to fool bots
  if v_honeypot <> '' then
    return jsonb_build_object('ok', true, 'id', null);
  end if;

  if not (v_category = any (v_allowed)) then
    raise exception 'INVALID_CATEGORY' using errcode = '22023';
  end if;
  if char_length(v_subject) < 5 or char_length(v_subject) > 100 then
    raise exception 'INVALID_SUBJECT' using errcode = '22023';
  end if;
  if char_length(v_message) < 10 or char_length(v_message) > 2000 then
    raise exception 'INVALID_MESSAGE' using errcode = '22023';
  end if;

  -- extract IP / UA from request headers if available (Supabase postgREST)
  begin
    v_headers := current_setting('request.headers', true)::jsonb;
    v_ip := coalesce(
      split_part(v_headers->>'x-forwarded-for', ',', 1),
      v_headers->>'cf-connecting-ip',
      v_headers->>'x-real-ip',
      ''
    );
    v_ua := coalesce(v_headers->>'user-agent', '');
  exception when others then
    v_ip := '';
    v_ua := '';
  end;
  v_ip := trim(v_ip);
  v_ua := substring(trim(v_ua) from 1 for 300);

  -- snapshot user info if logged in
  if v_user is not null then
    select username into v_username from public.tcg_profiles where id = v_user;
    select email into v_email from auth.users where id = v_user;
  end if;

  -- rate limit: 3 tickets per 15 minutes per user or per IP for anon
  if v_user is not null then
    select count(*) into v_count from public.tcg_support_tickets
      where user_id = v_user and created_at > now() - interval '15 minutes';
  else
    if v_ip <> '' then
      select count(*) into v_count from public.tcg_support_tickets
        where user_id is null and ip = v_ip and created_at > now() - interval '15 minutes';
    else
      select count(*) into v_count from public.tcg_support_tickets
        where user_id is null and created_at > now() - interval '5 minutes';
      if v_count >= 1 then
        raise exception 'RATE_LIMITED' using errcode = '42900';
      end if;
    end if;
  end if;
  if v_count >= 3 then
    raise exception 'RATE_LIMITED' using errcode = '42900';
  end if;

  insert into public.tcg_support_tickets (user_id, username_snapshot, email_snapshot, category, subject, message, ip, user_agent)
  values (v_user, v_username, v_email, v_category, v_subject, v_message, nullif(v_ip,''), nullif(v_ua,''))
  returning id into v_id;

  -- dispatch to Discord (never fails the ticket)
  begin
    perform public.tcg_notify_dispatch('support_new',
      format('[%s] %s', upper(v_category), left(v_subject, 80)),
      format('หมวด: %s%sหัวข้อ: %s%sผู้ใช้: %s (%s)%sข้อความ:%s%s',
        v_category, E'\n',
        v_subject, E'\n',
        coalesce(v_username, 'guest'), coalesce(v_email, v_ip, '-'), E'\n',
        E'\n', left(v_message, 1500))
    );
  exception when others then null; end;

  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;

revoke all on function public.tcg_create_support_ticket(text,text,text,text) from public, anon;
grant execute on function public.tcg_create_support_ticket(text,text,text,text) to anon, authenticated;

create or replace function public.tcg_casino_audit(p_days int default 30)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v jsonb; v_days int := least(365, greatest(1, coalesce(p_days, 30)));
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(t order by t.game), '[]'::jsonb) into v from (
    select r.game,
      count(*)::int as rounds,
      coalesce(sum(r.stake_value), 0)::bigint as stake,
      coalesce(sum(r.payout_points), 0)::bigint as payout,
      case when coalesce(sum(r.stake_value), 0) > 0
           then round((sum(r.payout_points)::numeric / sum(r.stake_value)::numeric) * 100, 2)
           else 0 end as rtp_percent,
      coalesce(max(r.payout_points), 0)::bigint as max_payout,
      count(distinct r.user_id)::int as players,
      max(r.created_at) as last_round
    from public.tcg_game_rounds r
    where r.game in ('fpc','hilothai','shell','craps','penalty')
      and r.created_at >= now() - (v_days || ' days')::interval
    group by r.game
  ) t;
  return jsonb_build_object('ok', true, 'days', v_days, 'games', v);
end $function$;

revoke all on function public.tcg_casino_audit(int) from public, anon;
grant execute on function public.tcg_casino_audit(int) to authenticated;
