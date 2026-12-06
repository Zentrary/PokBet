# Fan Tan and simulated horse race — implementation plan

Status: rules and server migration prototypes exist and pass isolated mocked-wallet tests; a basic demo frontend and provisional real RPC integration exist, but no live migration, deployment, live RLS or concurrency verification. Games default to disabled. Both games previously existed in a removed expansion; the new server uses separate names so legacy round and ledger keys are not reused.

## Proposed transparent rules

* Fan Tan: select exactly one remainder 1–4; draw a uniformly random integer of beads from 36–99 inclusive, remove groups of four, and count 4 for an exact multiple. Each outcome has probability 16/64 = 25%. A correct choice returns 3.8× total stake (including stake), otherwise zero; nominal RTP 95% before whole-point rounding.
* Horse race: select exactly one of six equal-probability horses to finish first. Randomly generate a uniform permutation of all six at settlement; do not tie. A correct choice returns 5.7× total stake, otherwise zero. Each horse has probability 1/6; nominal RTP 95% before whole-point rounding. The animation must represent the pre-settled result, never influence it; no claims of real races or variable skill/odds.
* Both games: integer-point return rounds down. This reduces effective RTP for stakes not divisible by 10; show this and the total return including stake. Do not advertise guarantees or payouts from external events.

## Required before release

1. Inspect live constraints and existing transaction, wallet, and game-guard code; ensure ledger allows new game names and every existing constraint remains intact. Resolve legal age discrepancy already noted in lottery audit before public use.
2. Server-only cryptographic RNG with uniform draws; authenticated, enabled, age/limit/confirmation guard; validate stake, single choice, limits and legal confirmation. Lock per user/game/idempotency key and return exactly the previous result on retries; reject same key with a different request. Atomically debit, generate, pay and persist complete round; rollback all on failure. Avoid client-decided outcomes.
3. Explicitly configure/admin-enable both games, limits and history, preserving disabled state across deployments; test existing daily limits and audit reporting.
4. Build responsive Thai/English game pages and lobby assets with accessible controls, demo balance, paytables, history and animation that remains correct under reduced motion, reload, retries and disconnected requests. Demo uses independent pretend points only.
5. Run deterministic exhaustive probability/payout tests, isolated actual SQL migration and wallet tests including duplicates, invalid input, simulated rollback and concurrent retries. Test production-equivalent RLS/permissions and end-to-end browser flows, plus build/lint. No production migration or deployment until verified.
