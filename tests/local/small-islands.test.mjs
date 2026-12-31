// Settlements on a small island (its cell all sea at its border), at sea or in the sky: each stands
// on the shore its boats leave from, with roads to the island's other shores, so a village has its
// green and houses and a walled city its gates; its people are housed as an inland place's are.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dist } from "../../src/studios/local/engine/Geometry.js";
import { householdsOf } from "../../src/studios/local/engine/Households.js";
import { frameFor } from "../../src/studios/local/engine/LocalInput.js";
import { buildTown } from "../../src/studios/local/engine/Town.js";
import { shoreDistance } from "../../src/studios/local/engine/town/Shore.js";
import { inputOf } from "./helpers.mjs";

const ALONE = { river: null, otherRivers: [], roads: [], waterRoutes: [] };
const place = (base, change, body = "sea", more = {}) => ({
    ...inputOf(base),
    ...ALONE,
    ...change,
    seed: "small-island",
    frame: frameFor(change.kind, change.population),
    shore: { body, side: 200, stretches: null, island: true },
    water: { body, side: 200 },
    ...more,
});
const VILLAGE = { kind: "village", tier: "village", population: 350, walled: false, port: false, riverPort: false };
const CITY = { kind: "city", tier: "city", population: 15000, walled: true, port: true, riverPort: false };
const built = { village: buildTown(place("Bellde", VILLAGE)), city: buildTown(place("Graymoutht", CITY)), sky: buildTown(place("Bellde", { ...VILLAGE, kind: "town", tier: "town", population: 2500, port: true }, "sky")) };
const wanted = { village: 350, city: 15000, sky: 2500 };

test("each houses all its people, in houses on the island", () => {
    for (const [name, town] of Object.entries(built)) {
        assert.equal(householdsOf(town).totals.people, wanted[name], name);
        for (const b of town.buildings.filter((each) => each.kind === "house")) assert.ok(!b.poly.some((p) => town.shore.wetAt(p)), `${name}: a house out over the edge`);
    }
});

test("each stands by the shore on the side its boats leave from; a sea lane's side before the sea's", () => {
    for (const [name, town] of Object.entries(built)) {
        assert.equal(town.shore.main.bearing, 200, name);
        assert.ok(shoreDistance(town.shore, town.centre) < 160, `${name}: ${shoreDistance(town.shore, town.centre)} m from the shore`);
    }
    const lane = buildTown(place("Bellde", VILLAGE, "sea", { waterRoutes: [{ bearing: 80, transport: "sea", class: "main" }] }));
    assert.equal(lane.shore.main.bearing, 80);
    assert.ok(lane.centre[0] > 0, "on the island's east side");
});

test("its roads run from it to the other shores, and none out over the water", () => {
    for (const [name, town] of Object.entries(built)) {
        assert.ok(town.roads.length >= 3, `${name}: ${town.roads.length} roads`);
        for (const road of town.roads) {
            assert.ok(!road.points.some((p) => town.shore.wetAt(p)), `${name}: a road in the water`);
            assert.ok(shoreDistance(town.shore, road.points[0]) < 120, `${name}: a road ends at the shore`);
            assert.ok(dist(road.points[0], town.centre) > 200, `${name}: a road goes somewhere`);
        }
        if (town.wall) assert.ok(town.wall.gates.length >= 2, `${name}: ${town.wall.gates.length} gates`);
    }
});

test("a port at sea has its quay, harbour and ships, one in the sky its dock; a village a landing", () => {
    const { village, city, sky } = built;
    assert.ok(city.quays.length && city.jetties.length && city.ships.length && city.moles.length === 2);
    assert.ok(sky.quays.length && sky.jetties.length);
    assert.deepEqual([sky.ships.length, sky.moles.length], [0, 0]);
    assert.equal(village.jetties.length, 1);
});

test("its stream rises on the island and runs into the sea", () => {
    for (const [name, { river, shore }] of Object.entries(built)) {
        assert.ok(river.mouth, `${name}: no mouth`);
        assert.ok(!shore.wetAt(river.line[0]) && shoreDistance(shore, river.line[0]) > 100, `${name}: it rises inland`);
    }
});
