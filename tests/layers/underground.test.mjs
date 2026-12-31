// An Underground map's engine and file (Sub B2a2, records since Sub B2b1), promoted from the layers
// prototype's Y1 on the module's P0JBVA: the network is deterministic (its fingerprint and counts
// the baseline), one network, and the job made from it gives its caverns as records and their mask;
// caverns kept by the rock over the band; the surface flooding nothing (Sub B2b1b: every cavern
// keeps its seepage, its water following its heights, see caverns-and-tunnels.test.mjs); breaches; the tunnels a tree with short loops, refined without moving their points; a crop
// finding its parent's caverns; speed. Then the file: written and read back the same, every damaged
// part refused or set to its default. The baselines move only on purpose: a change to them moves
// the caverns of every Underground map made after it.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SURFACE_SKIP, loadP0Surface } from "./helpers.mjs";

const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { Geology } = await import("../../src/studios/world/layers/Geology.js");
const { Noise } = await import("../../src/studios/world/layers/Noise.js");
const { REALM, Realm } = await import("../../src/studios/world/layers/Realm.js");
const { Caverns } = await import("../../src/studios/world/layers/Caverns.js");
const { LayerJobs } = await import("../../src/studios/world/layers/LayerJobs.js");
const { SETTING_DEFAULTS, SETTING_LIMITS, UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { Water } = await import("../../src/studios/world/layers/Water.js");
const { createMeshBlock } = await import("../../src/studios/world/mesh/Schema.js");

/**
 * The module's P0JBVA, first band (0.5 to 2 km), seed "P0JBVA:underground:1": the B2a2 probe's
 * figures. Moved by Sub B2b1b (Ken, 2026-12-05): no cavern grown by the surface's water (the
 * fingerprint was 5d0e8a33, with 433 dry caverns, 19 lakes and 25 seas), and the tree's cost
 * counting breaches only (its tunnels' counts are as they were on this seed).
 */
const BASELINE = Object.freeze({ network: "7a6c5695", caverns: 477, tunnels: { main: 476, side: 171 }, sites: 1216, breached: 391 });
const BAND = Object.freeze({ top: 0.5, bottom: 2 });

let made = null;
/** P0JBVA's digest and its first Underground map's network and records, made once. */
function p0Made() {
    if (made) return made;
    const { mapData, surface } = loadP0Surface();
    const record = Digest.record(Digest.build(surface, surface.seaLevel), { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null });
    const digest = Digest.unpack(record);
    const frame = Frame.of(mapData);
    // The probe's seed text, kept so its figures stay the baseline (a new map's seed is "P0JBVA-1" since B2a2)
    const seedText = `${mapData.seed}:underground:1`;
    const seed = Noise.seedOf(seedText);
    const started = performance.now();
    const network = Realm.build({ digest, frame, band: BAND, seed });
    const buildMs = performance.now() - started;
    const caverns = Water.fit(Caverns.fromNetwork(network), network);
    made = { mapData, record, digest, frame, seedText, seed, network, caverns, buildMs };
    return made;
}

const countBy = (list, key) => list.reduce((counts, item) => ({ ...counts, [item[key]]: (counts[item[key]] ?? 0) + 1 }), {});

test("the network is deterministic: P0JBVA's caverns and tunnels as their baseline, one network; the job gives its records", { skip: SURFACE_SKIP }, () => {
    const { digest, frame, seed, network, caverns, record, seedText } = p0Made();
    assert.equal(Realm.fingerprint(network), BASELINE.network);
    assert.equal(network.nodes.length, BASELINE.caverns);
    assert.deepEqual(countBy(network.tunnels, "class"), BASELINE.tunnels);
    assert.deepEqual(network.stats, { sites: BASELINE.sites, breached: BASELINE.breached });
    assert.equal(Realm.components(network), 1, "every cavern reaches every other");
    assert.equal(Realm.fingerprint(Realm.build({ digest, frame, band: BAND, seed })), BASELINE.network, "the same digest, the same network");
    // The worker's job: what the records were made with (no caverns or tunnels), the caverns as records, and their mask
    const job = LayerJobs.network({ record, frame, band: BAND, seed: seedText });
    assert.equal("nodes" in job.network || "tunnels" in job.network, false);
    assert.equal(job.network.seed, network.seed);
    assert.deepEqual(job.caverns, caverns);
    assert.deepEqual(job.mask, Caverns.rasterise(caverns, frame, { seed }));
    assert.deepEqual(LayerJobs.caverns({ caverns, frame, seed }).mask, job.mask, "drawn again from the records alone");
    // Another seed, other caverns
    assert.notEqual(Realm.fingerprint(Realm.build({ digest, frame, band: BAND, seed: Noise.seedOf("P0JBVA:underground:2") })), BASELINE.network);
});

test("caverns are kept by the rock over the band: none where it is breached, more and larger deeper down", { skip: SURFACE_SKIP }, () => {
    const { digest, frame, seed, network } = p0Made();
    for (const node of network.nodes) assert.ok(node.rockM > 0, `${node.id} lies under rock`);
    const deep = Realm.build({ digest, frame, band: { top: 2, bottom: 3.5 }, seed });
    assert.ok(deep.stats.breached < network.stats.breached, "fewer breaches deeper");
    assert.ok(deep.nodes.length > network.nodes.length, "more caverns kept deeper");
    const median = (nodes) => nodes.map((node) => node.radiusKm).sort((a, b) => a - b)[Math.floor(nodes.length / 2)];
    assert.ok(median(deep.nodes) > median(network.nodes), "larger deeper");
    for (const node of network.nodes) assert.ok(node.radiusKm >= REALM.MIN_RADIUS_KM && node.radiusKm <= REALM.MAX_RADIUS_KM);
});

test("the largest cavern grows with Cavern size past 12 km, and is 45 km up to it, so maps made at those sizes stay as they were", { skip: SURFACE_SKIP }, () => {
    for (const sizeKm of [0.5, 2.6, 8, 12]) assert.equal(Realm.maxRadiusKm(sizeKm), 45);
    assert.equal(Realm.maxRadiusKm(24), 90);
    const { digest, frame } = p0Made();
    const build = (spacingKm, sizeKm) => Realm.build({ digest, frame, band: BAND, seed: Noise.seedOf("P0JBVA-1"), settings: { spacingKm, sizeKm } });
    const largest = (network) => Math.max(...network.nodes.map((node) => node.radiusKm));
    // The tutorial's settings: the network as it was before the cap grew
    const tutorial = build(200, 12);
    assert.equal(Realm.fingerprint(tutorial), "4287c5f9");
    assert.equal(largest(tutorial), 45);
    assert.ok(largest(build(200, 24)) > 45 && largest(build(200, 24)) <= 90);
});

test("a new Underground map's Cavern spacing and Cavern size follow the world's size, within their limits (Ken, 2026-12-30)", () => {
    const of = (width, height, kmPerPx) => UndergroundFile.defaultsFor({ width, height, kmPerPx });
    const pair = (settings) => [settings.spacingKm, settings.sizeKm];
    assert.deepEqual(of(2000, 1600, 2.153378740491324), { ...SETTING_DEFAULTS, spacingKm: 150, sizeKm: 8.2 }, "P0JBVA");
    assert.deepEqual(pair(of(1000, 1000, 3.4454)), [120, 6.5], "a new 1000 x 1000 world");
    assert.deepEqual(pair(of(100, 1000, 0.01)), [20, 0.5], "a very small one");
    assert.deepEqual(pair(of(10000, 1000, 10)), [1000, 40], "a very large one");
    assert.deepEqual(UndergroundFile.defaultsFor(null), { ...SETTING_DEFAULTS });
    // A file whose settings can't be read keeps the plain defaults
    assert.deepEqual(UndergroundFile.settings({}), { ...SETTING_DEFAULTS });
});

test("the surface floods nothing (Sub B2b1b): every cavern keeps its seepage and no kind, sized by the rock alone; a tunnel's cost counts breaches only", { skip: SURFACE_SKIP }, () => {
    const { digest, network, caverns, frame } = p0Made();
    const topM = BAND.top * 1000;
    for (const node of network.nodes) {
        assert.equal(node.kind, undefined, `${node.id} keeps no kind`);
        assert.equal(node.waterTable, undefined);
        assert.ok(node.moisture >= 0 && node.moisture <= 1, `${node.id} keeps its seepage`);
    }
    for (const cavern of caverns) assert.ok(Water.hasHeights(cavern, BAND) && cavern.kind === undefined, `${cavern.id}: heights, no kind`);
    // Under the sea a cavern is no larger than its rock and its draw make it (B2b1 grew a sea six times)
    const atSea = network.nodes.filter((node) => Digest.sample(digest, node.x * frame.zoom, node.y * frame.zoom).sea);
    assert.ok(atSea.length > 5, `${atSea.length} caverns under the sea`);
    const median = (nodes) => nodes.map((node) => node.radiusKm).sort((a, b) => a - b)[Math.floor(nodes.length / 2)];
    assert.ok(median(atSea) < 2 * median(network.nodes), "no larger under the sea");
    // The breach share: a course through no breach costs its length alone, wherever the sea lies above
    const digestAt = (x, y) => Digest.sample(digest, x * frame.zoom, y * frame.zoom);
    for (const tunnel of network.tunnels.slice(0, 50)) {
        const [a, b] = [network.nodes[tunnel.a], network.nodes[tunnel.b]];
        const share = Realm.breachShare(digestAt, [a.x, a.y], [b.x, b.y], topM);
        assert.ok(share >= 0 && share <= 1);
    }
    // A tunnel's record holds only its course's key: no flooding, no width (flooding is the band's water, see Water)
    for (const tunnel of network.tunnels) assert.deepEqual(Object.keys(tunnel).sort(), ["a", "b", "class", "id", "key", "lengthKm"]);
});

test("tunnels: the main ways a spanning tree, side tunnels short; a course refined without moving its points", { skip: SURFACE_SKIP }, () => {
    const { network } = p0Made();
    const main = network.tunnels.filter((tunnel) => tunnel.class === "main");
    assert.equal(main.length, network.nodes.length - 1, "a tree over one network");
    for (const tunnel of network.tunnels.filter((each) => each.class === "side")) assert.ok(tunnel.lengthKm < REALM.LOOP_REACH * network.spacingPx * network.kmPerPx + 0.1);
    const tunnel = main[0];
    const ends = [network.nodes[tunnel.a], network.nodes[tunnel.b]].map((node) => [node.x, node.y]);
    const once = Realm.displaced(ends, tunnel.key, 0, network.seed);
    const twice = Realm.displaced(once, tunnel.key, 1, network.seed);
    assert.equal(twice.length, 5);
    for (const [k, point] of once.entries()) assert.deepEqual(twice[k * 2], point, "the coarse points stay where they were");
    assert.deepEqual(Realm.displaced(ends, tunnel.key, 0, network.seed), once, "keyed: the same every time");
});

test("a regional crop finds its parent's caverns, and one of its own is built over it from its own digest", { skip: SURFACE_SKIP }, () => {
    const { digest, caverns, frame, seed } = p0Made();
    const crop = Frame.of({ mapWidth: 800, mapHeight: 600, world: { zoom: 4, originX: 600, originY: 400, rootW: 2000, rootH: 1600 }, params: {} });
    // A network made over the crop (a regional world with no parent left): the root's sites that lie on it
    const cropDigest = { ...digest, kmPerPx: crop.kmPerPx };
    const settings = { spacingKm: 30, sizeKm: 2 };
    const own = Realm.build({ digest: cropDigest, frame: crop, band: BAND, seed: 1, settings });
    assert.ok(own.nodes.length > 0 && own.tunnels.length >= own.nodes.length - 1);
    for (const node of own.nodes) assert.ok(node.x >= 600 && node.x < 800 && node.y >= 400 && node.y < 550, `${node.id} on the crop`);
    const mask = Caverns.rasterise(caverns, frame, { seed });
    const regional = Caverns.rasterise(caverns, crop, { seed });
    let checked = 0;
    for (const [index, cavern] of caverns.entries()) {
        const [hx, hy] = Caverns.heartOf(cavern);
        const at = Frame.fromRoot(crop, hx, hy);
        const px = Math.floor(at.x);
        const py = Math.floor(at.y);
        if (px < 0 || py < 0 || px >= crop.width || py >= crop.height || Caverns.radiusOf(cavern) < 1) continue;
        // A cavern's heart lies in it on both maps (its walls take finer detail on the crop)
        if (mask[Math.floor(hy) * frame.width + Math.floor(hx)] !== index) continue;
        assert.equal(regional[py * crop.width + px], index, `${cavern.id} in the crop`);
        checked++;
    }
    assert.ok(checked >= 5, `${checked} caverns checked in the crop`);
});

test("the network is quick", { skip: SURFACE_SKIP }, () => {
    const { buildMs } = p0Made();
    // The prototype's 17 ms, with room for a slow runner
    assert.ok(buildMs < 1000, `the network in ${buildMs.toFixed(0)} ms`);
});

/** A made file of P0JBVA's first band: its records, its mesh block, no tunnels (see underground-maps.test.mjs for those). */
function madeFile() {
    const { mapData, network, caverns, seedText } = p0Made();
    const { nodes: _nodes, tunnels: _tunnels, ...meta } = network;
    const mesh = createMeshBlock({ ...mapData, seed: seedText, mesh: undefined });
    return { ...UndergroundFile.create({ number: 1, name: " the Deeps ", seed: seedText, band: BAND }), mesh, network: meta, caverns, madeFrom: "a".repeat(32), madeAt: "2026-12-02T09:00:00.000Z" };
}

test("the file: written and read back the same, its records whole", { skip: SURFACE_SKIP }, () => {
    const { caverns } = p0Made();
    const written = UndergroundFile.write(madeFile());
    assert.equal(written.name, "the Deeps");
    assert.deepEqual(UndergroundFile.read(JSON.parse(JSON.stringify(written))), written, "through JSON and back");
    assert.equal(written.caverns.length, caverns.length);
    assert.deepEqual(written.caverns[0].points, caverns[0].points);
    assert.deepEqual(written.settings, { ...SETTING_DEFAULTS });
    assert.equal(written.settings.fracture, 0.5, "Medium");
    assert.deepEqual(written.removed, []);
    assert.equal(written.version, 1, "still version 1 (Ken, 2026-12-04): a file in B2a2's shape is made again");
});

test("a damaged file: a damaged cavern or tunnel dropped, a setting out of range its default, no number or band refused", { skip: SURFACE_SKIP }, () => {
    const good = madeFile();
    const damaged = (change) => UndergroundFile.read({ ...structuredClone(good), ...change });
    const [first, ...rest] = good.caverns;
    // A kind (B2b1's) is left behind, whatever it was; heights out of the band or out of order are given again
    assert.equal(damaged({ caverns: [{ ...first, kind: "lava" }, ...rest] }).caverns[0].kind, undefined, "a kind left behind");
    const regiven = damaged({ caverns: [{ ...first, floorM: 9e9, ceilingM: "deep" }, { ...rest[0], ceilingM: rest[0].floorM + 10 }, ...rest.slice(1)] }).caverns;
    assert.deepEqual(Water.fieldsOf(regiven[0]), Water.fieldsOf(first), "heights out of the band given again, the same");
    assert.deepEqual(Water.fieldsOf(regiven[1]), Water.fieldsOf(rest[0]), "heights out of order given again, the same");
    assert.equal(damaged({ caverns: [{ ...first, rockM: "deep" }, ...rest] }).caverns.length, rest.length, "a cavern of no rock");
    assert.equal(damaged({ caverns: [{ ...first, points: [1, 2, 3] }, ...rest] }).caverns.length, rest.length, "a cavern of no shape");
    assert.equal(damaged({ caverns: [{ ...first, points: first.points.map(() => Number.NaN) }, ...rest] }).caverns.length, rest.length, "a cavern at no place");
    assert.equal(damaged({ caverns: [first, first, ...rest] }).caverns.length, good.caverns.length, "an id repeated");
    assert.equal(damaged({ caverns: [{ ...first, name: "<b>Hall</b>" }] }).caverns[0].name, "<b>Hall</b>", "a name kept as plain text");
    assert.deepEqual(damaged({ removed: ["c999_999", "c999_999", first.id, "<script>"] }).removed, ["c999_999"], "removed: unique, of a generated cavern's form, none still kept");
    const tunnel = { id: "t1", transport: "tunnel", mode: "terrain", class: "main", waypoints: [1, 3], legs: [[1, 2, 3]] };
    assert.equal(damaged({ routes: [tunnel] }).routes.length, 1);
    assert.equal(damaged({ routes: [{ ...tunnel, transport: "road" }] }).routes[0]?.transport ?? "dropped", "tunnel", "an Underground route is a tunnel");
    assert.equal(damaged({ routes: [{ ...tunnel, legs: [[1, 2]] }] }).routes.length, 0, "legs that don't run waypoint to waypoint");
    assert.equal(damaged({ network: { ...good.network, version: 99 } }).network, null, "a newer network: unmade");
    assert.deepEqual(damaged({ network: "<script>" }).caverns, [], "unmade: its records with it");
    assert.equal(damaged({ mesh: { ...good.mesh, cells: -1 } }).network, null, "a mesh block that can't be read: unmade");
    assert.deepEqual(damaged({ settings: { spacingKm: 1, sizeKm: "big", loops: 0.5, fracture: 2, waterLevel: -1, lakes: "<b>" } }).settings, { spacingKm: SETTING_DEFAULTS.spacingKm, sizeKm: SETTING_DEFAULTS.sizeKm, loops: 0.5, fracture: SETTING_DEFAULTS.fracture, waterLevel: 0.2, lakes: 0.5 });
    assert.equal(damaged({ name: "x".repeat(500) }).name.length, 60);
    assert.equal(damaged({ madeFrom: "not a hash" }).madeFrom, null);
    assert.equal(damaged({ number: 0 }), null);
    assert.equal(damaged({ number: 17 }), null);
    assert.equal(damaged({ band: { top: 1, bottom: 1.1 } }), null, "thinner than 0.2 km");
    assert.equal(damaged({ band: { top: 0.1, bottom: 2 } }), null, "above 0.2 km");
    assert.equal(damaged({ version: 2 }), null, "a newer file");
    assert.equal(UndergroundFile.read(null), null);
    assert.ok(SETTING_LIMITS.spacingKm.min < SETTING_DEFAULTS.spacingKm && SETTING_LIMITS.spacingKm.max > SETTING_DEFAULTS.spacingKm);
    assert.deepEqual(SETTING_LIMITS.fracture, { min: 0, max: 1, step: 0.01 });
    assert.deepEqual([SETTING_LIMITS.waterLevel, SETTING_LIMITS.lakes], [{ min: 0, max: 1, step: 0.01 }, { min: 0, max: 1, step: 0.01 }]);
});

test("names: its own, or Underground and its number; the seed from the world's and the number", () => {
    const format = (key, values) => `${key.split(".").at(-1)}:${Object.values(values).join(",")}`;
    assert.deepEqual(UndergroundFile.names({ name: "", number: 2 }, format), { short: "LayerUndergroundNumbered:2", full: "LayerUndergroundFullNumbered:2" });
    assert.deepEqual(UndergroundFile.names({ name: "the Deeps", number: 1 }, format), { short: "the Deeps", full: "LayerUndergroundNamed:the Deeps" });
    assert.equal(UndergroundFile.seedFor("P0JBVA", 3), "P0JBVA-3");
});

test("arriving files are each checked: one that can't be read, a repeated number or an overlapping band left out", async () => {
    const { UndergroundTransfer } = await import("../../src/studios/world/layers/UndergroundTransfer.js");
    const file = (number, top, bottom) => UndergroundFile.create({ number, seed: "s", band: { top, bottom } });
    const entries = [file(1, 0.5, 2), file(1, 3, 4), file(2, 1.5, 3), "nonsense", file(3, 2, 3.5)].map((each) => ({ file: each }));
    const kept = UndergroundTransfer.checked(entries);
    assert.deepEqual(kept.map((each) => each.file.number), [1, 3]);
    assert.deepEqual(UndergroundTransfer.checked(null), []);
    // A left-out map carried (FA4b): kept as it came while its card names a number and band no other map takes
    const carried = (card, raw = { version: 9 }) => ({ file: raw, card, carried: true });
    const withCarried = UndergroundTransfer.checked([{ file: file(1, 0.5, 2) }, carried({ number: 2, band: { top: 3, bottom: 4 } }), carried({ number: 3 }), carried({ number: 4, band: { top: 1, bottom: 2.5 } }), { file: { version: 9 } }]);
    assert.deepEqual(withCarried.map((each) => [each.card.number, each.carried]), [[1, false], [2, true]], "a card without a band, or one whose band overlaps, is dropped; an unreadable file not carried is not kept");
    assert.deepEqual(withCarried[1].file, { version: 9 }, "its file untouched");
});
