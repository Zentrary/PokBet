-- Claim before any external bank transfer. Claims never expire automatically:
-- a crashed browser may have sent money, so another operator must not take over.
begin;
alter table public.tcg_withdrawals
  add column if not exists processing_by uuid references public.tcg_profiles(id),
  add column if not exists processing_at timestamptz,
  add column if not exists transfer_reference text;
alter table public.tcg_withdrawals drop constraint if exists tcg_withdrawals_status_check;
alter table public.tcg_withdrawals add constraint tcg_withdrawals_status_check
  check (status in ('pending','processing','paid','rejected','cancelled'));
create unique index tcg_withdrawals_transfer_reference_unique
  on public.tcg_withdrawals(transfer_reference) where transfer_reference is not null;

-- Serialize new commands before the legacy pending/balance/idempotency checks.
alter function public.tcg_request_withdrawal(integer,text,text,text,text) rename to tcg_request_withdrawal_internal_core;
revoke all on function public.tcg_request_withdrawal_internal_core(integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.tcg_request_withdrawal_internal_core(integer,text,text,text,text) to service_role;
create function public.tcg_request_withdrawal(p_points integer,p_bank text,p_account_no text,p_account_name text,p_idem text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  perform 1 from public.tcg_profiles where id=auth.uid() and status='active' for share;
  if not found then raise exception 'ACCOUNT_SUSPENDED' using errcode='42501'; end if;
  if p_idem is null or length(p_idem) not between 8 and 128 then raise exception 'IDEMPOTENCY_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended('withdrawal:'||auth.uid()::text,0));
  if not exists(select 1 from public.tcg_idempotency where user_id=auth.uid() and scope='withdrawal' and idem_key=p_idem)
     and exists(select 1 from public.tcg_withdrawals where user_id=auth.uid() and status in ('pending','processing')) then
    raise exception 'WITHDRAWAL_IN_PROGRESS';
  end if;
  return public.tcg_request_withdrawal_internal_core(p_points,p_bank,p_account_no,p_account_name,p_idem);
end $$;
revoke all on function public.tcg_request_withdrawal(integer,text,text,text,text) from public,anon;
grant execute on function public.tcg_request_withdrawal(integer,text,text,text,text) to authenticated,service_role;

create function public.tcg_admin_claim_withdrawal(p_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.tcg_withdrawals;
begin
  if auth.uid() is null or not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  select * into r from public.tcg_withdrawals where id=p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status='processing' and r.processing_by=auth.uid() then
    return jsonb_build_object('ok',true,'status','processing','already_claimed',true);
  end if;
  if r.status<>'pending' then raise exception 'PAYOUT_ALREADY_CLAIMED'; end if;
  if not exists(select 1 from public.tcg_profiles where id=r.user_id and status='active') then
    raise exception 'ACCOUNT_SUSPENDED';
  end if;
  if r.receive_thb <= 0 then raise exception 'BAD_NET_AMOUNT'; end if;
  update public.tcg_withdrawals set status='processing',processing_by=auth.uid(),processing_at=now() where id=p_id;
  insert into public.tcg_audit_logs(actor_id,actor_role,action,entity,entity_id,before,after)
  values(auth.uid(),'staff','claim_withdrawal','withdrawal',p_id::text,
    jsonb_build_object('status',r.status),jsonb_build_object('status','processing','processing_by',auth.uid()));
  return jsonb_build_object('ok',true,'status','processing','already_claimed',false);
end $$;
revoke all on function public.tcg_admin_claim_withdrawal(uuid) from public,anon;
grant execute on function public.tcg_admin_claim_withdrawal(uuid) to authenticated,service_role;

-- Old clients cannot confirm or skip the claim step. No legacy fast path.
create or replace function public.tcg_admin_pay_withdrawal(p_id uuid,p_slip_path text,p_note text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
  raise exception 'PAYOUT_WORKFLOW_UPDATED' using errcode='42501';
end $$;
revoke all on function public.tcg_admin_pay_withdrawal(uuid,text,text) from public,anon;
grant execute on function public.tcg_admin_pay_withdrawal(uuid,text,text) to authenticated,service_role;

create function public.tcg_admin_complete_withdrawal(p_id uuid,p_slip_path text,p_note text,p_transfer_reference text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.tcg_withdrawals; ref text:=nullif(btrim(p_transfer_reference),'');
begin
  if auth.uid() is null or not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  if ref is null or length(ref) not between 6 and 128 then raise exception 'TRANSFER_REFERENCE_REQUIRED'; end if;
  select * into r from public.tcg_withdrawals where id=p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status='paid' and r.processing_by=auth.uid() and r.transfer_reference=ref then
    return jsonb_build_object('ok',true,'status','paid','already_completed',true);
  end if;
  if r.status<>'processing' or r.processing_by is distinct from auth.uid() then
    raise exception 'PAYOUT_NOT_OWNED' using errcode='42501';
  end if;
  if p_slip_path is null or not exists (
    select 1 from storage.objects o where o.bucket_id='slips' and o.name=p_slip_path
      and (storage.foldername(o.name))[1]='withdrawals'
      and (storage.foldername(o.name))[2]=p_id::text
  ) then raise exception 'VALID_SLIP_REQUIRED'; end if;
  update public.tcg_withdrawals set status='paid',slip_path=p_slip_path,
    transfer_reference=ref,admin_note=nullif(btrim(p_note),''),
    reviewed_by=auth.uid(),reviewed_at=now(),paid_at=now() where id=p_id;
  insert into public.tcg_audit_logs(actor_id,actor_role,action,entity,entity_id,before,after)
  values(auth.uid(),'staff','pay_withdrawal','withdrawal',p_id::text,
    jsonb_build_object('status',r.status),jsonb_build_object('status','paid','transfer_reference',ref,'slip_path',p_slip_path));
  insert into public.tcg_notifications(user_id,kind,title_th,title_en,body_th,body_en,link)
  values(r.user_id,'withdrawal','โอนเงินให้แล้ว','Withdrawal paid',
    'คำขอ '||r.ref_code||' โอนแล้ว','Request '||r.ref_code||' has been paid.','/account/withdraw');
  return jsonb_build_object('ok',true,'status','paid','ref_code',r.ref_code);
end $$;
revoke all on function public.tcg_admin_complete_withdrawal(uuid,text,text,text) from public,anon;
grant execute on function public.tcg_admin_complete_withdrawal(uuid,text,text,text) to authenticated,service_role;

-- Existing cancel/reject functions require pending and therefore cannot refund a
-- claimed payout. Keep those checks in place, including for legacy clients.
create or replace function public.tcg_admin_withdrawal_stats()
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  return public.tcg_admin_withdrawal_stats_core() || (
    select jsonb_build_object('processing',count(*),'processing_amount',coalesce(sum(amount_thb),0))
    from public.tcg_withdrawals where status='processing'
  );
end $$;
revoke all on function public.tcg_admin_withdrawal_stats() from public,anon;
grant execute on function public.tcg_admin_withdrawal_stats() to authenticated,service_role;
notify pgrst, 'reload schema';
commit;
