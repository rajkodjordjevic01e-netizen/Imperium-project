import { createGame } from '../src/sim/newgame.js';
import { tick } from '../src/sim/engine.js';
import { TAX_LEVELS } from '../src/data/politics.js';
const days = +(process.argv[2] || 360);
const s = createGame({ seed: process.argv[3] || 'test1', numAI: 40, observer: true });
const snap = () => s.kingdoms.filter(k => k.alive).slice(0, 6).map(k => `${k.short.padEnd(12)} ${k.personality.padEnd(12)} prov ${k.provinces.length} pop ${Math.round(k.stats.pop)} hap ${Math.round(k.stats.happiness)} stab ${Math.round(k.stability)} tax ${k.taxLevel} gold ${Math.round(k.res.gold)} food ${Math.round(k.res.food)} w ${Math.round(k.res.wood)} s ${Math.round(k.res.stone)} i ${Math.round(k.res.iron)} net g ${Math.round(k.lastNet?.gold)} f ${Math.round(k.lastNet?.food)} sold ${k.stats.soldiers} gar ${k.stats.garrison} unemp ${Math.round(k.stats.unemployed)} techs ${Object.values(k.techs).reduce((a,b)=>a+b,0)} mode ${k.ai?.mode}`).join('\n');
for (let i = 0; i < days; i++) { tick(s); if (s.day % 180 === 0) console.log('--- day', s.day, '\n' + snap()); }
const k = s.kingdoms.find(k=>k.alive);
console.log('buildings of', k.short, JSON.stringify(s.provinces[k.capital].buildings));
console.log('activity', k.activity.slice(-8).map(a=>a.text+' | '+a.reason).join('\n'));
console.log('market', JSON.stringify(Object.fromEntries(Object.entries(s.market.goods).map(([g,d])=>[g, [Math.round(d.price*100)/100, Math.round(d.stock), Math.round(d.eq)]]))));
