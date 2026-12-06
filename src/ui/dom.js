// Tiny DOM helpers: h() element builder, tooltip system, modals, toasts.
export function h(tag, attrs, ...kids) {
  const el = tag.startsWith('svg:') ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4)) : document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'tip') { el.dataset.tip = typeof v === 'function' ? '' : v; if (typeof v === 'function') el._tip = v; }
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
export const frag = (...kids) => { const f = document.createDocumentFragment(); for (const c of kids.flat(Infinity)) if (c != null && c !== false) f.append(c instanceof Node ? c : document.createTextNode(String(c))); return f; };
export function svgIcon(markup, cls = '') { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); if (cls) s.setAttribute('class', cls); s.innerHTML = markup; return s; }

// ---- tooltips (data-tip text or el._tip() returning html/node)
let tipEl = null;
export function initTooltips() {
  tipEl = h('div', { class: 'tooltip', style: { display: 'none' } }); document.body.append(tipEl);
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tipEl.style.display = 'none'; return; }
    const content = t._tip ? t._tip() : t.dataset.tip;
    if (!content) { tipEl.style.display = 'none'; return; }
    tipEl.innerHTML = ''; if (content instanceof Node) tipEl.append(content); else tipEl.innerHTML = content;
    tipEl.style.display = 'block'; place(e);
  });
  document.addEventListener('mousemove', (e) => { if (tipEl.style.display === 'block') place(e); });
}
function place(e) {
  const r = tipEl.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 4) x = e.clientX - r.width - 10;
  if (y + r.height > innerHeight - 4) y = e.clientY - r.height - 10;
  tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
}
export function hideTip() { if (tipEl) tipEl.style.display = 'none'; }

// ---- modal dialogs
export function modal(content, { onClose, closable = true } = {}) {
  const back = h('div', { class: 'modal-back' });
  const box = h('div', { class: 'modal' }, content);
  back.append(box);
  const close = () => { back.remove(); onClose && onClose(); };
  if (closable) back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  document.body.append(back);
  return { close, box };
}
export function confirmDialog(title, text, okLabel = 'Confirm', danger = false) {
  return new Promise((res) => {
    let m;
    const body = h('div', null, h('h2', null, title), h('p', null, text),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } },
        h('button', { class: 'btn', onclick: () => { m.close(); res(false); } }, 'Cancel'),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { m.close(); res(true); } }, okLabel)));
    m = modal(body, { onClose: () => res(false) });
  });
}
export function promptDialog(title, label, value = '') {
  return new Promise((res) => {
    let m; const inp = h('input', { value, style: { width: '100%' } });
    const body = h('div', null, h('h2', null, title), h('label', null, label), inp,
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '14px' } },
        h('button', { class: 'btn', onclick: () => { m.close(); res(null); } }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: () => { m.close(); res(inp.value); } }, 'OK')));
    m = modal(body, { onClose: () => res(null) }); setTimeout(() => inp.focus(), 10);
  });
}
// ---- toasts
let toastBox = null;
export function toast(text, kind = 'info', onClick) {
  if (!toastBox || !toastBox.isConnected) return;
  const t = h('div', { class: 'toast ' + kind, onclick: () => { onClick && onClick(); t.remove(); } }, text);
  toastBox.append(t);
  while (toastBox.children.length > 6) toastBox.firstChild.remove();
  setTimeout(() => t.remove(), kind === 'major' ? 9000 : 6000);
}
export function setToastBox(el) { toastBox = el; }
