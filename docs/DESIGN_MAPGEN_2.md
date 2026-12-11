# Map generator 2 ("Wide Seas"): design for approval

Status: APPROVED 2026-12-11 and built as 2.0.7 (GEN_VERSION 4, Core/Systems/WorldGen/GeneratorV4.cs). Samples: `samples-large.png` (Large, seeds 11/27/42/73 with 1/2/3/4 continents), made by `prototype_mapgen.py` (a Python sketch, not the game code).

## Why today's maps all look alike
The current generator builds one height field = radial "continent blob" (75%) + noise. Height is highest far from the coast, so mountains always sit in the middle and everything else rings around them. Continents are placed only ~0.16 map-units apart, so they almost touch.

## 1. Map sizes: whole map scaled up, land grows with it (revised 2026-12-11 after Rajko's correction)
The grid grows about 1.8x. Land stays close to its old share of the map, so it grows about 1.6x too. The few points of share given up go into wider ocean between continents.

| Size | Grid 1.4.7/2.0.6 -> 2.0.7 | Land share | Provinces 2.0.6 -> 2.0.7 (seed a1) | Min. ocean between continents |
|---|---|---|---|---|
| Small | 180x120 -> 240x160 | 55% -> ~47% | 254 -> ~370 | 18 cells |
| Medium | 240x160 -> 320x214 | 55% -> ~47% | 402 -> ~590 | 24 cells |
| Large | 300x200 -> 400x268 | 55% -> ~47% | ~510 -> ~750 | 30 cells |
| Extreme | 424x283 -> 560x374 | 55% -> ~48% | 1,024 -> ~1,480 | 38 cells |

* Presets: Balanced 50% target land, Resource-Rich 52%, Militarized 50%, Fragmented 45%, Random 42-56% (about 46% after the gaps are cut).
* Balanced rolls 2-3 continents (approved). An explicit continent setting (1-5) still wins.
* Ocean border: no land within 3% of the edge, and land fades out over the outer 14%.

## 2. Generator approach
Land shape and height are made separately, so the coast no longer decides where the mountains go.

1. **Continent shapes:** domain-warped ellipses plus two noise layers (large bays, fine ragged coast), cut at the sea level that gives the target land share.
2. **Ocean gaps:** land of continent A within the minimum gap of continent B is sunk. Specks under 14 cells are removed.
3. **Mountain ranges:** about 1 range per 4,500 land cells (x0.7-1.4 random), each a curved random-walk ridge 30-110 cells long (Large), 4-9 cells wide with varying width. They can start anywhere: coast, interior or across a peninsula. Ranges can cross or branch.
4. **Hills** form foothill bands along ranges, plus scattered uplands from the base noise.
5. **Valleys:** lowland strips beside ranges with enough moisture become Fertile Lowland. **Rain shadow:** land east of a range (prevailing west wind) is drier, so steppe and desert form behind mountains, not at random.
6. **Lakes:** low basins away from ranges become lakes (min 5 cells), plus a few valley lakes. The existing "enclosed water under 400 cells = lake" rule stays.
7. **Rivers:** the existing river generator is unchanged. Rivers now rise in the ranges, wherever those are.
8. **Climate:** latitude temperature as now. Biome cut-offs become share-based (quantiles) so no seed ends up with 40% steppe (the prototype still does; the real build fixes it).

Target terrain shares (of land, checked over 20 seeds):

| Terrain | Target | Prototype range |
|---|---|---|
| High Mountains (new) | 3-5% | 3.1-4.5% |
| Mountains | 6-8% | 5.5-6.9% |
| Hills | 11-13% | 11-12.6% |
| Lakes | 2-3% | 1.9-3.0% |
| Steppe + Desert | at most 35% | 19-45% (to tune) |
| Rest (plains, fertile, forest, taiga, tundra) | by climate | |

## 3. High Mountains (new terrain, impassable)
* Terrain id 11 `high_mountains`, "High Mountains", snow-white colour with ridge shading. Spine of the tallest ranges (about 60% of ranges have one).
* **Belongs to no province** (like a lake). So it cannot be owned, settled, crossed or fought over, and two provinces separated only by High Mountains are not neighbours.
* **Movement and pathing:** armies path over the province neighbour graph, so High Mountains are impassable without any change to the pathfinder. Detours go through passes or by sea.
* **Passes:** every range spine breaks every 14-30 cells with a 3-5 cell gap of normal Mountains. A final check guarantees each landmass stays one connected piece; if a range would cut it in two, a pass is carved at the narrowest point. Rough provinces at those gaps get the existing `pass` flag (+10% defence, rocky battle-map edges), so passes become real chokepoints.
* **AI:** uses the same graph, so war targets, invasion routes and threat (who borders whom) respect the ranges automatically. No extra AI rule was needed: a High Mountain border is not a neighbour edge, so the AI already treats that side as safe.
* **Trade and supply:** both follow the province graph, so no route or supply line crosses High Mountains. Land trade detours through passes or goes by sea.
* **Navy:** High Mountain cells are not water, so the sea graph ignores them (checked in `buildSeaGraph`).
* **Economy:** no yields and no change to existing terrain values (economy untouched). Provinces next to them just keep their own terrain.
* **Map and UI:** a new colour, a legend entry, a terrain tooltip, and a Serbian string ("Visoke planine").

## 4. Speed, saves, tests
* **Speed:** daily simulation cost scales with provinces and realms. Land grew ~1.5x, so expect higher ms/day (measured in the check run). The cell-based parts (world gen, sea graph, map texture) grow about 1.8x but run once. World gen target: under 3 s on Large. Longer sea distances make cross-continent invasions slower and rarer (expected and intended).
* **Saves:** existing saves keep their stored map. `GEN_VERSION` 3 -> 4, so the same seed gives a new map.
* **Tests:** determinism (same seed gives the same map); each landmass connected; minimum ocean gaps; no province owns a High Mountain cell; no neighbour edge across High Mountains; terrain shares within targets over 20 seeds; a variety check that mountain cells are not centred (mean distance to landmass centre vs coast, over 20 seeds).
* **Check run:** one 150-year journal run (Large, seed r12) compared with the latest run (run-013, 2.0.x). Compare ms/day, wars, cross-continent wars and land shares.

Estimated effort: about 1 working day. Files: `Systems/WorldGen/Generator.cs`, terrain constants, map colours and legend, AI terrain scoring, Setup size help text, tests.
