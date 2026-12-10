-- Support tickets with Discord webhook notification + anti-spam
-- User request: help/support page form (subject, category, message) -> Discord webhook configured in admin
-- Security: honeypot, length validation, per-user/IP rate limit (3 per 15 min), auth optional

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
-- No direct client policies: inserts only via SECURITY DEFINER RPC below

-- Extend notify dispatcher for support_new (color = orange)
create or replace function public.tcg_notify_dispatch(p_event text, p_title text, p_body text)
returns void language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_hook record;
  v_color integer := case p_event
    when 'topup_new' then 3066993
    when 'topup_approved' then 3066993
    when 'topup_rejected' then 15158332
    when 'withdraw_new' then 16089675
    when 'withdraw_approved' then 3447003
    when 'withdraw_paid' then 3066993
    when 'withdraw_rejected' then 15158332
    when 'member_new' then 8149503
    when 'support_new' then 16753920
    else 8149503
  end;
begin
  for v_hook in
    select w.url from public.tcg_notify_webhooks w
    where w.enabled and p_event = any (w.events)
  loop
    begin
      perform net.http_post(
        url := v_hook.url,
        body := jsonb_build_object('embeds', jsonb_build_array(jsonb_build_object(
          'title', p_title,
          'description', p_body,
          'color', v_color,
          'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        ))),
        headers := '{"Content-Type":"application/json"}'::jsonb
      );
    exception when others then
      null;
    end;
  end loop;
exception when others then
  null;
end $function$;

-- Support ticket creation (open to anon + authenticated, rate-limited)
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
    -- for anon, rate limit by IP if we have it, otherwise allow but still check recent anon count
    if v_ip <> '' then
      select count(*) into v_count from public.tcg_support_tickets
        where user_id is null and ip = v_ip and created_at > now() - interval '15 minutes';
    else
      select count(*) into v_count from public.tcg_support_tickets
        where user_id is null and created_at > now() - interval '5 minutes';
      -- anonymous without IP: stricter 1 per 5 min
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

-- Update allowed events for webhook save to include support_new
create or replace function public.tcg_admin_notify_save(
  p_id uuid, p_name text, p_url text, p_events text[], p_enabled boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_allowed text[] := array['topup_new','topup_approved','topup_rejected','withdraw_new',
                            'withdraw_approved','withdraw_paid','withdraw_rejected','member_new','support_new'];
  v_events text[];
  v_row public.tcg_notify_webhooks;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'NAME_REQUIRED' using errcode = '22023'; end if;
  if p_url !~ '^https://(canary\.|ptb\.)?(discord\.com|discordapp\.com)/api/webhooks/' then
    raise exception 'INVALID_WEBHOOK_URL' using errcode = '22023';
  end if;
  select coalesce(array_agg(e), '{}') into v_events
    from unnest(coalesce(p_events, '{}')) as e where e = any (v_allowed);

  if p_id is null then
    insert into public.tcg_notify_webhooks (name, url, events, enabled, updated_by)
    values (trim(p_name), trim(p_url), v_events, coalesce(p_enabled, true), auth.uid())
    returning * into v_row;
  else
    update public.tcg_notify_webhooks
      set name = trim(p_name), url = trim(p_url), events = v_events,
          enabled = coalesce(p_enabled, true), updated_at = now(), updated_by = auth.uid()
      where id = p_id
      returning * into v_row;
    if not found then raise exception 'WEBHOOK_NOT_FOUND' using errcode = '22023'; end if;
  end if;

  insert into public.tcg_audit_logs (actor_id, actor_role, action, entity, entity_id, after)
  values (auth.uid(), 'admin', 'notify_webhook_save', 'notify_webhook', v_row.id::text,
          jsonb_build_object('name', v_row.name, 'events', to_jsonb(v_row.events), 'enabled', v_row.enabled));
  return jsonb_build_object('ok', true, 'id', v_row.id, 'name', v_row.name, 'url', v_row.url,
                            'events', to_jsonb(v_row.events), 'enabled', v_row.enabled);
end $function$;

-- Admin listing for support tickets (optional, for backoffice UI later)
create or replace function public.tcg_admin_support_list(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_limit integer := greatest(1, least(100, coalesce(p_limit, 50)));
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'user_id', t.user_id, 'username', t.username_snapshot, 'email', t.email_snapshot,
      'category', t.category, 'subject', t.subject, 'message', t.message,
      'status', t.status, 'ip', t.ip, 'created_at', t.created_at) order by t.created_at desc)
    from (select * from public.tcg_support_tickets order by created_at desc limit v_limit) t
  ), '[]'::jsonb);
end $function$;

revoke all on function public.tcg_create_support_ticket(text,text,text,text) from public, anon;
grant execute on function public.tcg_create_support_ticket(text,text,text,text) to anon, authenticated;
revoke all on function public.tcg_admin_support_list(integer) from public, anon;
grant execute on function public.tcg_admin_support_list(integer) to authenticated;

-- Ensure net extension exists (for http_post)
-- (already enabled by prior migration; keep idempotent)
