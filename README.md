# IMPERIUM

An original, single-player medieval grand strategy game. You rule one realm on a procedurally generated continent
shared with 30 to 50 independently simulated AI kingdoms, each with its own personality, economy, armies, dynasty,
noble houses, faith, culture and memory. The game starts in the year 879 and is built for long campaigns of a century
or more. It runs fully offline. Sound effects and ambience (no music, no voices) are synthesized by the game itself.
The interface is in English, Serbian Cyrillic and Serbian Latin.

IMPERIUM is inspired by the systems of browser strategy games such as Imperia Online. It copies no names, art, text,
branding or assets from them. It is a personal project for one player and is not published anywhere.

**Current release: 2.2.5 (2026-12-11).** Windows installer: `installer/Imperium-Setup.exe` (2.2.5) (no prerequisites; see `installer/README.md`). Godot 4 with C# (.NET 8) on Windows. The JavaScript game it was rebuilt
from is frozen at 1.4.7 on the `patch-1.4.7` branch.

## Install and play (Windows)

Build the game (below) and run `tools/installer/build.sh <version>` for an installer, or run the exported `Imperium.exe`. The installer installs for the current user only (no admin prompt) into
`%LOCALAPPDATA%\Programs\Imperium`, adds Start Menu and desktop shortcuts, and registers an uninstaller under
Settings > Apps. It is not code-signed, so Windows SmartScreen may ask once: choose "More info", then "Run anyway".
The portable zip works too: unzip anywhere and run `Imperium.exe`.

Saves and settings live in `%APPDATA%\Godot\app_userdata\Imperium`. Installing, updating or uninstalling never
touches them.

Controls: Space pauses; 1 to 4 set the speed; left-click selects; right-click opens the action menu or moves the
selected army or fleet; double-click a province for its settlement; drag and wheel pan and zoom; Ctrl+Shift+D opens
developer mode.

## Build and test

Needs the .NET 8 SDK and Godot 4 (.NET edition) with its export templates.

```sh
dotnet test tests/Imperium.Tests -c Release                      # unit, parity and screen tests
cd godot && dotnet build Imperium.Game.csproj && cd ..            # build the game scripts
godot --headless --path godot --export-release "Windows Desktop" "$PWD/build/windows/Imperium.exe"   # absolute path needed
tools/installer/build.sh 2.0.1                                    # Windows installer (needs NSIS)
dotnet run --project src/Imperium.Headless -c Release -- journal <dir> <seed> <years> [size] [ai] [label]   # long headless run with the Run Journal
```

Layout: `src/Imperium.Core` is the pure C# simulation (no Godot), `src/Imperium.Client` the interface tree, sound and
translation, `src/Imperium.Headless` the command-line runner and Run Journal, `godot/` the Godot project, `tests/` the
test suite. `docs/PORT_PROGRESS.md` explains how the port was done and verified.

## Repository layout

| Ref | What it is |
|---|---|
| `main` (default) | The latest release. Each new release lands here. Its history also contains 1.4.7 |
| `port-2.0` | The working branch of the 2.0 rebuild |
| `patch-1.4.7` | The JavaScript game 1.4.7 exactly as released (the reference for 2.0) |
| `patch-1.1` ... `patch-1.4.6.6` | The working branch of each 1.x release |
| `patch-1.4.6.1-ui`, `patch-1.4.6.2` | UI pass and sound releases, built in parallel and merged later |
| `master` | The original v1.0 line (v1.0 and v1.0.1) |

Release zips, installers and long simulation journals are kept outside the repository.

The release tags exist in the local repository; these are the commits each release was built from:

`v1.0` `d13e0a9` · `v1.0.1` `245cd0a` · `v1.1` `aadf4e4` · `v1.2` `64dbef1` · `v1.2.1` `7aec50a` · `v1.3` `1850233` · `v1.3.1` `f63be00` · `v1.4` `780ae93` · `v1.4.1` `a0e56e2` · `v1.4.2` `5b8facc` · `v1.4.3` `a410ee0` · `v1.4.4` `4ecbad4` · `v1.4.5` `22bb3d0` · `v1.4.5.1` `dafd27f` · `v1.4.5.2` `c0b0558` · `v1.4.5.3` `56c9ad9` · `v1.4.6` `9c9e876` · `v1.4.6.1` `542d270` · `v1.4.6.2` `b4683c3` · `v1.4.6.4` `5ea15d7` · `v1.4.6.3` `6861f2e` · `v1.4.6.5` `8531acd` · `v1.4.6.6` `d4615ff` · `v1.4.7` `f1c802f` · `v2.0` `128ca95` · `v2.0.1` `20e197f`

## Project history

The whole game was designed by Rajko and built by Claude in under four days, one version at a time. Rajko designed
the mechanics in conversation, usually as tables with concrete numbers, approved each design before any code was
written, and decided after every release what came next. Each release shipped with a changelog entry, a release
report, numbered entries in `DECISION_LOG.md` and, from 1.2 on, one long headless simulation (50 to 150 game years)
whose findings drove the next step. Dates are UTC.

### Timeline

| Date | Version | What it brought |
|---|---|---|
| 2026-12-06 | **1.0** | First complete game in one day: world generation, economy, military, diplomacy, AI kingdoms, dynasty, events; browser UI with 21 screens; saves; 34 then 97 tests; full documentation set |
| 2026-12-06 | 1.0.1 | Fix: confirm and prompt dialogs always resolved as Cancel |
| 2026-12-07 | **1.1** | Large content update: continents, islands, rivers, latitude climate, seasons, fog of war, Extreme world size; nobles and peasants, workforce sliders, monthly expenses; real-time tactical land and sea battles with illustrated unit cards and generals; fleets and naval wind; sieges with castle battles; late gunpowder; settlement scene; minimap; building cap level 10 (capital 11) |
| 2026-12-07 | **1.2** Faith & Culture | Developer mode (inspector, AI decision log, snapshots); five culture groups; faiths with piety, clergy, conversion, holy sites, holy wars, Holy Order Knights and player-founded faiths; seasonal map visuals |
| 2026-12-07 | 1.2.1 | Gold sinks against hoarding: +10% building gold cost, 2% monthly building upkeep, festivals |
| 2026-12-07 | **1.3** Nobles & Realm | 4 to 8 noble houses per realm with council, demands and conspiracies; barons; active legitimacy; succession laws; Royal Court; Realm Ledger; real calendar from 879 |
| 2026-12-07 | 1.3.1 | Rebel armies obey army caps; garrison levies moved, not copied |
| 2026-12-07 | **1.4** Diplomacy & Intrigue | Honour and casus belli, Great Powers and prestige, vassals and federations, espionage networks, private wars between houses, landless frontier tribes |
| 2026-12-07 | 1.4.1 | Balance: coalitions, tribe raids; honour collapse fixed |
| 2026-12-07 | **1.4.2** | AI overhaul, rank-based realm names and titles with coronations, original culture names and the Drevan group, Serbian translation, autonomous provinces and Crown Lands, slower research, character persistence rules |
| 2026-12-08 | **1.4.3** | Structural economy rework: land carrying capacity, job tiers, realm prices |
| 2026-12-08 | **1.4.4** Economy 2 "Land, Labour, Market" | The 1.4.3 economy scrapped and rebuilt from nature: smooth diminishing returns, food sets population, automatic per-realm market, tax on value |
| 2026-12-08 | **1.4.5** AI 2 "Ruler and Council" | The whole AI replaced: action registry, perception without cheating, memory, aims, a six-minister council, plans with deadlines; difficulty changes only how well it thinks |
| 2026-12-08 | 1.4.5.1 | AI's rest after each war removed: 49 wars in 100 years became 358 |
| 2026-12-08 | 1.4.5.2 Run Journal | Tooling: every long run records parameters, 80 metrics, health checks and a one-page report, comparable run to run |
| 2026-12-08 | **1.4.5.3** Money from silver | Gold is no longer printed: coin comes from silver mines and outside trade and circulates. Hoarding fixed, but rebellions and slowdown got worse |
| 2026-12-09 | **1.4.6** AI 3 "The Reckoner" | The AI nuked and rebuilt again: every option priced in crowns by the game's own formulas; new treaty limits (one rival, 3 allies, 1 federation, 3 pacts); allies never betrayed out of the blue |
| 2026-12-09 | 1.4.6.1 | UI pass: no more wiped input, regrouped top bar, right-click menu v2, province panel, Federation screen, blue-vs-red battles |
| 2026-12-09 | 1.4.6.2 | Sound: 54 synthesized effects and location-based ambience, volume sliders |
| 2026-12-09 | 1.4.6.3 | The AI manages happiness and buys food in time; tribes scale with world size |
| 2026-12-09 | 1.4.6.4 | Serbian for every string since 1.4.5.3; a test now fails on any string without Serbian |
| 2026-12-09 | 1.4.6.5 | 1.4.6.3 and 1.4.6.4 merged into one build |
| 2026-12-09 | 1.4.6.6 | The AI plans wars with their real costs; rebellions over 150 years 468 to 209, twice as fast |
| 2026-12-09 | 1.4.7 The Peace Table | Peace deals combine many terms up to the war score; federations reworked (founding, council votes, 11-level vault, dues, withdrawals, federation wars); every realm chooses its own rival |

| 2026-12-10 | **2.0** Godot 4 C# | The whole game rebuilt in Godot 4 and C#: day-for-day identical to 1.4.7 in parity mode over 150-year runs, about 13 ms per game day instead of 141, sim runs a few days ahead on its own thread, binary saves |
| 2026-12-10 | **2.0.1** | The Federation Army is fully separate from its leader's armies (own cap, paid by the vault); armies over a lowered cap lose random soldiers until they fit (about 30 days, never the general); wood and iron milestones in Forestry 5/8, Mining 5/8, Smithing 5, Architecture 5; Windows installer |
| 2026-12-10 | **2.0.2** | Display settings (windowed fullscreen, fullscreen, windowed) and an interface/HUD scale that fits any screen; Settings on the main menu; Esc returns to the menu (asks first in a campaign); rename provinces, realm, family, heir and armies; Add to / Remove from crown land in the province panel and right-click menu; province sliders can be dragged again |
| 2026-12-10 | **2.0.3** | Recruit into an army: troops train at the nearest province and march to it as a column the enemy can intercept (+3% cost per day of march, up to +30%; 80% morale on arrival; needs a supply path in enemy land; the AI uses it too). Run Journal tracks naval activity |
| 2026-12-11 | **2.0.4** | A realm whose every province is occupied is no longer annexed outright: land changes hands only at the peace table. Sea blockades: a hostile warship in an enemy port stops its sea trade and shipyard (-25% trade income, -1 happiness a month), a blockaded besieged city starves twice as fast while an open port gets +50% siege supplies, blockades add up to 5 war score, the AI blockades the coastal cities it besieges. Army camps (right-click "Make camp": 5,000 gold, 1,500 wood, 2,000 stone, 1,000 iron; not in your capital): half supply loss, refills 0.5% a day toward full strength at half price, -10% if caught on the first day, the empty camp stands 5 days; the AI camps after costly battles. Run Journal counts blockaded port-days and camps |
| 2026-12-11 | **2.0.5** | The AI reads the ground: its battle odds use the real combat rules (terrain defence, cavalry and archer terrain factors, river crossings x1.15, passes, hill bonuses, fortresses), its campaign plans weigh march length, siege time and winter or desert attrition (Northerners ignore winter), it waits on good ground near an enemy it cannot beat in the open and avoids attacks across rivers or into mountains. Home waters: the sea tiles touching your land (beyond them is neutral) give your fleets +10% there, on top of the ship-type bonus, in auto-resolve and manual battles; shown on the map. Tiles touching two realms are disputed: -10 opinion both ways, a "Border dispute" casus belli (the winner takes the tiles) or buy/sell them by diplomacy (from 500 gold, more for ports, capitals, rivals and trade); the AI does both. Rivers: Light and Medium ships sail them, Heavy ships cannot; Medium ships fight 5% worse on rivers |
| 2026-12-11 | **2.0.6** | When the army count cap drops (a building lost), the newest army beyond the cap suffers heavy attrition and is fully disbanded within 30 days |
| 2026-12-11 | **2.0.7** | Map generator 2 "Wide Seas": maps are about 1.8x bigger with land growing with them (Large 400x268, ~750 provinces), at least 18/24/30/38 cells of ocean between continents (Small to Extreme), Balanced rolls 2-3 continents. Mountain ranges are curved ridges anywhere on the land, with foothills, fertile valleys, drier land east of the ranges and more lakes; latitude still sets the climate. New impassable High Mountains on the spine of the tallest ranges: they belong to no province, so armies, trade and supply go round them through passes (+10% defence) or by sea, and no landmass is ever cut in two. Old saves keep their maps. Design: docs/DESIGN_MAPGEN_2.md |
| 2026-12-11 | **2.1** | City States & Faith. Buyable free cities are gone (that land is wilderness). Rare city states (about 1 per 11 realms, level 4-7, City Watch, own flag) keep an opinion of each realm and fear strong neighbours: send gifts, sign trade, guarantee them (max 2 protectors), make them vassals (opinion or fear 60) and annex after 5 years (80); attacking one means war with its protectors, then a 10-year truce if it stands. Confederation: a realm of your culture with at most 60% of your power can join you peacefully (90+ opinion both ways, 5 years of alliance or marriage; the weaker side must accept; the AI never confederates into bankruptcy). One faith per culture group: 4 new faiths (Tidewardens, Burning Sun, Thunder Oak, Open Sky), 1 holy site per faith |
| 2026-12-11 | **2.1.1** | Confederation needs only 75+ opinion both ways (no alliance or marriage). A faith with no followers does not exist on a tile: unclaimed land whose faith no realm or city state follows has no religion (and no holy site). An army over the count cap is spared at sea but, once it lands, is gone within a week (50% a day) |
| 2026-12-11 | **2.2** | Cleanup: named spies with shown odds, capital spy defence, Support separatism, punitive-only CB for caught spies; city-state influence scale (−100/0/+100) with Remove foreign influence war, city spy actions (bribe, slander, assassinate envoys) and 5-tier embassies; new peace terms (stop protection, stop trade, end pact/guarantee/access, 10-year bans); federation vault as a building that can be besieged and looted; equal split on disband; single market with stock targets; event reconnects; honour drift to 50; Border Friction sources; baron + governor merge; up to 100 AI realms. Rules: `docs/CLEANUP_2_2.md` |
| 2026-12-11 | **2.2.1** | Hotfix: the federation vault may stand in any province of the president except a capital (AI and first placement pick the strongest: fortress, inland, people); the province shows the trait "Federation Vault"; the president can move it (level-1 cost, once a year, gold kept); vaults from 2.2 saves leave capitals automatically |
| 2026-12-11 | **2.2.2** | The federation vault can no longer be moved (2.2.1's move action removed); it stays in the province where it was built, never a capital |
| 2026-12-11 | **2.2.3** | Legendary General (5 wins in a row: +5% attack, +10% own morale, -10% enemy morale at battle start; any defeat removes it; the AI counts it); notification when a member of your dynasty or an official you installed dies (name, post, cause); "Decide later" (30 days) on proposals, calls to arms and noble demands, refused when time runs out, reopened from Diplomacy > Review; "city sells to the leader first" dropped; fishing: a coastal province with a harbour catches 1% of its own food need per harbour level (max 5%), stopped by a naval blockade but not by a land siege. Run Journal: realms tagged original or rebel with their own table, one section and metrics per 2.x feature, checks for vaults in capitals, city states with 3+ protectors and Legendary Generals without a streak; city-state wars no longer count as wars without an aim |
| 2026-12-11 | **2.2.4** | AI awareness pass: the AI now uses the features added since the 1.4.6 Reckoner. Ambitious neighbours buy a city state's loyalty toward vassalage and annexation (and vassalize on opinion, not only fear); Remove foreign influence wars get real war aims and a war plan; an enemy federation's vault province becomes a war aim; spy missions under 35% success (25% at war) are skipped, the caught cost counts prestige and fines, agents are recalled from realms whose counter-spies are too strong; the AI builds deep networks, gathers 3 free spies and uses Support separatism on restless regions; AI realms keep food and iron stock targets at war; realms court weaker kin realms with monthly gifts toward the 75 opinion a confederation needs. Journal: confederation courtship and Support separatism attempts |
| 2026-12-11 | **2.2.5** | Fleet caps: a realm keeps 1 fleet + 1 per 3 levels of its best harbour, each of up to 10 ships + 2 per harbour level; the newest fleets beyond the count and ships beyond the size break up at sea (all gone after 30 days at sea; nothing lost in an own harbour; troops drown if the ships left cannot carry them); no ships can be ordered beyond the room the caps leave. Army cap anomaly: the journal counted a confederation's 90-day grace as a breach (fixed), and an extra army left with only its general was never disbanded (fixed) |

Full details for 1.x: `CHANGELOG.md` and `docs/RELEASE_REPORT_*.md` on the `patch-1.4.7` branch. 2.0: `docs/PORT_PROGRESS.md`.

### How the development went

- **Day 1 (2026-12-06):** Rajko asked for a browser grand strategy game inspired by Imperia Online with 30 to 50 AI
  kingdoms. Version 1.0 was built, tested and documented the same day. Rajko then laid out the 1.1 scope in long
  design conversations: population strata, workforce, battles, fleets, climate, seasons.
- **Day 2 (2026-12-07):** the scope grew fast, so Rajko approved splitting it and building "one step at a time":
  1.2 Faith & Culture, 1.3 Nobles & Realm, 1.4 Diplomacy & Intrigue, with 1.5 Warfare, 1.6 Seas & Trade and
  1.7 World & Endgame planned. Versions 1.1 to 1.4.2 all shipped that day, most validated by a 50-year
  simulation (1.4.2 by two 100-year runs). Rajko ordered a stop and restart of the simulations, set the one-long-run-per-release rule, and added
  rules on character persistence, translation and culture.
- **Day 3 (2026-12-08): the economy and the AI.** Long runs showed gold hoarding, goods piling up and a world that
  was too calm. Rajko rejected quick fixes (more sinks and upkeep) and had the economy rebuilt twice, first with
  land and job tiers (1.4.3), then from scratch as "Land, Labour, Market" (1.4.4). He then had the AI replaced
  entirely (1.4.5), removed its post-war rest, added the Run Journal to judge long runs objectively, and made money
  come only from silver (1.4.5.3). The planned 3D visual update was dropped for good that night.
- **Day 4 (2026-12-09): the Reckoner and diplomacy.** Rajko had the whole AI nuked and rebuilt a second time as a
  utility AI that prices every option (1.4.6). The UI pass, sound and the full Serbian translation shipped in
  parallel threads and were merged. Rebellions were traced to war weariness the AI did not expect and halved
  (1.4.6.6). 1.4.7 added the peace table and the federation rework. Its 150-year run showed a much more warlike
  world running at 271 ms per game day late on, so Rajko made speed the priority and approved a full rebuild of the
  game in Godot 4 C# as 2.0, with the JavaScript game frozen at 1.4.7 as its reference.

- **Day 5 (2026-12-10): 2.0.** The game was ported to Godot 4 C# in one day, proved identical to 1.4.7 over
  150-year runs, then sped up about ten times. Rajko chose to keep 1.4.7's monthly timing and let the simulation run
  ahead on its own thread. 2.0.1 followed the same evening.

### Rules Rajko set along the way

- Every mechanic is designed in conversation with concrete numbers and approved before it is built; a design
  document and a short summary come first for each version.
- One version at a time; after each release, wait for his go. One long simulation per release, no short runs.
- Fix causes structurally. No superficial limiters, no forced drama: a stable realm should be happy.
- The AI is not careful: it fights for its interests and exploits the mechanics, but it respects long friendships
  and never betrays allies or pact partners out of the blue. Difficulty changes only how well it thinks, never
  bonuses.
- Persistence: every character and family exists from world creation; later ones are only born to existing parents.
- Every realm has exactly one rival, which it chooses; treaty limits keep diplomacy readable.
- The right-click menu is the main action surface; every new system adds its actions there.
- Every player-facing string has Serbian; the test suite enforces it.
- First gunpowder around year 100 or later. No music. No 3D. Personal use only.

## Roadmap

1. **1.4.8-era work, carried into the new engine:** cleanup release, then the government rework (a defining
   mechanic for each government type).
2. **Approved for later:** banking (Bank building, realm-to-realm loans), the Jade Coast culture group and faith.
3. **1.5 Warfare:** veterancy, equipment tiers, chance-based melee, larger battlefields, supply wagons, mercenaries
   (including elephant riders), one unique unit per culture group, armour-piercing crossbows.
   Gunpowder tiers (Monarchy < Commonwealth < Republic) per Rajko 2026-12-11: all gunpowder armour-piercing, damage
   above archers and crossbows and below the next gunpowder unit, long reload traded for morale damage that grows
   with proximity (+15% vs pre-gunpowder units). Proposed numbers: `docs/WARFARE_GUNPOWDER.md`.
4. **1.6 Seas & Trade:** physical land trade routes and embargoes, pirates, galleons, boarding.
5. **1.7 World & Endgame:** plague, wonders, crises (Nomad Horde from the tribes, Great Famine, Usurper), map layers,
   victory screen. New victory conditions (Rajko, 2026-12-11), replacing the current five: (1) be the #1 Great Power
   for 50 years, (2) be the last realm standing, (3) have your own player-founded religion in 70% of the world.

The full list of approved, unbuilt features is in `DEVELOPMENT_ROADMAP.md` and `docs/FEATURES_PLANNED.md` on the `patch-1.4.7` branch.
