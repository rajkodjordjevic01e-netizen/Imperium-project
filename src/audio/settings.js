// Options > Sound: master / effects / ambience volumes, mute, and a sound board to preview every sound.
import { h } from '../ui/dom.js';
import { section } from '../ui/common.js';
import { audio } from './game.js';
import { SOUNDS } from './sounds.js';

const GROUPS = [['ui.', 'Interface'], ['ev.', 'Events'], ['map.', 'World map'], ['b.', 'Battles'], ['loop.', 'Battle loops'], ['amb.', 'Ambience']];

export function audioSection() {
  if (!audio) return section('Sound', h('div', { class: 'small muted' }, 'Sound is not available in this browser.'));
  const s = audio.settings;
  const slider = (key, label, test) => {
    const val = h('span', { class: 'small muted', style: { width: '36px', textAlign: 'right' } }, Math.round(s[key] * 100) + '%');
    const inp = h('input', { type: 'range', min: 0, max: 100, value: Math.round(s[key] * 100), style: { flex: '1' },
      oninput: (e) => { audio.set(key, e.target.value / 100); val.textContent = e.target.value + '%'; },
      onchange: () => { audio.save(); if (test) audio.play(test); } });
    return h('div', { class: 'row', style: { gap: '8px', alignItems: 'center' } }, h('label', { style: { width: '90px' } }, label), inp, val);
  };
  const mute = h('label', { class: 'row', style: { color: 'var(--text)' } }, h('input', { type: 'checkbox', checked: !!s.muted, onchange: (e) => { audio.set('muted', e.target.checked); audio.save(); document.querySelector('.mute-btn')?.replaceChildren(e.target.checked ? '🔇' : '🔊'); } }), 'Mute all sound');
  let list = null;
  const board = h('details', null, h('summary', { class: 'small' }, 'Sound board: listen to every sound'),
    list = h('div', { class: 'small', style: { maxHeight: '260px', overflow: 'auto', marginTop: '6px' } }));
  board.addEventListener('toggle', () => {
    if (!board.open || list.childElementCount) return;
    for (const [pre, name] of GROUPS) {
      const ids = Object.keys(SOUNDS).filter((id) => id.startsWith(pre)); if (!ids.length) continue;
      list.append(h('div', { style: { marginTop: '4px', color: 'var(--gold)' } }, name),
        h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '4px' } }, ids.map((id) => h('button', { class: 'btn small', 'data-sfx': 'none', 'data-no-i18n': '', onclick: () => { if (SOUNDS[id].loop) { const on = !audio.loops.has(id); audio.loop(id, on ? 1 : 0, 0.5); } else audio.play(id); } }, id.slice(pre.length)))));
    }
    list.append(h('div', { class: 'muted', style: { marginTop: '6px' } }, 'Loops start and stop with a second click. All sounds are synthesized by the game itself.'));
  });
  return section('Sound', slider('master', 'Master', 'ev.chime'), slider('sfx', 'Effects', 'b.clash'), slider('amb', 'Ambience', null), mute,
    h('div', { class: 'small muted' }, 'No music, no voices. Sound pauses with the game and when the window is hidden.'), board);
}
