# IMPERIUM 1.4.2: Release Report

**Deliverable:** `imperium-1.4.2.zip` (git tag `v1.4.2`). Saves from 1.0 to 1.4.1 load (save version 10).

## What's new
- **Ranks and native titles:**
  - Each culture has its own ruler titles and realm names by rank, e.g. Župa, then Kneževina, then Carstvo.
  - To rise, a realm needs the province threshold, stability 40 and legitimacy 50, then a coronation that costs prestige and gold.
  - A realm falls a rank after two years too small, or when it loses its capital. A new dynasty must be crowned within 5 years.
  - Your title shows in the top bar.
- **Characters:**
  - Gender law: in most cultures women cannot rule, govern or command. Dunvaric, Kalevan, Skerrish and Tarkhai allow a woman when no man is eligible, and Tarkhai women may also command.
  - No character appears from nothing after the world is made.
  - Houses arrange their own marriages; you choose which of your own kin marries.
  - Kinship labels and a Rival bond.
  - Every picker shows the person's house, family line and loyalty.
- **Autonomous provinces:**
  - You manage only the capital and your crown lands by hand. Every other province follows its policy: focus, tax, and a gold-only investment slider from 0 to 200% of its income.
  - **Crown Lands:** a few provinces next to the capital, ruled by the crown, with a variant for each government.
  - **Recruiting:** tick which provinces give the men.
- **Research:**
  - Much slower: higher costs, and from level 4 a technology needs a University or War Academy one level below it.
  - Schools outside the capital count at half.
  - The research screen is reorganised. A note appears when research finishes, and the game pauses (switch off in Options).
- **Language:** English, Serbian Cyrillic and Serbian Latin. Switch with the language button (EN/СР/SR) or in Options. Every screen and game message is translated, about 2,700 phrases. Months use the old Serbian names.
- **Also in 1.4.2:**
  - AI overhaul: staged war plans, and personality-driven use of spies, Great Power actions, tribes, vassals and succession laws.
  - Coalition thresholds scale with world size.
  - Unit cards are more informative, and their art is polished.
  - Renamed cultures, with the new Drevan group and a Cultures tab.
  - Swordsmen are raised from peasants.
  - Telemetry counters.
- **Moved to 1.4.3:** the government rework.

## Verified vs partial
- **Verified:**
  - 174 automated tests pass.
  - The headless browser test is clean, including screenshots of the language switch.
  - The 50-year run had 0 invariant flags and gives identical state after save/load. Small and Medium 10-year checks are clean.
  - The first 50-year run found two bugs, both fixed and tested (D-094): a fallen realm could be handed land, and new realms' gold ledgers made saves drift.
- **Partial:**
  - The translation is not checked by a native speaker.
  - Names of people, places and realms stay as generated.
  - Player-side province policy, crown lands and recruiting are covered by tests and the browser test, not by long play.

## 50-year run (seed r12, Large, 40 AI)
- **Research:** the strongest realm has 68% of the tree at year 50, and the median realm 55%, on target. Nobody has gunpowder; five realms meet its requirements.
- **Persistence:** no character was created from nothing.
- **Ranks:** 49 AI coronations.
- **A livelier world:** 158 wars (1.4.1: 53), 105 rebellions (8) and 52 coalitions (0). Stability is 66; happiness is 75 (86).
- **Gold:** the median treasury is about 2 months of income (79). Hoarding is gone.
- **Speed:** 26 ms per game day.
- **Details:** `docs/SIM_REPORT_1_4_2.md`.

## Known issues
- Happiness is still a bit high (75).
- The gunpowder year is unconfirmed beyond year 50.
- On Small maps realms rarely rise in rank.
- Full list: `KNOWN_ISSUES.md`.

## How to run
Unzip, then run `node tools/serve.js 8080` and open http://localhost:8080. Tests: `npm test`.
