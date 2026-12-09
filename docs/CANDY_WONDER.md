# Candy Wonderland — game module

A self-contained 6×5 scatter-pays slot built as a Next.js 14/15 App Router module. It lives entirely
inside `src/features/candy-wonder` plus one route, and it does not import any of the host app's slot
code, wallet or database layer.

```
src/app/games/candy-wonder/page.tsx          route — owns the controller, locks document scroll
src/features/candy-wonder/components/
  GameCanvas.tsx                             PixiJS v8 stage, ResizeObserver, Ticker, FX
  Reel.tsx                                   pooled 50-sprite reel class, GSAP landings
  SlotUI.tsx                                 HTML/Tailwind shell (60px / flex-1 / 80–120px)
  Modals.tsx                                 paytable, buy, missions, history, settings, gamble,
                                             free spins, pick & click, bonus wheel
  art.ts                                     every symbol + backdrop, drawn with Graphics
src/features/candy-wonder/lib/
  math-model.ts                              par sheet, paytable, RTP variants, 70-system matrix
  tumble-logic.ts                            pure engine: spinRound(), cascades, features
  fsm.ts                                     Zustand FSM store + player/meta store
  game-controller.ts                         round timeline that drives reels + audio + store
  audio-manager.ts                           Howler beds + Web Audio frame-synced stops
scripts/simulate-rtp.ts                      Monte Carlo harness (10M spins by default)
scripts/candy-demo-wallet.mjs                demo ledger summary over the same engine
tests/candy-wonder/*.test.ts                 engine, FSM and controller tests
```

## Run it

```bash
npm run dev                 # http://localhost:3000/games/candy-wonder
npm run test:candy          # engine + FSM + controller tests
npm run simulate:candy      # 10,000,000 spins per RTP variant
npm run build               # the route is a static client page
```

## Layout contract

* The root is `h-[100dvh] w-full max-w-[100vw] overflow-hidden` with `flex-col`.
* 60px jackpot ticker, `flex-1` canvas cell, 80px control deck on mobile / 120px on desktop.
* Sidebars (candy lobby, buy feature) are `hidden md:flex`, so phones get the full width for reels.
* The canvas cell is the only flexible node. `GameCanvas` measures it with a `ResizeObserver`,
  calls `app.renderer.resize(w, h)`, and letterboxes a 6:5 board inside it. No scrollbars, ever.
* The route also pins `documentElement`/`body` overflow while mounted and restores it on unmount.

## Renderer availability (why the cabinet once rendered blank)

Pixi v8 treats a *string* `preference` as a fallback chain but takes an *array* literally. The stage
used to request `preference: "webgl"`-only behaviour via an array, so on any device that could not
create a WebGL context the whole `app.init` rejected and **nothing was drawn** while the React chrome
kept painting — a fully visible cabinet with an empty pink panel.

* `RENDERER_PREFERENCE = ["webgl", "webgpu", "canvas"]` — hardware acceleration when available,
  Canvas2D otherwise, so the reels always appear.
* `boot()` is `catch`-handled. A renderer failure now logs the cause, shows an explanatory panel,
  and installs a **headless host** so spins, bets and payouts keep working. `onBoot` still fires,
  so the spin button is never left disabled by a graphics problem.
* **Paint probe.** `app.init` resolving is not proof that anything was drawn — a lost or
  blacklisted context can hand back a valid renderer whose draw calls go nowhere. Two frames after
  boot, `rendererProducedPixels()` reads the stage back with `renderer.extract.pixels(stage)` and
  checks for any non-zero alpha. Nothing painted → the canvas is hidden and the fallback panel is
  shown, so "silently blank" is now detectable instead of permanent.

## Staking (whole points only)

* The wallet has no fractional points, so every stake is a whole number: `MIN_BET = 1`,
  `MAX_BET = 200`, and `normalizeBet()` rounds/clamps every entry point (stepper, rehydrate, buy).
* `BET_STEPS` is `[1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200]` — no 0.1 / 0.6 rungs.
* The ante surcharge (`bet × 1.25`) and the 100× feature buy both round to whole points, and the
  admin form rejects any non-integer or out-of-range value.

## Admin configuration

Registered in `src/components/admin/games-registry.ts` under the `slots` shelf, saving through
`tcg_admin_upsert_settings`:

| Key | Meaning |
| --- | --- |
| `candy_wonder_enabled` | enable/disable the game |
| `candy_wonder_min_bet` | minimum stake (1–200, integer) |
| `candy_wonder_max_bet` | maximum stake (1–200, integer, ≥ min) |
| `candy_wonder_default_bet` | opening stake, clamped into `[min, max]` |

`supabase/migrations/20261209160000_candy_wonder_config.sql` seeds the defaults and exposes
`tcg_candy_wonder_config()`, which clamps server-side exactly like the form does.

## Reel engineering

* 50 pre-allocated `Container`s per reel (`POOL_SIZE`); nothing is allocated during play.
* Slot *k* sits at `(k − 1) × pitch`, so there is always one painted cell above and below the
  masked window. That is what allows the landing overshoot to never reveal a seam.
* Spinning adds `speed · deltaSeconds` to a wrapped `travel` offset and swaps the faces of slots
  that left the window, which is O(visible cells) per frame, not O(pool).
* Stopping writes the authoritative column into the pool, drops the strip 28% of a cell and lets
  GSAP spring it home with `back.out(1.5)`.
* Reels stop one at a time, 150ms apart (`STOP_GAP_MS`), each scheduling its click at
  `ctx.currentTime + offset`.
* Idle float is five yoyo'd GSAP tweens per reel (y: +5px), disabled by `prefers-reduced-motion`
  and by turbo mode.

## Engine

`spinRound({ bet, config, rolls, seed, mode, freeLadder })` is pure and deterministic:

1. six reel stops from the par sheet (or the ante sheet),
2. wild multipliers and coin values rolled per cell,
3. scatter count → free spins / scatter cash / retrigger,
4. mystery reveal, expanding/xNudge wilds, random wilds, spotlight,
5. cascade loop (max 12 steps): evaluate → record step → apply xWays/xSplit/xBomb/upgrade →
   drop from the strip above the window → repeat,
6. cash features (Hold & Win / Cash Collect), feature drop, pick & click, wheel, max-win cap.

Evaluation rules that keep the maths honest:

* 8+ identical paying symbols **anywhere** win; the paytable is capped at 15+.
* A wild substitutes for exactly **one** symbol group — the highest payer it can complete. Without
  this rule a wild-heavy board pays every symbol at once.
* Wild multipliers are **summed** inside the chosen group, scaled by the ladder, then a random
  multiplier (8% of steps) and a global multiplier (6%) may apply; the group multiplier is capped
  at 60× so single steps stay in a sane tail.
* xWays/xSplit inflate a cell's `split`, so 7 candy + 1 split = 8 and can create the win.

## Math

| Variant | Target RTP | Pay scale | Notes |
| --- | --- | --- | --- |
| Standard Cascade | 96.50% | 0.860 | full feature matrix, hit rate ≈ 24.8% |
| Free Spins Buy (100×) | 97.00% | 7.719 | one 100× purchase = 10 free spins + retriggers |
| Turbo Low | 94.50% | 1.9060 | no coins / pick / wheel |
| xNudge | 96.66% | 0.5832 | xNudge ladder weighted ×2 |

The pay-scale column is the single knob each variant turns; the par sheet, paytable and feature
matrix stay identical, so the return can never be tuned by silently changing reel odds. Values are
measured against `scripts/simulate-rtp.ts`; rerun it after any model change and update
`VARIANT_PAY_SCALE` from the printed suggestion.

* Ante bet: +25% stake, scatter stops doubled (26/19/15 per 1000 per reel).
* Max win: 25,000× total bet, enforced in the engine (`result.capped`).
* Free spins: 4/5/6 scatters = 10/12/15 spins, retriggers 3+ = +5/+5/+8/+10.
* Jackpots: Mini/Minor/Major/Grand seeded at 10×/50×/250×/2,000× of bet.

## The 70 systems

`FEATURES` in `math-model.ts` is the contract: id, key, name, group, enabled, tunable, cost and a
one-line description. `FEATURE_BY_ID` is what the UI and the paytable read, `RTP_VARIANTS[].enabled`
decides which ids a variant runs, and `runtimeConfig()` degrades the chances to zero for anything a
variant switched off — so a variant cannot enable something its simulation never measured.

The simulator reports a per-feature trigger rate table, which is the quickest way to spot a system
that stopped firing.

## Audio

* Howler owns the music beds (`Howl` over generated WAV data URIs so no files ship) and the global
  mute state.
* The Web Audio API owns the frame-critical stops: `scheduleReelStop(offset, variant)` places an
  oscillator on `ctx.currentTime + offset`, the same clock GSAP uses for the landing tween.
* Anticipation (3+ scatters on reels 1–4): remaining reels crawl at 0.1×, the music bus ducks to
  30%, and a saw sweeps 180→1400Hz.
* A 16-voice budget stops mobile Safari from drowning in concurrent oscillators.

## Demo wallet

The cabinet keeps a play-money balance in `localStorage` (`candy-wonder:v1`) and never touches the
Supabase ledger. That is what lets the module drop into a fresh Next.js project with no database;
`scripts/candy-demo-wallet.mjs` prints the equivalent ledger summary for CI.

## Adding it to another Next.js project

1. Copy `src/features/candy-wonder`, `src/app/games/candy-wonder` and `scripts/simulate-rtp.ts`.
2. `npm i pixi.js@8.1 gsap@3.12 zustand@4.5 howler@2.2 @types/howler`
3. Make sure Tailwind scans `src/features/**` (the shell uses ordinary utility classes only).
4. The route is fully client-side; no env vars, no database, no server actions.

## Known limits

* RTP numbers are design targets validated by simulation, not a certified lab report.
* The Monte Carlo harness needs ~7 minutes per variant at 10M spins on 2 cores.
* The bonus wheel's slice is decided by the engine before the dialog animates to it; the animation
  is decorative and can never disagree with the payout.
