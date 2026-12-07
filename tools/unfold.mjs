// Dev tool (1.1 tech-debt pass): unfold dense one-line code into one statement per line.
// Only lines longer than LIMIT are touched. Splits at top-level `;` and expands statement blocks
// (`{` after `)`, `=>`, else, try, finally, do) whose body is on the same line. Strings, template
// literals, regexes and comments are respected. Behaviour is unchanged: only whitespace/newlines move.
// Usage: node tools/unfold.mjs [--limit 200] file...
import fs from 'node:fs';

const args = process.argv.slice(2);
let LIMIT = 200; const files = [];
for (let i = 0; i < args.length; i++) { if (args[i] === '--limit') LIMIT = +args[++i]; else files.push(args[i]); }

// Lex a line into tokens of kind: 'str' (string/template/regex/comment, opaque), 'open', 'close', 'semi', 'text'.
function lex(src) {
  const out = []; let i = 0; let text = '';
  const flush = () => { if (text) { out.push({ k: 'text', v: text }); text = ''; } };
  const prevSig = () => { const t = (text.trim() ? text : (out.length ? out[out.length - 1].v : '')).trimEnd(); return t.slice(-1); };
  const prevWord = () => { const t = (text.trim() ? text : (out.length ? out[out.length - 1].v : '')).trimEnd(); const m = /([A-Za-z_$]+)$/.exec(t); return m ? m[1] : ''; };
  while (i < src.length) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { flush(); out.push({ k: 'comment', v: src.slice(i) }); break; }
    if (c === '/' && src[i + 1] === '*') { flush(); const e = src.indexOf('*/', i + 2); if (e < 0) throw new Error('unterminated block comment'); out.push({ k: 'str', v: src.slice(i, e + 2) }); i = e + 2; continue; }
    if (c === '"' || c === "'") { flush(); let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; } if (j >= src.length) throw new Error('unterminated string'); out.push({ k: 'str', v: src.slice(i, j + 1) }); i = j + 1; continue; }
    if (c === '`') { flush(); const j = skipTemplate(src, i); out.push({ k: 'str', v: src.slice(i, j) }); i = j; continue; }
    if (c === '/') {
      const p = prevSig(), w = prevWord();
      const isRegex = p === '' || '(,=:[!&|?{};+-*%<>~^'.includes(p) || ['return', 'typeof', 'case', 'of', 'in', 'void', 'delete', 'throw'].includes(w);
      if (isRegex) { flush(); let j = i + 1, cls = false; while (j < src.length) { const d = src[j]; if (d === '\\') { j += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; j++; } if (j >= src.length) throw new Error('unterminated regex'); j++; while (/[a-z]/.test(src[j] || '')) j++; out.push({ k: 'str', v: src.slice(i, j) }); i = j; continue; }
    }
    if ('([{'.includes(c)) { flush(); out.push({ k: 'open', v: c }); i++; continue; }
    if (')]}'.includes(c)) { flush(); out.push({ k: 'close', v: c }); i++; continue; }
    if (c === ';') { flush(); out.push({ k: 'semi', v: c }); i++; continue; }
    text += c; i++;
  }
  flush(); return out;
}
function skipTemplate(src, i) {
  let j = i + 1;
  while (j < src.length) {
    const d = src[j];
    if (d === '\\') { j += 2; continue; }
    if (d === '`') return j + 1;
    if (d === '$' && src[j + 1] === '{') { let depth = 1; j += 2; while (j < src.length && depth) { const e = src[j]; if (e === '`') { j = skipTemplate(src, j); continue; } if (e === "'" || e === '"') { let q = j + 1; while (src[q] !== e) { if (src[q] === '\\') q++; q++; } j = q + 1; continue; } if (e === '{') depth++; else if (e === '}') depth--; j++; } continue; }
    j++;
  }
  throw new Error('unterminated template');
}
const str = (toks) => toks.map((t) => t.v).join('');
function matchIdx(toks, i) { let d = 0; for (let j = i; j < toks.length; j++) { if (toks[j].k === 'open') d++; else if (toks[j].k === 'close') { d--; if (d === 0) return j; } } return -1; }
function isBlockOpen(toks, i) {
  const before = str(toks.slice(Math.max(0, i - 3), i)).trimEnd();
  if (toks[i - 1]?.k === 'close' && toks[i - 1].v === ')') return true;
  if (toks[i - 1]?.k === 'text' && /^\s+$/.test(toks[i - 1].v) && toks[i - 2]?.k === 'close' && toks[i - 2].v === ')') return true;
  return /(=>|\belse|\btry|\bfinally|\bdo)$/.test(before);
}
function hasTopSemi(toks) { let d = 0; for (const t of toks) { if (t.k === 'open') d++; else if (t.k === 'close') d--; else if (t.k === 'semi' && d === 0) return true; } return false; }

// Format a token list as statements at `ind`, returning lines.
function fmt(toks, ind) {
  const lines = []; let cur = '';
  const push = () => { if (cur.trim()) lines.push(ind + cur.trim()); cur = ''; };
  let d = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'open' && t.v === '{' && d === 0 && isBlockOpen(toks, i)) {
      const j = matchIdx(toks, i);
      const inner = toks.slice(i + 1, j);
      if (j > 0 && hasTopSemi(inner)) {
        cur += '{'; push();
        lines.push(...fmt(inner, ind + '  '));
        cur = '}'; i = j;
        // "} else" / "} catch" continue on the same line; otherwise the statement ends here
        const rest = str(toks.slice(j + 1, j + 3)).trimStart();
        if (!/^(else|catch|finally|while|\)|,|;)/.test(rest)) push();
        continue;
      }
    }
    if (t.k === 'open') d++;
    if (t.k === 'close') d--;
    if (t.k === 'semi' && d === 0) { cur += ';'; push(); continue; }
    if (t.k === 'comment') { if (!cur.trim() && lines.length) { lines[lines.length - 1] += ' ' + t.v; } else { cur += t.v; } continue; }
    cur += t.v;
  }
  push();
  return lines;
}

let total = 0;
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8').split('\n'); const out = []; let changed = 0, inBlockComment = false;
  for (const line of src) {
    if (inBlockComment) { out.push(line); if (line.includes('*/')) inBlockComment = false; continue; }
    if (/^\s*\/\*/.test(line) && !line.includes('*/')) { inBlockComment = true; out.push(line); continue; }
    if (line.length <= LIMIT || /^\s*(\/\/|\*)/.test(line)) { out.push(line); continue; }
    try {
      const ind = /^\s*/.exec(line)[0];
      const toks = lex(line.slice(ind.length));
      const res = fmt(toks, ind);
      // safety: only whitespace may change
      const same = line.replace(/\s/g, '') === res.join('').replace(/\s/g, '');
      if (res.length > 1 && same) { out.push(...res); changed++; } else { out.push(line); if (!same) console.warn('skipped (would change code):', f, line.slice(0, 80)); }
    } catch { out.push(line); }
  }
  if (changed) { fs.writeFileSync(f, out.join('\n')); total += changed; console.log(f, changed); }
}
console.log('unfolded lines:', total);
