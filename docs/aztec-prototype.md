# Treasures of Aztec — independent website demo

2026-12-08. Route `/games/aztec`. This is **not an official PG SOFT game**.

## What the owner requested and supplied

The owner supplied screenshots and authorized reading a Drive folder containing 88 items. The listing consisted of JPG/PNG images and a PSD, including backgrounds, logos, characters, symbol sprites, multi-height tile backs, frames, feature screenshots and localized promotional material. No audio, animation timelines, runtime, game math, reel strips, server integration, or reuse/license document was found in that folder listing.

24 relevant images were downloaded read-only into local scratch storage. No Drive files, permissions or sharing settings were changed. No provider website was scraped, and no provider endpoint, compiled runtime, hidden server API or protection bypass is used.

**Rights are not established by a free download.** This implementation uses the user-supplied imagery at the site owner's explicit request to integrate it into the website, but does not assert verified provider permission or an unrestricted license. It does not display invented provider authorization or certification. Obtain and review the actual applicable terms or permission before distributing the artwork or publicly launching a derivative game.

## Website integration and distribution

The owner subsequently requested that the game be included in the normal website, not just the local preview. The implementation now:

- Includes the **28 optimized WebP images and manifest** in version control under `public/games/aztec/media/`. Original downloads, PSDs and unrelated/localized source material remain out of Git.
- Lists Treasures of Aztec unconditionally in the standard games catalogue, with a visible demo-only badge, and adds a bilingual entry to the game guide.
- Removes the former `NEXT_PUBLIC_AZTEC_REVIEW` flag and media ignore rule. A clean checkout/build no longer needs separate media preparation, a Drive connection or preview environment variables. The old flag cannot hide the game.
- Keeps an honest connection/load error screen for missing or failed image requests. It never pretends to be playable when loading fails.
- Preserves `noindex,nofollow` on the independent prototype route and excludes it from the sitemap. This is not access control or a grant of rights.
- Does **not** change the demo-only balance boundary, claim PG authorization or enable account settlement. No real-wallet integration or production deployment was performed by the code changes themselves.
- Leaves Solara and the existing games, restored lottery navigation and admin cleanup unchanged.

Artwork rights remain with the respective rights holders. Bundling files at the owner's direction is not represented as independently verified reuse permission. The independent implementation and its demo math are not PG's official game or certified outcomes.

## Implemented presentation

A portrait cabinet centered on the supplied landscape environment, matching the requested layout direction: actual image-loading progress and enter screen, supplied title/character art, gold stone ornaments, six main reels plus four inner top-row cells, multi-height textured tiles, ways count, win banner, large cascade multiplier, compact demo wallet/bet bar and a red/gold spin control.

The controls are working DOM elements, not baked screenshot buttons. Only decorative cabinet sections are cropped from the supplied reference JPG; **no screenshot of a finished reel result is used for gameplay**. Every tile is constructed from the supplied separate symbol/back/frame images. Control backgrounds contain no copied static functional buttons. Actual outcomes are rendered with PixiJS masked moving strips, staggered stops, win highlights, gravity-preserving tumbles and gold-to-Wild replacement.

The input set has still images, not skeletal or frame-sequence animation. The character has a restrained procedural idle movement, not original PG character animation. All optional sound/music is the existing original procedural Web Audio synth reused from Solara, **not PG audio**. No autoplay is added.

Thai/English menu sheets implement:

- Demo wallet, free refill, independently controlled sound/music.
- Coin size × level × 20 bet editor; centered selectable columns, max bet and confirm. Four coin sizes (0.03, 0.10, 0.30, 0.90), levels 1–10, total demo bets 0.60–180.00; default 12.00.
- The prototype's paytable, complete rules, 30-round local history, exit to lobby.
- Free bonus preview, separately labelled in history, with no demo debit.
- Fullscreen where permitted, native modal focus trapping/Escape, live result announcement, textual reel descriptions, reduced motion, asset-load failure handling and DOM rendering fallback without WebGL.

Media is optimized to **29 bundled files / about 923 KB**. Font assets are local. Pixi is lazy loaded, DPR capped at 2, and hidden-tab rendering pauses. Production CSP is unchanged: static no-eval Pixi compatibility functions and worker-free decoding are used.

## Independent rules — NOT the original provider's math

These rules are explicitly disclosed in the game. This is not a recreation of PG's mathematical model, certified RNG, RTP, reel strips, payout history, or original-server outcomes.

- Six main columns, each occupying five height units. Each drawn logical tile is 1–3 units high and counts as **one** symbol regardless of size. Reels 2–5 additionally have one top-row tile. The top row refills separately; it does not move into the main columns.
- Match a regular symbol on at least three consecutive columns from the left. Ways multiply the counts of matching logical tiles including top-row tiles. The longest matching run for each regular symbol pays; simultaneous regular-symbol wins are added. At most 32,400 ways are possible.
- Wilds appear only in columns 2–5, replace regular symbols, not Scatter, and have no separate payout. Winning gold-framed tiles turn into same-size Wilds and survive that evaluation. Other winning tiles are removed once, even if shared across wins, and replacements enter above surviving tiles.
- Up to eight evaluated boards per spin, counting the initial board. Base cascade multipliers 1/2/3/5, staying at 5. The final evaluation pays without another tumble.
- Four simultaneous Scatters on any evaluated base-spin board award 10 free spins, plus two for each extra Scatter, capped at 20 free spins. Free spins reset multipliers to 2/4/6/10 each spin and **do not retrigger**.
- Total round, including bonus, capped at 2,000× bet. Final payout rounded down to two decimals. The in-game paytable uses the same data as the evaluator.
- Bonus preview is ten zero-cost free spins, not an assertion of natural bonus frequency.

### Demo isolation and interruption behavior

Initial demo balance is 100,000, stored separately under `tcg_aztec_independent_demo_v1`. No real wallet, account balance, settlement RPC, migration, admin payout control or auth-gated wager is involved.

The entire session, including bonus, is generated once before rendering. Final demo credits and history are persisted before animation. Reload/unmount therefore cannot debit twice or lose an already-generated demo award. Reload starts back at the introduction with recovered demo balance/history; it **does not replay** interrupted animation or restore that session's final grid. A storage failure displays a warning. Corrupt saves reset safely. Local credits are editable/free; this is not cross-tab isolation, anti-tamper protection or an authoritative gaming ledger.

## Validation

- `npm run test:aztec`: nine passing test groups, including normal-catalogue/guide availability, all 28 valid WebP assets, and Git packaging checks; 2,000 generated-board invariants plus 3,000 full-session invariants, unit-height conservation, unique IDs, logical-tile ways, top row, same-size gold-to-Wild transformation, survivor immutability, bonus limits/no retrigger, payout/cascade caps, determinism, bet formula and save parsing.
- `NEXT_PUBLIC_AZTEC_REVIEW=0 npm run build`: passed; `/games/aztec` statically generated and the lobby entry remained available with the obsolete preview flag explicitly off.
- TypeScript and targeted ESLint: passed.
- Production Chromium/SwiftShader browser suite: passed at 320×740, 390×844, 768×1024, 1024×900 and 1440×900. Verified Pixi under strict CSP, no horizontal overflow, cabinet fits viewport, centered bet choices, max/confirm math, sound toggle, menu/paytable/rules, seeded winning cascades and gold transforms, exact demo payout/history, natural 20-spin bonus without retriggers, ten-spin free preview, mid-round reload, English, disabled-WebGL DOM fallback, missing media and lobby entry. No uncaught browser errors, Pixi CSP violations or settlement/mutation RPCs.
- Solara's complete production browser suite: passed.
- Existing originals regression: all 50 responsive board cases, three settled mole outcomes, navigation including lottery, lootbox cleanup and admin links passed.
- Screenshots remain local scratch artifacts in `.arena/aztec-qa/` and are not pushed.

Physical iOS/Android devices, audible soundtrack review and original-provider equivalence are **not** claimed.

### Math diagnostic, not an advertised/certified RTP

`npx tsx tests/aztec/simulate.ts 100000`, xorshift seed 20261208, produced:

| Diagnostic | Observed finite sample |
| --- | ---: |
| Paid sessions | 100,000 |
| Return / bet | 0.964463598 |
| Hit rate | 51.65% |
| Natural bonus rate | 0.402% |
| Largest observed award | 189.3692× |
| Capped sessions | 0 |

This is an internal design sanity check. It is **not theoretical RTP**, an independent assessment, a fairness certificate, a promise of player results or PG's game statistics. No RTP percentage is advertised in the UI.

## Run or rebuild

A normal checkout now includes the optimized demo media:

```sh
npm ci
npm run dev -- --hostname 0.0.0.0
# Open /games and choose Treasures of Aztec, or visit /games/aztec.
npm run test:aztec
```

No preview flag or runtime Drive connection is required. For strict-CSP browser QA, build/start on localhost:3001, install a Playwright browser (or set `BROWSER_EXECUTABLE_PATH`), then run:

```sh
TEST_BASE_URL=http://localhost:3001 npm run test:ui:aztec
```

Only if regenerating the optimized media from the original supplied files, install Pillow and use:

```sh
python scripts/prepare-aztec-assets.py /path/to/original-images
```

The script expects the original `treasures-of-aztec_…` filenames and the provided `treasure-of-aztec_maingame_en.jpg`; it converts, crops transparent padding and prepares decorative cabinet regions. It does not fetch assets or grant any rights to them. Review the resulting images and manifest before committing.

A real-wallet/provider-authorized release would be a separate project requiring rights, jurisdiction review, authoritative server outcomes, ledger/idempotency, reconnect/concurrency defenses, responsible-gaming controls, reviewed math, applicable testing/certification and independent QA. None is implied by this prototype.
