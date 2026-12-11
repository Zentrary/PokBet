# Five casino tables — 2026-12-13

น้ำเต้า ปู ปลา · ไฮโลไทย · ถ้วยสลับ · แครปส์ · ยิงจุดโทษ

Five tables built as one pack: same wallet contract, same admin plumbing, five different
physical spaces. Everything on screen is drawn in code (SVG + CSS 3D) — no provider art,
no emoji, no flat grids.

---

## 1. The tables

| Game | Route | RPC | Shape |
|---|---|---|---|
| น้ำเต้า ปู ปลา (Fish–Prawn–Crab) | `/games/fpc` | `tcg_fpc_play(jsonb, text, boolean)` | brass dome over three symbol dice, six printed plaques |
| ไฮโลไทย (Thai Hi-Lo) | `/games/hilothai` | `tcg_hilothai_play(jsonb, text, boolean)` | rattan mat, coconut bowl, three ivory dice |
| ถ้วยสลับ (Shell shuffle) | `/games/shell` | `tcg_shell_play(int, bigint, text, boolean)` | first-person table, three brass cups, one red ball, bet → reveal → fast shuffle → pick |
| แครปส์ (Craps) | `/games/craps` | `tcg_craps_hand(jsonb, text, boolean)` | green felt, pass/don't/field/props, point puck |
| ยิงจุดโทษ (Penalty shootout) | `/games/penalty` | `tcg_penalty_start` · `tcg_penalty_shoot` · `tcg_penalty_cashout` | stadium, keeper who dives, net that bulges |

> **Hosted-project repair.** On the deployed project this migration had not been applied,
> so every real-mode ถ้วยสลับ pick failed with `Could not find the function
> public.tcg_shell_play(p_idem, p_legal, p_pick, p_points)` — and, once the function existed,
> the round INSERT hit `tcg_game_rounds_game_check`, which did not list `shell` either.
> `20261220000000_shell_play_rpc.sql` re-applies just what ถ้วยสลับ needs (settings, the RPC,
> the game-check entry, the public config) and is idempotent, so it is safe on a database
> where the five-games migration ran in full, in part, or not at all.

All five follow the existing settlement contract:

```
tcg_game_guard(game, enabled_key)
  → idempotency lock (advisory xact lock + replay from tcg_game_rounds)
  → limits from tcg_setting_*
  → tcg_stake_take()
  → tcg_rand_int()
  → tcg_payout_points()
  → tcg_game_rounds upsert
  → detail || { balance }
```

`p_legal` (3rd/4th arg) must be `true`; every RPC is `security definer` and only
`authenticated` may execute the play entry points.

## 2. Maths (all admin-tunable)

| Game | Default RTP | Knobs |
|---|---|---|
| FPC | **96.06%** | `fpc_pay_per_die` 1.06, `fpc_triple_bonus` 2 |
| Hi-Lo Thai | low/high **97.2%**, single face **~92.1%**, sums 96.4–100% | `hilothai_*_payout` (8 knobs) |
| Shell | **95%** (2.85× on 3 cups) | `shell_payout_percent` |
| Craps | pass line **98.59%**, field 95.56% | `craps_min_bet`, `craps_max_bet` |
| Penalty | **96% per rung** | `penalty_scale_percent` (50–150%) |

Penalty ladder at 100%: **1.38 · 2.00 · 2.88 · 4.15 · 5.99** (`0.96 / 0.6933^k`, goal
chance = 1 − (0.72 + 2×0.10)/3). The SQL ladder and `src/lib/penalty.ts` must stay
identical; the audit page and the unit tests both check that.

FPC pays `stake × (1 + payPerDie × hits)` per matching die, plus `stake × tripleBonus`
on a triple. Hi-Lo Thai pays total-return multipliers (1:1 = 2×), and ต่ำ/สูง/คี่/คู่ are
void on a triple.

## 3. Admin

* **Admin → Games** gained five entries (`fpc`, `hilothai`, `shell`, `craps`, `penalty`)
  with every knob, range and hint. Saving goes through `tcg_admin_upsert_settings`, and
  the RPC clamps the same windows the form enforces.
* **Admin → ตรวจสอบระบบ (`/admin/audit`)** is new. Per table it shows theoretical RTP
  (computed live from the saved settings with the same library functions the game uses),
  observed RTP / rounds / max payout from `tcg_casino_audit(days)`, and the guard-rails:
  min < max, enabled, RTP inside 88–99%, observed vs theory within 15 points once a table
  has 50+ rounds, and whether the knobs are still at their defaults. It also runs
  `tcg_penalty_ladder(100)` as a read-only smoke test that the settlement functions for
  this round exist on the project.

## 4. Animation notes

* **FPC** — the dome rattles (CSS shake), lifts off the tray with depth (`fpc-bowl-lift`),
  then three ivory tiles flip one at a time; matching plaques light up and coins splash.
* **Hi-Lo** — coconut bowl rattles over the dice, lifts, and the 3D dice settle on the
  numbers the RPC rolled (`Die3D` from `@/lib/table-art`).
* **Shell** — the 2.5D table plays the round in the fairground order instead of asking for
  a cup first: Play commits the stake, all three cups lift so the **red ball** is visible
  under the middle cup, the cups drop and the dealer shuffles fast (12 swaps, 190 ms each),
  and only then does the player pick. The ball is hidden for the whole shuffle, so it
  cannot be tracked. The pick is the only call that reaches `tcg_shell_play`, which draws
  the winning slot server-side at that moment — the shuffle on screen carries no
  information the player (or a patched client) could use, and abandoned rounds cost
  nothing.
  The cups are **inverted** — mouth down on the cloth, closed base to the lamp — so lifting
  one is what reveals the ball, and a wrong pick lifts an empty cup before the ball's cup
  follows a beat later. The table itself is drawn from gradients: one oval slab whose near
  edge runs off the bottom of the camera (you are sitting at it), a leather-padded rail with
  a stitched armrest, gold piping, green baize with a lamb's-wool weave, and the three spots
  marked by two concentric rings each; those rings are the tap targets and catch the lamp
  while the table waits for a pick. A hanging beam of light, dust in the air and a pointer
  parallax on the table group (`--px/--py`, mouse only) finish the depth. The narration
  lives in one strip under the table — the pill that used to float over the cloth said the
  same thing twice and is gone.
* **Craps** — the dice are thrown from the rail with rotation, the puck flips to ON when
  a point is established, and long hands fast-forward the middle rolls.
* **Penalty** — the keeper commits to a side and dives (`keeper-dive`/`keeper-catch`),
  the ball is struck toward the chosen zone, and on a goal the mesh is clipped around the
  impact point and scaled (`net-bulge`), ringed by ripples, with a camera thump and a
  white flash.

`prefers-reduced-motion` shortcuts every timeline, so results still appear immediately.

## 5. Verification

* `tests/lib/casino-tables.test.ts` — 26 unit tests: FPC RTP/payout arithmetic, Hi-Lo
  triple voids and per-die singles, shell permutation + RTP, craps pass/don't/field/props
  and simulated hands, penalty ladder/payout/save chances.
* A throwaway PGlite harness ran the real migration against real PostgreSQL and played
  **226 assertions** across every RPC: settlement matched the TypeScript libraries round
  for round, replays did not charge twice, limits/disabled/empty-wallet guards fired, and
  the audit feed listed all five tables. It caught two real bugs before commit:
  1. `jsonb ->> integer` is array-element access — the Hi-Lo sum table silently paid 0.
     Fixed with `->> (v_val::text)`.
  2. `tcg_stake_config()` passed 106 arguments to `jsonb_build_object`, which PostgreSQL
     rejects at call time ("cannot pass more than 100 arguments"). It is now two objects
     merged with `||`, so the function actually runs.
* `npx tsc --noEmit`, `npx eslint src`, `npx vitest run` (269 tests) and `npx next build`
  are clean.
