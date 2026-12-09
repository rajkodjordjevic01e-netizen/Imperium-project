# IMPERIUM 1.4.6.4: Serbian for everything since 1.4.5.3

Built on 1.4.6.2 (sound). Strings and translation only: saves are unchanged and the simulation is untouched, so no long run was made.

## What's new
- **Serbian for every string added since 1.4.5.3** (Cyrillic, and Latin through Options): money from silver, the Reckoner AI (rivals, treaty limits, separate peace, plans and reasons in each realm's activity feed), the 1.4.6.1 interface (right-click menu v2 and every side menu, province panel, top bar, Federation screen, Cultures tab, battle colours) and the 1.4.6.2 sound options and sound board. 379 phrases in src/i18n/sr/v146.js.
- **Older English that still showed when playing in Serbian**, found by playing the game in Serbian in Chrome (tools/i18n-browser-sweep.mjs): building one-line effects, unit card requirements and upkeep, government modifiers, map legends, kinship and traits in character pickers, chronicle lines for battles, prisoners, spies, events and treaties, and the AI's decisions. 233 phrases in src/i18n/sr/v1464.js. The dictionary now holds 3,555 phrases.
- **Whole sentences instead of half-translated ones.** The game builds many lines from pieces (battle results, lists of costs, "Barracks 2", optional endings). The translator now tries every matching pattern and keeps the one that leaves the least English, translates lists item by item, and handles labels with colons, closing notes in brackets and the chronicle's lower-cased names.
- A few English lines were reworded so they can be translated whole, and they read better in English too (D-158): modifiers show as "+10% tax" instead of "tax +0.1", reform and law cooldowns show "10 years" instead of "9.863013698630137 years", traits, cultures, laws and temperaments show their names instead of internal ids, and "Merge 2 other armyies" is fixed.
- Generated names stay as generated (D-157): realm names ("Kneževina of X"), people, houses, provinces, native ruler titles and culture names.

## Verified
- 223 unit tests pass, including the new tests/i18n.test.js. It fails on any player-facing string in src/ without Serbian (2,909 strings scanned), on a Serbian line whose placeholders differ from the English, on English words left in a Serbian line, on untranslated names in the data tables (culture groups, traits, succession laws, temperaments, governments, events), and it checks 16 sentences the game builds at run time.
- A 20-year headless game in Serbian (seed m7) produced 29,128 chronicle, notification and AI-feed lines; all but one pattern translate fully, and that one keeps only the generated house name ("кућа X").
- The Serbian browser sweep (every screen, side-panel tab, right-click menu and side menu, top bar tooltips, Federation screen, Options > Sound, a war and a battle report, before and after 25 seconds of play) leaves only generated names and key names (Space, Esc, Shift, JSON) in Latin letters. Latin script checked the same way. The full browser test reports 0 errors.

## Not verified / known limits
- Not proofread by a native speaker. Sentences that put a generated name inside them keep the name in its English form and case, so grammar around names is sometimes stiff ("Битка код Lykaonia").
- Chart axis labels drawn inside graphs stay in English.
- How to check: Options > Language (or the EN button in the left bar) cycles English, Српски, Srpski.
