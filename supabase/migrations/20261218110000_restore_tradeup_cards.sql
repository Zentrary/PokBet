-- Re-applied 2026-12-18: the live project was missing tcg_tradeup_cards, so a real-account
-- trade-up threw a generic toast while demo play worked. Definition copied verbatim.

-- CHANGED: expose a card-only Trade-Up API without a points argument.
-- The existing function remains the sole settlement implementation and rejects non-zero
-- points itself. Keeping it for older clients avoids breaking their deployed contract.
create or replace function public.tcg_tradeup_cards(
  p_vault_ids uuid[], p_idem text, p_legal_confirmed boolean
) returns jsonb
language sql
security invoker
set search_path = public, pg_temp
as $function$
  select public.tcg_tradeup(p_vault_ids, 0::bigint, p_idem, p_legal_confirmed);
$function$;

revoke all on function public.tcg_tradeup_cards(uuid[], text, boolean) from public, anon;
grant execute on function public.tcg_tradeup_cards(uuid[], text, boolean) to authenticated, service_role;
