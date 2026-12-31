// A cavern edited by hand on the Underground map (Sub B2b2; see UndergroundMap and the Caverns
// tool): drawn, moved, scaled and deleted, and its fields changed, each one snapshot for Undo, on
// P0JBVA's first band. A generated cavern edited is marked so a remake keeps it; one deleted keeps
// its id in `removed`, so a remake doesn't make it again; a hand-drawn cavern is never the
// generator's. The generated tunnels at a moved cavern that are not locked follow it by their end
// waypoint (Ken, 2026-12-05); a locked one stays. Scaled, its lowest point is kept. A view-only
// studio edits nothing. No worker here, so the mask is drawn on the main thread.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { SURFACE_SKIP, p0Studio } from "./helpers.mjs";

let ids = 0;
installPlatform({ ...platform, worldLocks: undefined, store: createWebStore(new MemoryRecords()), utils: { ...platform.utils, randomID: () => `id${++ids}` }, i18n: { localize: (key) => key, format: (key) => key, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

/** The first band's map, and a generated cavern with a generated tunnel at it. */
async function made() {
    const app = await p0Studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const tunnel = map.routes.find((route) => route.generated?.from);
    const cavern = map.cavern(tunnel.generated.from);
    return { app, map, tunnel, cavern };
}

/** The pixels of the map's mask a cavern holds. */
const pixelsOf = (map, id) => {
    const index = map.caverns.findIndex((record) => record.id === id);
    let n = 0;
    for (const value of map.mask) if (value === index) n++;
    return n;
};

test("drawn by hand: its heights in the band, never the generator's, in the mask; Undo takes it away", { skip: SURFACE_SKIP }, async () => {
    const { map } = await made();
    const count = map.caverns.length;
    const square = [100, 100, 140, 100, 140, 140, 100, 140];
    assert.equal(await map.addCavern([0, 0, 1, 1]), null, "two points enclose nothing");
    const done = await map.addCavern(square);
    assert.ok(done);
    const record = map.cavern(done.id);
    assert.equal(map.caverns.length, count + 1);
    assert.equal(record.generated, null);
    assert.ok(record.floorM > record.ceilingM && record.floorM <= map.file.band.bottom * 1000 && record.ceilingM >= map.file.band.top * 1000);
    assert.ok(pixelsOf(map, record.id) > 0, "drawn into the mask");
    assert.equal(map.cavern(record.id).heart.length, 2);
    map.restore(done.before);
    assert.equal(map.caverns.length, count);
    assert.equal(map.cavern(record.id), null);
});

test("drawn on a regional world: the seepage above it is read at its own place on the map", { skip: SURFACE_SKIP }, async () => {
    const world = { zoom: 2, originX: 500, originY: 400, rootW: 5000, rootH: 5000 };
    const app = await p0Studio({ world });
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const { Digest } = await import("../../src/studios/world/layers/Digest.js");
    const digest = Digest.unpack(app.geology.surface.record);
    for (const [x, y] of [[300, 700], [900, 500]]) {
        const done = await map.addCavern([x, y, x + 40, y, x + 40, y + 40, x, y + 40]);
        const want = Digest.sample(digest, x + 20, y + 20).moisture;
        assert.ok(Math.abs(map.cavern(done.id).moisture - want) < 0.02, `${map.cavern(done.id).moisture} for ${want} at ${x}, ${y}`);
    }
});

test("moved: marked edited, its heart with it, unlocked generated tunnels at it follow by their end; a locked one stays", { skip: SURFACE_SKIP }, async () => {
    const { map, tunnel, cavern } = await made();
    const others = map.routes.filter((route) => route !== tunnel && route.generated && (route.generated.from === cavern.id || route.generated.to === cavern.id));
    // Lock one of its other tunnels, if it has one
    const locked = others[0] ?? null;
    if (locked) map.document.mapRoutes = map.routes.map((route) => (route === locked ? { ...route, generated: { ...route.generated, locked: true } } : route));
    const lockedBefore = locked ? JSON.stringify(map.routes.find((route) => route.id === locked.id).waypoints) : null;
    const frame = map.frame();
    const shift = 30;
    const points = map.toMap(cavern.points).map((value, k) => (k % 2 ? value + shift : value + shift));
    const done = await map.reshapeCavern(cavern.id, points, { dx: shift, dy: shift });
    assert.ok(done);
    const moved = map.cavern(cavern.id);
    assert.equal(moved.generated.edited, true);
    assert.ok(Math.abs(moved.heart[0] - (cavern.heart[0] + shift / frame.zoom)) < 1e-6);
    const followed = map.routes.find((route) => route.id === tunnel.id);
    const end = tunnel.generated.from === cavern.id ? 0 : followed.waypoints.length - 1;
    assert.notEqual(followed.waypoints[end], tunnel.waypoints[end], "its end waypoint moved to the new heart");
    assert.deepEqual(followed.waypoints.slice(1, -1), tunnel.waypoints.slice(1, -1), "its waypoints between kept");
    assert.ok(!followed.generated.edited, "following is not the reader's edit");
    if (locked) assert.equal(JSON.stringify(map.routes.find((route) => route.id === locked.id).waypoints), lockedBefore, "a locked tunnel stays");
    // Undo puts the cavern and its tunnels back
    map.restore(done.before);
    assert.deepEqual(map.cavern(cavern.id).points, cavern.points);
    assert.deepEqual(map.routes.find((route) => route.id === tunnel.id).waypoints, tunnel.waypoints);
});

test("scaled about its heart and its area set in the inspector: its lowest point kept, its area as asked", { skip: SURFACE_SKIP }, async () => {
    const { map, cavern } = await made();
    const lowest = map.lowestKm(cavern);
    const area = map.areaKm2(cavern);
    assert.ok(await map.changeCavern(cavern.id, { areaKm2: area * 2 }));
    const scaled = map.cavern(cavern.id);
    assert.ok(Math.abs(map.areaKm2(scaled) / area - 2) < 0.05, `about twice: ${map.areaKm2(scaled) / area}`);
    assert.ok(Math.abs(map.lowestKm(scaled) - lowest) < 0.0015, "its lowest point kept");
    assert.equal(scaled.generated.edited, true);
    // Its lowest point set, held in the band
    assert.ok(await map.changeCavern(cavern.id, { lowestKm: 0.2 }));
    assert.ok(Math.abs(map.lowestKm(map.cavern(cavern.id)) - 0.2) < 0.0015);
    await map.changeCavern(cavern.id, { lowestKm: 99 });
    const high = map.cavern(cavern.id);
    assert.ok(high.ceilingM >= map.file.band.top * 1000, "never above the band");
});

test("fields: name, water and Lock (a floor is painted since B2b4, never a field); Lock alone is not an edit; a change that changes nothing is no step", { skip: SURFACE_SKIP }, async () => {
    const { map, cavern } = await made();
    assert.ok(await map.changeCavern(cavern.id, { locked: true }));
    assert.equal(map.cavern(cavern.id).generated.locked, true);
    assert.ok(!map.cavern(cavern.id).generated.edited, "Lock is not an edit");
    assert.ok(await map.changeCavern(cavern.id, { name: "  the Hall  ", water: "drowned", floor: "fungusForest" }));
    const changed = map.cavern(cavern.id);
    assert.deepEqual([changed.name, changed.water, changed.floor, changed.generated.edited], ["the Hall", "drowned", undefined, true], "a floor is no field of a cavern's (Sub B2b4)");
    assert.equal(map.waters()[map.caverns.indexOf(changed)].kind, "drowned", "the reader's water wins over its heights");
    assert.equal(await map.changeCavern(cavern.id, { name: "the Hall" }), null);
    assert.ok(await map.changeCavern(cavern.id, { water: null, name: "" }));
    const back = map.cavern(cavern.id);
    assert.ok(!("water" in back) && !("floor" in back) && !("name" in back));
    assert.ok(await map.changeCavern(cavern.id, { water: "lake" }));
    assert.ok(await map.changeCavern(cavern.id, { water: "<script>" }));
    assert.ok(!("water" in map.cavern(cavern.id)), "a water that is not a choice is none");
});

test("deleted: a generated cavern's id kept so a remake doesn't make it again; an edited one kept by the remake", { skip: SURFACE_SKIP }, async () => {
    const { map, tunnel, cavern } = await made();
    const gone = map.caverns.find((record) => record.generated && record.id !== cavern.id && record.id !== tunnel.generated.to);
    assert.ok(await map.removeCavern(gone.id));
    assert.deepEqual(map.removed, [gone.id]);
    assert.ok(await map.changeCavern(cavern.id, { name: "the Hall" }));
    assert.ok(await map.remake({ settings: { sizeKm: 3.4 } }));
    assert.ok(!map.caverns.some((record) => record.id === gone.id), "not made again");
    assert.equal(map.cavern(cavern.id)?.name, "the Hall", "the edited cavern kept");
    // A hand-drawn cavern deleted leaves nothing in removed
    const drawn = await map.addCavern([100, 100, 140, 100, 140, 140, 100, 140]);
    assert.ok(await map.removeCavern(drawn.id));
    assert.ok(!map.removed.includes(drawn.id));
});

test("a view-only studio edits nothing", { skip: SURFACE_SKIP }, async () => {
    const { app, map, cavern } = await made();
    app.viewOnly = true;
    assert.equal(await map.addCavern([100, 100, 140, 100, 140, 140, 100, 140]), null);
    assert.equal(await map.reshapeCavern(cavern.id, map.toMap(cavern.points).map((v) => v + 5), { dx: 5, dy: 5 }), null);
    assert.equal(await map.removeCavern(cavern.id), null);
    assert.equal(await map.changeCavern(cavern.id, { name: "x" }), null);
});
