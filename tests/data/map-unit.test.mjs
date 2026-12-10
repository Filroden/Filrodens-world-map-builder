// The world's unit (MapUnit): the name every distance is shown with, its size and settlement maps'
// smaller unit, how a saved map gets one (kept as saved, never converted), the round distances a
// scale bar matching the world draws, and Foundry's grid distance in the unit.
import assert from "node:assert/strict";
import { test } from "node:test";

const { FILRODENSWMB } = await import("../../src/config.js");
const { cleanSmallPer, cleanUnit, cleanUnitKm, metresIn, niceDistance, placesFor, stepPlaces, unitFromSaved, unitOf, worldScaleTick } = await import("../../src/kernel/data/MapUnit.js");
const { gridDistanceOf, heightOf, kmPerPxOf, scaleBarOnMap, scaleBarTick } = await import("../../src/studios/world/data/MapScale.js");
const { effectiveKmPerPx } = await import("../../src/studios/world/mesh/Schema.js");

test("a unit name is trimmed text, and an empty one is the default", () => {
    assert.equal(cleanUnit("  leagues "), "leagues");
    assert.equal(cleanUnit(""), FILRODENSWMB.MAP_UNIT.DEFAULT);
    assert.equal(cleanUnit("   "), "km");
    assert.equal(cleanUnit(undefined), "km");
    assert.equal(cleanUnit(42), "km");
});

test("a saved map's unit: its own, else its scale bar's text kept as it was, Miles included", () => {
    assert.deepEqual(unitFromSaved({ mapUnit: "leagues", params: { cartography: { scaleUnits: "Miles" } } }), { unit: "leagues", converted: false });
    // The bar's old built-in text is kept like any other: a user's deliberate Miles cannot be told
    // from one left as it was, and the map keeps its hand-set bar, whose numbers it labels
    assert.deepEqual(unitFromSaved({ params: { cartography: { scaleUnits: "Miles" } } }), { unit: "Miles", converted: false });
    assert.deepEqual(unitFromSaved({ params: { cartography: { scaleUnits: " Miles " } } }), { unit: "Miles", converted: false });
    assert.deepEqual(unitFromSaved({ params: { cartography: { scaleUnits: "miles" } } }), { unit: "miles", converted: false });
    assert.deepEqual(unitFromSaved({ params: { cartography: { scaleUnits: "Leagues" } } }), { unit: "Leagues", converted: false });
    assert.deepEqual(unitFromSaved({ params: { cartography: { scaleUnits: "" } } }), { unit: "km", converted: false });
    assert.deepEqual(unitFromSaved({ params: {} }), { unit: "km", converted: false });
    assert.deepEqual(unitFromSaved({ mapUnit: "  ", params: { cartography: { scaleUnits: "Miles" } } }), { unit: "Miles", converted: false });
    assert.deepEqual(unitFromSaved(null), { unit: "km", converted: false });
});

test("loading a map never changes its unit, so the unit never marks a loaded map as changed", async () => {
    // The studio marks a loaded map as changed only when its mesh was migrated or rebuilt (see
    // MapStudio#handleMapLoad); its unit, kept as saved, no longer takes part
    const { readFile } = await import("node:fs/promises");
    const studio = await readFile(new URL("../../src/studios/world/app/MapStudio.js", import.meta.url), "utf8");
    assert.match(studio, /this\.isDirty = MeshIntegration\.changedOnLoad\(this\);/);
    assert.doesNotMatch(studio, /unitConvertedOnLoad|MapUnitConverted/);
    for (const language of ["en", "en-gb"]) {
        const strings = JSON.parse(await readFile(new URL(`../../languages/${language}.json`, import.meta.url), "utf8"));
        assert.equal(strings["FILRODENSWMB.UI.MapUnitConverted"], undefined, `${language} has no notice of a changed unit`);
    }
    assert.equal(FILRODENSWMB.MAP_UNIT.LEGACY_DEFAULT, undefined);
});

test("the round distance nearest to a distance is 1, 2 or 5 times a power of ten", () => {
    const cases = [
        [1, 1],
        [1.3, 1],
        [1.5, 2],
        [3, 2],
        [3.3, 5],
        [7, 5],
        [8, 10],
        [140, 100],
        [160, 200],
        [0.034, 0.05],
        [0.012, 0.01],
    ];
    for (const [km, expected] of cases) assert.equal(niceDistance(km), expected, `${km}`);
    assert.equal(niceDistance(0), 1);
    assert.equal(niceDistance(-5), 1);
});

test("a scale bar matching the world draws a round distance, its tick as long as that distance is", () => {
    const { value, intervalPx } = worldScaleTick(3.2, 100);
    assert.equal(value, 500, "100 px at 3.2 km per px is 320 km, nearest 500 on a log scale");
    assert.ok(Math.abs(intervalPx * 3.2 - value) < 1e-9);

    const state = { latTop: 60, latBottom: 20, world: null, cartographyScaleInterval: 100, cartographyScaleValue: 7, cartographyScaleMatchWorld: true };
    const kmPerPx = effectiveKmPerPx({ mapHeight: 1600, params: { latTop: 60, latBottom: 20 }, world: null });
    assert.equal(kmPerPxOf(state, 1600), kmPerPx);
    const matched = scaleBarTick(state, 1600);
    assert.equal(matched.value, niceDistance(100 * kmPerPx));
    assert.ok(Math.abs(matched.intervalPx * kmPerPx - matched.value) < 1e-9);

    // Off, the bar is the user's own
    assert.deepEqual(scaleBarTick({ ...state, cartographyScaleMatchWorld: false }, 1600), { value: 7, intervalPx: 100 });
    // A bigger area factor makes each pixel shorter, so the same interval measures less
    const smaller = scaleBarTick({ ...state, world: { areaFactor: 40 } }, 1600);
    assert.ok(smaller.value <= matched.value);
});

test("one precision rule: whole numbers from 10, one place from 1, two below; a step's own places", () => {
    assert.equal(placesFor(123.4), 0);
    assert.equal(placesFor(10), 0);
    assert.equal(placesFor(3.24), 1);
    assert.equal(placesFor(-3.24), 1);
    assert.equal(placesFor(0.236), 2);
    assert.equal(stepPlaces(5), 0);
    assert.equal(stepPlaces(0.5), 1);
    assert.equal(stepPlaces(0.05), 2);
    assert.equal(stepPlaces(0.002), 3);
    assert.equal(stepPlaces(0), 0);
});

test("the world's unit: its name and size, and settlement maps' smaller unit (metres unless renamed and set)", () => {
    const km = unitOf({});
    assert.deepEqual({ ...km, small: { ...km.small } }, { name: "km", km: 1, renamed: false, small: { name: "m", km: 0.001 } });
    const leagues = unitOf({ mapUnit: "leagues", mapUnitKm: 4.8 });
    assert.equal(leagues.km, 4.8);
    assert.equal(leagues.renamed, true);
    assert.deepEqual({ ...leagues.small }, { name: "m", km: 0.001 }, "no smaller unit named: metres");
    const miles = unitOf({ mapUnit: "miles", mapUnitKm: 1.609344, mapSmallUnit: " yards ", mapSmallUnitPer: 1760 });
    assert.equal(miles.small.name, "yards");
    assert.ok(Math.abs(miles.small.km - 0.0009144) < 1e-12, "a yard");
    // A smaller unit applies only while the unit is renamed, and only with its count
    assert.equal(unitOf({ mapUnitKm: 2, mapSmallUnit: "paces", mapSmallUnitPer: 1000 }).small.name, "m");
    assert.equal(unitOf({ mapUnit: "leagues", mapSmallUnit: "paces" }).small.name, "m");
    // Out of range or empty sizes are none
    assert.equal(cleanUnitKm(""), 1);
    assert.equal(cleanUnitKm(0), 1);
    assert.equal(cleanUnitKm(FILRODENSWMB.MAP_UNIT.KM_RANGE.MAX * 2), 1);
    assert.equal(cleanUnitKm("4.8"), 4.8);
    assert.equal(cleanSmallPer(""), null);
    assert.equal(cleanSmallPer(0.5), null);
    assert.equal(cleanSmallPer(1760), 1760);
    assert.equal(metresIn(4.8), 4800);
    assert.equal(metresIn(undefined), 1000);
});

test("a scale bar matching the world in a unit of its own draws a round number of that unit", () => {
    // 100 px at 3.2 km per px is 320 km, 66.67 leagues of 4.8 km, nearest 50
    const { value, intervalPx } = worldScaleTick(3.2, 100, 4.8);
    assert.equal(value, 50);
    assert.ok(Math.abs((intervalPx * 3.2) / 4.8 - value) < 1e-9);
    const state = { latTop: 60, latBottom: 20, world: null, cartographyScaleInterval: 100, cartographyScaleMatchWorld: true, mapUnit: "leagues", mapUnitKm: 4.8 };
    const kmPerPx = kmPerPxOf(state, 1600);
    const matched = scaleBarTick(state, 1600);
    assert.equal(matched.value, niceDistance((100 * kmPerPx) / 4.8));
});

test("Foundry's grid distance is the cell's width in the world's unit", () => {
    const state = { latTop: 60, latBottom: 20, world: null };
    const kmPerPx = kmPerPxOf(state, 1600);
    assert.deepEqual(gridDistanceOf(state, 1600, 100), { distance: Number((100 * kmPerPx).toPrecision(3)), units: "km" });
    assert.deepEqual(gridDistanceOf({ ...state, mapUnit: "leagues", mapUnitKm: 4.8 }, 1600, 100), { distance: Number(((100 * kmPerPx) / 4.8).toPrecision(3)), units: "leagues" });
});

test("a height is measured from the map's own sea level", () => {
    assert.equal(heightOf({ seaLevel: 0.35 }, 0.47), (0.47 - 0.35) * 10000);
    assert.equal(heightOf({ seaLevel: 0.5 }, 0.5), 0);
    assert.equal(heightOf({}, 0.35), 0, "the default sea level where the map has none");
});

test("a scale bar is moved in just far enough that all of it is on the map", () => {
    const bar = { cartographyScaleInterval: 100, cartographyScaleMajorTicks: 4, cartographyScaleValue: 10 };
    assert.deepEqual(scaleBarOnMap({ ...bar, cartographyScaleX: 200, cartographyScaleY: 900 }, 1000, 1000), { x: 200, y: 900 }, "on the map already");
    assert.deepEqual(scaleBarOnMap({ ...bar, cartographyScaleX: 50, cartographyScaleY: 3950 }, 1000, 1000), { x: 50, y: 950 }, "below the map");
    assert.deepEqual(scaleBarOnMap({ ...bar, cartographyScaleX: 900, cartographyScaleY: 10 }, 1000, 1000), { x: 550, y: 50 }, "its end past the right edge");
    assert.equal(scaleBarOnMap({ ...bar, cartographyScaleInterval: 400, cartographyScaleX: 300, cartographyScaleY: 500 }, 1000, 1000).x, 50, "wider than the map");
    assert.deepEqual(scaleBarOnMap(bar, 1000, 800), { x: 50, y: 750 }, "no place set");
});
