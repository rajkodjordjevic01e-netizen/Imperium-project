# Known Issues and Limitations

Status as of 1.4 (2026-12-07). Severity: **High** affects play noticeably, **Medium** is visible but workable, **Low** is cosmetic or minor.

## Balance

See `docs/SIM_REPORT_1_1.md` for the evidence behind each line.

| Severity | Issue |
|---|---|
| Medium | **Food sits just above the market price floor** in most worlds (about 0.15-0.2 against a floor of 0.125). Population-based demand and 2% spoilage helped only a little, so selling food earns almost nothing. |
| High | **Late game too calm (1.4 run)**: 86 wars and 16 rebellions in 50 years (1.3: 357 and 173); happiness 86 and stability 84 at year 50 against a 55-70 target. Fewer tribe raids, less war exhaustion, casus-belli rules, and the honour collapse fixed after the run (D-078). No coalition formed. A 1.4.1 balance pass is suggested in `docs/SIM_REPORT_1_4.md`. |
| Medium | **Gold hoarding**: median treasury 61 months of income at year 50 in the 1.4 run (1.3: 38; 1.2: 91). More sinks are planned for 1.5 and 1.7. |
| Low | **Gunpowder a little early**: the 1.4 leader is 76% of the way at year 50 (target about halfway). |
| Low | **Vassals are rare** (4 at year 50): demanding vassalage costs 20 prestige. |
| Medium | **Treasuries grow with income.** Corruption only starts above 12 months of income, and AI realms usually stay below that. Absolute gold reserves still reach millions in long games. |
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
- No multiplayer, by design. No sound, by design.

## Technical

| Severity | Issue |
|---|---|
| Medium | Saves grow to about 4-6 MB uncompressed after 20-50 years, roughly 0.5-1 MB in IndexedDB after gzip. Exporting to a file is slow on old machines. |
| Low | Simulation cost grows with the number of armies and characters. Medium worlds average about 10 ms per day at year 20. The UI limits work per frame, so the top speed can drop late in very large worlds. |
| Low | The chronicle trims minor entries after 6,000, so very long campaigns lose old minor history. |
| Low | Tested in Chrome only. CompressionStream needs Safari 16.4+ or Firefox 113+. |
| Low | AI activity logs quote technology descriptions, so editing a description changes save text (not game behaviour). |
