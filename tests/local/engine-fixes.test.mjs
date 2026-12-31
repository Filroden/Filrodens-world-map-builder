// Smaller fixes to the settlement engine and what it reads: an island's lake, a wood's edge trees,
// the oldest people in the age figures, a mine's workings by its shafts, a hold's gate on its rock
// face, a worked estate out of the built-up ground.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SettingRows } from "../../src/studios/local/app/SettingRows.js";
import { dist, pointInPolygon } from "../../src/studios/local/engine/Geometry.js";
import { householdsOf } from "../../src/studios/local/engine/Households.js";
import { skyInput } from "../../src/studios/local/engine/PlaceInput.js";
import { buildTown } from "../../src/studios/local/engine/Town.js";
import { buildPlace } from "../../src/studios/local/engine/Underground.js";
import { inputOf } from "./helpers.mjs";

const tools = { localize: (key) => key, format: (key, data) => `${key}${JSON.stringify(data)}`, height: (m) => `${Math.round(m)} m` };
const idsOf = (input) => SettingRows.of(input, tools).map((row) => row.id ?? row.label.split(".").pop());

test("a town by a lake on a sky island keeps its lake, and one inland on it reads as an island's", () => {
    const bodies = ({ shore, water }) => [shore?.body, water?.body];
    const by = (body) => ({ shore: { body, side: 90 }, water: { body, side: 90 } });
    assert.deepEqual(bodies(skyInput(by("lake"))), ["lake", "lake"]);
    assert.deepEqual(bodies(skyInput(by("sea"))), ["sky", "sky"]);
    assert.deepEqual(skyInput({ shore: null, water: null }), { shore: null, water: null });
    const lake = idsOf({ shore: { body: "lake", side: 90 }, water: { body: "lake", side: 90 }, waysDown: [], waterRoutes: [] });
    assert.deepEqual(lake, ["openSky", "water", "waysDown", "airLanes"]);
    const inland = idsOf({ biome: "GRASSLAND", shore: null, waysDown: [], waterRoutes: [] });
    assert.deepEqual(inland, ["openSky", "waysDown", "airLanes"], "no Land or Roads: they are the Surface map's");
});

test("a wood's edge trees stand in the wood", () => {
    const town = buildTown(inputOf("Graymoutht"));
    const woods = town.fields.filter((field) => field.use === "wood");
    const trees = woods.flatMap((field) => (field.trees ?? []).filter((tree) => tree[2] > 4.5).map((tree) => ({ field, tree })));
    assert.ok(trees.length > 50, `${trees.length} large trees`);
    const inside = trees.filter(({ field, tree }) => pointInPolygon(tree, field.poly)).length;
    assert.ok(inside / trees.length > 0.8, `${inside} of ${trees.length} inside their wood`);
});

test("the age figures count everyone, the oldest parents too", () => {
    for (const name of ["Graymoutht", "Ambergarde"]) {
        const { houses, farms, totals } = householdsOf(buildTown(inputOf(name)));
        assert.ok([...houses, ...farms].some((h) => h.members.some((m) => m.age > 80)), `${name} has someone over 80`);
        const people = [...houses, ...farms].flatMap((h) => h.members);
        assert.ok(Math.abs(totals.ageBands.at(-1).got - people.filter((m) => m.age >= 60).length / people.length) < 0.0006, `${name}'s last band is everyone of 60 and over`);
    }
});

test("a mine of its own works the seam nearest its shafts first", () => {
    for (const seed of ["one", "two", "three", "four"]) {
        const mine = (stopes) => buildPlace({ kind: "mine", seed, name: "Pit", adit: null, shafts: 2, stopes }).levels[0].mine;
        const all = mine(null);
        const some = mine(3);
        const near = (stope) => Math.min(...all.landings.map((shaft) => dist(stope.c, shaft)));
        const nearest = all.stopes.map(near).sort((a, b) => a - b).slice(0, 3);
        assert.deepEqual(some.stopes.map(near).sort((a, b) => a - b), nearest, seed);
    }
});

test("a hold's gate stands on its rock face", () => {
    const surface = { biome: "GRASSLAND", climate: { temperature: 0.5, moisture: 0.5 }, relief: { heightM: 400, slopeMPerKm: 60, downhill: 180, lie: "slope" }, routes: [], neighbours: [] };
    for (const seed of ["one", "two", "three"]) {
        const spec = { kind: "underground", seed, place: { id: "h", name: "Hold", population: 3000 }, tunnels: [], gateBearing: 180, mine: null, levels: 1, style: "carved", security: 0.5, cultures: [{ name: "Local", share: 1, openness: 0.5, nameBase: "English" }], surface };
        const town = buildPlace(spec).levels.map((level) => level.town).find((each) => each?.gate);
        assert.ok(Math.abs(town.shore.cave.outside.into(town.gate.p)) < 0.5, `${seed}: ${town.shore.cave.outside.into(town.gate.p)} m off the face`);
    }
});
