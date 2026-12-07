// Determinism check (1.1 tech-debt pass): runs 3 fixed worlds for 3 years and prints a hash of the numeric state.
// Compare the output before and after a refactor; identical hashes mean identical game behaviour.
// Usage: node tools/dethash.mjs "$PWD"
const root = process.argv[2];
const { createGame } = await import(root + '/src/sim/newgame.js');
const { tick } = await import(root + '/src/sim/engine.js');
const { hashString } = await import(root + '/src/core/rng.js');
for (const [seed, cont, obs] of [['det-a', 0, true], ['det-b', 3, true], ['det-c', 2, false]]) {
  const s = createGame({ seed, numAI: 25, size: 'small', continents: cont, observer: obs }); s.manualBattles = false;
  for (let d = 0; d < 360 * 3; d++) tick(s);
  // numbers only (log texts excluded): resources, provinces, armies, fleets, wars, rng
  const num = JSON.stringify({ k: s.kingdoms.map((k) => [k.alive, k.res, k.provinces, k.techs, k.stability, k.legitimacy]), p: s.provinces.map((p) => [p.owner, p.controller, p.pop, p.nobles, p.buildings, p.happiness, p.garrison]), a: s.armies, f: s.fleets, w: s.wars.length, r: s.rngState });
  console.log(seed, s.day, hashString(num));
}
