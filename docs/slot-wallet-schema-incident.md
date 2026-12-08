# Slot WALLET_UNAVAILABLE: deployment/schema mismatch

## Confirmed diagnosis (2026-12-08 UTC)

The reported mobile screenshot shows a paid Aztec spin failing with `WALLET_UNAVAILABLE`.

Read-only inspection confirmed:

- At diagnosis, the production deployment serving `tcg-bet.vercel.app` was the merge of PR #171, commit `bccdd4963ee9ada544acf99eb1497b5b825b6bac`.
- That API calls `tcg_idempotency_claim` and `tcg_slot_settle_idempotent` unconditionally.
- Production has neither of these RPCs, nor `idempotency_keys` / `ledger_entries`.
- The existing `tcg_aztec_settle` and `tcg_solara_settle` functions do exist.

The claim therefore fails before the new path can settle a spin; the API masks the missing dependency as `WALLET_UNAVAILABLE`. This confirms a release/schema dependency bug, not a demonstrated balance discrepancy in the user's account. No user's bearer token was obtained, no live spin was submitted, and no wallet/ledger/profile/settings data was changed during diagnosis.

## Code fix

Both paid endpoints now share `settleSlotWallet`:

1. Without explicit server-side opt-in, use the existing atomic, replay-safe settlement RPCs. These still authenticate the owner and enforce account eligibility, settings revision, stake limits, funds and daily limits inside PostgreSQL.
2. Enable the unfinished new protocol only with `SLOT_WALLET_IDEMPOTENCY_V2_ENABLED=true`, after Task 1 release checks and the required migration have been completed and verified. Unset/false does not require the new schema.
3. Select exactly one protocol before settlement. **Do not fall back to another money RPC after a timeout/error.** The first transaction might already have committed.
4. Before generating an outcome or checking current settings, recover an existing round scoped to user, game and key. Reject changed stakes and fail closed on history lookup errors.
5. When v2 is explicitly enabled, continue to coordinate hash/attempt ownership before recovering a pre-v2 round. This allows unresolved client requests to survive protocol changes.
6. Keep UUID header validation and the client's original pending key/bet/revision. Never clear an unknown result merely to get the spin button working again.
7. Log unexpected route failures with a sanitized category, without raw SQL errors, user IDs, tokens or request bodies.

This is a compatibility fix, not completion or activation of Task 1. It does not add a migration or alter production balances.

## Regression evidence

- `npx vitest run --coverage`: **50 tests pass**, including 9 new database/HTTP rollout tests and 3 new client recovery tests.
- Both games: ten concurrent JavaScript/HTTP requests against a fixture with **no Task 1 migration**, one durable round and one stake/payout pair, identical committed responses.
- Existing 6 HTTP v2 tests remain active with explicit opt-in.
- Opt-in + missing schema: 503, no legacy settlement attempt, no wallet change.
- Simulated lost reply after legacy SQL commit: 503 first, same-key replay succeeds, no second settlement call/charge.
- Recover legacy rounds before changed/disabled settings and after switching to v2.
- History lookup failure does not generate an outcome or call a money RPC.
- Client reload after 503 restores the same UUID/bet/revision; changing the selected stake does not replace an unresolved request. Network loss also retains the key.
- Existing Node suites: Aztec **19/19**, Solara **10/10** pass.
- Production build and lint pass (36 pre-existing lint warnings).
- New settlement helper: **100% lines/statements/functions**, **89.65% branches** in the measured run.
- **Global coverage still fails**, as it did before this hotfix: lines/statements 15.79%, functions 47.45%, branches 85.66%. Thresholds and production coverage inclusion remain unchanged. Do not represent this as a passing release gate.

PGlite serializes queries; these tests are not multi-connection production PostgreSQL contention proof. Client traffic is mocked in recovery tests. No live paid acceptance spin or physical-device test was performed.

## Operational recovery and rollout

The preceding production deployment is the PR #170 release (`f4002960c1545f7edd048c21c581b892d0cf9685`, deployment `dpl_EzQJqNcNwAh9B14udT4wBMs8vXs5`). It predates the unconditional v2 dependency and is a candidate for an explicitly approved emergency production rollback/redeploy while this hotfix is reviewed. A rollback must retain the current database and pending client requests; do not run DOWN migrations or edit balances.

The new code does not repair the currently deployed bundle until released. Do not claim production recovery merely because local tests passed. Do not apply the incomplete Task 1 migration to work around this incident, and do not merge the hotfix while the standing coverage/release gates are unmet.

After the hotfix is released, leave `SLOT_WALLET_IDEMPOTENCY_V2_ENABLED` unset/false until the separate hardening work is complete. A successful frontend build does not apply database migrations. Test both migrated and unmigrated schemas before future rollout.

## Owner-approved recovery completed

The owner explicitly selected recovery using the preceding production release. That exact release was redeployed, without changing the database or the repository branch:

- Original release: PR #170, `f4002960c1545f7edd048c21c581b892d0cf9685`.
- New production redeployment: `dpl_GNkyWK1ixvQGWb47mJiAdwh3i7Jp`.
- Direct lookup of `tcg-bet.vercel.app` in the deployment API resolved to that deployment with `READY`, `PROMOTED`, `aliasAssigned=true`, and no alias error.
- The deployed snapshot uses the original settlement RPC and committed-round recovery for each game, with no v2 RPC dependency. Its src/schema/package snapshot matches the locally tested PR #170 implementation.
- No database migration, balance adjustment, game enablement change, pending-key deletion or authenticated live spin was performed.

This confirms production promotion/domain routing and removal of the confirmed missing-schema dependency; it is not a claim of a successful live paid round. The user should reload the existing tab and preserve its local pending request so the same round/key can be recovered.

PR #172 remains a draft and is NOT the code deployed by this rollback. Repository main still contains the broken unconditional dependency until the compatibility fix is released; do not redeploy current main unchanged. The standing global coverage blocker remains.
