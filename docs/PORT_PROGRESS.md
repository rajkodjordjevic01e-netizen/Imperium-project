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
- [ ] P5 speed (C# ~26-48 ms/day at y25-75 before optimisation; gate <=20 ms/day y150) + 3 seeds x 150y + checkpoint report

## Parity harness (how to check a change)
- `node tools/js-bridge/step.mjs /tmp/i147/imperium SAVE OUT day N` vs `Imperium.Headless step SAVE OUT day N`, then
  `DIFFTOL=0 Imperium.Headless diff A B` (DIFFTOL=0 = bit-exact; default 1e-9 hides ulp drift, do not trust it).
- Debug dumps (env): DBGK=kid exchequer options/actions + tax rows; DBGW=kid:target warValue parts; DBGD=kid danger rows;
  DBGP=1 militaryPower cache misses; DBGA=kid alliesOf cache; DBGC=1 coin pool flows. A patched JS copy with matching
  console.error dumps is easy to make (copy /tmp/i147 and add the same lines).
- Lessons (bugs parity found): JS closures see later reassignments (takeable/mine); JS reduce `s + a - b` is (s+a)-b, not
  s+(a-b) (+= changes rounding); V8 math is fdlibm (Core/JsMath.cs ports pow/exp/log/hypot/sin/cos bit-exactly, never use
  Math.Pow/Exp/Log/Cos/Sin/Atan2 in the sim); Js.Str must equal Number.prototype.toString (cache signatures use it);
  fields missing in JS saves must default like JS (Province.nobles = NaN); IdMap remove+re-add must not duplicate keys;
  history entries share live member lists (JS aliasing).

## Module checklist (JS file -> C# file, status)

## Porting conventions (P2/P3, keep to these)
- One `static partial class` per JS module, PascalCase of the file name (wars.js -> `Wars`). Name clashes with state
  types: federation.js -> `FedRules`, characters.js -> `Chars`. Functions keep their JS names and argument order.
- A module may be ported in parts (Part 1 = what earlier modules needed); later parts go in the same file.
- `state.kingdoms[x]` where x may be null/-1 (barbarians) -> `state.K(x)`. Generic `{ok, reason, msg}` -> `Res`.
- Port whole JS files at a time; compile errors then list what is still missing.
- Parity: `node tools/js-bridge/step.mjs <1.4.7 root> <save> <out> econ|day N` vs `Imperium.Headless step <save> <out> econ|day N`,
  then `Imperium.Headless diff a b`. Economy phase: 0 differences over 400 days (2026-12-09).
