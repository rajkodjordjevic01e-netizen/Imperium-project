import { LANGS, setLang, currentLang } from '../../i18n/i18n.js';
// Rankings, world chronicle, notifications log, save/load, settings and the in-game guide.
import { audioSection } from '../../audio/settings.js';
import { knowsKingdom } from '../../intel/fog.js';
import { h, confirmDialog, promptDialog, toast } from '../dom.js';
import { kchip, section, kv, nice } from '../common.js';
import { fmtNum, fmtDate } from '../../core/util.js';
import { rankings, VICTORIES } from '../../sim/victory.js';
import { saveToSlot, listSlots, loadSlot, deleteSlot, exportFile, importFile } from '../storage.js';
import { DIFFICULTY, PRESETS } from '../../data/politics.js';
import { lineChart } from './charts.js';

let rankKey = 'score';
export const rankings_ = {
  title: 'World Rankings',
  render(app) {
    const s = app.state; const all = rankings(s); const rows = all.filter((r) => knowsKingdom(s, r.id)); // fog of war: only realms you have met
    const cols = [['score', 'Score'], ['power', 'Military power'], ['income', 'Gold/month'], ['pop', 'Population'], ['provinces', 'Provinces'], ['tech', 'Tech levels'], ['prestige', 'Prestige'], ['vassals', 'Vassals']];
    rows.sort((a, b) => b[rankKey] - a[rankKey]);
    const tbl = h('table', { class: 'tbl' }, h('tr', null, h('th', null, '#'), h('th', null, 'Realm'), cols.map(([k, l]) => h('th', { style: { cursor: 'pointer' }, onclick: () => { rankKey = k; app.renderScreen(); } }, l + (rankKey === k ? ' ▼' : '')))));
    rows.forEach((r, i) => tbl.append(h('tr', { class: 'click' + (r.id === s.playerId ? ' me' : ''), onclick: () => app.openScreen('kingdom', r.id) }, h('td', null, i + 1), h('td', null, kchip(app, r.id)), cols.map(([k]) => h('td', null, fmtNum(k === 'income' ? r[k] * 30 : r[k]))))));
    const root = h('div', null, h('div', { class: 'small muted' }, 'Public rankings, as the chroniclers of the world estimate them. Score combines power, income, population, land, technology, prestige and vassals.' + (all.length > rows.length ? ` ${all.length - rows.length} realms you have not met are not listed.` : '')), tbl);
    const ys = s.stats.yearly;
    if (ys.length >= 2) root.append(h('div', { class: 'cols', style: { marginTop: '12px' } }, section('Surviving realms by year', lineChart(ys.map((y) => [y.year, y.alive]))), section('Active wars by year', lineChart(ys.map((y) => [y.year, y.activeWars]), { color: '#c0503c' }))));
    if (s.victory.achieved.length) root.append(section('Victories', s.victory.achieved.map((v) => h('div', null, `${fmtDate(v.day)} — ${VICTORIES[v.type].name}`))));
    return root;
  },
};

const hist = { imp: 2, mine: false, q: '' };
export const history = {
  title: 'World Chronicle',
  headerExtra(app) {
    const q = h('input', { placeholder: 'Search…', value: hist.q, onchange: () => { hist.q = q.value; app.renderScreen(); } });
    return h('div', { class: 'row' }, h('div', { class: 'choice' }, [[3, 'Major'], [2, 'Notable'], [1, 'All']].map(([v, l]) => h('button', { class: 'btn small' + (hist.imp === v ? ' active' : ''), onclick: () => { hist.imp = v; app.renderScreen(); } }, l))),
      app.me ? h('label', { class: 'row', style: { color: 'var(--text)' } }, h('input', { type: 'checkbox', checked: hist.mine, onchange: (e) => { hist.mine = e.target.checked; app.renderScreen(); } }), 'My realm') : null, q);
  },
  render(app) {
    const s = app.state; const q = hist.q.toLowerCase();
    const list = s.history.filter((e) => e.imp >= hist.imp && (!hist.mine || e.k?.includes(s.playerId)) && (!q || e.text.toLowerCase().includes(q))).slice(-600).reverse();
    const root = h('div');
    let year = null;
    for (const e of list) {
      const y = fmtDate(e.day).split(' ').pop();
      if (y !== year) { year = y; root.append(h('h3', { style: { marginTop: '10px' } }, 'Year ' + y)); }
      root.append(h('div', { class: 'row small', style: { padding: '2px 0', cursor: e.x?.report ? 'pointer' : 'default' }, onclick: () => { if (e.x?.report) app.openScreen('report', e.x.report); else if (e.x?.war) app.openScreen('war', e.x.war); } },
        h('span', { class: 'muted nowrap', style: { width: '110px' } }, fmtDate(e.day)), h('span', { class: 'pill' }, e.type), h('span', { class: 'grow', style: { fontWeight: e.imp >= 3 ? '600' : 'normal' } }, e.text)));
    }
    if (!list.length) root.append(h('div', { class: 'muted' }, 'Nothing recorded.'));
    return root;
  },
};

let logKind = 'all';
export const log = {
  title: 'Event Log',
  headerExtra(app) {
    return h('div', { class: 'row' }, h('div', { class: 'choice' }, [['all', 'All'], ['major', 'Major'], ['warning', 'Warnings'], ['diplomacy', 'Diplomacy'], ['build', 'Construction'], ['research', 'Research']].map(([k, l]) => h('button', { class: 'btn small' + (logKind === k ? ' active' : ''), onclick: () => { logKind = k; app.renderScreen(); } }, l))),
      h('button', { class: 'btn small', onclick: () => { for (const n of app.state.notes) n.read = true; app.refreshAll(); } }, 'Mark all read'));
  },
  render(app) {
    const s = app.state;
    const list = s.notes.filter((n) => logKind === 'all' || n.kind === logKind).slice().reverse();
    const root = h('div');
    for (const n of list) root.append(h('div', { class: 'row card tight', style: { opacity: n.read ? 0.7 : 1, borderLeft: `3px solid ${{ major: '#e06a4a', warning: '#e0a040', diplomacy: '#5b8fc4', build: '#6fa356', research: '#6fa356' }[n.kind] || '#d4a94a'}`, cursor: n.data?.pid != null ? 'pointer' : 'default' }, onclick: () => { n.read = true; if (n.data?.pid != null) { app.closeScreen(); app.focusProvince(n.data.pid); } else app.refreshAll(); } },
      h('span', { class: 'muted small nowrap' }, fmtDate(n.day)), h('span', { class: 'grow' }, n.text)));
    if (!list.length) root.append(h('div', { class: 'muted' }, 'No messages.'));
    setTimeout(() => { let ch = false; for (const n of list.slice(0, 50)) if (!n.read) { n.read = true; ch = true; } if (ch) app.updateBadges(); }, 1500);
    return root;
  },
};

export const saves = {
  title: 'Save / Load',
  render(app) {
    const s = app.state;
    const root = h('div', { class: 'cols' });
    const listBox = h('div', null, h('div', { class: 'muted' }, 'Reading saves…'));
    const draw = async () => {
      let slots; try { slots = await listSlots(); } catch (e) { listBox.innerHTML = ''; listBox.append(h('div', { class: 'bad' }, 'Browser storage unavailable: ' + e.message + '. Use Export instead.')); return; }
      listBox.innerHTML = '';
      if (!slots.length) listBox.append(h('div', { class: 'muted' }, 'No saves yet.'));
      for (const m of slots) listBox.append(h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', null, m.label), h('div', { class: 'small muted' }, `${m.realm} · ${m.date} · ${new Date(m.savedAt).toLocaleString()} · ${fmtNum(m.size / 1024)} KB`)),
        h('button', { class: 'btn small', onclick: async () => { try { await saveToSlot(s, m.slot, m.label); toast('Saved.', 'info'); draw(); } catch (e) { toast('Save failed: ' + e.message, 'warning'); } } }, 'Overwrite'),
        h('button', { class: 'btn small primary', onclick: async () => { if (!(await confirmDialog('Load this save?', 'Unsaved progress will be lost.', 'Load'))) return; try { app.start(await loadSlot(m.slot)); toast('Game loaded.', 'info'); } catch (e) { toast('Load failed: ' + e.message, 'warning'); } } }, 'Load'),
        h('button', { class: 'btn small danger', onclick: async () => { if (await confirmDialog('Delete save?', `"${m.label}" will be deleted.`, 'Delete', true)) { await deleteSlot(m.slot); draw(); } } }, '✕')));
    };
    draw();
    root.append(h('div', null, h('h3', null, 'Saved games'), listBox));
    root.append(h('div', null,
      section('Save', h('button', { class: 'btn primary', onclick: async () => { const name = await promptDialog('Save game', 'Name', `${app.me?.name || 'Observer'} — ${fmtDate(s.day)}`); if (!name) return; try { await saveToSlot(s, 'manual-' + Date.now(), name); toast('Game saved.', 'info'); draw(); } catch (e) { toast('Save failed: ' + e.message, 'warning'); } } }, 'Save to new slot'),
        h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Saves are stored in this browser (IndexedDB), compressed, with a checksum and a version number so older saves can be upgraded. Writes are atomic: a failed save never destroys the previous one.')),
      section('Files', h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => exportFile(s) }, 'Export to file'), h('button', { class: 'btn', onclick: async () => { try { const st = await importFile(); app.start(st); toast('Save imported.', 'info'); } catch (e) { toast('Import failed: ' + e.message, 'warning'); } } }, 'Import from file')),
        h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Exported files are plain JSON and can be moved between computers.')),
      section('Autosave', h('div', { class: 'small' }, app.prefs.autosaveMonths > 0 ? `Every ${app.prefs.autosaveMonths} months into three rotating slots.` : 'Disabled.'), h('button', { class: 'btn small', onclick: () => app.openScreen('settings') }, 'Change'))));
    return root;
  },
};

export const settings = {
  title: 'Settings',
  render(app) {
    const s = app.state, p = app.prefs;
    const chk = (key, label) => h('label', { class: 'row', style: { color: 'var(--text)' } }, h('input', { type: 'checkbox', checked: !!p[key], onchange: (e) => { p[key] = e.target.checked; app.savePrefs(); if (key === 'askBattles' && app.state) app.state.manualBattles = app.state.playerId != null && p.askBattles; } }), label);
    const auto = h('select', { onchange: (e) => { p.autosaveMonths = +e.target.value; app.savePrefs(); } }, [0, 1, 3, 6, 12].map((m) => h('option', { value: m, selected: p.autosaveMonths === m }, m ? `Every ${m} month${m > 1 ? 's' : ''}` : 'Off')));
    const me = app.me;
    return h('div', { class: 'cols' },
      h('div', null, section('Game', h('div', { class: 'field' }, h('label', null, 'Language'), h('select', { 'data-no-i18n': '', onchange: (e) => { setLang(e.target.value); app.refreshAll(); } }, Object.entries(LANGS).map(([id, n]) => h('option', { value: id, selected: currentLang() === id }, n)))), h('div', { class: 'field' }, h('label', null, 'Autosave'), auto), chk('pauseOnEvents', 'Pause and show decisions when they arrive'), chk('pauseOnWar', 'Pause when war is declared'), chk('pauseOnResearch', 'Pause when research is complete'), chk('askBattles', 'Ask "Auto-resolve or Manual" before my battles'), chk('edgeLabels', 'Show province names when zoomed in'),
          h('div', { class: 'field' }, h('label', null, 'Battle colours'), h('select', { onchange: (e) => { p.battleColors = e.target.value; app.savePrefs(); } }, h('option', { value: 'side', selected: p.battleColors !== 'flag' }, 'Friend / foe: you blue, enemy red'), h('option', { value: 'flag', selected: p.battleColors === 'flag' }, 'Flag colours of each realm')))),
        audioSection(),
        me ? section('Delegation', h('label', { class: 'row', style: { color: 'var(--text)' } }, h('input', { type: 'checkbox', checked: !!me.autoManage, onchange: (e) => { me.autoManage = e.target.checked; app.refreshAll(); } }), 'Let advisors run the realm (the AI plays your kingdom; diplomatic proposals are answered automatically)')) : null,
        section('Controls', h('div', { class: 'small' }, 'Space: pause/resume · 1–4: speed · Shift+1…0: map modes · Esc: close panel · K/E/B/R/M/D/T/Y/L/H: screens · drag to pan · wheel to zoom · left-click to select · right-click to move the selected army or fleet, or open the province menu when nothing is selected · double-click a province to view its settlement.'))),
      h('div', null, section('This campaign', kv('Seed', s.seed, 'World', `${nice(s.settings.size)}, ${PRESETS[s.settings.preset]?.name || s.settings.preset}`, 'Realms at start', s.settings.numAI + 1, 'Difficulty', DIFFICULTY[s.settings.difficulty].name, 'AI aggression', '×' + s.settings.aggression, 'Save format version', s.version)),
        section('About', h('div', { class: 'small' }, 'Imperium is an original single-player grand strategy game. It runs entirely in your browser with no network connection and no accounts. Its sound effects and ambience are synthesized by the game itself.'))));
  },
};

export const help = {
  title: 'How to Play',
  render() {
    const p = (...t) => h('p', null, ...t);
    return h('div', { class: 'cols' },
      h('div', null,
        section('Your goal', p('Lead your realm from a handful of provinces to dominance over a continent shared with dozens of rival kingdoms. Each rival is run by an AI with its own personality, economy, armies and memory of how you treated it. Win by military supremacy, economic dominance, a diplomatic hegemony, a territorial empire, or an enduring dynasty; the campaign continues after a victory.')),
        section('Time', p('The game runs in days. Press Space to pause or resume, and 1–4 to change speed. The game pauses itself when a decision needs you.')),
        section('Economy', p('People live in provinces and work in Farms, Lumber Mills, Quarries, Iron Mines and Markets. Workers produce resources, and taxes are taken from their work. Build Houses for more people, Warehouses for storage, and keep food positive or the people starve. High taxes and overcrowding make people unhappy; unhappy provinces riot, stop paying and may rebel.')),
        section('Construction & research', p('Select one of your provinces and use the Build tab, or plan across the realm on the Construction screen (B). Universities make civil research points and the War Academy makes military ones (R).')),
        section('Expansion', p('Annex free cities peacefully with gold, found colonies in the wilderness (requires Colonization), conquer neighbours, or take vassals. Every province beyond your administrative capacity causes overextension, which hurts production and stability.'))),
      h('div', null,
        section('War', p('Recruit troops in provinces with Barracks, Archery Ranges, Stables and Siege Workshops. Select an army and right-click a province to march. Declare war from a realm\'s page (D). Armies with an aggressive stance besiege fortresses; siege engines break walls, and starving garrisons surrender. Occupation and battles build war score, which you trade for provinces, vassalage or tribute at the peace table.')),
        section('Diplomacy', p('Propose alliances, pacts, trade, marriages and more. Each realm shows how likely it is to accept and why. Rulers remember broken treaties, betrayals, gifts and help in war. When one realm grows too strong, others form coalitions against it.')),
        section('Intelligence', p('You only see rough public estimates of foreign armies. Send spies to scout armies, economies, technology and courts; reports are marked confirmed, estimated, outdated or unreliable. Spies can also sabotage, incite unrest, steal technology and assassinate heirs.')),
        section('Dynasty', p('Your ruler ages and dies. Keep an heir, marry well and watch the loyalty of ambitious nobles. Governors and generals gain experience and traits.')),
        section('Navies', p('Coastal provinces with a Harbor build Light, Medium and Heavy ships (Ships tab). Armies embark in a port, sail, and land on any coast or riverbank; only Light ships sail rivers. Troops at sea cannot fight and drown if their ship sinks. Sea battles can be fought by hand: watch the wind, since sailing upwind means tacking.')),
        section('Seasons & fog of war', p('Winter cuts northern harvests, slows marches and wears down armies in hostile land; the hot south has its best harvests in winter. You see only land near your own provinces, armies and fleets, your allies, and realms your spies have scouted recently; elsewhere the map shows what you last saw.')),
        section('Workforce', p('Sixty percent of peasants work. Use the Work tab of a province to set how many work the farms, mills, quarries, mines, markets and construction crews; idle hands pay half tax and fill the recruitment pool. Gold expenses (troops, ships, building upkeep) are charged once a month; food is eaten daily.')),
        section('Saving', p('The game autosaves to three rotating slots. Save manually or export to a file from Save / Load.'))));
  },
};
