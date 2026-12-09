# Known Issues and Limitations

Status as of 1.4.4 (2026-12-08). Severity: **High** affects play noticeably, **Medium** is visible but workable, **Low** is cosmetic or minor.

## Balance

See `docs/SIM_REPORT_1_1.md` for the evidence behind each line.

| Severity | Issue |
|---|---|
| High | **1.4.5.3 splintering:** with coin no longer printed, crowns build fewer Temples/Town Halls/Fortresses and fight more; 150-year run had 860 rebellions (1.4.5.2: 127), famine 18.7% at y150, about 2x slower. Mid-game crowns still hold 18-28 months while the people run short of coin. See docs/RELEASE_REPORT_1_4_5_3.md. |
| High | **Food glut late (1.4.4 run):** the realm food plan aims for 1.0-1.35x of what is eaten, so the world food price falls to 0.2 (40% of base) by year 75. Fix candidate: aim 1.0-1.15x (needs Rajko's go + a long run). |
| Medium | **Materials scarce late, iron at the price cap (1.4.4 run):** wood/stone/iron crowds are fixed per province while use grows with population; wood 3x base and iron at the 4x cap by year 75, building gold prices at the 2x material cap. Fix candidates: production buildings push crowd back 10%/level, or crowd grows a little with population. |
| Medium | **Late materials at the price cap (1.4.5):** in the 100-year run iron reaches 5.6 and wood 2.8 near year 100 as populations grow very large; the food glut is fixed and confirmed (D-122). Gold piles up late (median 17 months of income at year 100). |
| Low | **Population grows over twice as fast as 1.4.4 (1.4.5):** a calmer world (49 wars vs 261 in 100 years) reaches 72,900 people per province at year 100; purchase costs fall to 2-3 days of income late. |
| Low | **Some AI goals rarely complete (1.4.5):** Spread the faith, Rule the sea and Break free are mostly set aside and re-chosen. |
| Low | **Purchase cost falls early (1.4.4):** University 5 costs 70 days of income at year 5, 23 at 25, then 10-13 from year 50 to 100 (realms grow, AI taxes Very High). |
| Low | **Gunpowder around year 130 (1.4.4 run):** 35 realms qualify by year 100, best research 53%. |
| Fixed in 1.4.4 | **Materials still pile up (1.4.3 run):** wood, stone and food sit at about 83% of storage at year 50, so realm prices stay low (0.4-0.5). Production still exceeds what buildings and armies use; needs more material uses or lower output per worker (open for Rajko). |
| Low | **Happiness 54 at year 50 (1.4.3):** with tighter gold, 26 of 47 AI realms tax Very High. An AI choice, not forced. |
| Low | **Gunpowder probably after year 100 (1.4.3):** no realm qualifies by year 50 (1.4.2: five). Needs a 100-year run to confirm. |
| Low | **Upkeep tight (1.4.3):** median building + troop upkeep is 80% of income at year 50; the AI's 70% budget gates new buildings, but income drops in war. |
| Medium | **Food sits just above the market price floor** in most worlds (about 0.15-0.2 against a floor of 0.125). Population-based demand and 2% spoilage helped only a little, so selling food earns almost nothing. |
| Low | **Happiness a little high** (1.4.2 run): 75 at year 50 (target 55-70); stability 66 is on target. Wars (158), rebellions (105) and coalitions now happen. |
| Low | **Gold hoarding fixed in 1.4.2**: median treasury about 2 months of income at year 50 (1.4.1: 79), because province investment spends it. Watch that realms can still afford wars. |
| Low | **Gunpowder timing unconfirmed**: with the 1.4.2 research slowdown nobody has started it by year 50 (five realms meet the requirements). Only a longer run can confirm the year-100 target. |
| Low | **Small maps rarely rise in rank**: rank thresholds count provinces, so on Small maps no realm rose in 10 years. |
| Low | **Translation**: written by Claude, not checked by a native speaker. Generated names of people, places and realms stay as generated in both scripts. |
| Low | **Vassals are rare** (4 at year 50): demanding vassalage costs 20 prestige. |
| Low | **Treasuries grow with income.** 1.4.3: incomes are about 3x smaller and the median treasury is 3.4 months of income at year 50. |
| Medium | **Peaceful realms outgrow conquerors.** Merchant and Diplomat realms end largest, and Conqueror realms smallest, as in v1. Wars are frequent but rarely end in large transfers of land. |
| Low | **Piety is plentiful**: median 66,000 at year 50 in the 1.3 run. |
| Low | **Nobles are calm in AI hands**: 2 noble revolts in 50 years, 11 disloyal houses at the end; the AI never changes its succession law. |
| Low | Game speed: 47 ms per day at year 50 on a Large world (1.2: 30), from more realms and houses. |
| Low | The level-cap conversion rounds levels up, so new games and converted saves start with slightly more jobs and housing than before. |
| Low | A few late-game battles take a long time to auto-resolve when very large armies meet (single days up to about 0.5 s in 50-year runs). |

## AI

| Severity | Issue |
|---|---|
| Medium | **AI fog is partial.** AI realms judge armies through their own vision, spy reports and rumour (D-041), but they still know every province's owner and terrain for pathing and target lists. |
| Low | The AI fights sea battles only through auto-resolve, and hunts fleets only when clearly stronger. It does not blockade ports on purpose. |
| Low | The AI does not use the tactical battle map. Its auto-resolve uses the same rules but not the same manoeuvres. A separate battle-AI difficulty is planned for 1.5. |

## Features moved to later versions (see `docs/FEATURES_PLANNED.md`)

- **1.2 Faith & Culture** (with developer mode first), **1.3 Nobles & Realm**, **1.4 Diplomacy & Intrigue**, **1.5 Warfare**, **1.6 Seas & Trade**, **1.7 World & Endgame**, **2.0 3D** (and the Codex).
- No multiplayer, by design. No music or voices, by design (sound effects and ambience were added after 1.4.6.1). The sounds are synthesized, not recorded: some (crowds, battle roar) are stylised.

## Technical

| Severity | Issue |
|---|---|
| Medium | Saves grow to about 4-6 MB uncompressed after 20-50 years, roughly 0.5-1 MB in IndexedDB after gzip. Exporting to a file is slow on old machines. |
| Low | Simulation cost grows with the number of armies and characters. Medium worlds average about 10 ms per day at year 20. The UI limits work per frame, so the top speed can drop late in very large worlds. |
| Low | The chronicle trims minor entries after 6,000, so very long campaigns lose old minor history. |
| Low | Tested in Chrome only. CompressionStream needs Safari 16.4+ or Firefox 113+. |
| Low | AI activity logs quote technology descriptions, so editing a description changes save text (not game behaviour). |
