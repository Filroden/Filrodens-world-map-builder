// An island town's ways down (Layers 2.5c; WaysDown): the sky anchors and landings on its own
// island, from the land as made and the links' points, each with the settlement at its foot; the
// same whichever map is in view; nothing not shown to everyone.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { platform } from "../../src/platform/index.js";
import { LINK_KINDS } from "../../src/kernel/worlds/WorldRecord.js";

const { WaysDown } = await import("../../src/studios/world/settlement/WaysDown.js");
assert.ok(platform);

/** A sky 60 by 40 pixels of 2 km: one island from x 5 to 24 with a lake in it, another from x 35 to 50. */
const [width, height] = [60, 40];
const elevation = new Float32Array(width * height);
const waterMask = new Int16Array(width * height);
for (let y = 10; y < 30; y++) {
    for (let x = 5; x < 25; x++) elevation[y * width + x] = 0.8;
    for (let x = 35; x < 51; x++) elevation[y * width + x] = 0.8;
    // A lake across the first island: still one land
    elevation[y * width + 15] = 0.1;
    waterMask[y * width + 15] = 1;
}

const town = (id, x, y, extra = {}) => ({ id, name: id, x, y, pinStyle: "town", ...extra });
const link = (id, x, y, extra = {}) => ({ id, kind: LINK_KINDS.SKY_ANCHOR, x, y, upper: "sky", lower: "surface", place: null, generated: null, ...extra });

function studio({ links, below = [], seats = null }) {
    const surface = { id: "surface", mapPins: below, modelRun: seats };
    const sky = { id: "skyDoc", mapPins: [] };
    return { mapWidth: width, mapHeight: height, uiState: { world: null, customPinStyles: [{ id: "town", tier: "town" }] }, surfaceDocument: surface, document: sky, underground: { ordered: [] }, aerial: { made: { id: "sky", document: sky } }, worldLinks: links };
}
const source = (places) => ({ sky: true, map: { width, height, elevation, waterMask, seaLevel: 0.5, kmPerPx: 2 }, places });
const waysOf = (app, places) => WaysDown.into(app, source(places)).places.map((place) => place.waysDown);

test("each island town names the ways on its own island, the nearest first, with how far and which way; a lake doesn't part an island", () => {
    const app = studio({ links: [link("ai0_0", 20, 20), link("hland", 10, 20, { kind: LINK_KINDS.LANDING }), link("ai1_0", 40, 20), link("mc1_1", 10, 20, { upper: "surface", lower: "u1" })] });
    const [west, east] = waysOf(app, [{ x: 10, y: 20 }, { x: 40, y: 25 }]);
    assert.deepEqual(west, [{ kind: "landing", bearing: 0, km: 0 }, { kind: "skyAnchor", bearing: 90, km: 20 }], "across the lake, a landing in the town");
    assert.deepEqual(east, [{ kind: "skyAnchor", bearing: 0, km: 10 }]);
    assert.deepEqual(waysOf(studio({ links: [] }), [{ x: 10, y: 20 }]), [[]], "none: an empty list");
    assert.equal(WaysDown.into(app, null), null, "a map not made yet");
});

test("a landing just off its island's coast is still that island's; one out in open sky is nobody's", () => {
    const app = studio({ links: [link("h1", 26, 20, { kind: LINK_KINDS.LANDING }), link("h2", 30, 20, { kind: LINK_KINDS.LANDING })] });
    assert.deepEqual(waysOf(app, [{ x: 20, y: 20 }, { x: 40, y: 20 }]), [[{ kind: "landing", bearing: 90, km: 12 }], []]);
});

test("the settlement at a way's foot: the one built at it, else the nearest close by; never one hidden, nor a ruin", () => {
    const near = [town("Ambergarde", 21, 20), town("Farford", 20, 26)];
    const foot = (below, extra = {}, seats = null) => waysOf(studio({ links: [link("ai0_0", 20, 20, extra)], below, seats }), [{ x: 10, y: 20 }])[0][0]?.name;
    assert.equal(foot(near), "Ambergarde");
    assert.equal(foot([near[1]]), undefined, "too far to stand at it");
    assert.equal(foot([town("Secret", 20, 20, { visibility: "gm" })]), undefined, "a settlement for the GM only");
    assert.equal(foot([town("Old Keep", 20, 20, { pinStyle: null, generated: { tier: "ruin" } })]), undefined);
    const built = town("Seaton", 20, 20, { generated: { run: "r1", sourceId: 7, kind: "town", tier: "town" } });
    assert.equal(foot([town("Closer", 20, 20), built], { seat: true }, { run: "r1", seats: { links: [{ link: "ai0_0", x: 20, y: 20, place: 7 }] } }), "Seaton", "the run's own there");
});

test("a link not shown to everyone is left out of a report the players may see", () => {
    const app = studio({ links: [link("ai0_0", 20, 20, { visibility: "gm" }), link("ai0_1", 20, 25, { visibility: "none" })] });
    assert.deepEqual(waysOf(app, [{ x: 10, y: 20 }]), [[]]);
});
