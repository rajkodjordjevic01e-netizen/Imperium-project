# Run Journal (1.4.5.2)

Every long headless run records itself, so a run is judged by reading one page instead of probing the game.
Tooling only: nothing in the game changes, and the journal is never part of a save (a test checks that a game with and
without the journal ends in the identical state).

## Running

    node tools/simulate.js --years 150 --seed r12 --ai 40 --size large --preset balanced --mode observer \
      --checkpoint 5 --journal-dir /mnt/project-files/imperium-sims/journal [--label "what changed"]

The journal is on by default (`--no-journal` turns it off; default folder `test-output/journal`). Chunked runs
(`--chunk-years`) carry the journal in the checkpoint and flush its files at every checkpoint.

Compare any two finished runs without rerunning: `node tools/journal-compare.mjs <journal dir> 3 5`.

## What a run writes (`<journal dir>/run-NNN_<version>_<seed>_<years>y/`)

| File | Contents |
|---|---|
| params.json | Every balance number in force: each exported UPPER_CASE constant in src (not UI or translations), flattened to numeric leaves, plus a hash. Found automatically. |
| yearly.jsonl | One row per year: every registered metric. Realm metrics as min / median / max; world metrics as one number or a small map. |
| decades.json | Every 10 years: a full per-realm table of all realm metrics. |
| events.jsonl | Notable chronicle events (wars with goal, casus belli and AI aim; conquests, falls, rebellions, broken treaties, governments, coalitions...) with their text. |
| health.json | Each check's latest value, worst status, samples per status, first amber and first red (year, day, where). |
| summary.json | Verdict, red and amber lists, speed, event counts. |
| report.md | The one page to read: verdict, health table, 5 biggest shifts against the previous run, changed parameters, key numbers at y10/25/50/75/100/150, events per 25 years. |

`index.json` lists every run with its number, version, seed, parameter hash and verdict. The report compares against the
latest finished run with the same world settings.

## Adding a system

Write `src/<system>/journal-metrics.js` calling `registerMetrics('<system>', [...])` and import it in
`src/dev/journal/metrics.js`. Its numbers are in params.json automatically if they are exported UPPER_CASE constants.
Health targets live in `src/data/journal-targets.js` (`TARGETS_STATUS` says whether Rajko approved them).
