// Generate src/Imperium.Core/Data/Constants.g.cs from data/constants-1.4.7.json.
// Every plain-data export of 1.4.7 becomes a typed C# static field of class C with the same name, so ported code
// reads `UNITS["militia"].att` or `ECON.treasuryMin` exactly as the JS did.
// Rules: number -> double; integer-valued everywhere -> still double (JS has one number type);
// all-number objects -> NumMap (ordered, missing = 0); objects of objects -> OMap<record> with a union record type;
// other objects -> a class; arrays of numbers/strings -> List; arrays of objects -> List<record>.
import fs from 'node:fs';
const [inFile, outFile] = process.argv.slice(2);
const all = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const seen = new Map(); const order = [];
for (const [mod, o] of Object.entries(all)) for (const [k, v] of Object.entries(o)) {
  const j = JSON.stringify(v);
  if (seen.has(k)) { if (seen.get(k).j !== j) { const nk = k + '_' + mod.replace(/[^A-Za-z]/g, '_').replace(/_js$/, ''); seen.set(nk, { j, v, mod }); order.push(nk); } continue; }
  seen.set(k, { j, v, mod }); order.push(k);
}
const types = []; let tn = 0;
// shape overrides by type hint (path): id-keyed tables with few keys, records of maps
const FORCE = { SHIPS: 'table', FAITH_IDENTITY: 'table', RELIGIONS: 'table', VASSAL_TYPES: 'table', WIND_levels: 'table', RIVER_LOOK: 'table', SEASON_FX: 'rec', SEASON_FX_food: 'omapnum', SEASON_FX_move: 'omapnum', SEASON_FX_attrition: 'omapnum' };
const isNum = (v) => typeof v === 'number'; const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const lit = (v) => { if (Number.isNaN(v)) return 'double.NaN'; if (v === Infinity) return 'double.PositiveInfinity'; if (v === -Infinity) return 'double.NegativeInfinity'; const s = String(v); return /[.eE]/.test(s) ? s : s + '.0'; };
const str = (s) => JSON.stringify(s);
const ident = (k) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? (['default', 'event', 'base', 'params', 'object', 'string', 'operator', 'fixed', 'checked', 'lock', 'in', 'out', 'ref', 'new', 'class', 'is', 'as', 'continue', 'break', 'case', 'do', 'for', 'if', 'else', 'return', 'static', 'const', 'public', 'private', 'internal', 'void', 'int', 'double', 'bool', 'char', 'long', 'float', 'decimal', 'byte', 'this', 'throw', 'try', 'catch', 'finally', 'switch', 'while', 'abstract', 'override', 'virtual', 'readonly', 'sizeof', 'typeof', 'implicit', 'explicit', 'extern', 'goto', 'namespace', 'using', 'null', 'true', 'false', 'unchecked', 'unsafe', 'volatile', 'delegate', 'enum', 'struct', 'interface', 'sealed', 'protected', 'short', 'ushort', 'uint', 'ulong', 'sbyte', 'stackalloc', 'foreach', 'event'].includes(k) ? '@' + k : k) : null;
// a "shape": describe the union type of a set of sample values
function shapeOf(samples, hint) {
  const xs = samples.filter((x) => x !== undefined);
  const nonNull = xs.filter((x) => x !== null);
  if (!nonNull.length) return { t: 'object', cs: 'object' };
  if (nonNull.every(isNum)) return { t: 'num', cs: 'double' };
  if (nonNull.every((x) => typeof x === 'string')) return { t: 'str', cs: 'string' };
  if (nonNull.every((x) => typeof x === 'boolean')) return { t: 'bool', cs: 'bool' };
  if (nonNull.every(Array.isArray)) {
    const flat = nonNull.flat();
    if (flat.length && !flat.every(isNum) && !flat.every((x) => typeof x === 'string') && flat.every((x) => isNum(x) || typeof x === 'string')) return { t: 'arr', inner: { t: 'mixed', cs: 'object' }, cs: 'List<object>' };
    const inner = shapeOf(nonNull.flat(), hint + 'Item');
    return { t: 'arr', inner, cs: `List<${inner.cs}>` };
  }
  if (nonNull.every(isObj)) {
    const force = FORCE[hint];
    if (force === 'omapnum') return { t: 'omap', inner: { t: 'nummap', cs: 'NumMap' }, cs: 'OMap<NumMap>' };
    if (force === 'table') { const rec = recordOf(nonNull.flatMap((o) => Object.values(o)), hint); return { t: 'table', rec, cs: `OMap<${rec.name}>` }; }
    if (force === 'rec') { const rec = recordOf(nonNull, hint); return { t: 'rec', rec, cs: rec.name }; }
    const vals = nonNull.flatMap((o) => Object.values(o));
    if (vals.length && vals.every(isNum)) return { t: 'nummap', cs: 'NumMap' };
    if (vals.length && vals.every((x) => typeof x === 'string')) return { t: 'omap', inner: { t: 'str', cs: 'string' }, cs: 'OMap<string>' };
    if (vals.length && vals.every((x) => typeof x === 'boolean')) return { t: 'omap', inner: { t: 'bool', cs: 'bool' }, cs: 'OMap<bool>' };
    const keysets = nonNull.map((o) => Object.keys(o).join(','));
    const allKeys = [...new Set(nonNull.flatMap((o) => Object.keys(o)))];
    const allIdent = allKeys.every((k) => ident(k) && !/^\d/.test(k));
    // table: object whose values are all objects with overlapping fields, and keys look like ids
    const valsObj = vals.length && vals.every((x) => isObj(x));
    if (valsObj && (allKeys.length > 3 || !allIdent) && nonNull.length === 1 && vals.every((o) => Object.values(o).length && Object.values(o).every(isNum))) return { t: 'omap', inner: { t: 'nummap', cs: 'NumMap' }, cs: 'OMap<NumMap>' };
    if (valsObj && (allKeys.length > 3 || !allIdent) && nonNull.length === 1 && hint !== '__noTable') {
      const rec = recordOf(vals, hint);
      return { t: 'table', rec, cs: `OMap<${rec.name}>` };
    }
    if (!allIdent) {
      const inner = shapeOf(vals, hint + 'V');
      return { t: 'omap', inner, cs: `OMap<${inner.cs}>` };
    }
    const rec = recordOf(nonNull, hint);
    return { t: 'rec', rec, cs: rec.name };
  }
  return { t: 'object', cs: 'object' };
}
function recordOf(objs, hint) {
  const name = (hint || 'R') + '_T'; const fields = [];
  const keys = [...new Set(objs.flatMap((o) => Object.keys(o)))];
  const rec = { name, fields };
  types.push(rec);
  for (const k of keys) {
    const samples = objs.map((o) => o[k]);
    const missing = samples.some((x) => x === undefined);
    const sh = shapeOf(samples, hint + '_' + k);
    fields.push({ k, sh, optional: missing });
  }
  return rec;
}
function valueExpr(v, sh) {
  if (v === undefined) return null;
  if (v === null) return 'null';
  switch (sh.t) {
    case 'num': return lit(v);
    case 'str': return str(v);
    case 'bool': return v ? 'true' : 'false';
    case 'arr': return `new() { ${v.map((x) => valueExpr(x, sh.inner) ?? 'default').join(', ')} }`;
    case 'nummap': return `NumMap.Of(${Object.entries(v).map(([k, x]) => `(${str(k)}, ${lit(x)})`).join(', ')})`;
    case 'table': return `new() { ${Object.entries(v).map(([k, x]) => `[${str(k)}] = ${valueExpr(x, { t: 'rec', rec: sh.rec })}`).join(', ')} }`;
    case 'omap': return `new() { ${Object.entries(v).map(([k, x]) => `[${str(k)}] = ${valueExpr(x, sh.inner)}`).join(', ')} }`;
    case 'rec': {
      const parts = [];
      for (const f of sh.rec.fields) { const e = valueExpr(v[f.k], f.sh); if (e !== null && e !== 'null') parts.push(`${ident(f.k)} = ${e}`); }
      return `new ${sh.rec.name}() { ${parts.join(', ')} }`;
    }
    case 'mixed': return typeof v === 'number' ? '(object)' + lit(v) : str(v);
    default: // mixed: number or [numbers] (e.g. mission days 30 or [180, 360]) boxed as object
      if (typeof v === 'number') return '(object)' + lit(v);
      if (Array.isArray(v) && v.every(isNum)) return `new List<double>() { ${v.map(lit).join(', ')} }`;
      if (typeof v === 'string') return str(v);
      return 'null';
  }
}
const fieldsOut = [];
for (const name of order) {
  const { v, mod } = seen.get(name);
  const sh = shapeOf([v], name);
  fieldsOut.push(`    /// <summary>${mod}</summary>\n    public static readonly ${sh.cs} ${name} = ${valueExpr(v, sh)};`);
}
const typeDecl = (r) => {
  const fs2 = r.fields.map((f) => {
    let cs = f.sh.cs;
    if (f.optional && cs === 'double') cs += '?';
    return `    public ${cs} ${ident(f.k)};`;
  });
  return `public sealed class ${r.name}\n{\n${fs2.join('\n')}\n}`;
};
const outText = `// <auto-generated> by tools/js-bridge/gen-constants.mjs from data/constants-1.4.7.json. Do not edit.
// Every plain-data export of IMPERIUM 1.4.7 (data tables and system constants), as typed C#.
#nullable disable
using Imperium.Core;
namespace Imperium.Data;

public static partial class C
{
${fieldsOut.join('\n')}
}

${types.map(typeDecl).join('\n\n')}
`;
fs.writeFileSync(outFile, outText);
console.log(order.length, 'constants,', types.length, 'record types,', outText.length, 'chars');
