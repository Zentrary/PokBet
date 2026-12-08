# Slot rendering and shared admin settings

## Scope

Aztec and Solara presentation only. No evaluator, RNG weights, API/SQL settlement, stake, payout, enable flag or live database changes are included. The prior interaction PR #168 was already merged; this is a separate follow-up.

## Rendering changes

- Canvas resolution now follows the actual displayed board width and a bounded device-pixel ratio, rather than always drawing the entire logical desktop board at 2×. A ResizeObserver updates the budget for layout/fullscreen changes and preserves the canvas's 100% CSS dimensions after Pixi auto-density resizes.
- Animation callbacks run on Pixi's ticker **before rendering**, replacing the separate requestAnimationFrame animation loop. Abort removes the callback and resolves even with a stopped/hidden ticker. Aztec renders static boards once and stops its ticker at rest. Solara runs ambient idle effects at 30 FPS and animation at a maximum of 60; reduced-motion static scenes stop the ticker.
- Aztec precomposes symbol/background/border variants during renderer initialization. Multiply blending and tile-shape construction are not repeated for every visible tile on every frame. Runtime tile containers/sprites are reused through a bounded pool (160), with reusable glow contexts and reel strips. Renderer-local generated textures, pooled views and observers are disposed on teardown; shared asset textures are retained.
- Solara rasterizes its four letter symbols once, uses sprites for all reel art, and reuses masked strips/sprites across spins. Cascades precompute movement distances instead of filtering removed cells per sprite per frame.
- Both reels use one board-sized spin mask instead of a separate mask per column. Symbols remain in their fixed horizontal columns.
- Presentation pacing is tighter: normal spin 1.05 seconds, turbo 0.45 seconds; shorter win/cascade/bonus pauses. These are visual durations only. A committed result still plays to completion without altering the stake or outcome.

### Local diagnostics (not a device benchmark)

`test:ui:slot-performance` runs seeded demo spins with normal motion, normal/turbo speed, a 390×844 viewport, DPR 3 and Chromium **SwiftShader software rendering**. It records frame intervals, long tasks and canvas sizes; it asserts a bounded canvas pixel budget and no page errors. It does not assert an FPS target.

The initial normal-spin sample compared with the final normal-spin sample:

| Game | Before canvas | After canvas | Sample round before / after |
| --- | --- | --- | --- |
| Aztec | 1440×1200 | 776×647 | 13.9s / 6.9s |
| Solara | 1200×960 | 700×560 | 5.8s / 2.9s |

These round times include intentionally shorter animation pauses, not just CPU/GPU savings. Frame timing is noisy in this VM: Aztec p95 decreased from about 800ms to 83ms in these samples, while Solara p95 varied and was **not consistently improved**. Do not interpret these as measured phone FPS, a 60 FPS guarantee, a certified speedup, or proof that network latency is fixed. The stable improvements are lower pixel workload, fewer render allocations/masks and synchronized animation/render work. Physical iPhone/Android profiling remains a release follow-up.

## Admin design integration

Inspected the existing game detail page, Dice registry/settings, `SettingsForm`, `Button`, `Input`, `Card`, confirmation provider and global warm black/gold design tokens. References in comments to `DESIGN.md` have no matching tracked file in this checkout; the actual shared components/styles are the source of truth.

Both slot settings now use the **same SettingsForm** as other games, rather than a separate ad-hoc panel:

- Same warm cards, input sizing, two-column desktop grid and single-column mobile layout.
- Same Enabled/Disabled button pair, sticky save/cancel bar, dirty count, changed-value confirmation dialog and toast feedback.
- Short range hints; no standalone bright warning panel or browser-native confirm.
- Collapsible recent audit history with readable time/status/values and wrapping actor IDs; explicit audit-load failure rather than pretending an error is an empty history.
- Refresh requires confirmation before discarding unsaved values.

`SettingsForm.initialValues` lets validated versioned slot configs use the shared presentation **without storing them as generic settings**. Slot saves still call their original atomic audited RPC with the expected revision and complete bounded config. The acknowledged server revision is used for the next save. Conflicts/errors preserve the draft; a confirmed reload fetches a fresh revision. Shared save handling now releases busy state on thrown errors and disables controls while saving. Other games keep their existing defaults/loading/save routes.

## Validation

- Production build, TypeScript, scoped ESLint and diff whitespace check.
- Aztec unit/API/Postgres tests: 17 groups, including display pixel bounds, ticker ordering, completion/abort/error cleanup.
- Solara unit/API/Postgres tests: 10 groups.
- Both existing demo suites: 320/390/768/1024/1440 widths, seeded rewards/bonuses/caps, persistence, WebGL/fallback and asset-error paths.
- Shared wallet/fullscreen/admin suite: both slots, native/fallback fullscreen, canvas fit after resize, lost-response same-key recovery, demo isolation, fail-closed entry and schema retry.
- `test:ui:slot-admin`: compares slot input computed styles with Dice at 320/390/1440, verifies ordinary Dice saves still use their original generic RPC, tests slot cancel/invalid values/confirmation, sequential revisioned saves, conflict draft preservation and confirmed reload. Includes Thai and English layout checks. Local screenshots cannot load remote Thai fonts in this environment; English captures were also inspected.
- `test:ui:slot-performance`: normal-motion normal/turbo render/settlement smoke and diagnostics, with no live-account API traffic.

All wallet UI traffic in tests is mocked; no real funds or live admin settings are changed. Diagnostics/screenshots stay under ignored `.arena/` rather than in Git.
