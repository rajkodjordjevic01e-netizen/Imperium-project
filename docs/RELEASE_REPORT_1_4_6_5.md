# IMPERIUM 1.4.6.5: merge of 1.4.6.3 and 1.4.6.4

One build with both parallel releases made on 1.4.6.2. No game decision changed and no new sim was needed: the simulation code is 1.4.6.3's, and the Serbian pass touches only text.

- **1.4.6.3** — the AI manages happiness, and tribes scale with the world. Report: docs/RELEASE_REPORT_1_4_6_3.md.
  - Taxes are set under expected war weariness.
  - The AI buys food against famine.
  - Peace counts the risings that more war brings.
  - Tribes = starting realms / 5.
- **1.4.6.4** — Serbian for every string since 1.4.5.3, plus the missing-string test. Report: docs/RELEASE_REPORT_1_4_6_4.md.

Merge work:
- CHANGELOG, DECISION_LOG and package.json conflicts resolved. Decisions run D-157/158 (1.4.6.4), then D-159 to D-162 (1.4.6.3).
- Serbian added for the two new AI log lines (tax relief, food purchase).
- 225 tests pass, including the Serbian missing-string test.
