# Fan Tan & horse race — production design research

Status: research and proposed implementation; no claim of production readiness or certification.

## Renderer

- Fan Tan: 2D/2.5D casino table with layered artwork, animated bowl and beads, DOM betting controls and text result. PixiJS's renderer guide recommends WebGL for production; select a fallback or accessible non-canvas result when GPU rendering is unavailable. https://pixijs.com/8.x/guides/components/renderers
- Horse race: stylized 2.5D track with six distinct animated horses, camera and depth parallax. The server supplies a fully settled ranking; the animation visualizes that exact ranking, with no invented near misses or suggestion of real races. A full 3D option using Three.js needs actual low-poly models, animation, mobile profiling and fallback; avoid claiming image assets alone are 3D. https://threejs.org/docs/pages/WebGPURenderer.html
- Test WebGL availability and context loss, mobile memory, asset weight, frame-time and thermal throttling; honor reduced motion. Provide accessible DOM controls, readable result and recovery when graphics fail. Do not require WebGPU alone: availability varies with device/browser. https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API

## Game math and security

- The proposed rules are in `fantan-horse-plan.md`: 25% at 3.8× and 1/6 at 5.7×. Both give a theoretical 95% return before integer rounding, not a promise on any individual session. Multipliers include the original stake; floor fractional payouts and explain the reduced effective return for small wagers.
- Outcome generation and settlement occur transactionally server-side, never in the canvas. Authenticate, enforce the site's account and stake limits, implement idempotency and recovery for ambiguous network results, and log settlement. Before release verify round and ledger checks, real database privileges/RLS and live settings; the new migration is a disabled-by-default prototype, not production-approved.
- Independently verify math, RNG mapping and game behavior against an environment equivalent to production; simulate RTP, test operational and security failure paths. UKGC's testing strategy is a useful benchmark, not a claim that it is applicable law in the user's jurisdiction or that this project has certification. https://www.gamblingcommission.gov.uk/strategy/testing-strategy-for-compliance-with-remote-gambling-and-software-technical/3-procedure-for-testing

## Outstanding engineering

- Design authoritative RPC recovery and UX, including a persisted pending request, preventing cross-user/mode replay and choice changes, and a safe way to resume after reload or connection loss.
- Resolve live schema and regulatory/age discrepancies, backup/rollback strategy, admin enabled controls and existing ledger/history/monitoring integration before any live migration.
- Improve the implemented game routes, menu integration, isolated demo wallet, accessible Thai/English UI, assets and basic animations; test narrow/mobile, desktop, WebGL fallback and reduced motion.
- Test actual database roles, failures and concurrent bets using real Postgres, including repeated idempotency keys, same-player parallel daily limit checks, simultaneous wallet use, and settlement rollback. Perform broader security and load review. Provide evidence and limitations before an operator enables either game.
