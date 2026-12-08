# Solara — Temple of the Sun

Added 2026-12-08. Entry: **Games → Solara · วิหารสุริยัน**, route `/games/solara`.

## Scope and safety boundary

Solara is an original 5×4 presentation and math engine with isolated demo credits and optional **server-settled site-wallet play**. The current entry flow shows Demo / Site-wallet before entering. Site-wallet play ships disabled and still requires an active account aged 18+, server auth and atomic settlement; no browser result is trusted for real debits.

The shared engine is not certified RNG/RTP or proof of fairness. Free demo refills/local saves never change the account wallet. The optional Node CSPRNG/SQL settlement and global audited admin controls were added in a later follow-up; see [slot-accounts-admin.md](slot-accounts-admin.md) for the installed database changes, exact configuration ranges and release gates. This does not establish legal, rights, jurisdiction or identity-verification clearance.

## Presentation

- Original AI-generated temple environment and five separately generated symbols: jaguar king, jade quetzal, amethyst serpent, sun Wild and temple Scatter. No PG SOFT artwork, logo, code, music or provider integration is included.
- Cleaned transparent art, 1,024px local WebP atlas plus JSON, small standalone WebPs and a custom lobby cover. Special symbols include readable WILD / SCATTER plaques. Optimized game artwork is under 1 MB, excluding engine/fonts.
- PixiJS v8, lazy-loaded only on the game route: masked moving reel strips, independently staggered reel stops, highlighted winning cells, gravity-preserving tumbles and restrained motes. DPR capped at 2; render ticker pauses when the tab is hidden.
- DOM-compatible fallback if WebGL initialization or asset loading fails, with a visible compatibility notice. A 15-second loading timeout avoids permanently disabled controls. Outcomes and credits do not depend on the rendering mode.
- Production CSP is unchanged. Pixi's misleadingly named `pixi.js/unsafe-eval` compatibility module replaces generated functions with static implementations, so `unsafe-eval` is **not** added to production. Texture workers are disabled to avoid blob-worker CSP exceptions for one small atlas.
- Locally bundled Cinzel and Noto Sans Thai. Original procedural Web Audio effects and a quiet musical motif; sound/music off initially, unlocked only by user gesture, separately controllable. No externally hosted media is required by this game.
- Scoped CSS, desktop side lore, compact mobile cabinet, Thai/English labels, native focus-trapping dialogs, labelled buttons, semantic reel descriptions, final-result live announcement and reduced-motion support. Manual spin only, no autoplay.

## Demo rules / math

Column-major 5×4 board; 1,024 possible ways. Each regular symbol pays on 3+ consecutive reels starting with the leftmost. Multiply the number of matching cells per reel to obtain ways. Only the longest match for each regular symbol pays, simultaneous symbol wins are added, and shared winning Wild cells are removed once.

Wilds appear only on reels 2–4 and replace regular symbols, not Scatter. Neither Wild nor Scatter has a separate symbol payout. The paytable in `src/lib/solara.ts` is used directly by the evaluator and in-game rules.

Winning symbols are removed and new symbols enter above the surviving symbols, preserving order. Up to **8 evaluated boards** per spin, including the first. Multipliers: **1, 2, 3, 5**, remaining at 5 for later evaluations. The final evaluation pays but does not cascade further.

At least 3 simultaneous Scatters on any evaluated **base-spin** board award 8 free spins once. Free spins use **2, 4, 6, 10**, reset each spin, and cannot retrigger. Base spin plus bonus is capped at **2,000×** bet. Total payout is rounded down to two decimal demo credits at settlement. These limits are disclosed in the rules.

The separate **bonus preview** costs zero demo credits, awards 8 preview free spins and is explicitly labelled in history. It does not represent the natural bonus frequency; preview prizes also remain demo-only.

All outcomes, including any entire bonus, are drawn before result playback. A single localStorage write saves the final balance, final grid and record **before** result/reward animation. Cosmetic existing-art reel motion may begin before drawing/receiving the outcome; see [spin-start latency](slot-start-latency.md). Reloading/unmounting during animation therefore cannot double-spend or lose the already-generated result. Latest 20 rounds only, key `tcg_solara_demo_v1`; corrupt saves reset safely. Storage failure displays a warning. This is not cross-tab transaction isolation or server settlement.

### Reproducible diagnostic, not certification

`npx tsx tests/solara/simulate.ts 100000` with xorshift seed 20261208:

| Metric | Observed finite sample |
| --- | ---: |
| Paid sessions | 100,000 |
| Sum of return / sum of bet | 0.987971196 |
| Sessions with a payout | 66.718% |
| Sessions awarding natural bonus | 0.511% |
| Largest observed payout | 116.0349× |
| Capped sessions in sample | 0 |

This is a development sanity check, **not** theoretical RTP, an independent assessment or a guarantee of player results. No advertised or certified RTP is displayed in the game.

## Validation

- `npm run test:solara`: 8 passing tests — ways, 1,024-way boundary, Wild substitution/shared cells, survivor order, free-spin/no-retrigger behavior, multipliers/caps, seeded invariants over 2,000 sessions and corrupt save parsing.
- `npx tsc --noEmit`: passed.
- Targeted ESLint on changed/new code: passed without warnings.
- `npm run build`: passed; `/games/solara` statically generated.
- `npm audit --omit=dev`: zero vulnerabilities at validation time. Lockfile also includes patch security updates for cross-spawn and minimatch.
- Production build at localhost:3001, Chromium/SwiftShader via Playwright: passed all five widths (320, 390, 768, 1,024, 1,440px), visible Pixi canvas under strict CSP, no horizontal overflow, rules dialogs/Escape, paytable, bet changes, mute controls, natural bonus (8 free spins), no retrigger, zero-cost bonus preview, refill, winning cascades/cap, balance/history persistence, mid-round reload, English rules, disabled-WebGL DOM fallback, and lobby navigation. No uncaught browser errors, Pixi CSP errors, wallet writes or settlement requests. Screenshots are scratch artifacts in `.arena/solara-qa/` and are intentionally not committed.
- Existing `tests/ui/originals-regression.mjs`: passed all 50 responsive board cases, three mole outcomes, desktop/mobile navigation including lottery, lootbox content and admin entry/create/legacy links.

Browser tests intercept Supabase requests and never write to a live database. Chromium desktop/mobile emulation is not a real-device iOS/Android or audible listening test. Further art direction, tactile feel, soundtrack production and real-device profiling can be iterated after owner review; this is not represented as equivalent to a mature provider's certified production game.

### Run locally

Use the repository's existing local environment configuration, then:

```sh
npm ci
npm run dev -- --hostname 0.0.0.0
# open /games/solara
npm run test:solara
```

For strict-CSP browser checks, build and start production locally on port 3001, install a Playwright browser (or set `BROWSER_EXECUTABLE_PATH`), then:

```sh
TEST_BASE_URL=http://localhost:3001 npm run test:ui:solara
TEST_BASE_URL=http://localhost:3001 node tests/ui/originals-regression.mjs
```

## Third-party notices

PixiJS is MIT licensed. Cinzel and Noto Sans Thai are distributed under SIL OFL 1.1. Full notices are included in `public/games/solara/licenses/` as well as the installed packages. Plaque lettering is rasterized using the locally available DejaVu Serif font; no DejaVu font file is redistributed. No Spine runtime/editor or paid asset-pack license is required by this implementation.

## Before any real-wallet release

A separate authorized project must establish jurisdiction/provider eligibility and legal requirements; server-authoritative RNG/outcomes; formally specified and independently reviewed math and limits; idempotent ledger transactions; interruption/reconnect handling; concurrency and replay defenses; responsible-gaming controls and applicable certification; secure admin controls; independent QA; monitoring and deployment review. None is implied by this demo.
