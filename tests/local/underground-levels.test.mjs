// Settlement maps with levels, built a level at a time (L-under b): a place's builder gives the
// level it opens on first and the rest when asked for, the same as the whole place built at once;
// the worker holds each level as a version of its own (drawn, kept and released with its place),
// draws the level above over a level, and draws a mine's picture and its labels apart.
import "../support/web-worker-shim.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildPlace, placeBuilder, undergroundInput } from "../../src/studios/local/engine/Underground.js";
import { TASKS, levelId, levelOfId, levelStyle } from "../../src/studios/local/LocalTasks.js";
import { ATLAS, CAVE } from "../../src/studios/local/render/Styles.js";
import { FIXTURES, inputOf } from "./helpers.mjs";

const RECORDS = ["underground-inputs.json", "underground-inputs-mines.json"].flatMap((file) => JSON.parse(readFileSync(join(FIXTURES, "underground", file), "utf8")));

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
        floorBiome: r.cavern?.floor === "lakeShore" || r.cavern?.floor === "seaShore" ? "shore" : (r.cavern?.floor ?? null),
        cavern: r.cavern,
        style,
    });
}

/** A level's figures for comparing two builds. */
const printOf = (level) => JSON.stringify({ key: level.key, role: level.role, stats: level.town?.stats ?? level.mine?.stats, outside: level.outside?.stats ?? null });

test("a carved place built a level at a time is the place built whole", () => {
    const spec = specOf("Ballidanget", "carved");
    const whole = buildPlace(spec);
    const builder = placeBuilder(spec);
    assert.equal(builder.names.length, whole.levels.length);
    assert.deepEqual(builder.names.map((n) => n.key), whole.levels.map((l) => l.key));
    assert.equal(builder.opens, whole.levels.findIndex((l) => l.key === "entrance") >= 0 ? whole.levels.findIndex((l) => l.key === "entrance") : 0);
    assert.equal(builder.built(builder.opens), false);
    // The bottom level first: each level stands on its own plan, whatever order they are built in
    for (let k = whole.levels.length - 1; k >= 0; k--) assert.equal(printOf(builder.level(k)), printOf(whole.levels[k]), `level ${k}`);
    assert.ok(builder.names.every((_, k) => builder.built(k)));
    assert.deepEqual(JSON.stringify(builder.place().links), JSON.stringify(whole.links));
    assert.equal(builder.people.reduce((a, n) => a + n, 0) > 0, true);
});

test("level ids", () => {
    assert.equal(levelId("v1", 2), "v1#2");
    assert.deepEqual(levelOfId("v1#2"), { id: "v1", k: 2 });
    assert.equal(levelOfId("v1"), null);
});

test("each level's look: below the cave's, on the surface the look chosen", () => {
    assert.equal(levelStyle({ role: "gate" }, ATLAS), CAVE);
    assert.equal(levelStyle({ role: "mine" }, ATLAS), CAVE);
    assert.equal(levelStyle({ role: "town" }, ATLAS), ATLAS);
    assert.equal(levelStyle({}, ATLAS), ATLAS);
});

test("the worker holds a place's levels, keeps them and releases them with it", () => {
    const spec = specOf("Ballidanget", "carved");
    const built = TASKS.build({ id: "t1", input: spec }).value;
    assert.equal(built.levelId, "t1#" + built.place.opens);
    assert.ok(built.townView.width > 0 && built.townView.width <= built.frame.width);
    const others = built.place.levels.map((_, k) => k).filter((k) => k !== built.place.opens);
    for (const k of others) assert.equal(TASKS.level({ id: "t1", k }).value.level, k);
    // Each level comes back with its stairs and shafts, which the canvas's labels mark (Ken's tests)
    assert.ok(built.place.levels.length > 1);
    for (const k of built.place.levels.keys()) {
        const { links } = k === built.place.opens ? built : TASKS.level({ id: "t1", k }).value;
        assert.ok(links.length > 0 && links.every((link) => link.joins.includes(k) && Number.isFinite(link.p[0])), `level ${k}'s links`);
    }
    // The Entrance's households take in the town before its gate
    const kept = TASKS.keep({ id: built.levelId, town: false }).value;
    assert.ok(kept.households.houses.length > 0);
    assert.equal(kept.homes.offsets.length, kept.households.houses.length + kept.households.farms.length + 1);
    TASKS.release({ ids: ["t1"] });
    assert.throws(() => TASKS.keep({ id: built.levelId }));
    assert.throws(() => TASKS.level({ id: "t1", k: 0 }));
});

test("a mining town's mine is a level with no households", () => {
    const built = TASKS.build({ id: "t2", input: { kind: "miningTown", town: inputOf("Grironcairn"), mine: { seamBearing: null, stopes: 6 } } }).value;
    const mineK = built.place.levels.findIndex((l) => l.role === "mine");
    assert.ok(mineK > 0);
    const mine = TASKS.level({ id: "t2", k: mineK }).value;
    assert.equal(mine.kind, "mine");
    assert.ok(mine.links.some((link) => link.kind === "shaft" && link.joins.includes(mineK)), "its shafts up to the town");
    assert.ok(mine.townView.width > 0);
    assert.equal(TASKS.keep({ id: mine.levelId, town: false }).value.households, null);
    TASKS.release({ ids: ["t2"] });
});
