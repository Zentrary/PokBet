# Slot responsiveness follow-up — local work, release blocked

## Status

**Not production-ready / not certified smooth.** This follow-up is uncommitted local work after PR #173, not a merge or deployment. Functional checks pass, but the explicit frame-time acceptance gate fails. Do not use a build pass or reduced draw count to describe this as 100% complete.

No live paid spin, migration, live settings update or balance mutation was performed. No API handler, settlement RPC, evaluator, payout table, RNG or idempotency protocol was changed. Paid results still come only from the existing server settlement.

## Implemented

### Wallet client

- Key config/history reloads to the primitive user ID rather than the profile object's identity. Refreshing the same user's profile no longer triggers another config + 30-detail-history read.
- Keep the authoritative successful response's balance and round immediately. Reconcile the profile/wallet after playback finishes, rather than while the result animation is running. Reconciliation errors cannot turn an already-settled round into a failed spin.
- Surface an API rejection immediately; a background config/history reload no longer holds the reel/UI lock waiting for another network request.
- Invalidate superseded loads and ignore history snapshots started before a newly received round. Cancel scheduled initial reload work on cleanup.
- Preserve the original pending UUID, wager and revision on unknown outcomes. Existing same-key recovery behavior remains covered by tests.

Initial/explicit history reloads still read full round details. A new summary-history API and database/topology optimization are deliberately not included without measured backend bottlenecks and a separately validated contract.

### Solara rendering and motion

- Bake symbols, rune text, cell backgrounds and highlights into one shared atlas source during loading. Recycle existing sprites; cull inactive highlights.
- Submit a displaced initial frame synchronously on spin, then use the existing constant-speed loop and Hermite stop helper to match handoff position/velocity and stop at the exact result.
- Remove continuous WebGL idle particle/rotation rendering. The existing CSS ambient decoration remains; the settled canvas does not run an idle ticker.
- Disable multisample antialiasing for this sprite renderer.
- **Visual defect found during screenshot review:** settled symbol sprites used the default top-left anchor while being positioned at the cell centre. Set their anchor to 0.5 so artwork stays centred inside its own cell instead of shifting half a cell and clipping at the board edges. Added assertions for this geometry.
- Atlas subtexture views do not own the shared GPU source; teardown destroys the source once.

### Both renderers / presentation

- Remove full-canvas stencil masks: their clip is identical to the native framebuffer bounds. Reel/cascade geometry outside the canvas is still clipped, without redundant mask passes.
- Isolate the absolutely sized canvas hosts with CSS containment/compositor layers.
- Add manipulation touch handling to Solara's spin button without disabling page panning or pinch zoom.
- Preserve normal/turbo round timings, cascade order, bonuses, payout amounts and server authority.

## Iteration log

All browser measurements use local production builds, demo/mocked accounts and Chromium SwiftShader; they are not physical-phone or production-API measurements.

1. Immediate Solara rendering / velocity handoff / client reload changes: start submission improved, but frame-time tails remained poor.
2. Solara shared atlas: functional/resource checks passed; tail frame times still failed the desired smoothness objective.
3. Remove redundant canvas-sized stencils: maximum GL draws per RAF bucket fell to 2 for both games (prior diagnostic: Aztec 4, Solara 7). This alone did not establish smoothness.
4. Isolate canvas painting: further variable improvements in local measurements, still not a consistent tail-frame result.
5. Screenshot inspection exposed the settled-sprite anchor defect; fixed it, added regression assertions, rebuilt and reran both visual/functional suites.
6. Three independent final performance runs with an explicit 50ms p95 ceiling: **all failed**. No ceiling was raised to obtain a pass.
7. Full first-motion tests passed at DPR 1. Initial touch/DPR 3 run failed Aztec demo-repeat at 244.3ms against the unchanged 200ms diagnostic limit. A full repeat passed. This outlier remains a recorded failure, not evidence of a stable guarantee.

## Final local measurements

### First changed reel pixel

The framebuffer sampler starts timing after its initial synchronous capture inside the click listener. Readback/preservation is test-only and adds overhead. These values do not measure full finger-down-to-display latency.

| Final diagnostic                 | Aztec, seven cases | Solara, seven cases |
| -------------------------------- | -----------------: | ------------------: |
| DPR 1, full successful run       |        13.0–20.8ms |        37.6–112.0ms |
| Touch / DPR 3, successful repeat |        28.0–37.8ms |        86.2–137.2ms |

DPR 3 earlier failure: Aztec repeated demo 244.3ms. Do not omit this when describing reliability.

Cases: mock wallet mobile normal/turbo, desktop normal, cold/repeated demo, lost response and same-key retry. No paid API call is made in demo mode; mock wallet response is held while visible motion and unchanged pre-ack balance are checked.

### Frame-time tails, three final runs

| Mode          | p95 RAF interval range | Maximum GL draws / RAF bucket | JS long tasks |
| ------------- | ---------------------: | ----------------------------: | ------------: |
| Aztec normal  |                 50.0ms |                             2 |             0 |
| Aztec turbo   |          133.2–366.8ms |                             2 |             0 |
| Solara normal |          233.3–400.0ms |                             2 |             0 |
| Solara turbo  |          100.1–283.3ms |                             2 |             0 |

Final runs had no gameplay texture creates/uploads. Samples in some short turbo rounds are sparse (16 samples); the strict gate also rejects fewer than 20 samples. These are diagnostic RAF distributions, not a reliable estimate of a physical GPU's FPS. Zero long tasks does not prove that all remaining delay belongs to the GPU.

## Validation

- Production build: passed after final production-code edits.
- TypeScript and whitespace checks: passed.
- Repository lint: 0 errors, 36 existing warnings; changed scoped TypeScript/tests pass ESLint without warnings.
- Unit suite: 62 tests passed across 10 files.
- Aztec math/animation suite: 19 passed; Solara math suite: 10 passed.
- Solara UI regression: passed at 320/390/768/1024/1440px, cascades/cap/bonuses, saved result/reload, fallback and lobby routing. Corrected screenshot reviewed.
- Aztec UI regression: passed responsive layout, cascades, gold-to-wild, bonus, persistence, fallback and missing-media behavior.
- Shared wallet/fullscreen UI suite: passed both games, mocked account entry, same-key reload recovery, demo isolation, portrait/landscape/desktop/native fullscreen, disabled-wallet fail-closed entry and admin/settings regression.
- Full both-game first-motion UI suite: passed DPR 1; touch/DPR 3 failed once and passed on full repeat, as recorded above.
- Strict smoothness gate: **failed in all three final runs**.

New regression tests cover stable-profile reload counts, deferred reconciliation, blocked background config reload on errors, stale-history suppression, one Solara atlas source, 100-grid reuse, centred settled sprites, no idle ticker, synchronous movement, callback cleanup and normal/turbo velocity continuity.

## Reproduction

Use a local production server (current preview port 3003):

```sh
npm run build
npm run start -- --hostname 0.0.0.0 --port 3003
```

In a separate process:

```sh
export TEST_BASE_URL=http://localhost:3003
export BROWSER_EXECUTABLE_PATH=/tmp/chromium
export LD_LIBRARY_PATH=$PWD/.arena/chromium-libs/lib
npm run test:ui:slot-start
SLOT_TEST_DPR=3 SLOT_TEST_TOUCH=1 npm run test:ui:slot-start
PERF_MAX_P95_MS=50 npm run test:ui:slot-performance
```

The last command is expected to fail on the recorded software-rendered runner. Without `PERF_MAX_P95_MS`, the script checks resource/draw/canvas budgets only, not smoothness. Reports are persisted before the optional frame-time assertion fails. Do not disable the frame gate and call that a smoothness pass.

Ignored local evidence: `.arena/slot-followup-*`, including `final-perf-{1,2,3}.{json,log}`, `final-pixels.log`, `final-touch.log` (failure), `touch-repeat.log` (pass), `wallet-ui.log`, `final-solara-ui.log`, `final-aztec-ui.log`, `verified-unit.log`, `final-lint.log` and `final-build.log`.

## Remaining release gates

1. Hardware-accelerated iPhone/Safari and Android/Chrome traces: cold/repeated play, both modes, multi-cascade wins, bonus, rotation/fullscreen, background/resume and thermal/long-session behavior. Record actual input timestamps and presented-frame evidence separately from framebuffer readback.
2. Attribute remaining stalls to application scripting, style/paint/compositor, GPU or runner scheduling before further visual-quality or clock changes. Do not optimize solely to make SwiftShader numbers pass.
3. Measure server phase latency with approved non-production wallet fixtures: auth, replay lookup, config, generation, settlement/lock wait and response size. Only then change topology/query flow, keeping all money operations atomic and replay-safe.
4. Rerun recovery, duplicate-click, timeout/unknown-response, account/config change and all payout tests after any further change. A network timeout must never create a fresh financial request key or a second settlement path.

No stable-60-FPS, universal-device, zero-stall or 100%-ready claim is supported by the current evidence. This remains a work-in-progress with explicit blockers, not an approved production handoff.
