# Task 1 — ledger/idempotency work in progress

Status: **Hardening remains incomplete and must not be activated.** PR #171 was subsequently merged and deployed without its migration, causing the schema mismatch documented in [the incident report](slot-wallet-schema-incident.md). The compatibility hotfix gates the new protocol behind server-only `SLOT_WALLET_IDEMPOTENCY_V2_ENABLED=true`; unset/false uses the existing atomic settlement. No live migration has been applied.

The original implementation/evidence below is retained as historical Task 1 progress, not a completed hardening release or a statement that v2 is currently safe to activate.

## Approved accounting model

- Preserve the existing integral `tcg_wallets.balance_points` currency: **POINTS**, not THB.
- Real player accounts reference `auth.users`; the separate house ledger account is not an auth identity.
- The additive migration shadows **new** `tcg_ledger` inserts within the original SQL transaction. It does not reconstruct historical opening balances or assert lifetime reconciliation.
- A debit and optional payout produce two or four journal entries. The legacy stake and payout each have a separate balanced journal transaction.
- `ledger_entries`, `ledger_transactions`, and `ledger_accounts` reject UPDATE, DELETE and TRUNCATE. Browser roles cannot insert or invoke financial RPCs; authenticated readers see only their own account/entries through RLS.
- Numeric amounts have six decimal places; the TypeScript interface limits values to safe integer micro-units. Existing whole-POINTS settlement remains unchanged.

## Current implementation

| Area | State |
| --- | --- |
| Additive migration, same-file guarded commented DOWN | Implemented; tested in local PGlite only |
| Balanced double entry, database atomic posting/replay | Implemented |
| Wallet version + atomic compare-and-swap | Implemented; SQL rollback and stale-version tests |
| Backoff 50/100/200 ms, maximum three conflict retries | Implemented; version reread each attempt; unknown outcomes not retried |
| SHA-256 canonical request hash, owner/scope UUIDv4 keys | Implemented |
| Pending/completed/failed state, fenced attempts | Implemented |
| 24-hour expiry metadata | Implemented; expiry deliberately does not unlock financial keys |
| Aztec and Solara paid endpoints | Require matching UUIDv4 `Idempotency-Key` and body `idem`; durable response completed inside the settlement RPC |
| Shared slot-wallet browser client | Sends its existing recovery UUID in the header |
| Server Supabase helper | Uses `createServerClient` from `@supabase/ssr`, isolated empty cookies, server-verified bearer identity |
| TrueMoney deposit endpoint | **Still uses its existing voucher-claim/reconciliation state machine; new header/hash integration unfinished** |
| Existing direct-browser financial RPC callers | **Audit/integration unfinished**; not claimed covered by the new HTTP wrapper |
| Global Vitest coverage gate | **FAIL**; existing libraries need substantial additional tests |

The migration has a dependency on the existing Aztec/Solara settlement functions. Enabling the v2 route protocol without the migration is not supported. The compatibility hotfix leaves it off by default so legacy atomic settlement remains usable. Do not activate the new protocol, change game enablement, or apply the migration while this work is incomplete.

## Transaction boundary and unknown outcomes

`withIdempotency` coordinates requests. A JavaScript callback cannot create a transaction across independent PostgREST calls, and a JavaScript throw cannot undo a SQL transaction that has already committed.

For the slot endpoints, `tcg_slot_settle_idempotent` validates/locks the claimed attempt, invokes the existing financial settlement, and completes the durable response in **one PostgreSQL transaction**. The legacy journal trigger participates in that same transaction. A late database exception therefore rolls back wallet balance/version, both journals, round and response completion together.

If the HTTP result is lost after that commit, the operation stays completed and a retry replays the result. A failure mark cannot overwrite the completed result. Tests cover this explicitly; they do **not** assert that a post-commit JavaScript throw rolls back money.

Pending attempts are not automatically recycled after expiry. An abandoned pending attempt requires domain reconciliation. Failed attempts can be retried only with the same owner/scope/request hash and a new fenced attempt ID. Completed responses remain durable beyond their 24-hour expiry metadata.

TrueMoney redemption is external and cannot be rolled back locally. Its existing unknown-outcome handling must remain intact when the new header/hash coordinator is integrated; never blindly redeem a second time after a timeout. This remaining integration is a release blocker.

## Local evidence

Commands executed during this work:

- `npx vitest run --coverage`: **38 tests passed**, but global coverage gate **failed**. Lines/statements **11.87%**, functions **44.64%**, branches **88.98%**. Required thresholds remain 80/80/80/70; no production library is excluded to bypass them.
- New `idempotency.ts`: 100% lines/statements/functions/branches in that run.
- New `ledger.ts`: 98.70% lines/statements, 100% functions, 98.64% branches in that run.
- `npm run test:aztec`: **19/19 passed** (existing Node test suite retained).
- `npm run test:solara`: **10/10 passed** (existing Node test suite retained).
- `npx tsc --noEmit`: passed.
- `npm run lint`: passed after fixing the two existing errors, without suppressing their rules. 36 existing warnings remain.
- `npm run build`: passed locally.

Coverage reports are generated under ignored `coverage/`; command logs are in ignored `.arena/task1-*.log`. Existing Node suites are still run separately and are not being misrepresented as Vitest coverage.

The tests exercise the actual migration and the existing payout/settlement SQL in an isolated PGlite fixture. They cover ten concurrent JavaScript requests per slot endpoint, durable replay/conflict, injected late SQL failure, lost HTTP response after commit, append-only guards, RLS and CAS. **PGlite serializes database queries: this is not proof of lock contention across ten independent production PostgreSQL connections.** Add a multi-connection PostgreSQL contention check before claiming that stronger result.

No physical-device, live-provider, production-schema deployment, production reconciliation, CI success, or certification claim is made. Installation reported 10 dependency audit findings (6 moderate, 1 high, 3 critical); no forced major-version audit fix was applied.

## Remaining before Task 1 delivery

1. Integrate TrueMoney UUIDv4/hash coordination without weakening external-outcome reconciliation; test failures before/after provider acceptance and credit.
2. Finish the inventory/compatibility policy for existing direct financial RPC callers and legacy recovery records.
3. Add genuine tests for existing `src/lib/**/*.ts` code until the unchanged global coverage thresholds pass. Keep existing tests.
4. Review migration against a representative complete schema, including legacy constraints, privileges, unusual ledger writers and multi-connection PostgreSQL concurrency.
5. Run lint, coverage and production build on the final patch, describe exact acceptance evidence in its PR, then merge Task 1 separately. Do not advance to Task 2 before that merge.
