# Slot account entry and admin settings

2026-12-08 follow-up to the Aztec wallet implementation.

## User-facing changes

- Desktop backoffice navigation stays on the left with independent vertical scrolling. Mobile replaces the horizontally scrolling tabs with a sticky menu button and a native, focus-trapped left drawer; Escape/close/navigation dismiss it. All existing admin links, including lottery and the independent loot-box section, remain.
- Game-cover title badges at the top left are removed from **every** card in `/admin/games`; the title below each image remains. Wallet enable badges for Aztec/Solara read the actual slot configuration tables.
- Both slot routes show a pre-game **Demo account / Site-wallet account** popup. Mode is selected once for the visit. There is no in-game account-mode switch or duplicate age/eligibility checkbox. Return to the games lobby and re-enter to choose another mode.
- Account selection is not a substitute for server authorization: the wallet API verifies the bearer token, and SQL still requires an active account with age >= 18 before a new stake. Missing configuration, guests, ineligible profiles and disabled wallets cannot start paid rounds. The duplicated checkbox was removed at the owner's request because the site already verifies accounts. No claim of legal/jurisdiction clearance is made.
- Existing pending paid requests skip a fresh account choice and recover the same idempotency key, including legacy requests carrying `legal: true`. New requests contain only bet, revision and key. The API accepts an omitted legacy legal field, but rejects explicit false and arbitrary outcome/seed/payout fields. A changed config rejects without charging and reopens the entry choice instead of a new consent checkbox.
- Missing-schema/config errors now expose a useful error code to the admin and provide a reload button, not an unresolvable generic message. No privileged schema installation is exposed to the browser.

## Both slots' settings

- `/admin/games/aztec`: whole-point maximum stake (up to 180), base-paytable scale 50–100%, normalized Scatter weight 0.5–3 and gold-frame probability 0.01–0.08.
- `/admin/games/solara`: whole-point maximum stake (10–500), base-paytable scale 50–100%, normalized Scatter weight 0.5–3 and Wild weight 0.5–3. Legal wallet stakes are 10/20/50/100/200/500.
- Lower paytable scale reduces paid award multipliers; lower Scatter weight reduces the weight of bonus symbols, while lower gold probability / Wild weight reduces those features. These are **global** settings, not per-user adjustments, and they are **not certified RTP percentages**. Distribution, caps and integer rounding affect actual long-run return. Never infer a target RTP from the scale knob.
- Settings save atomically through admin-only RPC checks, with a revision guard and before/after/actor audit rows. Server settlement snapshots the revision/config and returns the stored result on replay, even after a kill switch or odds change. No already-started round is repriced.
- When available, public slot configuration also drives demo math/paytables (including free bonus previews), so settings can be reviewed without enabling paid play. Without valid config, demo safely uses its original default math; paid play fails closed.
- Solara now has a server CSPRNG route and service-only atomic SQL settlement, matching the Aztec accounting pattern. Debit, payout ledger and completed outcome commit together. Its browser save remains demo-only; free refills/preview never call the paid API. Whole-point payouts floor once per session. Awarded free spins are included in the single stake and final payout.

## Database work performed

The connected project containing `tcg_profiles`, `tcg_wallets` and `tcg_game_rounds` was inspected using schema-only metadata. `tcg_aztec_config` was genuinely missing, explaining the owner's screenshot. The pre-existing payout helper, admin helper, numeric-setting helper, wallet/ledger columns and game constraint were verified before installing:

1. `aztec_wallet`, corresponding to `20261209130000_aztec_wallet.sql`.
2. `solara_wallet`, corresponding to `20261209140000_solara_wallet.sql`.

Post-install reads verified both config rows at revision 1 with **enabled=false**, authenticated config read grants, admin RPC availability, and no player execute permission on settlement. Final checks showed 0 Aztec/Solara rounds and 0 ledger entries. No user balance was edited, no real bet was submitted, and no activation was performed. SQL installs in Git are replay-safe: existing config/audit rows are preserved if release tooling replays a migration already installed through the connector. No migration-history rows were edited manually.

Schema installation is complete, but the new navigation/entry popup/Solara client code still requires the normal PR merge and website deployment. Do not confuse installed schema with deployed application UI. Keep paid play disabled until production environment, rights/legal/identity/jurisdiction/responsible-play, independent math/risk and real-device checks are approved.

## Verification

- Production build, TypeScript, scoped ESLint and diff whitespace checks.
- Aztec tests: 13 groups, including HTTP input/auth boundary and PGlite SQL execution for **both** slots: atomic ledger accounting, failed-payout rollback, repeated/concurrent keys, config revisions, age/enable checks, admin audit/permissions and replay-safe migration preservation.
- Solara tests: 10 groups, including default engine regression, tuned server outcomes and strict HTTP/config validation.
- Both original slot UI regression suites: 320/390/768/1024/1440 widths, cascades/bonus, exact demo saves, reload, bilingual menus, strict CSP and DOM fallback.
- Slot/account/admin browser suite: both games' pre-entry popup, no in-game checkbox/switch, mocked paid requests and lost-response recovery, demo-save isolation, native fullscreen + denied-API fallback at 390×844 / 1440×900 / 844×390, disabled-wallet entry, desktop sidebar/mobile drawer, duplicate-cover-title removal, both audited config save RPCs, missing-schema diagnostics/reload.
- Existing originals UI regression: 50 game/viewport cases, mole outcomes, lottery/navigation, loot-box and admin workflows.

All browser wallet/auth traffic was mocked. Physical iPhone and actual paid staging settlement are not claimed as tested.
