# Development Roadmap

## Done (2026-12-06)

1. Research of the inspiration game's mechanics (`ORIGINAL_GAME_RESEARCH.md`).
2. Simulation core: world generation, economy, population, market, construction, research.
3. Military: units, recruitment, movement, supply, battles, sieges, pillage.
4. Diplomacy, wars, vassals, federations, coalitions; layered AI with personalities and difficulty.
5. Dynasty and characters, government, religion, stability, rebellions, espionage, barbarians, free cities, events, history, victory.
6. Save/load with versioning, checksums, migrations, autosave and export.
7. Browser interface: menu, setup, map, side panels, 21 screens, decision dialogs.
8. Automated tests (34), headless browser test, simulation harness; balance passes 1 and 2.
9. Documentation set.

## Next, in priority order

1. **Human play-testing** of the first two hours: early priorities, clarity of tooltips, how fast neighbours become dangerous.
2. **Late-game economy:** slow population and income growth after year 10 (housing cost growth, market diminishing returns).
3. **Personality balance:** check why Merchants dominate and Conquerors die out; tune war targeting and coalition triggers.
4. **AI uses intelligence:** let AI threat estimates come from its own spy reports instead of blurred true values.
5. **Espionage unit tests** and a test that reaches each victory type in a scripted world.
6. **Fleets:** transport and naval battles over sea lanes.
7. **Seasons:** winter attrition and harvest cycles.
8. **Minimap** and a province search box.
9. **Cross-browser check** in Firefox and Safari.
10. **Performance:** incremental overlay redraws for very large maps; profile sieges in late-game large worlds.
