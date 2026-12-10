// Every measure written one way (Measure, the Units track): a distance, area, height, density,
// speed or share worked out in the world's own unit with the one precision rule; and a control that
// steps in the unit while keeping the value it stores (RangeMeasure).
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform } = await import("../../src/platform/index.js");
installPlatform({
    i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" },
});
const { Measure } = await import("../../src/kernel/data/Measure.js");
const { unitOf } = await import("../../src/kernel/data/MapUnit.js");
const { RangeMeasure } = await import("../../src/kernel/util/RangeMeasure.js");
const { RangeCurve } = await import("../../src/kernel/util/RangeCurve.js");
const { RangeDisplay } = await import("../../src/kernel/util/RangeDisplay.js");

const KM = unitOf({});
const LEAGUES = unitOf({ mapUnit: "leagues", mapUnitKm: 4.8 });
const MILES = unitOf({ mapUnit: "miles", mapUnitKm: 1.609344, mapSmallUnit: "yards", mapSmallUnitPer: 1760 });

test("a distance is worked out in the unit, whole from 10, one place from 1, two below", () => {
    assert.equal(Measure.distance(KM, 123.4), 'FILRODENSWMB.UI.MeasureDistance {"value":"123","unit":"km"}');
    assert.equal(Measure.distance(KM, 3.24), 'FILRODENSWMB.UI.MeasureDistance {"value":"3.2","unit":"km"}');
    assert.equal(Measure.distance(KM, 0.236), 'FILRODENSWMB.UI.MeasureDistance {"value":"0.24","unit":"km"}');
    assert.equal(Measure.distance(LEAGUES, 48), 'FILRODENSWMB.UI.MeasureDistance {"value":"10","unit":"leagues"}');
    assert.equal(Measure.distanceValue(MILES, 1.931), "1.2");
    assert.equal(Measure.distanceValue(KM, 1234.5), "1,235", "grouped as the reader's language groups");
    assert.equal(Measure.distance(KM, Number.NaN), "");
    assert.equal(Measure.inUnit(LEAGUES, 20), 'FILRODENSWMB.UI.MeasureDistance {"value":"20","unit":"leagues"}');
});

test("an area and a density go by the unit squared", () => {
    assert.equal(Measure.areaValue(LEAGUES, 4.8 * 4.8 * 3), "3");
    assert.equal(Measure.area(KM, 0.5), 'FILRODENSWMB.UI.MeasureArea {"value":"0.5","unit":"km"}');
    assert.equal(Measure.densityValue(LEAGUES, 40), "922", "40 per km² is 921.6 per league²");
    assert.equal(Measure.density(KM, 4.25), 'FILRODENSWMB.UI.MeasurePerArea {"value":"4.3","unit":"km"}');
});

test("a height reads above, below or at the datum, in the unit", () => {
    assert.equal(Measure.height(KM, 1240), 'FILRODENSWMB.UI.MeasureAbove {"height":"FILRODENSWMB.UI.MeasureDistance {\\"value\\":\\"1.2\\",\\"unit\\":\\"km\\"}"}');
    assert.equal(Measure.height(KM, -300), 'FILRODENSWMB.UI.MeasureBelow {"height":"FILRODENSWMB.UI.MeasureDistance {\\"value\\":\\"0.3\\",\\"unit\\":\\"km\\"}"}');
    assert.equal(Measure.height(KM, 4), "FILRODENSWMB.UI.MeasureAtDatum", "4 m reads as nothing at two places");
    assert.match(Measure.height(LEAGUES, 6284), /"value\\":\\"1.3\\",\\"unit\\":\\"leagues/);
    assert.match(Measure.metres(KM, 1860), /"value":"1.9"/);
});

test("a share is a whole percentage, and under 1% where it is not nothing", () => {
    assert.equal(Measure.share(0.574), 'FILRODENSWMB.UI.MeasureShare {"value":"57"}');
    assert.equal(Measure.share(0), 'FILRODENSWMB.UI.MeasureShare {"value":"0"}');
    assert.equal(Measure.share(0.004), "FILRODENSWMB.UI.MeasureShareUnder");
    assert.equal(Measure.share(0.006), 'FILRODENSWMB.UI.MeasureShare {"value":"1"}');
});

test("a settlement map measures in the smaller unit: metres, or the user's own", () => {
    assert.equal(Measure.small(KM, 1.6), 'FILRODENSWMB.UI.MeasureDistance {"value":"1,600","unit":"m"}');
    assert.equal(Measure.small(LEAGUES, 0.35), 'FILRODENSWMB.UI.MeasureDistance {"value":"350","unit":"m"}');
    assert.equal(Measure.smallValue(MILES, 0.9144), "1,000");
});

test("a legend's ticks are round numbers of the unit, placed where they fall as stored", () => {
    assert.deepEqual(Measure.ticks([1, 10, 100], 1), [
        { shown: 1, at: 1 },
        { shown: 10, at: 10 },
        { shown: 100, at: 100 },
    ]);
    const leagues = Measure.ticks([1, 10, 100], 4.8 * 4.8);
    assert.deepEqual(
        leagues.map((tick) => tick.shown),
        [20, 200, 2000],
    );
    assert.ok(Math.abs(leagues[0].at - 20 / 23.04) < 1e-12);
});

test("a control steps in the unit: a round step, limits inwards, its step's precision", () => {
    // km: the stored step stands, so a world in km steps as it always has
    const km = RangeMeasure.control({ min: 20, max: 400, step: 5, value: 120 });
    assert.deepEqual([km.min, km.max, km.step, km.value, km.places], [20, 400, 5, 120, 0]);
    // leagues of 4.8 km: 5 km is 1.04 leagues, so 1 league a step, 20 to 400 km is 5 to 83 leagues
    const leagues = RangeMeasure.control({ min: 20, max: 400, step: 5, value: 120, scale: 1 / 4.8 });
    assert.deepEqual([leagues.min, leagues.max, leagues.step, leagues.value, leagues.places], [5, 83, 1, 25, 0]);
    assert.deepEqual(leagues.measure, { scale: 1 / 4.8, offset: 0, stored: 120, places: 0 });
    // A finer step keeps its places
    const fine = RangeMeasure.control({ min: 0.5, max: 12, step: 0.1, value: 2, scale: 1 / 1.609344 });
    assert.deepEqual([fine.step, fine.places, fine.display], [0.05, 2, "1.24"]);
    // With an offset (an elevation as a height from sea level)
    const height = RangeMeasure.control({ min: 0, max: 1, step: 0.01, value: 0.47, scale: 10, offset: -3.5 });
    assert.deepEqual([height.min, height.max, height.step, height.places], [-3.5, 6.5, 0.1, 1]);
    assert.equal(RangeMeasure.stored(1.2, 10, -3.5), 0.47);
    // No scale yet: as stored
    assert.equal(RangeMeasure.control({ min: 0, max: 10, step: 1, value: 3, scale: Number.NaN }).measure.scale, 1);
});

/** A measured slider as the shared range partial draws it, in a page of its own. */
function slider(control) {
    const output = { value: "" };
    const wrapper = { querySelector: () => output };
    const input = {
        type: "range",
        value: String(control.value),
        min: String(control.min),
        max: String(control.max),
        step: String(control.step),
        dataset: { measureScale: String(control.measure.scale), measureOffset: String(control.measure.offset), measurePlaces: String(control.measure.places), value: String(control.measure.stored) },
        style: { setProperty() {} },
        closest: () => wrapper,
    };
    return { input, output };
}

test("a measured slider keeps its stored value to the last digit until it is moved", () => {
    const control = RangeMeasure.control({ min: 20, max: 400, step: 5, value: 123.456, scale: 1 / 4.8 });
    const { input, output } = slider(control);
    // The page snaps the position to a step; the stored value stands
    input.value = "26";
    assert.equal(RangeCurve.read(input), "123.456");
    RangeDisplay.sync(input);
    assert.equal(output.value, "26");
    // Moved: the new position's km
    input.value = "30";
    assert.equal(RangeCurve.read(input), String(RangeMeasure.stored(30, 1 / 4.8)));
    assert.equal(Number(RangeCurve.read(input)), 144);
    // Put back to a value (a reset), its position follows
    RangeCurve.put(input, 120);
    assert.equal(input.dataset.value, "120");
    assert.equal(Number(input.value), 25);
});

test("a slider with words shows the change it makes", () => {
    const words = { up: "Raised by {value}", down: "Lowered by {value}", zero: "As made" };
    assert.equal(RangeMeasure.format(0.5, 1, words), "Raised by 0.5");
    assert.equal(RangeMeasure.format(-0.25, 2, words), "Lowered by 0.25");
    assert.equal(RangeMeasure.format(0.001, 2, words), "As made");
    assert.equal(RangeMeasure.format(1234.5, 1), "1,234.5");
});
