# 2.0 front end: feature parity with 1.4.7

Checklist for P6/P7. Every 1.4.7 screen, panel and interaction gets a 2.0 equivalent. Status: [x] done, [~] partial,
[ ] not started. Source files are 1.4.7 `src/ui/...`.

## Shell
- [x] Main menu (menu.js showMainMenu): Continue (newest save), New Campaign, Load Game, Quit. [ ] Settings from menu (in-game only for now)
- [x] New Campaign setup (menu.js showSetup): all options, live preview. [x] Flag editor (flagEditor; flags rasterized by Client/FlagArt.cs)
- [x] Simulation clock: speeds 1/3/8/20 days/s, Space, keys 1-4 (app.js). Sim on its own thread (2.0).
- [x] Top bar (topbar.js): realm badge + flag, four groups of labelled figures with monthly change, trend colours, itemised breakdown tooltips, click-through to screens; clock with season, PAUSED, speeds
- [x] Left hub bar (hubs.js): Realm, Military, Diplomacy, Court, World (keys K M D Y L), hub tabs, observer-only tabs; screen frame with header controls and Close (Esc); open screens refresh twice a second while the game runs
- [x] Toasts (dom.js toast): action results; notifications feed with click-through (app.js notes), research-done and major-war pause (Settings)
- [x] Tooltips with rich content (TipLayer: heading line, signed figures coloured, wrapped at 320 px)
- [x] Confirm / prompt dialogs (dom.js confirmDialog, promptDialog); the game pauses while open
- [x] Decisions panel (decisions.js): AI proposals, calls to arms, events with choices, noble demands, victories; pauses the game (Settings switch), Review from the Diplomacy list
- [x] Save / load / autosave: files in user://saves (.imp + .meta, atomic write, encode on sim thread, compress in background), Load Game from the main menu, autosave every N months into 3 rotating slots, 1.4.7 .json saves in the folder import. [ ] native file picker
- [x] Settings screen: autosave, delegation, controls, campaign, about (prefs.json), language EN/SR, sound section (P7)
- [x] Help screen (Help button, H), opens on day 0 of a player game; hotkeys E B R T H
- [x] Dev mode panel (devpanel.js): Ctrl+Shift+D, Province / Realm (modifier trace, mind summary, AI quiet-decision log) / World / Invariants JSON, god tools (+gold, +goods, reveal map; marks save devUsed), Copy JSON. Core/Dev/DevTools.cs is read-only (invariants no longer mutate _fromNothingSeen)

## Map (map.js)
- [x] Terrain bake, political overlay, realm/province borders, occupation stripes (GPU shader)
- [x] Hover highlight, click to select province
- [x] Map modes: terrain, economic, resource, diplomatic, military, religion, culture, population, unrest (palette built on the sim thread, Shift+1-0, buttons, legend)
- [x] Fog of war veil + last-seen owners (borders and labels follow what the player believes)
- [x] Seasons tint, frozen/muddy rivers
- [x] Realm name labels (size by area), province names when zoomed in
- [x] Markers: capitals (crown, Great Power), armies (banners), fleets (ships, routes), sieges, camps, free cities, forts, plague, holy sites, special resources. [x] flags beside capitals. [x] trade routes (economic/diplomatic modes)
- [x] Minimap (click/drag, view frame, own armies), legend, province/realm search, zoom/whole-world/capital buttons
- [x] Right-click context menu (contextmenu.js, ctx14.js): every 1.4.7 item incl. diplomacy (likely/unlikely), war by casus belli, faith, crown & court, private wars, province policy + investment, vassal, federation, tribes, Great Power/prestige, spies, army side menus; greyed items say why. (shift-queue and ctrl multi-select were never in 1.4.7 on the map: possible 2.0 extras) [x] View settlement

## Side panel (side.js)
- [x] Province header, status chips, overview table, output per month, local tax, annex, colonize, barbarian camp info
- [x] Construction queue (hurry, cancel), Build tab with filters
- [x] Governor appointment, baron card (focus, grant to house), invest slider (autonomy), crown lands (take/grant), guild choice
- [x] Work tab (workforce sliders, Auto; shows the plan without storing it)
- [x] Recruit tab (amounts, from-provinces), Garrison tab. [x] Ships tab (shipyard). [x] Work tab. [ ] unit thumbnails
- [x] Army panel (armyPanel): overview (composition, share, monthly upkeep per type, totals by arm), general card, units, general, formation, stance, split/merge/disband, to/from garrison, move orders (Move button, right-click), banners on the map with routes. [x] naval rows (embark/land). [x] flags on banners, character portraits
- [x] Fleet panel (fleetui.js): status, ships, admiral, sail (button + right-click), anchor, land, embark, return to port, rename, scuttle
- [x] Kingdom card for foreign provinces (kingdomCard)
- [x] Faith/culture cells with conversion and assimilation rates (tips)

## Screens (screens/*.js)
- [~] Realm hub: [x] Overview (realm.js realm), [x] Economy, [x] Construction (build.js build), [x] Research (build.js research, queue). [x] Cultures, [x] Market, [x] flag editor (Change flag)
- [x] Military hub: Armies & fleets (military.js), Battles, battle report, fleets list (2.0)
- [x] Diplomacy hub: Relations (diplomacy.js, filters), realm page (their view of you, memories, intelligence, intentions, treaties, court rumours, every proposal with amounts/province/kin/coalition target and acceptance odds, their casus belli, declare war with goal + casus belli), war view + peace table (demand/concede, clause by clause with cost and why, acceptance), separate peace, Vassals & leagues (annex/release, end treaties, federations, coalitions), Federation (federation.js: vault, dues, withdraw/loan/raise/embezzle, deposit, ladder, cohesion drivers, members, council vote preview + federation war, votes, army, decisions), Espionage (spies, agents, missions, intelligence files). Review button opens pending proposals
- [x] Court hub: Realm ledger, Noble houses (council, gifts, titles, marriages, prison, exile, Royal Court, legitimacy, succession law, family trees), Dynasty & court, Government & faith; Realm hub Cultures and Market tabs
- [x] World hub: Rankings (sortable), Chronicle (importance, my realm, search), Event log (kinds, mark read), charts

## Battles and scenes (P7)
- [x] Battle prompt (auto-resolve or manual), tactical battle view (battleview.js), naval battle view (navalview.js)
- [x] Prisoners decisions, castle sieges (Core/Battle/Tactical.cs, godot BattleView)
- [x] Settlement scene (settlement.js -> Client/Settlement.cs + SvgCanvas)
- [x] Unit cards and art (Client/Screens/UnitCards.cs)
- [x] Audio: 55 synthesized sounds (corr > 0.99999 vs 1.4.7), buses, ambience, battle audio, volume sliders, mute
- [x] Language EN/SR (Cyrillic + Latin), missing-string test (I18nTests)
