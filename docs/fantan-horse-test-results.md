# Fan Tan and horse race — test status

## Passed locally

- Eleven headless Chromium checks, at viewport widths 320, 390 and 1280 pixels for each game: load, valid and invalid stakes, demo settlement/balance, no horizontal overflow, graphical result and reduced motion for horses, plus normal-motion sequence before results for both games. Network to the placeholder Supabase host is intercepted. This is not a test on physical devices or other browser engines.
- `npm run test:fantan-horse`: deterministic Fan Tan distribution, payout rounding, and isolated PGlite migration tests with mocked auth, random source and wallet, including disabled games, retry, mismatched retry, invalid choice, confirmation, 20+ age floor, anonymous RPC denial, maximum stake and transactional rollback.
- Targeted ESLint and TypeScript checks passed in previous implementation turn; app build passed with placeholder Supabase environment.
- Read-only live schema check confirms existing historical game identifiers in round constraint and no check constraints on the ledger table. The disabled install was subsequently applied; see the live checks below.

## Release blockers / limitations

- No public-RPC concurrent production-wallet test, authenticated browser-to-production end-to-end test, load/security audit, or independent game/RNG certification. Local PostgreSQL concurrency tests use a deliberately simplified fixture; rolled-back live tests do not establish full production safety.
- The new horse scene is a Three.js illustration of the predetermined result, not a physics-based or real-world race. It has been checked only in Chromium software WebGL; physical-device performance, additional browsers and WebGL context-loss behavior still require verification.
- The new game's SQL enforces the stricter 20+ floor to match the current legal page. Existing games still use an 18+ guard, so site-wide policy remains inconsistent and requires operator/legal review.
- The new games remain disabled in production; the combined disabled installation is applied. Prior lottery snapshot migration status is separate and must not be assumed from this test.
- Browser test executable requires an installed Chromium; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can specify it. The normal Playwright install may be used in a supported environment.

- Admin game registry now exposes the v2 enable and maximum stake settings; this integration has not been verified against a production database. The games must remain disabled until real-environment checks are complete.
- Re-ran the eight Chromium tests after balance hiding and horse selection changes; normal-motion cases also check that the demo balance and refill control are hidden during reveal. Targeted ESLint, TypeScript and diff checks passed.
- Supabase branch creation was attempted for isolated production-like testing, but the project plan rejected it (branching requires Pro or above). At that time no production migration or live wager had been performed. Retry, admin and concurrent live-wallet behavior still require an isolated environment and explicit verification.

- Added a software-WebGL test verifying that the model loads under the site CSP and a no-WebGL fallback test. 3D asset: abhayexe, CC BY 4.0; attribution is in the scene and `public/models/ATTRIBUTION.md`.

- PostgreSQL 17.11 (local disposable database): tested concurrent duplicate retries, lost-response replay, same-game daily limit races, cross-game wallet contention, distinct-user idempotency collision protection, fixture RLS, role restrictions, and settings validation. Fixture wallet/auth/guard are simplified, not the live functions. Run `TEST_DATABASE_URL=... npm run test:fantan-horse-postgres` only against a fresh disposable database; it creates public objects and roles.
- Live read-only inspection confirmed RLS is enabled on wallets, rounds and ledger, and their policies scope reads to owners/staff; wallet helpers are not executable by authenticated or anonymous roles. This is schema inspection, not a live authorization test.
- Added separate migrations for server-side validation of the four v2 settings and per-user hashing of ledger keys. These have not been applied to production. Unknown retry errors retain the pending key rather than risk a duplicate stake.
- Latest placeholder production build, targeted lint, TypeScript, 11 mocked Chromium cases, unit and PGlite tests passed; all 720 horse finish permutations preserve the settled order.

## Live checks, 2026-12-06

- With explicit operator authorization, installed combined migration `20261206232122_fantan_horse_disabled_v2_install` on the existing project. Both enable flags remain false. The migration is functionally equivalent to repository migrations `20261207140000`, `20261207150000` and `20261207160000` in order; operators must reconcile migration histories rather than manually replaying only the first migration.
- In rolled-back transactions using generated, temporary auth users, tested actual game RPCs, wallet and ledger arithmetic, replay/conflict, both games, 20+ enforcement, confirmation, invalid choices, stake limits and disabled guard. Tested live RLS reads and denial of direct ledger writes with the authenticated role; also tested customer denial and admin save/validation through the existing admin RPC. Test users, test balances, rounds and settings changes were rolled back. Post-check: both games disabled, no v2 rounds and no synthetic users persisted.
- Sampled the production random function 12,000 times with bound 6; counts 1–6 were 1997, 1984, 2014, 2004, 2002, 1999 (chi-square 0.241). This is a smoke test, not RNG certification.
- Mocked authenticated browser test confirms ambiguous response persists the exact request across reload and retries the same key. It is not a test of the live HTTP/auth stack.
- Live PostgreSQL concurrency smoke test used a private, temporary copy of the installed settlement function with only the enabled-setting key changed; actual game flags remained off. Six overlapping requests with one Fan Tan idempotency key produced one settlement and five matching replays. Simultaneous 100-point Fan Tan and horse requests against a 100-point synthetic wallet produced one debit and one `INSUFFICIENT_POINTS`, leaving zero rather than a negative balance. Temporary account, wallet, ledger, rounds, private function and test settings were removed and absence verified. The private function is not the public HTTP RPC and this small test is not a load test or independent audit.

## Follow-up: mobile layout, localization and race performance

- The 3D race now interpolates between 240 ms UI updates, uses instancing for track posts, caps mobile render resolution at device pixel ratio 1 with antialiasing off, skips rendering while hidden/offscreen, and stops the animation loop at the finish. These are expected reductions in work, not a measured FPS guarantee. GPU performance on real mobile devices and iOS Safari remains unmeasured.
- Race start and hoof cues use the existing procedural sound/mute system; the panel shows the selected stake's potential return. Fan Tan title follows the language setting; the shared mode toggle can wrap the balance controls rather than crush the tabs.
- Removed the per-round checkbox from both games. The RPC signature stays compatible but the client sends `false`, not an assertion of consent. New migration `20261207170000_new_games_remove_round_confirmation.sql` removes the corresponding server check. It must be applied **before** the new frontend is used for real betting; otherwise the old RPC rejects new bets. This migration has NOT been installed on live. It does not remove the existing age/game guard. Existing legal/RNG/security release blockers still apply.
- PGlite mocked-wallet tests cover the migration, including accepting `false`; browser tests use mocked Supabase, software WebGL and reduced motion as specified, not real betting or hardware performance. Browser test suite: 11 existing cases passed; the added mobile/language case passed after correcting the test selector. Targeted lint, TypeScript and placeholder build passed.

## Production compatibility hotfix

The production flags were found **enabled** at the time of this follow-up, contrary to the earlier observation. The screenshot's `LEGAL_CONFIRMATION_REQUIRED` matched a deployment mismatch: the client sent false while the live RPC still required true. A narrowly guarded live migration `new_games_remove_round_confirmation` removed only that clause from the live function definition; the existing permission, game, age, balance and idempotency checks were left in place. Readback confirmed the clause absent, anon execution denied and authenticated execution granted. PGlite tests exercise false confirmation and the other guards, but no authenticated production browser wager was performed, so actual production end-to-end behavior is not yet verified. The repository migration achieves the same functional change but differs from the live patch; reconcile migration history before any automated migration deployment. Live flags were not changed.

On the branch, the two games now link to guides with the actual odds and return calculation instead of showing the panel on the play screen; the horse model attribution moved to the horse guide. This is not a complete audit or redesign of all other games.
