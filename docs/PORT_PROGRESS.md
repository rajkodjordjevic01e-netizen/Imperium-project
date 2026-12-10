# 2.0 port: progress and how to resume

Plan: /mnt/project-files/imperium-docs/PORT_2_0_PLAN.md (approved by Rajko 2026-12-09 19:17).

## Where things are
- Working copy: /home/user/imperium2 (git). Mirror: /mnt/project-files/imperium2 (no .git). Bundle: /mnt/project-files/imperium-wip/imperium2.bundle.
  Resume on a fresh container: `git clone /mnt/project-files/imperium-wip/imperium2.bundle /home/user/imperium2`.
- Reference 1.4.7: unzip /mnt/project-files/imperium-1.4.7.zip to /tmp/i147 (code in /tmp/i147/imperium/src).
- Tools: .NET 8 SDK via `apt-get install dotnet-sdk-8.0`; Godot 4.7.2 mono from GitHub releases into /home/user/godot, export templates
  into ~/.local/share/godot/export_templates/4.7.2.stable.mono/ (Windows export from Linux verified; needs a .sln next to the csproj).
- Test saves: tools/js-bridge/mksave.mjs makes 1.4.7 saves; profile checkpoints of seed r12 Large at y25/50/75 were in /tmp/prof (re-make with
  `node tools/simulate.js --years 160 --seed r12 --size large --ai 40 --checkpoint 25 --chunk-years 25 --out DIR --no-journal`).
- Sync: tools/sync.sh (rsync + bundle). Run after every meaningful step.

## Conventions of the faithful port (phase 1 of each system)
- State classes mirror the 1.4.7 save JSON field names (camelCase fields) -> importer/exporter are plain (de)serialisation and the
  parity diff is a JSON tree diff (Parity/JsonDiff.cs, tolerance 1e-9 relative, missing == default).
- Constants: every plain-data export of 1.4.7 is generated into Data/Constants.g.cs (class C, `using static Imperium.Data.C`) by
  tools/js-bridge/gen-constants.mjs from data/constants-1.4.7.json (tools/js-bridge/export-data.mjs). Never edit by hand.
- JS module -> static class of the same name; functions keep their JS names (camelCase) so cross-references stay greppable.
- JS number semantics: Js.Round (half up), Js.Or (x || d), NaN-propagating Js.Max/Min. Ids are int, everything else double.
- Maps: IdMap<T> (int keys ascending like JS), OMap<T> (string keys, JS order), NumMap (numbers, missing = 0).

## Status by step
- [x] P0 tools, solution, constants, test .exe
- [x] P1a state model + lossless 1.4.7 save round trip (d0, p400, y75 Large: 0 differences)
- [x] P1b engine tick, modifiers, calendar, history
- [x] P2 economy (econ-phase parity 400 days)
- [x] P3 all non-AI systems + Engine.tick (world generation NOT yet ported)
- [x] P4 AI (Ai/*.cs, one partial class Ai + AiAnswers/AiMemory/AiRival/AiBrain forwarders)
- [x] P4 full-tick parity: BIT-EXACT (DIFFTOL=0) for 1825 days from y25/y50/y75 Large saves (2026-12-10)
- [ ] World generation port (P5 can start from JS day-0 saves made by tools/js-bridge/mksave.mjs)
- [x] Year 1 from a day-0 save is bit-exact (fixed: govChanged is undefined for starting realms); day 0 -> y25 of seed
      r12 equals 1.4.7's tools/simulate.js checkpoint (only the tool-written stats.milPts differs)
- [ ] P5 speed, bit-exact throughout (2026-12-10): y75 ~21 ms/day, y150 ~23 ms/day (1.4.7: 271), slowest day 65-85 ms
      (gates 20 / 60). Done: treaty/wars/char/army-owner/relation indexes, map-version memos (strength, paid garrison,
      maintenance, sector output), monthly greedy loops cached, TieredPGO off, GC gen0 16 MB (max pause 90 -> ~26 ms).
- [ ] P5 long equality: r12 identical at y25, y75-y150 (chunks); r7 identical y0->y75 in one C# chain (after the
      warband-0 truthiness fix in AiWar.cs + siegeOf in Armies.cs); r7/r31 to y150 pending. Scripts /tmp/prof/{js,cs}seed.sh.
- [x] P5 normal mode (Sim/Cadence.cs): World.simMode = "normal". Monthly systems each on their own day of the month
      (Engine.monthlyNormal), each realm's month bookkeeping (upkeep, spoilage, realm trade, workforce plan) on
      Cadence.RealmDay(k), own counter-based dice per (day, system, realm) via Cadence.Dice. Parity mode unchanged (0 diffs).
      Experiment switches: IMP_STAGGER=0, IMP_DICE=0, IMP_DICE_SYS=1,2. Headless: IMP_MODE=normal.
- [x] G5 save/load/continue: identical in normal mode (PEACE_STATS saved in normal mode; stats.workers alias relinked).
- [x] G6 binary save (Sim/BinSave.cs, *.imp): y150 2.87 MB (Brotli q3 window 22), round trip identical to JSON.
      Timing to confirm on a quiet box (`Imperium.Headless savebench SAVE`).
- [x] Normal-mode neutrality, 12 seeds x 25 years paired vs parity (/tmp/prof/pair*.sh, stat.js: mean, sd, paired t):
      new monthly order alone: neutral; new dice: near-neutral; spreading realm trade/upkeep: treasuries x2-4 (realm
      trade sells into the shared coin pool whose spend-back is monthly) -> kept on day 1; spreading economy-monthly,
      lifecycle, nobles, rebellion, events: soldiers +30%, rebellions -30% (they read the realm right after the month's
      bills; no single culprit) -> kept on day 1. Spread: barbarians 13, relations 15, treaties 16, diplomacy 18,
      culture 20, autonomy 22, faith 24, visibility 26, workforce plans on each realm's day (all tested neutral).
- [x] 50-year follow-up (6 seeds, /tmp/prof/pair50.sh): the "neutral at 25 years" spreading still drifts over decades
      (wars 0.68x, rebellions 0.61x, treasuries 2.2x); own dice alone stay within noise (all |t| < 1.4).
      DECISION: normal mode = 1.4.7 monthly timing + own dice. Spreading switches kept (IMP_DOM) for later.
- [~] G4 (R2R, quiet box, normal mode): full 150y r12 run 12.8 ms/day = 11.7 min (gate 20 min OK); y150-152 17.2 ms/day
      (gate 20 OK); worst day 65 ms at y150, 89 ms over the run, month starts avg ~48 ms (gate 60 MISSED).
      GC: SustainedLowLatency default (no blocking gen2). Spreading month work met 60 ms but changes the game.
- [x] G3 final (normal = 1.4.7 timing + own dice, 3 seeds x 150y, tools/g3/compare.mjs): y150 9/13, y100 11/13, y50 6/13
      pass (early decades calmer: wars -32%, rebellions -41% at y50, converging by y100).
- [x] G6 timing (quiet): encode 80-140 ms on the sim thread, Brotli ~60 ms in the background, load 85-130 ms.
- [x] Checkpoint report (Claude Doc "Imperium 2.0 port: P5 checkpoint report", 2026-12-10).
- [x] DECISION (Rajko, 2026-12-10, option A): keep 1.4.7 monthly timing; the sim runs a few days ahead on its own
      thread so month starts never stutter. Realm-phase threads not needed.
- [x] Sim/SimRunner.cs: sim thread owns the World, projects a UI view per day into a queue (Lead 3), commands run
      before the next computed day and are logged with their day, Invoke for reads/saves between days, self-pauses on a
      pending battle. `Headless runahead SAVE DAYS SPEED [LEAD] [1]`: y150 r12, 730 days at 20 days/s (1.4.7 top
      speed): 0 display waits >1 ms, identical to a one-thread run. tests/Imperium.Tests/SimRunnerTests.cs.
      LESSON: the display thread must never spin-wait (SpinWait halved sim speed on this 4-vCPU box); sleep/yield.

## P6 front end
- [x] Godot 4.7.2 .NET (editor /opt/godot, `godot` on PATH; export templates in ~/.local/share/godot/export_templates/
      4.7.2.stable.mono, only win/linux x86_64 kept). Download: github.com/godotengine/godot-builds/releases/download/
      4.7.2-stable/... (github.com release URLs pass the proxy; the API does not).
- [x] src/Imperium.Client (no Godot types): DayView (per-day UI copy made on the sim thread), MapImages (terrain bake,
      political overlay with borders/occupation stripes, RGBA bytes, ui/map.js look), Png writer.
      `Headless mapshot SAVE OUT.png` renders the map headless.
- [x] godot/: Main (SimRunner<DayView>, speeds 1/3/8/20, Space/1-4), MapView (terrain + overlay sprites, wheel zoom,
      right/middle drag), TopBar. GL Compatibility renderer. Godot needs godot/Imperium.Game.sln for export.
      Cloud run with screenshot: `xvfb-run -a -s "-screen 0 1600x900x24" godot --path godot --rendering-driver opengl3
      -- --shot /tmp/x.png --days 60` (also `--save PATH`, `--speed N`).
      Export: `godot --headless --path godot --export-release "Windows Desktop" ../build/windows/Imperium.exe`
      (also "Linux"). Preview zip: /mnt/project-files/imperium2/preview/.
- [x] World generation in C# (Systems/WorldGen/Generator.cs = noise.js + generator.js; CreateGame.cs = newgame.js
      createGame; JsMath.log2 added, checked bit-exact vs Node on 200k values). Float32Array buffers = float[] with a
      float store on every write. Day-0 state IDENTICAL to 1.4.7 (DIFFTOL=0) for p1 large, r7 medium fragmented hard,
      zz small random 3 continents, ex extreme 60 AI rich, mm medium militarized, and a player game with every setup
      choice (name, culture group, faith, government, ruler, dynasty, flag). Tools: `Headless geo`, `newgame`,
      `newgamep` vs tools/js-bridge/geo.mjs, mkday0.mjs, mkday0p.mjs. createGame ends with a save-format round trip
      (= loading a 1.4.7 day-0 save). Godot starts a fresh world (`--seed`, `--size`) when no `--save` is given.
- [x] Player realm + new-game setup, then screens per FEATURE_PARITY_MATRIX (all done)

## P7 battles, art, sound, language (done)
- [x] Battles (Core/Battle Field/Tactical/Naval; godot BattleView/NavalView), prisoners, castle sieges, unit cards.
- [x] Settlement scene (Client/Settlement.cs + SvgCanvas.cs), sound (Client/Audio + godot Sfx/GameAudio/BattleAudio),
      EN / SR Cyrillic / SR Latin (Client/I18n: 1.4.7 dictionary sr147.json + 2.0 strings sr20.json; godot Lang.cs).

## P8 release
- [x] Run Journal (src/Imperium.Headless/Journal: Metrics, Health, Report, RunJournal = 1.4.7 src/dev/journal). Identical
      yearly rows, events, decades, health and event counts to 1.4.7 in parity mode (seed t1 small 12 AI, 3 years).
      Run: `Imperium.Headless journal <dir> <seed> <years> [size] [ai] [label]` (normal mode; IMP_MODE=parity for 1.4.7
      timing + dice). Journal folder shared with 1.4.7: /mnt/project-files/imperium-sims/journal (run-006 = 1.4.7 r12).
- [ ] 150-year release run (run-007_2.0_r12_150y), release report.

## Parity harness (how to check a change)
- `node tools/js-bridge/step.mjs /tmp/i147/imperium SAVE OUT day N` vs `Imperium.Headless step SAVE OUT day N`, then
  `DIFFTOL=0 Imperium.Headless diff A B` (DIFFTOL=0 = bit-exact; default 1e-9 hides ulp drift, do not trust it).
- Debug dumps (env): DBGK=kid exchequer options/actions + tax rows; DBGW=kid:target warValue parts; DBGD=kid danger rows;
  DBGP=1 militaryPower cache misses; DBGA=kid alliesOf cache; DBGC=1 coin pool flows. A patched JS copy with matching
  console.error dumps is easy to make (copy /tmp/i147 and add the same lines).
- Lessons (bugs parity found): JS closures see later reassignments (takeable/mine); JS reduce `s + a - b` is (s+a)-b, not
- Lesson (P6 UI): screens must never change the game. 1.4.7 getters fill values lazily (Strata.nobles on first read); a screen reading first changed the run. Screens/DayView now run inside `ReadScope.Enter()` and such getters compute without storing. Test PanelsDoNotChangeTheGame builds every panel daily for 120 days and compares with a run without screens. Screens are headless-testable (PanelTests presses buttons by text).
- More of the same found with the Diplomacy hub: evaluateProposal("peace") refreshed the war score (restored under ReadScope); Standing.powerScores is cached per MONTH, so a screen computing it first fixed the month's value early (not stored under ReadScope); Espionage.intelOf and Ai.fieldPower created entries in saved state (read-only under ReadScope). LateGameScreens test (IMPERIUM_LATE_SAVE=/tmp/prof/c100.json) builds every diplomacy screen for every realm/war/federation on a y100 save and compares the save before/after.
  s+(a-b) (+= changes rounding); V8 math is fdlibm (Core/JsMath.cs ports pow/exp/log/hypot/sin/cos bit-exactly, never use
  Math.Pow/Exp/Log/Cos/Sin/Atan2 in the sim); Js.Str must equal Number.prototype.toString (cache signatures use it);
  fields missing in JS saves must default like JS (Province.nobles = NaN); IdMap remove+re-add must not duplicate keys;
  history entries share live member lists (JS aliasing); govChanged is undefined (not 0) for starting realms.
- Save/load is NOT behaviour-neutral in 1.4.7 (and so in parity mode): PEACE_STATS (peacetime yield of occupied land,
  a JS WeakMap) is not saved, so AI peace valuations differ after a reload while land is occupied. Long comparisons
  must reload at the same days as the JS run (simulate.js reloads at every --chunk-years checkpoint). Normal mode
  should save it (2.0 deliberate change).

## Speed tooling (P5)
- `Imperium.Headless bench SAVE N [out]`: ms/day, slowest day after a 60-day warm-up with its phase split, GC counts.
  Run with `DOTNET_GCgen0size=0x1000000` (the game will set the same). Short benches leave monthly code at tier-0 JIT
  (it runs 12 times a year); measure month-start cost with a ReadyToRun publish
  (`dotnet publish -c Release -r linux-x64 --self-contained false -p:PublishReadyToRun=true -o DIR`) or 1000+ days.
- `IMP_PROF=1` turns on scoped timers (`using var __prof = Imperium.Core.Prof.S("name");` at the top of a function):
  incl/self ms per day and the slowest day's self times. Off by default (one static bool check).
- Memo rule: a cache must be keyed on everything it reads (map identity + OMap/NumMap.Version, IdMap.Version) or follow
  the JS cache's own staleness (per-day caches stay stale within the day, e.g. the living-character index).
- `micro SAVE` (Cli.cs) is a scratch micro-benchmark; `stab SAVE kid` prints a realm's stability rows.

## Module checklist (JS file -> C# file, status)

## Porting conventions (P2/P3, keep to these)
- One `static partial class` per JS module, PascalCase of the file name (wars.js -> `Wars`). Name clashes with state
  types: federation.js -> `FedRules`, characters.js -> `Chars`. Functions keep their JS names and argument order.
- A module may be ported in parts (Part 1 = what earlier modules needed); later parts go in the same file.
- `state.kingdoms[x]` where x may be null/-1 (barbarians) -> `state.K(x)`. Generic `{ok, reason, msg}` -> `Res`.
- Port whole JS files at a time; compile errors then list what is still missing.
- Parity: `node tools/js-bridge/step.mjs <1.4.7 root> <save> <out> econ|day N` vs `Imperium.Headless step <save> <out> econ|day N`,
  then `Imperium.Headless diff a b`. Economy phase: 0 differences over 400 days (2026-12-09).

## After parity (sim changes approved by Rajko, built once 2.0 parity is signed off)
- Heat fix (2.0.1).
- DONE in 2.0.3 (Core/Systems/Military/Reinforce.cs). Recruit into an army (approved 2026-12-10): units are raised at the nearest eligible recruiting province, need training time plus marching time to the army and travel as a visible column that enemies can intercept; cost +3% per day of travel (cap +30%); they arrive at 80% morale, recovering over a few weeks; in enemy land only when a supply path exists. The army panel already shows a disabled "Recruit into this army" button.
- Army-cap invariant breaches seen in 1.4.7 late saves (4 at y100: armies over count/size caps): investigate.
