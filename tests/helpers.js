import { createGame } from '../src/sim/newgame.js';
export function smallGame(extra = {}) { return createGame({ seed: 'unit-test', size: 'small', numAI: 12, ...extra }); }
export const player = (s) => s.kingdoms[s.playerId];
export const capital = (s, k) => s.provinces[k.capital];
