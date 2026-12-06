# Known Issues and Limitations

Status as of 2026-12-06. Severity: **High** affects play noticeably, **Medium** is visible but workable, **Low** is cosmetic or minor.

## Balance

| Severity | Issue |
|---|---|
| Medium | **Late-game growth is fast.** World population grows about 9× and median income about 40× in 20 years (`SIMULATION_REPORT.md`). The treasury soft cap keeps gold in proportion to income, but income itself keeps rising as realms colonise, annex and build houses up to level 25. Possible fixes: stronger housing cost growth, diminishing returns on markets, or a higher death rate in large cities. |
| Medium | **Merchant AIs end up largest** in every long run, and Conquerors die out most often. Wealth buys armies and aggression invites coalitions, so this is plausible, but it may be too consistent. |
| Medium | **Food is nearly always at the market price floor.** Food surpluses are common, so selling food earns little. |
| Medium | **Iron piles up** in AI stockpiles (tens of thousands by year 7). Iron is used only by mid and high-tier units and mines. |
| Low | Rebellions are still uncommon in normal-difficulty medium worlds (2 in 20 years in `sim-d`; 10 in the hard large world). |
| Low | The human player has no built-in advisor for early priorities beyond the help screen. |

## AI

| Severity | Issue |
|---|---|
| Medium | AI realms judge foreign military power from true values blurred by a difficulty-dependent error, instead of using their own spy reports (DECISION_LOG D-026). They never see exact hidden numbers, but they do not go through the espionage system either. |
| Low | AI naval movement is the same as land movement over sea lanes; there are no fleets. |
| Low | AI never uses the market to buy iron or food for a planned campaign; it trades on price signals only. |

## Features not implemented (see `IMPLEMENTATION_STATUS.md`)

- No fleets or naval battles. Armies cross sea lanes at higher movement cost.
- No seasons or weather system. Weather appears only as events (for example the bountiful harvest).
- No trading posts or military posts as separate province types.
- No minimap. Zoom buttons, "fit world" and "go to capital" are provided.
- No multiplayer (out of scope by design).
- No sound (by design).

## Technical

| Severity | Issue |
|---|---|
| Medium | Uncompressed saves grow to 2–4 MB after 10–20 years (`docs/sim-results`), about 0.3–0.6 MB after gzip. Fine for IndexedDB, slow to export on old machines. |
| Low | The chronicle keeps all major entries but trims minor ones after 6,000 entries, so very long campaigns lose old minor history (births, colonies). |
| Low | Simulation cost grows with the number of armies: about 11 ms per day at year 20 in a medium world. The UI caps work per frame, so at top speed in a very large late game the clock may run below 20 days per second. |
| Low | Only tested in Chrome. CompressionStream needs Safari 16.4+ or Firefox 113+. |
| Low | The map is redrawn fully when it changes. Fine at the tested sizes, but very large windows on slow machines may drop frames while panning. |
