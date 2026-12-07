# IMPERIUM 1.4 Simulation Report

One 50-year run on the 1.4 build, **single seed** ("r12"), Large world, balanced preset, 40 AI realms, observer mode, the same settings as the 1.3 run. One seed is one sample: treat the numbers as indications. Digest: `docs/sim-results/1.4/sim-r12-observer-50y.digest.md`.

## Health
- Completed 50 years. Save/load gives an identical state. **0 invariant flags and 0 armies over their cap** (1.3: 3 and 107). 31 ms per game day at year 50 (1.3: 47), mostly because fewer rebel realms exist (41 alive against 62).
- **Bug found and fixed after the run (D-078):** median honour fell to 0-4 from year 20. A realm that honoured a call to arms was charged a full treaty break (-15 honour, a Retribution claim for the victim) for every alliance, NAP or truce it had with the other side. Now such a treaty lapses quietly. A 12-15 year check after the fix: median honour 55, 3 realms under 40; honour came mostly from released prisoners and won Retribution/Liberation wars. Not rerun for 50 years (one run per update).
- **Bug found and fixed after the run:** a spy mission could crash when its target's noble houses had disappeared during the mission. Missions now re-check their target when they finish. Not reached in the 50-year run; found by the 15-year check.

## Findings
- **A calmer world than 1.3.** 86 wars in 50 years (1.3: 357), 16 rebellions (1.3: 173), 41 realms alive at the end (1.3: 62). Happiness 86 and stability 84 at year 50 (1.3: 70 and 64); the target for happiness is 55-70. At year 12 the gap is small (happiness 68 against 65). It grows later.
  - Why, from a side-by-side 12-year check against 1.3.1: barbarian raids fell from 115 to 47 (6 fixed tribes instead of about 10 respawning camps), war exhaustion is a quarter of 1.3's, and honour no longer costs happiness. Honourable personalities (Diplomat, Defender) no longer declare war without a casus belli.
  - The honour collapse above also blocked alliances (under 30 honour, nobody allies with you). Its effect on war frequency is not measured.
- **Casus belli in use:** wars by reason: holy 37, civil war 16, liberation 10, independence 9, claim 7, subjugation 3, no casus belli 3, retribution 1. Fabricated claims: 12-27 open at any time.
- **Coalitions: none in 50 years.** Top threat stayed at 3-8, below the trigger of 15. Threat comes only from declarations and conquests, and no realm conquered enough.
- **Great Powers:** 8 throughout (Large). 53 Great Power events: spheres of influence 6-10 at a time, congresses and arbitrations; no Great Power tribute was accepted (Conquerors, who demand it, were never Great Powers).
- **Vassals are rare:** 4 at year 50 (1.3: 11). Demanding vassalage now costs 20 prestige, and most realms have less.
- **Espionage:** 170-180 networks active from year 20. Most AI missions are forgeries.
- **Tribes:** all 6 survived in their camps; none settled or absorbed.
- **Gold hoarding is back up:** median treasury 61 months of income (1.3: 38). It follows the calmer world: fewer wars, sieges and rebuilds.
- **Gunpowder target met:** nobody reached Gunpowder 1; the leader is 76% of the way (others 30-43%), which points to year 60-70 for the leader, earlier than the year-100 target.
- **Nobles:** median legitimacy 76, house loyalty 54, 66 loyal houses and 3 disloyal; private wars happened, but the history log is capped, so the 50-year total is not reliable.

## Suggested 1.4.1 balance pass (not done; needs a go)
- More friction: tribes start with goodwill 20 instead of 30 and raid more; border incidents from raids count toward Border friction.
- Threat from Great Power actions and sphere attacks, and a lower coalition trigger (threat 12), so coalitions can form.
- Watch gold: if hoarding stays above 40 months, more sinks from the 1.5 list (drills, fort upkeep).
- One 50-year run to check honour, wars and happiness after the fixes above.

## Not measured
- Player-facing actions (Great Power menu, tribes, private-war choices, spy networks) are covered by unit and browser tests only; the observer run has no player.
- The two fixes above beyond 15 years.
