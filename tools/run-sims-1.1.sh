#!/bin/sh
# 1.1 release sims: 10 campaigns x 50 years, varied seeds, presets, sizes, continents and modes.
# Each run checkpoints every 5 years; re-running this script resumes unfinished runs.
OUT=docs/sim-results/1.1
run() { # args passed to simulate.js; loops while the run stops at a checkpoint (exit 3)
  while :; do node tools/simulate.js --years 50 --out $OUT --checkpoint 5 "$@" > "$OUT/log-$2.txt" 2>&1; rc=$?; [ $rc -ne 3 ] && break; done
  echo "done $2 rc=$rc"
}
cat <<'LIST' | xargs -P 3 -L 1 sh -c 'run() { while :; do node tools/simulate.js --years 50 --out docs/sim-results/1.1 --checkpoint 5 "$@" > "docs/sim-results/1.1/log-$2.txt" 2>&1; rc=$?; [ $rc -ne 3 ] && break; done; echo "done $2 rc=$rc"; }; run "$@"' _
--seed s50-a --size medium --preset balanced --mode observer
--seed s50-b --size medium --preset rich --mode observer
--seed s50-c --size medium --preset militarized --mode observer
--seed s50-d --size medium --preset fragmented --mode observer
--seed s50-e --size medium --preset balanced --continents 3 --mode observer
--seed s50-f --size large --ai 50 --preset balanced --continents 2 --mode observer
--seed s50-g --size small --ai 20 --preset balanced --mode observer
--seed s50-h --size medium --preset balanced --continents 5 --mode observer
--seed s50-i --size medium --preset balanced --mode passive
--seed s50-j --size medium --preset balanced --mode auto
LIST
