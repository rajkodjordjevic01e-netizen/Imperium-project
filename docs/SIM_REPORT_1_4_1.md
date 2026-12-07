# IMPERIUM 1.4.1 Simulation Report

One 50-year run, same settings as 1.4 (seed "r12", Large, balanced, 40 AI, observer). Digest: `docs/sim-results/1.4.1/`.

## Changes in 1.4.1
Tribes start at goodwill 20 (was 30) and raid 1.5 times as often. A sphere of influence costs +1 threat, and attacking another Great Power's sphere member costs +2. The coalition trigger falls from threat 15 to 12. Also checked here for the first time over 50 years: the 1.4 honour fix (D-078) and the spy-mission fix.

## Results (1.4 run in brackets)
- Health: completed 50 years with 0 invariant flags, 0 armies over their cap, identical state after save/load, 30 ms per day (31).
- **Honour is fixed:** median 55 at year 10 and 75 at year 50 (0-4 from year 20).
- **Still too calm:** 53 wars (86), 8 rebellions (16), happiness 86 (86), stability 86 (84). Median treasury 79 months of income (61).
- **Still no coalitions**, although the top threat reached 43. **Cause found:** coalitions need 8% of world power with threat, or 12% alone. With 41 realms the strongest realm holds about 4-5%, so neither can ever happen on a Large map. The approved percentages fit worlds of about 10-15 realms.
- **Why so few wars:** honourable AIs (Diplomat, Defender, Merchant) never fight without a casus belli. The others lose 18-30 points of war score for a war without one. Forging a claim takes a spy network of 30 plus 6-12 months, and the AI rarely builds one for its war target. Most neighbours have no casus belli against each other.
- **Private wars:** 131 recorded, often 1-2 at a time.
- **Tribes:** 5 of 6 still in camps; one was settled as a Tribal March.
- **Gunpowder:** leader 78%, others lower.

## Proposed for 1.4.2 (needs Rajko's go: changes approved numbers)
1. **Coalition share relative to world size:** threat 12 with twice the average realm's power, or three times the average alone. On a 41-realm map that is about 5% and 7%; on a 12-realm map about 17% and 25%.
2. **More wars with a reason:** AI realms planning a war set agents on the target and forge a claim first. The no-casus-belli penalty halves for Conquerors and Manipulators.
3. One 50-year run to check.
