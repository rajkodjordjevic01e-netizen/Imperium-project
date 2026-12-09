# IMPERIUM 1.4.6.6: the AI plans wars with their real costs, and war weariness starts later

Built on 1.4.6.5 (1.4.6.3 AI happiness + 1.4.6.4 Serbian). Tag v1.4.6.6, branch patch-1.4.6.6. Decisions D-163 to D-165. 226 tests pass. Save version unchanged (15).

## Verdict in one paragraph

**Rebellions over 150 years fell from 468 to 209**, close to the 200 target. Civil wars fell from 435 to 190. The sim also runs more than twice as fast, at 31 ms per day instead of 70.

The price is a much calmer world:
- AI-declared wars: 470 down to 179
- conquest wars: 624 down to 223
- battles: 11,642 down to 8,076, now below the 1.4.5.1 level of 9,644
- warband hires: 63 down to 4

Part of this is that there are fewer rebel-born realms to fight: 60 realms alive at the end instead of 116. The other part is that the AI now prices wars higher. That clashes with the rule that the AI should be aggressive, so it needs Rajko's call (see the end).

## What changed

1. **Rule change (Rajko, D-163):** war weariness costs nothing up to 15 points.

   | | Old (1.4.6.5) | New (1.4.6.6) |
   |---|---|---|
   | Happiness | −0.25 per point from 0 | −0.25 per point above 15 |
   | Stability | −0.35 per point from 0 | −0.35 per point above 15 |
   | Anti-War Protests event | above 45 | above 60 |

   At 40 points of weariness, a province now loses 6 happiness instead of 10, and the realm loses 9 stability instead of 14.
2. **War plans use the real weariness (D-164).**
   - The plan adds the men a war will cost: lost men / people × 250, the game's own rule.
   - It is multiplied by what wars have really added against their plans so far, learned across all realms (at least 1×).
   - In the replay, plans now come out above what wars really add, so this factor stays at 1. The high weariness at risings (median 62) comes from wars a realm is dragged into (defence, allies, civil wars), not from the wars it starts.
3. **Conquered land is priced with its risings (D-165).** Each province a war plan aims at is charged the learned share of conquests that rose against their new lord within 5 years. Prior 1 in 4; learned about 7% in the replay. A rising costs the province plus a civil war.

## 150-year run (seed r12, large, 40 AI): run-005 against run-004 (1.4.6.3)

| Measure | 1.4.6.3 | 1.4.6.6 |
|---|---|---|
| Rebellions y20 / y50 / y100 / y150 | 37 / 135 / 364 / 468 | **12 / 121 / 175 / 209** |
| Civil wars | 435 | **190** |
| Conquest wars | 624 | 223 |
| Wars declared by the AI | 470 | 179 |
| Battles y100 / y150 | 9,328 / 11,642 | 6,315 / 8,076 |
| Conquests (y150) | 76 | 48 |
| Realms alive y150 | 116 | 60 |
| World population y150 | 16.1M | 11.6M |
| Median happiness / stability y150 | 59 / 61 | 54 / 61 |
| Treasury, months of income y150 | 9.7 | 15.5 |
| War aims met | 22% | **29%** |
| Warband hires / gold | 63 / 189k | 4 / 12k |
| ms per game day | 70 | **31** |
| Save/load identical | yes | yes |
| Verdict | FAIL, 7 red | FAIL, 4 red |

The 4 reds:
- invariants: army-count cap in a few realms from y89
- army over its size cap
- a population-growth spike around y30
- war aims met

## Decision for Rajko

Risings are now near target, but the world is less warlike than 1.4.6 promised (battles at least at the 1.4.5.1 level).

The AI could get back to the old pace without bringing the risings back. One way is to let it declare wars when the stressed home front is safe even if the war's priced worth is a bit lower, for example by raising its glory taste. I'd test that with one 150-year run.

Warband hires dropped with the wars, because the AI hires warbands only when preparing or fighting a war.
