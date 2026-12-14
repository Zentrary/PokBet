-- Groundwork for shipping real cards: every card the site hands out is an ungraded near-mint copy
-- today, and the price shown is the ungraded market price. Recording that per copy means a future
-- graded or played card cannot silently inherit the wrong number.

alter table public.tcg_vault_items
  add column if not exists card_condition text not null default 'NM';

alter table public.tcg_vault_items
  drop constraint if exists tcg_vault_items_condition_check;
alter table public.tcg_vault_items
  add constraint tcg_vault_items_condition_check
  check (card_condition in ('NM', 'LP', 'MP', 'HP', 'PSA9', 'PSA10'));

comment on column public.tcg_vault_items.card_condition is
  'Condition/grade of the physical copy this vault row stands for. Prices on tcg_cards are ungraded NM; a graded copy must be priced separately before it can be shipped or bought back.';

update public.tcg_vault_items set card_condition = 'NM' where card_condition is null;
