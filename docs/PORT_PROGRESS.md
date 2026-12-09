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
- [ ] P1b engine tick skeleton, modifiers, calendar, history
- [ ] P2 economy ... (see checklist below)

## Module checklist (JS file -> C# file, status)

## Porting conventions (P2/P3, keep to these)
- One `static partial class` per JS module, PascalCase of the file name (wars.js -> `Wars`). Name clashes with state
  types: federation.js -> `FedRules`, characters.js -> `Chars`. Functions keep their JS names and argument order.
- A module may be ported in parts (Part 1 = what earlier modules needed); later parts go in the same file.
- `state.kingdoms[x]` where x may be null/-1 (barbarians) -> `state.K(x)`. Generic `{ok, reason, msg}` -> `Res`.
- Port whole JS files at a time; compile errors then list what is still missing.
- Parity: `node tools/js-bridge/step.mjs <1.4.7 root> <save> <out> econ|day N` vs `Imperium.Headless step <save> <out> econ|day N`,
  then `Imperium.Headless diff a b`. Economy phase: 0 differences over 400 days (2026-12-09).
