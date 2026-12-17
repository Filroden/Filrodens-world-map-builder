// The map stack and the depth gauge (Sub B2a2b1; boards Sb9 C and Sb10): the world's free depths
// between its bands (WorldRecord.freeBands), the stack's rows (order, scale, the current map, marks,
// the hatched depths near the surface), the gauge's slots (thin gaps hatched, a map's own band free
// for itself), a grip held to its slot and the least thickness, a slot chosen, the drag's snap,
// RangeTrack's vertical axis (Arrow Down deeper) and Remake caverns' maps passed. Drawn and used in a
// browser by design/checks/sub-b/b2a2-check.mjs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { BAND_LIMITS, WorldRecord } from "../../src/kernel/worlds/WorldRecord.js";
import { RangeTrack } from "../../src/shell/RangeTrack.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const EN = JSON.parse(readFileSync(`${ROOT}languages/en.json`, "utf8"));
installPlatform({ ...platform, i18n: { localize: (key) => EN[key] ?? key, format: (key, data) => (EN[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(data[name])), lang: "en" } });
const { MapStack } = await import("../../src/studios/world/app/MapStack.js");
const { BandGauge } = await import("../../src/studios/world/app/BandGauge.js");
const { passedMaps } = await import("../../src/studios/world/app/UndergroundStudio.js");

/** A stand-in world with Sb9's bands: the Deeps 0.5 to 2, Underground 2 at 3.5 to 5. */
function world(bands = [["underground-1", "the Deeps", 0.5, 2], ["underground-2", "Underground 2", 3.5, 5]]) {
    const maps = bands.map(([id, full, top, bottom]) => ({ id, names: { full, short: full }, band: { top, bottom } }));
    return {
        uiState: { mapUnit: "km" },
        underground: {
            ordered: [...maps].sort((a, b) => a.band.top - b.band.top),
            freeSlots: (exceptId = null) => WorldRecord.freeBands(maps.filter((map) => map.id !== exceptId).map((map) => map.band)),
        },
    };
}

test("the free depths between bands: from 0.2 to 10, each saying whether a band fits", () => {
    assert.deepEqual(WorldRecord.freeBands([]), [{ top: BAND_LIMITS.TOP_KM, bottom: BAND_LIMITS.BOTTOM_KM, usable: true }]);
    assert.deepEqual(WorldRecord.freeBands([{ top: 3.5, bottom: 5 }, { top: 0.5, bottom: 2 }]), [
        { top: 0.2, bottom: 0.5, usable: true },
        { top: 2, bottom: 3.5, usable: true },
        { top: 5, bottom: 10, usable: true },
    ]);
    // Touching bands leave nothing between them; a gap under 0.2 is too thin for a band
    assert.deepEqual(WorldRecord.freeBands([{ top: 0.2, bottom: 2 }, { top: 2, bottom: 9.9 }]), [{ top: 9.9, bottom: 10, usable: false }]);
    assert.deepEqual(WorldRecord.freeBands([{ top: 0.2, bottom: 10 }]), []);
});

test("the stack: Aerial, Surface, the datum, Geology, then the Underground maps to scale", () => {
    const app = world();
    const segment = (id, type, extra = {}) => ({ id, mapId: id, type, icon: type, full: id, action: "showLayer", marks: [], ...extra });
    const stack = MapStack.context(app, [segment("surface-1", "surface"), segment("geology-1", "geology"), segment("underground-1", "underground", { band: { top: 0.5, bottom: 2 }, current: true, marks: [{ kind: "stale", icon: "warning-mark", label: "Out of date" }] }), segment("underground-2", "underground", { band: { top: 3.5, bottom: 5 } })], { menu: true });
    assert.ok(stack.menu && !("aerial" in stack), "no dashed Aerial map since Layers 4");
    assert.deepEqual(stack.above.map((row) => row.id), ["surface-1"], "no Aerial map in the world, none in the stack");
    // The world's Aerial map (Layers 4) above the Surface map, its band its line
    const sky = MapStack.context(app, [segment("surface-1", "surface"), segment("aerial-1", "aerial", { sky: { base: 4, top: 7 } })], { menu: true });
    assert.deepEqual(sky.above.map((row) => row.id), ["aerial-1", "surface-1"]);
    assert.match(sky.above[0].where, /4/);
    assert.deepEqual(stack.under.map((row) => row.id), ["geology-1"]);
    assert.equal(stack.under[0].where, "the rock at the surface");
    // Near the surface hatched first, then each Underground map placed by its band, of 10
    assert.equal(stack.rows[0].kind, "hatch");
    assert.deepEqual([stack.rows[0].at, stack.rows[0].size], ["0%", "2%"]);
    const [deeps, second] = stack.rows.slice(1);
    assert.deepEqual([deeps.at, deeps.size, deeps.where], ["5%", "15%", "0.5 to 2 km"]);
    assert.deepEqual([second.at, second.size], ["35%", "15%"]);
    assert.ok(deeps.current && !second.current, "the map in view is the current one");
    assert.equal(deeps.marks[0].kind, "stale", "its marks kept");
    assert.equal(deeps.action, "showLayer");
    assert.equal(deeps.mapId, "underground-1");
    assert.deepEqual(stack.ticks.map((tick) => [tick.at, tick.label]), [["20%", "2 km"], ["40%", "4 km"], ["60%", "6 km"], ["80%", "8 km"], ["100%", "10 km"]]);
    // In the overview, a map chosen selects its card
    const picker = MapStack.context(app, [segment("surface-1", "surface", { current: true })], { select: true });
    assert.deepEqual([picker.above[0].action, picker.above[0].map, picker.above[0].mapId], ["selectMapCard", "surface-1", null]);
    // A thin band's row keeps its name for its tooltip only
    const thin = MapStack.context(app, [segment("underground-3", "underground", { band: { top: 9.7, bottom: 10 } })]);
    assert.ok(thin.rows[1].thin);
    // A band of 1.5 or more has room for its name and where it lies; a thinner one its name alone (FA5b, 1.2)
    assert.ok(!deeps.oneLine && !second.oneLine, "1.5 km bands show both lines");
    const one = MapStack.context(app, [segment("underground-4", "underground", { band: { top: 4, bottom: 5 } })]);
    assert.ok(one.rows[1].oneLine && !one.rows[1].thin, "a 1 km band its name alone");
});

test("the gauge in Add a map…: the world's bands taken, its free depths slots, the band in its slot", () => {
    const gauge = BandGauge.context(world(), { band: { top: 2, bottom: 3.5 }, name: "Underground 3" });
    assert.ok(gauge.gauge);
    const kinds = gauge.rows.map((row) => row.kind);
    assert.deepEqual(kinds, ["hatch", "taken", "taken", "slot", "slot", "slot"]);
    const slots = gauge.rows.filter((row) => row.kind === "slot");
    assert.deepEqual(slots.map((row) => [row.slot, row.on]), [["0.2,0.5", false], ["2,3.5", true], ["5,10", false]]);
    assert.deepEqual(gauge.slot, { top: 2, bottom: 3.5 });
    assert.deepEqual([gauge.band.at, gauge.band.size, gauge.band.reading, gauge.band.topText], ["20%", "15%", "2 to 3.5 km", "2 km down"]);
    assert.match(gauge.hint, /0\.2 to 10 km below the datum, at least 0\.2 km thick/);
    assert.deepEqual(gauge.input, { name: "band" });
});

test("the gauge in Map setup: a map's own band free for itself, a thin gap hatched", () => {
    const gauge = BandGauge.context(world([["underground-1", "the Deeps", 0.3, 2], ["underground-2", "Underground 2", 3.5, 5]]), { band: { top: 3.5, bottom: 5 }, name: "Underground 2", exceptId: "underground-2", input: { field: "band" } });
    // 0.2 to 0.3 is too thin; the Deeps taken; 2 to 10 one slot, its own band in it
    assert.deepEqual(gauge.rows.map((row) => row.kind), ["hatch", "taken", "hatch", "slot"]);
    assert.match(gauge.rows[2].tooltip, /too thin for a band/);
    assert.deepEqual(gauge.slot, { top: 2, bottom: 10 });
    assert.equal(gauge.rows.find((row) => row.kind === "taken").name, "the Deeps");
});

test("a grip held to its slot and the least thickness; a slot chosen keeps the band's thickness where it fits", () => {
    const slot = { top: 2, bottom: 10 };
    assert.deepEqual(BandGauge.moveEdge([3.5, 5], 0, 1, slot), [2, 5], "the top stops at the slot's top");
    assert.deepEqual(BandGauge.moveEdge([3.5, 5], 0, 4.95, slot), [4.8, 5], "and 0.2 above the bottom");
    assert.deepEqual(BandGauge.moveEdge([3.5, 5], 1, 12, slot), [3.5, 10], "the bottom stops at the slot's bottom");
    assert.deepEqual(BandGauge.moveEdge([3.5, 5], 1, 3.6, slot), [3.5, 3.7], "and 0.2 below the top");
    assert.deepEqual(BandGauge.intoSlot([2, 3.5], { top: 5, bottom: 10 }), [5, 6.5], "as thick as before");
    assert.deepEqual(BandGauge.intoSlot([2, 3.5], { top: 0.2, bottom: 0.5 }), [0.2, 0.5], "else filling the slot");
    assert.equal(BandGauge.snap(3.47), 3.5, "a drag snaps to 0.1");
    assert.equal(BandGauge.snap(3.43), 3.4);
    assert.deepEqual([BandGauge.KEY_STEP, BandGauge.PAGE_STEP, BandGauge.DRAG_STEP], [0.01, 0.1, 0.1]);
});

test("RangeTrack's vertical axis: Arrow Down and Page Down go deeper, the opposite of a track across", () => {
    const key = (name) => ({ key: name });
    const down = { min: 2, max: 10, step: 0.01, pageStep: 0.1, axis: "y" };
    assert.equal(RangeTrack.stepKey(key("ArrowDown"), 3.5, down), 3.51);
    assert.equal(RangeTrack.stepKey(key("ArrowUp"), 3.5, down), 3.49);
    assert.equal(RangeTrack.stepKey(key("PageDown"), 3.5, down), 3.6);
    assert.equal(RangeTrack.stepKey(key("PageUp"), 3.5, down), 3.4);
    assert.equal(RangeTrack.stepKey(key("Home"), 3.5, down), 2);
    assert.equal(RangeTrack.stepKey(key("End"), 3.5, down), 10);
    assert.equal(RangeTrack.stepKey(key("ArrowUp"), 2, down), 2, "held to the slot");
    // Across, as before: Arrow Down and Page Down are smaller
    const across = { min: 0, max: 1, step: 0.01 };
    assert.equal(RangeTrack.stepKey(key("ArrowDown"), 0.5, across), 0.49);
    assert.equal(RangeTrack.stepKey(key("PageUp"), 0.5, across), 0.6);
    assert.equal(RangeTrack.stepKey(key("ArrowRight"), 0.5, across), 0.51);
    assert.equal(RangeTrack.stepKey(key("Tab"), 0.5, across), null);
});

test("Remake caverns names the maps a band moves past", () => {
    const app = world([["underground-1", "the Deeps", 0.5, 2], ["underground-2", "Underground 2", 3.5, 5], ["underground-3", "Underground 3", 6, 7]]);
    const [deeps, second, third] = app.underground.ordered;
    assert.deepEqual(passedMaps(app, deeps, { top: 5, bottom: 6 }).map((map) => map.id), ["underground-2"]);
    assert.deepEqual(passedMaps(app, deeps, { top: 7, bottom: 9 }).map((map) => map.id), ["underground-2", "underground-3"]);
    assert.deepEqual(passedMaps(app, third, { top: 0.2, bottom: 0.5 }).map((map) => map.id), ["underground-1", "underground-2"]);
    assert.deepEqual(passedMaps(app, second, { top: 2.5, bottom: 3.5 }), [], "within its own slot");
});

test("a band's depths read at the precision of the gauge's arrow-key step, in the world's unit (Ken, 2026-12-10)", async () => {
    const { bandDepth } = await import("../../src/studios/world/app/MapStack.js");
    const { unitOf } = await import("../../src/kernel/data/MapUnit.js");
    // km: a key moves 0.01 km, so two places
    assert.equal(bandDepth(unitOf({}), 1.23), "1.23");
    assert.equal(bandDepth(unitOf({}), 12.5), "12.5", "the general rule's whole numbers from 10 would read 13");
    // miles of 1.609 km: a key moves 0.005 miles, so three places
    assert.equal(bandDepth(unitOf({ mapUnit: "miles", mapUnitKm: 1.609 }), 0.5), "0.311");
});
