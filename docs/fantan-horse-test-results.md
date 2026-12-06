# Fan Tan and horse race — test status

## Passed locally

- Six headless Chromium demo checks, at viewport widths 320, 390 and 1280 pixels for each game: load, valid and invalid stakes, demo settlement/balance, no horizontal overflow, graphical result and reduced motion for horses. Network to the placeholder Supabase host is intercepted. This is not a test on physical devices or other browser engines.
- `npm run test:fantan-horse`: deterministic Fan Tan distribution, payout rounding, and isolated PGlite migration tests with mocked auth, random source and wallet, including disabled games, retry, mismatched retry, invalid choice, confirmation, 20+ age floor, anonymous RPC denial, maximum stake and transactional rollback.
- Targeted ESLint and TypeScript checks passed in previous implementation turn; app build passed with placeholder Supabase environment.
- Read-only live schema check confirms existing historical game identifiers in round constraint and no check constraints on the ledger table. No migration was applied and no live bet was placed.

## Release blockers / limitations

- No real PostgreSQL concurrency, live RLS, production-like authenticated end-to-end wallet test, production deployment, load/security audit, or independent game/RNG certification.
- The current game animation is a simple HTML/CSS illustration, not premium 2.5D/3D. The horse display shows the result rather than modelling an actual race, and does not assert a real-world race.
- The new game's SQL enforces the stricter 20+ floor to match the current legal page. Existing games still use an 18+ guard, so site-wide policy remains inconsistent and requires operator/legal review.
- The new games remain disabled by default and their migration has not been applied to production. Prior lottery snapshot migration status is separate and must not be assumed from this test.
- Browser test executable requires an installed Chromium; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` can specify it. The normal Playwright install may be used in a supported environment.

- Admin UI does not yet expose the v2 enable/limit settings. The games must remain disabled until settings integration and real-environment checks are complete.
