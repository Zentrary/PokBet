-- Pause new physical deliveries without removing fulfillment or old requests.
-- Default closed for this rollout; administrators can reopen from Shipping.
insert into public.tcg_settings(key, value)
values ('shipping_enabled', '"0"'::jsonb)
on conflict (key) do nothing;

create or replace function public.tcg_shipping_available()
returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select coalesce((select value in ('"1"'::jsonb, 'true'::jsonb)
    from public.tcg_settings where key = 'shipping_enabled'), false);
$$;
revoke all on function public.tcg_shipping_available() from public;
grant execute on function public.tcg_shipping_available() to anon, authenticated;

create or replace function public.tcg_guard_shipping_availability()
returns trigger language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_enabled jsonb;
begin
  -- Lock against an admin toggle during this transaction. A rejected insert
  -- aborts the entire request RPC, including any earlier fee or vault changes.
  select value into v_enabled from public.tcg_settings
    where key = 'shipping_enabled' for share;
  if v_enabled is null or v_enabled not in ('"1"'::jsonb, 'true'::jsonb) then
    raise exception 'SHIPPING_UNAVAILABLE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.tcg_guard_shipping_availability() from public, anon, authenticated;
create trigger tcg_shipping_availability_guard
before insert on public.tcg_shipping_requests
for each row execute function public.tcg_guard_shipping_availability();

-- Validate writes regardless of whether settings are saved individually or in a batch.
create or replace function public.tcg_validate_shipping_setting()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.key = 'shipping_enabled' and new.value not in
    ('"0"'::jsonb, '"1"'::jsonb, 'false'::jsonb, 'true'::jsonb) then
    raise exception 'SHIPPING_ENABLED_MUST_BE_0_OR_1' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.tcg_validate_shipping_setting() from public, anon, authenticated;
create trigger tcg_shipping_setting_validation
before insert or update on public.tcg_settings
for each row execute function public.tcg_validate_shipping_setting();
