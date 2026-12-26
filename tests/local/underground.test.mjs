// Settlements with levels (L-under a; decision 78), promoted from the towns prototype's T5, T6,
// T6-floor, T7 and V5 harnesses onto P0JBVA's places: the underground places P-layers' Y2 read from
// a band under P0JBVA (tests/local/fixtures/underground/, copied from the prototype as it recorded
// them), a surface town that works a mine (Grironcairn's input), a mine of its own, and an island
// town in the sky (Ambergarde's input, its sea read as open sky).
//
// Checked: the level rule and its names; the same answer each time and in a worker; one frame for
// every level, every stair and shaft landing on open floor on both levels it joins; the gate on the
// road's bearing with the town before it; every tunnel reaching a settled level; food closing over
// the levels; every room walked to, the people housed and nothing built in the rock or the water
// (added at v5's close); the shafts reaching the mine, and miners counted from it; an island's edge falling
// into cloud with no harbour or ships, a port's sky dock; every level drawn, carved, on an open
// floor, a mine and stacked; and the readers' specs (PlaceInput) by kind.
import "../support/web-worker-shim.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { angleBetween, bearingOfVector, pointInPolygon } from "../../src/studios/local/engine/Geometry.js";
import { householdsOf } from "../../src/studios/local/engine/Households.js";
import { LEVEL_KEYS, UNDERGROUND, buildPlace, levelCount, undergroundInput } from "../../src/studios/local/engine/Underground.js";
import { PLACE, autoStyle, placeInputFrom, placeKindOf } from "../../src/studios/local/engine/PlaceInput.js";
import { placeSummary } from "../../src/studios/local/LocalTasks.js";
import { LocalWorkers } from "../../src/studios/local/LocalWorkers.js";
import { drawTown } from "../../src/studios/local/render/CanvasTown.js";
import { drawMine } from "../../src/studios/local/render/CanvasMine.js";
import { ATLAS, CAVE, floorStyle } from "../../src/studios/local/render/Styles.js";
import { FIXTURES, inputOf } from "./helpers.mjs";
import { levelRooms, mineRooms, reachability } from "./reach.mjs";

/** The floor biomes the prototype's records name by their older keys. */
const LEGACY_FLOORS = Object.freeze({ lakeShore: "shore", seaShore: "shore" });

/** P-layers' Y2 records of P0JBVA's underground places, as the prototype copied them. */
const RECORDS = ["underground-inputs.json", "underground-inputs-mines.json"].flatMap((file) => JSON.parse(readFileSync(join(FIXTURES, "underground", file), "utf8")));

/** A record as the engine's spec (as the prototype's tools/underground-inputs.mjs read it), in a style. */
function specOf(name, style) {
    const r = RECORDS.find((record) => record.place.name === name);
    return undergroundInput({
        mapSeed: r.mapSeed,
        place: r.place,
        tunnels: r.tunnels.map((bearing, k) => ({ bearing, class: r.tunnelClasses?.[k] ?? "main" })),
        gateBearing: r.gateBearing,
        surface: r.surface,
        mine: r.mine,
        river: r.river,
        security: r.security,
        cultures: r.cultures,
        capital: !!r.place.capital,
        floorBiome: LEGACY_FLOORS[r.cavern?.floor] ?? r.cavern?.floor ?? null,
        cavern: r.cavern,
        style,
    });
}

// A hold near the surface (two levels), one deep (one), a place on an open floor near the surface,
// and one over a mine on an open floor
const HOLDS = [
    ["Ballidanget", "carved"],
    ["Sholabad", "carved"],
    ["Rauiy'athiyl", "floor"],
    ["Nunararba", "floor"],
].map(([name, style]) => ({ name, style, spec: specOf(name, style), place: buildPlace(specOf(name, style)) }));

const town = inputOf("Grironcairn");
const miningTown = buildPlace({ kind: "miningTown", town, mine: { seamBearing: null, stopes: 6 } });
const ownMine = buildPlace({ kind: "mine", seed: "P0JBVA:mine", name: "Deepcut", adit: 120, shafts: 1, seamBearing: null, stopes: 8 });

/** A place's levels and links as plain figures, for comparing two builds. */
const printOf = (summary) => JSON.stringify({ levels: summary.levels.map(({ timings, ...rest }) => rest), links: summary.links, food: summary.food, frame: summary.frame });

/**
 * Whether a link may stand at `p` on a level: open floor, nothing built over it, and no field over
 * a stair (a shaft's head stands by a road beyond the houses, where the fields may reach it, as the
 * prototype's T6-floor placed them).
 */
function standsOn(level, p, kind) {
    if (level.mine) return level.mine.openAt(p);
    const t = level.town;
    if (t.shore?.rockAt?.(p) || t.shore?.lakeAt?.(p)) return false;
    return !t.buildings.some((b) => pointInPolygon(p, b.poly)) && (kind === "shaft" || !t.fields.some((f) => pointInPolygon(p, f.poly)));
}

test("the level rule (Ken, l-under-plan.md §10, 2): one settled level per 6,000 people, never below one per 12,000, at most six with the mine", () => {
    assert.deepEqual(levelCount(5000), { count: 1, auto: 1, least: 1, most: 6 });
    assert.deepEqual(levelCount(20000, { mine: true }), { count: 4, auto: 4, least: 2, most: 5 });
    assert.equal(levelCount(20000, { levels: 1 }).count, 2, "never below one per 12,000");
    assert.equal(levelCount(20000, { levels: 9 }).count, 6, "never above six");
    assert.equal(levelCount(90000, { mine: true }).count, 5, "the mine counts among the six");
    assert.equal(levelCount(20000, { levels: 3 }).count, 3, "the user's number within the range");
    assert.ok(LEVEL_KEYS.includes("entrance") && LEVEL_KEYS.includes("cavernFloor") && LEVEL_KEYS.includes("mine"));
});

test("the levels' names: Entrance near the surface, then the halls by how many there are; Cavern floor; Town and Mine", () => {
    const names = (place) => place.levels.map((level) => level.name).join(" / ");
    assert.equal(names(HOLDS[0].place), "Entrance / Hall");
    assert.equal(names(HOLDS[1].place), "Hall");
    assert.equal(names(HOLDS[2].place), "Entrance / Cavern floor");
    assert.equal(names(HOLDS[3].place), "Cavern floor / Mine");
    assert.equal(names(buildPlace(specOf("Nunararba", "carved"))), "Upper hall / Middle hall / Lower hall / Deep hall / Mine");
    assert.equal(names(miningTown), "Town / Mine");
    assert.equal(names(ownMine), "Mine");
    for (const place of [...HOLDS.map((h) => h.place), miningTown, ownMine]) for (const level of place.levels) assert.ok(LEVEL_KEYS.includes(level.key), `${level.key} is worded`);
});

test("the same place builds the same levels each time, and a worker builds the same", async () => {
    const { spec, place } = HOLDS[1];
    assert.equal(printOf(placeSummary(buildPlace(spec))), printOf(placeSummary(place)));
    const workers = new LocalWorkers({ size: 1 });
    try {
        const made = await workers.place("sholabad", spec);
        assert.equal(printOf(made), printOf(placeSummary(place)), "from plain data in a worker");
        assert.ok(made.workerMs > 0);
    } finally {
        workers.close();
    }
});

test("every level shares one frame; every stair and shaft lands on open floor on both levels it joins", () => {
    for (const { name, place } of [...HOLDS, { name: "Grironcairn", place: miningTown }]) {
        for (const level of place.levels) {
            const frame = level.town ? level.town.frame : level.mine.frame;
            assert.ok(frame.width === place.frame.width && frame.height === place.frame.height, `${name}: ${level.name} has a frame of its own`);
        }
        for (let k = 0; k + 1 < place.levels.length; k++) assert.ok(place.links.some((l) => l.joins.includes(k) && l.joins.includes(k + 1)), `${name}: nothing joins ${place.levels[k].name} and ${place.levels[k + 1].name}`);
        for (const link of place.links) {
            for (const j of link.joins) {
                // The great passage down from an open floor's Entrance starts in the rock behind its gate
                if (j === "surface" || place.levels[j].role === "entrance") continue;
                assert.ok(standsOn(place.levels[j], link.p, link.kind), `${name}: a ${link.kind} at ${link.p.map(Math.round)} not on open floor on ${place.levels[j].name}`);
            }
        }
    }
});

test("near the surface, the gate faces the road's bearing and the town before it stands on the open land; deep down, no gate", () => {
    const carved = HOLDS[0];
    const level = carved.place.levels[0];
    assert.ok(level.town.gate, "a great gate");
    assert.ok(angleBetween(bearingOfVector(level.town.gate.p), carved.spec.gateBearing) <= 8, `the gate faces ${Math.round(bearingOfVector(level.town.gate.p))}°`);
    assert.ok(level.outside?.shore?.mountain && level.outside.stats.houses > 0, "the town before the gate, against the mountain");
    assert.ok(carved.place.links.filter((l) => l.kind === "air").length >= 3, "air shafts rise to the surface");
    const deep = HOLDS[1].place;
    assert.ok(!deep.gate && !deep.levels[0].town.gate && !deep.outside, "a deep place has no gate");
    // On an open floor, the Entrance on the floor's frame (a change from the prototype): its gate on the frame's edge on the road's side
    const floor = HOLDS[2];
    const entrance = floor.place.levels[0];
    assert.equal(entrance.role, "entrance");
    assert.ok(angleBetween(bearingOfVector(entrance.face.gate), floor.spec.gateBearing) <= 2, "the gate on the road's bearing");
    for (const b of entrance.town.buildings) assert.ok(b.poly.every((p) => entrance.face.contains(p)), `a ${b.kind} under the mountain`);
    assert.ok(floor.place.levels[1].town.roads.some((r) => r.bearing === floor.spec.gateBearing), "the floor's gate road below");
});

test("every tunnel reaches a settled level on its bearing", () => {
    for (const { name, spec, place } of HOLDS) {
        for (const { bearing } of spec.tunnels) assert.ok(place.levels.some((l) => l.town && l.town.roads.some((r) => r.bearing === bearing && angleBetween(bearingOfVector(r.points[0]), bearing) <= 5)), `${name}: no tunnel at ${bearing}°`);
    }
});

test("the food closes over the levels: grown and bought make the need, bought near the place's aim", () => {
    for (const { name, spec, place } of HOLDS) {
        const f = place.food;
        assert.equal(f.grown + f.bought, f.need, `${name}: the food balance`);
        assert.ok(f.bought / f.need <= f.aim + 0.1 + 0.15 * (spec.place.population < 3000 ? 1 : 0), `${name}: buys ${Math.round((f.bought / f.need) * 100)}% for an aim of ${Math.round(f.aim * 100)}%`);
        assert.equal(f.fromAbove + f.fromBelow, f.bought, `${name}: bought from above and below`);
        if (spec.gateBearing != null) assert.ok(f.throughGate > 0 && f.outside.grows > 0, `${name}: the fields before the gate`);
    }
});

test("every room on every level can be walked to: chambers, halls, side caverns, galleries, tunnels, the mine's workings, and the stairs and shafts between them", () => {
    for (const { name, place } of HOLDS) {
        for (const [k, level] of place.levels.entries()) {
            // An open floor and its Entrance have no carved rooms: their ways are the streets' checks
            if (!level.mine && !level.town.shore?.cave) continue;
            const found = level.mine ? mineRooms(level.mine) : levelRooms(level.town);
            const landings = place.links.filter((link) => link.joins.includes(k)).map((link) => ({ name: `${link.kind} landing`, p: link.p }));
            const reach = reachability(place.frame, found.passable, found.start, [...found.rooms, ...landings], level.mine ? 2 : 5);
            assert.ok(reach.rooms > 1, `${name}: ${level.name} has rooms to reach`);
            assert.deepEqual([reach.unreached, reach.unsampled], [[], []], `${name}: rooms of ${level.name} that can't be reached, or have no open floor`);
        }
    }
});

test("the place's people live on its settled levels and before its gate, in households that add up", () => {
    for (const { name, spec, place } of HOLDS) {
        let people = 0;
        const towns = place.levels.flatMap((level) => [level.town, level.outside]).filter(Boolean);
        if (place.outside && !towns.includes(place.outside)) towns.push(place.outside);
        for (const town of towns) {
            // The country's farmhouses are counted apart, as on the surface
            assert.equal(householdsOf(town).totals.people, town.input.population, `${name}: a level's people`);
            people += town.input.population;
        }
        assert.equal(people, spec.place.population, `${name}: the place's people`);
    }
});

test("nothing is built or farmed in the rock or the water of an open floor", () => {
    // A floor wide enough shows neither its cavern's walls nor water, so it has no shore
    const floors = HOLDS.map(({ name, place }) => ({ name, floor: place.levels.find((level) => level.role === "floor")?.town })).filter(({ floor }) => floor?.shore);
    assert.ok(floors.length > 0, "a floor with its walls or water in view");
    for (const { name, floor } of floors) {
        assert.ok(floor.buildings.length > 20, `${name}: a built floor`);
        for (const building of floor.buildings) assert.ok(building.poly.every((p) => !floor.shore.wetAt(p)), `${name}: a ${building.kind} in the rock or the water`);
        for (const field of floor.fields.filter((each) => each.use === "arable" || each.use === "pasture")) assert.ok(!floor.shore.wetAt(field.centre ?? field.poly[0]), `${name}: a farm in the rock or the water`);
    }
});

test("a mine below: shafts from the level above reach its workings, and its miners are counted from its stopes", () => {
    for (const [name, place] of [["Nunararba", HOLDS[3].place], ["Grironcairn", miningTown]]) {
        const mine = place.levels.at(-1).mine;
        assert.ok(mine && place.levels.at(-1).role === "mine", `${name}: a mine level`);
        const shafts = place.links.filter((l) => l.kind === "shaft");
        assert.ok(shafts.length >= 1, `${name}: shafts`);
        for (const shaft of shafts) assert.ok(mine.openAt(shaft.p), `${name}: a shaft at ${shaft.p.map(Math.round)} lands in the rock`);
        assert.ok(mine.stats.stopes > 0 && mine.stats.oreTonnes === mine.stats.stopes * 400, `${name}: ${mine.stats.stopes} stopes`);
        const above = place.levels.at(-2);
        assert.deepEqual(above.input.mine, mine.stats, `${name}: the level above counts its miners from the mine`);
    }
    assert.equal(miningTown.levels[1].mine.stats.stopes, 6, "the stopes the run worked");
});

test("a mine of its own: one level, its adit from the mountainside and a shaft, drifts and stopes along the seam", () => {
    const mine = ownMine.levels[0].mine;
    assert.equal(ownMine.levels.length, 1);
    assert.ok(mine.outside, "the mountainside before its adit");
    assert.ok(mine.ways.some((w) => w.kind === "adit"), "an adit");
    assert.equal(mine.stats.stopes, 8);
    assert.ok(mine.ways.filter((w) => w.kind === "drift").length >= 1 && mine.stats.crosscuts > 0);
    const shafts = buildPlace({ kind: "mine", seed: "P0JBVA:mine2", name: "Sunkpit", adit: null, shafts: 2 }).levels[0].mine;
    assert.ok(!shafts.outside && shafts.stats.shafts === 2, "shafts from the surface where there is no mountainside");
});

test("an island town in the sky: its sea open sky, no harbour, light or ships; a port on an air lane has its sky dock, a town without one no landing", () => {
    const port = inputOf("Ambergarde");
    const sky = (input) => ({ ...input, shore: { ...input.shore, body: "sky" }, water: input.water ? { ...input.water, body: "sky" } : null });
    const docked = buildPlace({ kind: "town", town: sky(port) }).levels[0].town;
    assert.equal(docked.shore.body, "sky");
    assert.deepEqual([docked.moles.length, docked.ships.length, docked.light], [0, 0, null], "no harbour, ships or light");
    assert.ok(docked.quays.length > 0 && docked.jetties.length > 0, "a sky dock: its quay, and jetties out over the edge");
    const unported = buildPlace({ kind: "town", town: sky({ ...port, port: false }) }).levels[0].town;
    assert.deepEqual([unported.quays.length, unported.jetties.length], [0, 0], "no landing stage on a cliff");
});

/** A canvas that records how much is drawn on it. */
class RecordingCanvas {
    calls = 0;
    getContext() {
        const canvas = this;
        return new Proxy({}, {
            get: (target, key) => (key in target ? target[key] : key === "canvas" ? canvas : key === "measureText" ? () => ({ width: 10 }) : key === "createPattern" || key === "createLinearGradient" || key === "createRadialGradient" ? () => ({ addColorStop() {}, setTransform() {} }) : () => void canvas.calls++),
            set: (target, key, value) => ((target[key] = value), true),
        });
    }
}

test("every level draws: carved with its links and the town before its gate, an open floor in its biome's look, a mine, and an island's edge", () => {
    const viewOf = (frame) => ({ rect: [-frame.width / 2, -frame.height / 2, frame.width / 2, frame.height / 2], mPerPx: frame.width / 300, widthPx: 300, heightPx: Math.round((300 * frame.height) / frame.width) });
    const drawn = (draw) => {
        const canvas = new RecordingCanvas();
        draw(canvas.getContext("2d"));
        return canvas.calls;
    };
    for (const { name, place } of HOLDS) {
        const view = viewOf(place.frame);
        place.levels.forEach((level, k) => {
            const calls = level.mine
                ? drawn((ctx) => drawMine(ctx, level.mine, view, CAVE, { links: place.links, levelIndex: k, level }))
                : drawn((ctx) => drawTown(ctx, level.town, view, level.role === "floor" ? floorStyle(level.town.input.floor?.biome) : level.role === "entrance" && place.style === "floor" ? ATLAS : CAVE, { outside: level.outside, links: place.links, levelIndex: k, level }));
            assert.ok(calls > 100, `${name}: ${level.name} drew ${calls} calls`);
        });
    }
    assert.ok(drawn((ctx) => drawMine(ctx, ownMine.levels[0].mine, viewOf(ownMine.frame), CAVE)) > 100, "a mine of its own");
    const island = buildPlace({ kind: "town", town: { ...inputOf("Ambergarde"), shore: { ...inputOf("Ambergarde").shore, body: "sky" } } });
    assert.ok(drawn((ctx) => drawTown(ctx, island.levels[0].town, viewOf(island.frame), ATLAS)) > 100, "an island town");
});

test("PlaceInput: each kind's spec from a parent's source (a band's places, a mine of its own)", () => {
    const record = RECORDS.find((r) => r.place.name === "Ballidanget");
    const cavern = { id: "c1", radiusKm: 27, rockM: 640, floorBiome: "fungusForest", outline: record.cavern.outline, water: null };
    const source = {
        mapSeed: "P0JBVA",
        band: { top: 0.5, bottom: 2 },
        places: [
            { id: "hold", name: "Karak", kind: "underground", population: 9000, mix: [{ culture: "stonefolk", share: 1 }], cavern, tunnels: [{ bearing: 30, class: "main" }, { bearing: 150, class: "side" }], nearSurface: true, gate: { x: 10, y: 10 }, gateBearing: 250, security: 0.4, runCulture: "stonefolk", mine: { stopes: 5, households: 60 }, heat: 0.56 },
            { id: "deep", name: "Low", kind: "underground", population: 2000, mix: [], cavern: { ...cavern, radiusKm: 4 }, tunnels: [{ bearing: 90, class: "main" }] },
            { id: "pit", name: "Pit", kind: "mine", mine: { stopes: 3, households: 36 }, heat: 0.56 },
        ],
        surface: null,
        cultures: [{ id: "stonefolk", name: "Stonefolk", colour: "#b0794b", openness: 0.5, nameBase: "Dwarven" }],
        nameBase: "English",
    };
    assert.deepEqual(["hold", "deep", "pit", "none"].map((id) => placeKindOf(source, { id })), ["underground", "underground", "mine", null]);
    const hold = placeInputFrom(source, { id: "hold" });
    assert.equal(hold.kind, "underground");
    assert.equal(hold.seed, "P0JBVA:hold");
    assert.deepEqual([hold.gateBearing, hold.style, hold.floorBiome, hold.rockM, hold.security], [250, "floor", "fungusForest", 640, 0.4], "near the surface, Automatic's open floor in a wide cavern with a rich floor");
    assert.deepEqual([hold.mine, hold.heat], [{ seamBearing: null, stopes: 5, miners: 60 }, 0.56]);
    assert.equal(hold.cultures[0].name, "Stonefolk");
    assert.equal(placeInputFrom(source, { id: "hold" }, { style: "carved", levels: 3 }).style, "carved", "the user's style");
    assert.equal(placeInputFrom(source, { id: "hold" }, { levels: 3 }).levels, 3, "the user's levels");
    assert.equal(placeInputFrom(source, { id: "hold" }, { levels: "auto" }).levels, null);
    const deep = placeInputFrom(source, { id: "deep" });
    assert.deepEqual([deep.gateBearing, deep.style], [null, "carved"], "deep down and in a small cavern, carved");
    const pit = placeInputFrom(source, { id: "pit" });
    assert.deepEqual([pit.kind, pit.adit, pit.shafts, pit.stopes, pit.miners, pit.heat], ["mine", null, 2, 3, 36, 0.56], "a mine below: shafts");
    assert.equal(autoStyle({ radiusKm: PLACE.FLOOR_RADIUS_KM, floorBiome: "shore" }), "floor");
    assert.equal(autoStyle({ radiusKm: 40, floorBiome: "scree" }), "carved");
    assert.equal(autoStyle(null), "carved");
    assert.equal(UNDERGROUND.MOST_LEVELS, 6);
});
