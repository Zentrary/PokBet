/* Treasures of Aztec — reel strips + the hit-rate hunt (2026-12-14, round 61).
 *
 * WHAT THIS FIXES
 * ---------------
 * The previous table (round 60) reached win frequency 41.4 % by zeroing the 3-of-a-kind pay of the
 * five low symbols — i.e. it hit the number by breaking the paytable. PG Soft's published win
 * frequency is 29.07 % *with* the real paytable, so this migration puts the paytable back
 * ({3,5,6,8} / {2,4,6,8} / {2,3,4,6} / {1,2,3,4} / {1,2,3,4}) and moves the win frequency with the
 * only knob that a real slot uses for it: the reel strips.
 *
 * HOW THE WIN FREQUENCY MOVES
 * ---------------------------
 * A win needs one symbol on three consecutive reels starting from reel 1. With a flat weight table
 * every reel looks the same, so the second link is as likely as the first and the rate floors out at
 * ~41 % no matter how the weights are scaled (measured: 43.9 % at 0.45 two-tall, 41.5 % at 0.65,
 * 57.9 % at 0 — the *only* structural dial left is making neighbouring reels disagree).
 *
 * The strips below alternate: the seven high symbols are heavy on reels 1/3/5 and light on 2/4/6, and
 * the five letters do the opposite. A high symbol therefore has to survive a thin reel 2, which is
 * exactly how the real game keeps its 29 %.
 *
 * MEASURED (tcg_aztec_sim, bet 20, coin divisor 12.3, live DB)
 * -----------------------------------------------------------
 *   6,000 spins  rtp 96.60  hit 30.43  fs 0.85 %  fs_share 16.8 %  maxwin  59x
 *   6,000 spins  rtp 87.99  hit 28.48  fs 0.85 %  fs_share 15.2 %  maxwin  66x
 *   6,000 spins  rtp 99.05  hit 28.55  fs 1.07 %  fs_share 19.0 %  maxwin  67x   (divisor 12)
 *   pooled hit rate ~29.3 % against PG's 29.07 %; RTP is high-variance (+-9 pp per 6k) because a
 *   single lady/wild six-of-a-kind pays hundreds of coins.
 *
 * Dead ends kept here so they are not retried:
 *   - inverse weight curve (t10 420 ... lady 10)  -> rtp 202 %, ways multiply the count
 *   - two-tall probability 0.45 / 0.65 / 0       -> hit 43.9 / 41.5 / 57.9 %
 *   - scatter 16                                 -> free spins 0.067 % (P(4+ scatters) ~ w^4)
 */

-- 1. the real paytable (PG Soft: 10/J 1-2-3-4, Q 2-3-4-6, K 2-4-6-8, A 3-5-6-8)
update public.tcg_aztec_pay set pays = '{3,5,6,8}' where code = 'a';
update public.tcg_aztec_pay set pays = '{2,4,6,8}' where code = 'k';
update public.tcg_aztec_pay set pays = '{2,3,4,6}' where code = 'q';
update public.tcg_aztec_pay set pays = '{1,2,3,4}' where code = 'j';
update public.tcg_aztec_pay set pays = '{1,2,3,4}' where code = 't10';

-- 2. reel strips: high symbols heavy on the odd reels, letters heavy on the even reels
delete from public.tcg_aztec_weights;
insert into public.tcg_aztec_weights (reel, code, weight)
select g.r, v.c,
  case
    when v.c in ('lady','mask-red','mask-violet','mask-purple','mask-brown','flower','grass')
      then case when g.r % 2 = 1 then 158 else 24 end
    when v.c in ('a','k','q','j','t10')
      then case when g.r % 2 = 1 then 24 else 158 end
    when v.c = 'wild' then 14
    else 30                       -- scatter: P(4+ scatters) ~ w^4, so this is the free-spin dial
  end
from generate_series(1, 6) g(r)
cross join (values ('t10'),('j'),('q'),('k'),('a'),('grass'),('flower'),
                   ('mask-brown'),('mask-purple'),('mask-violet'),('mask-red'),('lady'),
                   ('wild'),('scatter')) v(c)
where not (v.c = 'wild' and g.r in (1, 6));

-- 3. the draw accepts the two-tall probability as a setting instead of a literal
insert into public.tcg_settings (key, value) values
  ('aztec_p2tall', '0.35'::jsonb),
  ('aztec_coin_divisor', '12.3'::jsonb)
on conflict (key) do update set value = excluded.value;

create or replace function public.tcg_aztec_draw() returns jsonb
language plpgsql volatile security definer set search_path to 'public','pg_temp' as $$
declare
  v_p2 numeric := coalesce((select value::numeric from public.tcg_settings where key = 'aztec_p2tall'), 0.35);
  r int; h int; used int; i int; acc int; pick int; tot int;
  v_code text; sz int; frame text; cells jsonb; reels jsonb := '[]'::jsonb;
  arr_code text[]; arr_w int[]; hm smallint;
begin
  for r in 1..6 loop
    h := case when r between 2 and 5 then 6 else 5 end;
    select array_agg(w.code order by w.code), array_agg(w.weight order by w.code) into arr_code, arr_w
      from public.tcg_aztec_weights w where w.reel = r and w.weight > 0;
    tot := coalesce((select sum(x) from unnest(arr_w) x), 0);
    used := 0; cells := '[]'::jsonb;
    while used < h loop
      pick := 1 + floor(random() * tot)::int;
      acc := 0; v_code := arr_code[array_length(arr_code, 1)];
      for i in 1..array_length(arr_w, 1) loop
        acc := acc + arr_w[i];
        if acc >= pick then v_code := arr_code[i]; exit; end if;
      end loop;
      select p.height_max into hm from public.tcg_aztec_pay p where p.code = v_code;
      sz := 1;
      if r between 2 and 5 and hm >= 2 and (h - used) >= 2 and random() < v_p2 then sz := 2; end if;
      frame := null;
      if r between 2 and 5 and v_code not in ('wild','scatter') and random() < 0.14 then frame := 'silver'; end if;
      cells := cells || jsonb_build_object('c', v_code, 's', sz, 'f', frame);
      used := used + sz;
    end loop;
    reels := reels || jsonb_build_object('cells', cells);
  end loop;
  return jsonb_build_object('reels', reels);
end $$;
