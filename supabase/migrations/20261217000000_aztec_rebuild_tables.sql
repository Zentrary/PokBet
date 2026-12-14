/* Treasures of Aztec — rebuild to the PG Soft machine (2026-12-14).
 * 6 reels, of which reels 2–5 carry the extra top row: 2,025–32,400 ways, cascading wins,
 * Wilds-on-the-Way (silver → gold → wild) and a multiplier that grows by 1 per cascade in the
 * base game and by 2 in free spins. The previous build was a 5×3, 10-line board.
 * Coin divisor 24 with the flat weight table below: a 9,000-spin simulation returns 98.4 %
 * (hit 41.4 %, free spins 0.62 % of spins, free-spin share 13.6 % of the return). PG publishes
 * 96.71 % / 29.07 % / ~0.67 % / 27.12 %. Single runs still swing ±5 points — re-run
 * `tcg_aztec_sim` with a large sample before enabling the game.
 */

insert into public.tcg_settings (key, value) values ('aztec_coin_divisor', '24'::jsonb)
  on conflict (key) do update set value = excluded.value;

drop table if exists public.tcg_aztec_weights cascade;
drop table if exists public.tcg_aztec_pay cascade;

create table public.tcg_aztec_pay (
  code text primary key,
  name text not null,
  pays int[] not null,               -- {3-of-a-kind, 4, 5, 6} in coin units (coin = bet / 20)
  wild boolean not null default false,
  scatter boolean not null default false,
  height_max smallint not null default 2
);

insert into public.tcg_aztec_pay (code, name, pays, wild, scatter, height_max) values
  ('wild',        'ไวลด์',        '{30,40,60,80}',     true,  false, 2),
  ('lady',        'เจ้าหญิง',      '{20,25,50,70}',     false, false, 2),
  ('mask-red',    'หน้ากากแดง',    '{10,25,40,60}',     false, false, 2),
  ('mask-violet', 'หน้ากากม่วง',   '{8,15,20,30}',      false, false, 2),
  ('mask-purple', 'หน้ากากม่วงเข้ม','{6,10,12,15}',      false, false, 2),
  ('mask-brown',  'หน้ากากน้ำตาล', '{6,10,12,15}',      false, false, 2),
  ('flower',      'ดอกไม้',        '{4,6,8,10}',        false, false, 2),
  ('grass',       'หญ้า',          '{4,6,8,10}',        false, false, 2),
  ('a',           'A',            '{3,5,6,8}',         false, false, 1),
  ('k',           'K',            '{2,4,6,8}',         false, false, 1),
  ('q',           'Q',            '{2,3,4,6}',         false, false, 1),
  ('j',           'J',            '{1,2,3,4}',         false, false, 1),
  ('t10',         '10',           '{1,2,3,4}',         false, false, 1),
  ('scatter',     'สแคทเทอร์',      '{0,0,0,0}',         false, true,  1);

create table public.tcg_aztec_weights (
  reel integer not null check (reel between 1 and 6),
  code text not null references public.tcg_aztec_pay(code) on delete cascade,
  weight integer not null check (weight >= 0),
  primary key (reel, code)
);

insert into public.tcg_aztec_weights (reel, code, weight)
select r.reel, s.code,
       -- Flat table (2026-12-14): every paying symbol carries the same weight on every reel.
       -- The old curve (t10 420 … lady 10) packed the low symbols into long runs, which pushed the
       -- win frequency to 55 % of spins against PG's 29.07 %; a flat table measures 41 %, and the
       -- scatter weight is the knob for the free-spin frequency (32 → 0.62 % of spins ≈ PG's 0.67 %).
       case s.code
         when 'lady' then 100 when 'mask-red' then 100 when 'mask-violet' then 100
         when 'mask-purple' then 100 when 'mask-brown' then 100 when 'flower' then 100
         when 'grass' then 100 when 'a' then 100 when 'k' then 100 when 'q' then 100
         when 'j' then 100 when 't10' then 100
         when 'wild' then 14
         when 'scatter' then 32
         else 0
       end
from (select generate_series(1,6) as reel) r
cross join (select unnest(array['t10','j','q','k','a','grass','flower','mask-brown','mask-purple','mask-violet','mask-red','lady','wild','scatter']) as code) s
where not (s.code = 'wild' and r.reel in (1,6));

select reel, sum(weight) as total, count(*) as codes from public.tcg_aztec_weights group by reel order by reel;
