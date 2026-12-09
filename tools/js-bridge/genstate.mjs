// Infer the 1.4.7 state tree from saves and emit C# state classes (one-time scaffold; hand-maintained afterwards).
// usage: node genstate.mjs <root> <out.cs> saves...
import fs from 'node:fs';
const [root, outFile, ...files] = process.argv.slice(2);
const { deserialize } = await import(root + '/src/persistence/save.js');
const node = () => ({ types: new Set(), kids: new Map(), item: null, map: null, n: 0, strMap: false, keyCount: new Map() });
const ROOT = node();
const mapKey = (k) => /^-?\d+$/.test(k) || /[|:,>]/.test(k) || /^h\d+$/.test(k) || /^-?\d+[a-z_]/.test(k);
function walk(v, nd) {
  nd.n++;
  const t = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
  nd.types.add(t === 'number' ? (Number.isInteger(v) ? 'int' : 'num') : t);
  if (t === 'array') { for (const x of v) walk(x, nd.item || (nd.item = node())); return; }
  if (t === 'object') {
    const ks = Object.keys(v);
    if (ks.length && ks.every(mapKey)) { nd.types.add('idmap'); if (!ks.every((k) => /^-?\d+$/.test(k))) nd.strMap = true; for (const k of ks) walk(v[k], nd.map || (nd.map = node())); return; }
    for (const k of ks) { nd.keyCount.set(k, (nd.keyCount.get(k) || 0) + 1); let c = nd.kids.get(k); if (!c) nd.kids.set(k, c = node()); walk(v[k], c); }
  }
}
for (const f of files) { const raw = JSON.parse(fs.readFileSync(f, 'utf8')); walk(deserialize(raw.save), ROOT); }

// ---- naming hints: path -> class name, or a forced C# type
const CLASS = {
  '$': 'World', '$.provinces[]': 'Province', '$.kingdoms[]': 'Kingdom', '$.chars{}': 'Character', '$.armies{}': 'Army', '$.fleets{}': 'Fleet',
  '$.wars[]': 'War', '$.treaties[]': 'Treaty', '$.federations[]': 'Federation', '$.coalitions[]': 'Coalition', '$.houses{}': 'House', '$.claims[]': 'Claim',
  '$.tribes[]': 'Tribe', '$.kingdoms[].mind': 'Mind', '$.market': 'MarketState', '$.provinces[].neighbors[]': 'Neighbor', '$.map': 'WorldMap',
  '$.settings': 'Settings', '$.preset': 'Preset', '$.coin': 'CoinBook', '$.relations{}': 'Relation', '$.kingdoms[].mind.plan': 'Plan', '$.stats': 'WorldStats',
  '$.events': 'EventsState', '$.reports[]': 'BattleReport', '$.history[]': 'HistoryEntry', '$.notes[]': 'Note', '$.pending[]': 'Pending',
  '$.provinces[].camp': 'Camp', '$.kingdoms[].research.civil': 'ResearchSlot', '$.kingdoms[].research.military': 'ResearchSlot', '$.chars{}.post': 'Post',
  '$.kingdoms[].flag': 'Flag', '$.federations[].vault': 'Vault', '$.federations[].votes[]': 'FedVote', '$.kingdoms[].spyMissions[]': 'SpyMission',
  '$.kingdoms[].mind.memory': 'MindMemory', '$.kingdoms[].mind.pers': 'Personality', '$.kingdoms[].stats': 'KingdomStats', '$.provinces[].stats': 'ProvinceStats',
};
const FORCE = { // path -> C# type
  '$.kingdoms[].stats.prod': 'NumMap', '$.provinces[].stats.prod': 'NumMap', '$.provinces[].stats.consumption': 'NumMap',
  '$.market.goods': 'OMap<MarketGood>', '$.kingdoms[].mind.knobs': 'NumMap', '$.kingdoms[].mind.pers': 'NumMap',
};
const ID_FIELD = /^(id|a|b|by|from|to|owner|controller|loc|capital|home|target|leader|pid|kid|holder|armyId|general|admiral|spouse|father|mother|rival|overlord|rebelOf|regent|spymaster|tribe|siegeOf|fed|warband|kingdomId|rulerId|headId|char|attLeader|defLeader|winner|loser|about|playerId|president|heir|army|fleet|governor|baron|actor|victim|subject|lord|founder|suzerain|vassal)$/;
const ID_ARRAY = /^(members|provinces|children|coreOf|path|att|def|greatPowers|envoyJobs|hot|neighbors|sea|allies)$/;
const classes = new Map(); // name -> fields map (merge same-named)
const csName = (k) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? (['default', 'event', 'base', 'params', 'object', 'string', 'operator', 'fixed', 'checked', 'lock', 'in', 'out', 'ref', 'new', 'class', 'is', 'as', 'do', 'for', 'if', 'else', 'return', 'static', 'const', 'void', 'int', 'double', 'bool', 'char', 'long', 'this', 'switch', 'while', 'readonly', 'namespace', 'using', 'null', 'true', 'false', 'enum', 'struct', 'interface', 'short', 'uint', 'goto', 'case', 'break', 'continue', 'throw', 'try', 'catch', 'finally', 'delegate', 'decimal', 'float', 'byte', 'sbyte', 'ulong', 'ushort', 'object', 'implicit', 'explicit', 'extern', 'volatile', 'unsafe', 'internal', 'public', 'private', 'protected', 'virtual', 'override', 'abstract', 'sealed', 'typeof', 'sizeof', 'stackalloc', 'checked', 'unchecked', 'foreach', 'params', 'out', 'is', 'lock'].includes(k) ? '@' + k : k) : null;
const pascal = (s) => s.replace(/(^|[_.\[\]{}$])+([a-z])/g, (_, a, c) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '');
function typeOf(nd, path, key) {
  if (FORCE[path]) return FORCE[path];
  const ts = [...nd.types].filter((t) => t !== 'null');
  const nullable = nd.types.has('null');
  if (!ts.length) return 'object';
  if (ts.includes('idmap')) {
    const inner = nd.map ? typeOf(nd.map, path + '{}', null) : 'object';
    return nd.strMap ? `OMap<${inner}>` : `IdMap<${inner}>`;
  }
  if (ts.every((t) => t === 'int' || t === 'num')) {
    if (key && ID_FIELD.test(key) && ts.every((t) => t === 'int')) return nullable ? 'int?' : 'int';
    if (key && /Id$/.test(key) && ts.every((t) => t === 'int')) return nullable ? 'int?' : 'int';
    return nullable ? 'double?' : 'double';
  }
  if (ts.every((t) => t === 'string')) return 'string';
  if (ts.every((t) => t === 'boolean')) return nullable ? 'bool?' : 'bool';
  if (ts.every((t) => t === 'array')) {
    if (!nd.item) return 'List<object>';
    const it = nd.item; const its = [...it.types].filter((t) => t !== 'null');
    if (its.every((t) => t === 'int') && key && ID_ARRAY.test(key)) return 'List<int>';
    return `List<${typeOf(it, path + '[]', null)}>`;
  }
  if (ts.every((t) => t === 'object')) {
    // all-number objects -> NumMap
    const kids = [...nd.kids.values()];
    if (kids.length && kids.every((c) => [...c.types].every((t) => t === 'int' || t === 'num'))) return 'NumMap';
    if (!kids.length) return 'JsObj';
    const name = CLASS[path] || pascal(path.replace(/^\$\.?/, '')) ;
    defineClass(name, nd, path);
    return name;
  }
  return 'object';
}
function defineClass(name, nd, path) {
  let fields = classes.get(name);
  if (!fields) classes.set(name, fields = new Map());
  for (const [k, c] of nd.kids) {
    if (!csName(k)) continue;
    const t = typeOf(c, path + '.' + k, k);
    if (!fields.has(k)) fields.set(k, t);
  }
}
defineClass('World', ROOT, '$');
let out = `// Scaffolded from 1.4.7 saves by genstate.mjs, then maintained by hand. Field names mirror the 1.4.7 save format
// so the importer and the parity diff map one to one.
#nullable disable
using System.Text.Json;
using System.Text.Json.Serialization;
using Imperium.Core;
namespace Imperium.Sim;
`;
for (const [name, fields] of classes) {
  out += `\npublic sealed partial class ${name}\n{\n`;
  for (const [k, t] of fields) out += `    public ${t} ${csName(k)};\n`;
  out += `    [JsonExtensionData] public Dictionary<string, JsonElement> extra;\n}\n`;
}
fs.writeFileSync(outFile, out);
console.log(classes.size, 'classes');
