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
