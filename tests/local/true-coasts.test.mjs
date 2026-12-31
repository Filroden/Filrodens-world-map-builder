// The coasts a settlement's frame shows, on maps of every scale: a place whose cell has two or more
// coasts keeps only those that truly lie within its frame, so a town in the middle of an island far
// wider than its frame stands inland and not on a sliver of land; a port keeps the nearest, its
// harbour; one coast is drawn by the town wherever in its cell the sea lies, as ever.
import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareMap, readContext } from "../../src/studios/local/engine/CellContext.js";
import { localInput } from "../../src/studios/local/engine/LocalInput.js";
import { buildTown } from "../../src/studios/local/engine/Town.js";

const SIZE = 150;
const THIRD = SIZE / 3;
const AT = { x: 75, y: 75 };
const HOME = 4;

/** The reading of the middle cell of nine, land but for `wet`, at a scale. */
function contextAt(kmPerPx, wet, routes = []) {
    const raster = Int32Array.from({ length: SIZE * SIZE }, (_, at) => Math.floor(Math.floor(at / SIZE) / THIRD) * 3 + Math.floor((at % SIZE) / THIRD));
    const elevation = Float32Array.from({ length: SIZE * SIZE }, (_, at) => (wet(at % SIZE, Math.floor(at / SIZE)) ? 0.2 : 0.5));
    const sites = Float64Array.from({ length: 18 }, (_, at) => (at % 2 ? Math.floor(at / 6) : Math.floor(at / 2) % 3) * THIRD + THIRD / 2);
    const near = Array.from({ length: 9 }, (_, a) => Array.from({ length: 9 }, (__, b) => b).filter((b) => Math.abs((a % 3) - (b % 3)) + Math.abs(Math.floor(a / 3) - Math.floor(b / 3)) === 1));
    const neighbourStart = Int32Array.from({ length: 10 }, (_, a) => near.slice(0, a).flat().length);
    const map = { width: SIZE, height: SIZE, kmPerPx, seaLevel: 0.4, metresPerUnit: 5000, elevation, waterMask: new Float32Array(SIZE * SIZE), displayRaster: raster, displaySites: sites, rivers: { pixelsPerBaseline: 1, rivers: [] }, routes };
    const prepared = prepareMap(map, { of: Int32Array.from({ length: 9 }, (_, cell) => cell), sites, neighbourStart, neighbourList: Int32Array.from(near.flat()) });
    return readContext(prepared, AT, HOME);
}
/** Sea to the west from `west` pixels off and to the east from `east`. */
const between = (west, east) => (x) => x + 0.5 < AT.x - west || x + 0.5 > AT.x + east;
const place = (change = {}) => ({ id: "town", name: "Town", tier: "town", population: 3000, ...change });
const inputOf = (context, change) => localInput({ mapSeed: "TEST", place: place(change), context, climate: { temperature: 0.5, moisture: 0.5 } });

test("each coast is read with how far off it truly is", () => {
    const { kind, sea } = contextAt(0.5, between(20, 12));
    assert.equal(kind, "peninsula");
    const km = sea.stretches.map((stretch) => stretch.km).sort((a, b) => a - b);
    assert.ok(Math.abs(km[0] - 6) < 0.6 && Math.abs(km[1] - 10) < 0.6, km.join(" "));
});

test("coasts past the frame are left out: a town in the middle of a wide island stands inland", () => {
    const input = inputOf(contextAt(0.5, between(20, 20)));
    assert.equal(input.shore, null);
    assert.equal(input.water, null);
    assert.equal(input.kindOfPlace, "inland");
    const town = buildTown(input);
    assert.equal(town.shore, null);
    assert.ok(town.buildings.length > 100);
});

test("a coast within the frame is kept, and both where the land is truly narrow", () => {
    const one = inputOf(contextAt(0.5, between(20, 4)));
    assert.equal(one.shore.stretches.length, 1);
    assert.equal(one.kindOfPlace, "coastal");
    const both = contextAt(0.1, between(20, 12));
    const input = inputOf(both);
    assert.deepEqual(input.shore.stretches, both.sea.stretches.map(({ from, to, share }) => ({ from, to, share })));
    assert.equal(input.kindOfPlace, "peninsula");
});

test("a port keeps the nearest coast, its harbour", () => {
    const input = inputOf(contextAt(0.5, between(20, 12)), { tier: "port" });
    assert.equal(input.port, true);
    assert.equal(input.shore.stretches.length, 1);
    assert.ok(input.shore.stretches[0].from < 90 && input.shore.stretches[0].to > 90, "the nearer, to the east");
});

test("one coast is drawn by the town however far it lies in the cell", () => {
    const input = inputOf(contextAt(0.5, between(20, 100)));
    assert.equal(input.shore.stretches.length, 1);
    assert.equal(input.kindOfPlace, "coastal");
});
