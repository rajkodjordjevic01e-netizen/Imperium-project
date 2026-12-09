// Registry of full-screen panels: id -> { title, render(app, arg), headerExtra? }
import { realm, economy, government } from './realm.js';
import { nobles, ledger } from './nobles.js';
import { build, research } from './build.js';
import { military, battles, report } from './military.js';
import { diplomacy, kingdom, war, vassals, espionage } from './diplomacy.js';
import { market } from './market.js';
import { federation } from './federation.js';
import { dynasty } from './dynasty.js';
import { cultures } from './cultures.js';
import { rankings_, history, log, saves, settings, help } from './world.js';

export const SCREENS = { realm, cultures, economy, government, nobles, ledger, build, research, military, battles, report, diplomacy, kingdom, war, vassals, federation, espionage, market, dynasty, rankings: rankings_, history, log, saves, settings, help };
