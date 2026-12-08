# Aztec interaction follow-up

## Reference and limits

The user supplied 13 screenshots of a mobile demo and asked for behavioral research, not extraction of another site's source or resources. A text fetch of `https://slotthodlong.com/pg-soft/treasures-of-aztec/?play=1` showed a launcher/diagnostic rather than gameplay. A direct Chromium navigation failed with `net::ERR_CONNECTION_CLOSED` before loading the page. **No original-game buttons or spins were successfully tested.** The screenshots are the interaction reference for this change; implementation and automated clicks are against our own game. No reference-site code, audio, or additional assets were downloaded. Existing bundled artwork is unchanged; this work establishes no additional asset rights.

## Click destinations and behavior

- Balance and the selected-account badge open a dedicated wallet sheet. The game-menu button instead opens settings/shortcuts. Neither is a profile/account-mode switch.
- Bet amount opens a draft: coin × level × base 20 = total. Coin, level and total are scroll-snap listboxes with click and Arrow/Home/End support. Selecting a total synchronizes the underlying coin/level. MAX only changes the draft; CONFIRM applies it. Close/back/Escape discards it. No panel action debits a wallet.
- Wallet choices remain legal whole-point stakes within the server configuration's maximum. Disabled/missing configuration and pending-result restrictions remain enforced by the existing entry/API/settlement code.
- Paytable, rules and history share persistent bottom navigation. The body scrolls independently; changing page resets body scroll. Mobile pages use the available viewport width/height; short landscape views scroll their content.
- Paytable artwork/cards are paired with **our** evaluator's 3–6-reel values and configured payout scale. Rules describe our own gold-frame, cascade, free-spin, cap and recovery behavior. No provider RTP/math equivalence is asserted.
- History filters the **loaded latest 30 records**, not an unlimited archive. Today and Last 7 days use Bangkok calendar boundaries (GMT+7). Custom dates are inclusive; reversed/empty dates display an error. Totals show the filtered cost and net profit. Zero-cost bonus previews are explicitly labelled.
- Exit from the page or bottom navigation requires confirmation. Cancel/Escape preserves the underlying panel and scroll position; underlying controls are inert while confirming. Initiated real rounds are not cancelled/refunded by navigating away; existing pending-result recovery is unchanged.
- Demo automatic spins offer 10/30/50/80/1000 rounds. Spin becomes STOP while there are queued rounds. Stopping lets an already committed round finish. Opening the menu/wallet, hiding the page, insufficient credits or a play error stops the queue. Automatic spins are deliberately disabled for site-wallet play; manual server-authoritative play remains available subject to existing configuration.

## Validation

Commands (local production build, Chromium with SwiftShader):

```sh
npm run test:aztec
npm run test:ui:aztec
npm run test:ui:aztec-interactions
npm run test:ui:aztec-wallet
npx tsc --noEmit
npm run build
```

The UI commands accept `TEST_BASE_URL`, `BROWSER_EXECUTABLE_PATH`, and the environment's Chromium library path. Reference-site access is not a dependency of these tests.

- Unit tests cover wager choices against server legal stakes, bounds/total selection, Bangkok midnight, seven-day boundaries, custom filters and totals, plus existing engine/accounting/SQL tests.
- Existing demo regression covers WebGL/fallback, seeded payouts, cascades/bonuses, reload persistence and media errors at 320/390/768/1024/1440px.
- Interaction regression covers wallet/menu separation, cancel/confirm/keyboard wager selection, scroll/navigation/exit preservation, date filters, demo autoplay stop/hidden/insufficient-credit behavior, and confirmed navigation at 320×740, 390×844, 768×1024, 1440×900 and 844×390.
- Shared wallet/fullscreen/admin regression covers real-entry mocks, legal wager list/max draft cancellation, paid autoplay disabled, same-key recovery and demo isolation, plus both slots' existing admin/settings coverage.

These are browser simulations, mocked API tests and local SQL tests—not physical-iPhone verification or a production paid-settlement acceptance test. No database migrations, odds changes or game activation are included.
