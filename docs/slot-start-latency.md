# Click-to-reel-motion follow-up

## Reproduced problem

PR #169's round-duration diagnostics did **not** test click-to-first-visible-motion. In both components, `await wallet.play(...)` completed before `renderer.spin(...)` started. Auth/session and settlement latency therefore left the board motionless despite the busy button. Demo outcome generation/storage and muted audio-device initialization also ran before the first moving frame. Changing animation duration or average rendering work did not solve that sequencing problem.

A new pixel-based test held the mocked settlement response open for over 1.5 seconds. On the previous build neither game's sampled first-column tile moved during that interval. This was reproduced against the local production build, not inferred from a busy flag.

## Fix

- Renderers now have a separate **cosmetic lead-in** that scrolls existing artwork while auth/settlement is pending. It contains no new drawn result, win, debit, payout or client-side paid RNG.
- Reel strips are prepared off the input path when a board/grid is installed. Their masked render path is warmed before the renderer becomes playable, instead of uploading those buffers on the first click.
- `beginSpin` only switches visibility and starts the existing-art loop. The paid request is issued concurrently with the first paint; demo computation yields through a paint gate first. The result is then fed to the ordinary stop/cascade/bonus playback, continuing from the current scroll offsets instead of snapping to zero.
- Incoming result tiles are placed above the visible clip until the stop phase. Wallet balance/result changes still come from the existing server response. The same API, pending key, revision checks and atomic settlement are retained.
- Failure stops/restores the cosmetic reels, releases the UI lock and shows the existing retry/error flow. An unknown response retains the same pending request. Unmount/abort removes the loop and cancels the paint gate, including while hidden.
- Muted spins no longer open/resume an AudioContext. Explicit sound/music controls retain audio unlock inside their user gesture.
- Cascade setup no longer synchronously renders the destination board before applying its drop positions. Normal/turbo spin durations and game math are unchanged in this follow-up.
- Reduced-motion mode skips the continuous cosmetic lead-in; DOM fallback uses its existing spinning presentation. The paint helper is separate from the Pixi module to retain lazy loading of the renderer.

This does not make a slow API faster. It prevents that latency from looking like a frozen board and does not fabricate a financial result while waiting.

## Evidence and tests

`npm run test:ui:slot-start` uses isolated mocked accounts and a local production server. It preserves the WebGL framebuffer **only in the test**, samples pixels from a non-idle-moving tile in the actual canvas and timestamps the first meaningful image change after click. It does not accept only a changed phase/button/CSS indicator as evidence. Sampling/readback adds overhead; production does not preserve/read back the canvas.

Coverage for **both games**:

- Wallet response held open: 390px normal/turbo and 1440px normal; reels must visibly move before the response is released, with unchanged wallet balance and exactly one request.
- Demo normal-motion cold and repeated spin, with no paid API call.
- Lost response during the moving lead-in, followed by same-key recovery and successful playback.
- Muted spin does not initialize an audio device.

In the initial before/after local SwiftShader run at 390px, the old build had **no reel motion during the entire 1.5s sampling window** with the response held. After the fix, representative first-pixel samples across the normal/turbo/demo/retry cases were roughly 151–305ms for Aztec and 98–209ms for Solara. These are software-rendered Chromium diagnostics at DPR 1, **not physical-phone latency guarantees or an FPS benchmark**. The test uses a 650ms diagnostic ceiling in this environment; the important regression assertion is actual motion while the response remains unreleased.

Additional checks:

- Unit coverage for loop handoff/abort, the two-frame paint gate and cancellation while no frames arrive, plus existing ticker cleanup/pixel-budget checks.
- Existing Aztec and Solara suites: seeded payouts, free spins, caps, record/balance persistence, reload during saved-result playback, responsive WebGL/fallback.
- Shared wallet/fullscreen suite: same-key recovery after reload, no duplicate debit, demo isolation, disabled configuration and both-slot admin behavior.
- Existing Aztec interaction suite: wager/history/exit navigation and demo autoplay stop/visibility/insufficient-credit behavior.
- Build, TypeScript, scoped ESLint and whitespace checks.

No migrations, live slot settings, evaluator/math or real funds were changed. Test logs remain under ignored `.arena/`. Physical iPhone/Android verification remains necessary before claiming device-specific smoothness.

## Aztec renderer follow-up (2026-12-08)

This is a local-only rendering change, not a production deployment. Solara,
wallet settlement, payout evaluators and balances are unchanged.

### Changes

- Bake the 78 symbol/height/gold variants and three highlight variants into one
  shared texture atlas. Winning highlights are sprites from that same source,
  rather than interleaved per-cell Graphics draws. Invisible highlights are culled.
- Preallocate 160 tile views and 24 column containers during loading. Board rebuilds
  recycle those resources. Texture views are destroyed without destroying the
  shared atlas source; renderer teardown destroys the atlas once.
- Repeat the same artwork in all three copies of each scrolling strip (the old
  middle copy used a different column). Fill ornamental outer-top gaps only in
  cosmetic scrolling strips, leaving the actual settled board unchanged.
- Submit an initial displaced frame synchronously from `beginSpin`. Continue with
  constant-speed travel and a monotonic cubic Hermite stop matching the entry
  velocity and ending at zero velocity, instead of restarting an easing curve.
- Set `touch-action: manipulation` on the spin button, retaining pan/pinch zoom.

### Fresh local measurements

Production builds; isolated demo/mocked wallet; Chromium SwiftShader. **Not a
physical iPhone benchmark.** The prior build is the renderer from this branch's
HEAD before the uncommitted follow-up, rebuilt and tested using the same scripts.

Pixel sampler results at DPR 1 (milliseconds):

| Case                       | Before | After |
| -------------------------- | -----: | ----: |
| Mock wallet, 390px normal  |  229.1 |  32.9 |
| Mock wallet, 390px turbo   |  186.8 |  25.4 |
| Mock wallet, 1440px normal |  287.0 |  29.7 |
| Demo cold                  |  217.2 |  21.9 |
| Demo repeat                |  265.4 |  25.4 |
| Lost response              |  189.2 |  25.8 |
| Same-key retry             |  155.4 |  29.6 |

Touch emulation with DPR 3 also passes all seven Aztec cases: 65.3–90.9ms.
The sampler timestamps after its initial synchronous framebuffer capture inside
its click listener, and samples a changed tile on RAF. It is a renderer-response
diagnostic: it does **not** measure full finger-down-to-screen latency, touch event
scheduling, display scanout or real-device responsiveness. Readback adds overhead;
there is no framebuffer readback/preservation in production.

Separate non-readback performance probe at 390px / DPR 3, canvas 776×647:

| Metric                               | Before normal / turbo | Final after, two runs normal / turbo |
| ------------------------------------ | --------------------- | ------------------------------------ |
| Maximum GL draws per RAF bucket      | 120 / 126             | 4 / 4 in both runs                   |
| First GL submission after click (ms) | 26.1 / 25.8           | 1.4–2.9 / 3.3–3.9                    |
| JS long tasks                        | 1 (225ms) / 0         | 0 / 0 in both runs                   |
| Texture creates/uploads during round | 0 / 0                 | 0 / 0                                |
| RAF interval p50 (ms)                | 33.4 / 33.3           | 16.7–33.3 / 16.7–33.3                |
| RAF interval p95 (ms)                | 83.4 / 149.9          | 133.3 / 200.0–433.4                  |

**Remaining limitation:** tail frame times are still poor and variable on this
software-rendered runner; the final runs do not demonstrate a p95 improvement.
Reduced draw calls and faster initial motion are verified, but this is **not** a
claim of stable 60 FPS or fully resolved phone smoothness. Hardware-accelerated
mobile Safari/Chrome profiling and visual acceptance remain necessary. No
performance assertion hides that limitation: the UI test enforces allocation,
upload, draw-call and canvas-budget limits, not a misleading FPS guarantee.
The reference site's playable browser navigation failed with
`ERR_CONNECTION_CLOSED`; no timing or visual parity claim is made against it.

### Validation and reproduction

- `npm run test:unit`: 55 tests passed, including atlas ownership/pool reuse across
  100 boards, identical repeating strips, immediate movement and motion continuity.
- `npm run test:aztec`: 19 tests passed.
- `npm run test:ui:aztec`: responsive 320–1440px, cascades, gold-to-wild, bonus,
  saved demo/reload, disabled WebGL fallback and missing-media error passed.
- `npm run test:ui:slot-start`: both games passed delayed mock-wallet response,
  cold/repeated demo and same-key recovery; additional Aztec touch/DPR 3 run passed.
- Production build and TypeScript passed. Repository lint: 0 errors, 36 warnings.
- `PERF_GAMES=aztec npm run test:ui:slot-performance`: repeated runs passed;
  phase samples now reset between normal and turbo instead of accumulating.
- `SLOT_TEST_GAMES=aztec SLOT_TEST_DPR=3 SLOT_TEST_TOUCH=1 npm run test:ui:slot-start`
  enables the additional touch run. Default still covers both games at DPR 1.
  Aztec's renderer-response regression ceiling is now 200ms (Solara remains 650ms).

Use a local production server via `TEST_BASE_URL`; in this sandbox also set
`BROWSER_EXECUTABLE_PATH=/tmp/chromium` and
`LD_LIBRARY_PATH=$PWD/.arena/chromium-libs/lib`. Baseline-only bypasses are
`LATENCY_BASELINE=1` and `PERF_BASELINE=1`. Raw local evidence is ignored under
`.arena/aztec-smooth-final-before.*`, `.arena/aztec-smooth-before-pixels.log`,
`.arena/aztec-smooth-validated-pixels.log`, `.arena/aztec-smooth-validated-touch.log`
and `.arena/aztec-smooth-validated-perf-{1,2}.*`.
