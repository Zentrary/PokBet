-- No customer rows, balances or existing objects are changed by this migration.
begin;

-- A definer trigger cannot identify the invoking role with current_user.
-- Column grants are the primary boundary; this invoker guard is defence in depth.
create or replace function public.tcg_guard_profile_update()
returns trigger language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if current_user in ('anon', 'authenticated') then
    if new.id is distinct from old.id
       or new.username is distinct from old.username
       or new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.created_at is distinct from old.created_at
       or new.adult_confirmed_at is distinct from old.adult_confirmed_at then
      raise exception 'PROFILE_FIELD_FORBIDDEN' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

revoke update on public.tcg_profiles from public, anon, authenticated;
-- Remove any pre-existing column grants as well as the table-level grant.
do $$ declare cols text; begin
  select string_agg(quote_ident(attname), ', ') into cols
  from pg_attribute where attrelid = 'public.tcg_profiles'::regclass and attnum > 0 and not attisdropped;
  execute format('revoke update (%s) on public.tcg_profiles from public, anon, authenticated', cols);
end $$;
grant update (display_name, avatar_url, first_name, last_name, nickname, age, phone, locale, updated_at)
  on public.tcg_profiles to authenticated;

-- Internal helpers remain usable by their definer callers, never by browsers.
revoke all on function public.tcg_resolve_email(text) from public, anon, authenticated;
revoke all on function public.tcg_setting_text(text, text) from public, anon, authenticated;
grant execute on function public.tcg_resolve_email(text) to service_role;
grant execute on function public.tcg_setting_text(text, text) to service_role;

-- Keep the established top-up implementation behind a non-client boundary.
alter function public.tcg_create_topup(numeric, integer) rename to tcg_create_topup_internal_core;
revoke all on function public.tcg_create_topup_internal_core(numeric, integer) from public, anon, authenticated;
grant execute on function public.tcg_create_topup_internal_core(numeric, integer) to service_role;
create function public.tcg_create_topup(p_amount numeric, p_bonus integer default 0)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if coalesce(p_bonus, 0) <> 0 then raise exception 'CLIENT_BONUS_FORBIDDEN' using errcode='22023'; end if;
  -- Serialize creation/rate-limit checks for this account.
  perform 1 from public.tcg_profiles where id=auth.uid() for update;
  return public.tcg_create_topup_internal_core(p_amount, 0);
end $$;
revoke all on function public.tcg_create_topup(numeric, integer) from public, anon;
grant execute on function public.tcg_create_topup(numeric, integer) to authenticated, service_role;

alter function public.tcg_approve_topup(uuid, text) rename to tcg_approve_topup_internal_core;
revoke all on function public.tcg_approve_topup_internal_core(uuid, text) from public, anon, authenticated;
grant execute on function public.tcg_approve_topup_internal_core(uuid, text) to service_role;
create function public.tcg_approve_topup(p_topup_id uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.tcg_topups;
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  select * into r from public.tcg_topups where id=p_topup_id for update;
  if not found then raise exception 'TOPUP_NOT_FOUND'; end if;
  if r.status <> 'pending' then raise exception 'TOPUP_ALREADY_REVIEWED'; end if;
  -- Existing nonzero bonuses must be investigated, not silently credited or rewritten.
  if coalesce(r.bonus_points,0) <> 0 then raise exception 'BONUS_REQUIRES_REVIEW'; end if;
  if r.payment_method <> 'promptpay' then raise exception 'WRONG_PAYMENT_METHOD'; end if;
  if not exists(select 1 from public.tcg_profiles where id=r.user_id and status='active') then
    raise exception 'ACCOUNT_SUSPENDED' using errcode='42501';
  end if;
  if r.slip_path is null or not exists (
    select 1 from storage.objects o where o.bucket_id='slips' and o.name=r.slip_path
      and (storage.foldername(o.name))[1]=r.user_id::text
  ) then raise exception 'VALID_SLIP_REQUIRED'; end if;
  return public.tcg_approve_topup_internal_core(p_topup_id, p_note);
end $$;
revoke all on function public.tcg_approve_topup(uuid, text) from public, anon;
grant execute on function public.tcg_approve_topup(uuid, text) to authenticated, service_role;

-- Legacy avatar URLs remain readable, but unowned legacy paths are not writable.
drop policy if exists "site-assets avatars user write" on storage.objects;
create policy "site-assets avatar owner insert" on storage.objects for insert to authenticated
  with check (bucket_id='site-assets' and (storage.foldername(name))[1]='avatars'
    and (storage.foldername(name))[2]=auth.uid()::text);
create policy "site-assets avatar owner update" on storage.objects for update to authenticated
  using (bucket_id='site-assets' and (storage.foldername(name))[1]='avatars'
    and (storage.foldername(name))[2]=auth.uid()::text)
  with check (bucket_id='site-assets' and (storage.foldername(name))[1]='avatars'
    and (storage.foldername(name))[2]=auth.uid()::text);
create policy "site-assets avatar owner delete" on storage.objects for delete to authenticated
  using (bucket_id='site-assets' and (storage.foldername(name))[1]='avatars'
    and (storage.foldername(name))[2]=auth.uid()::text);

notify pgrst, 'reload schema';
commit;
