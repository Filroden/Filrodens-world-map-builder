// An Underground map's engine and file (Sub B2a2), promoted from the layers prototype's Y1 on the
// module's P0JBVA: the network is deterministic (its fingerprint and counts the baseline), one
// network; caverns kept by the rock over the band; flooding under the sea, a lake and the water
// table; breaches; tunnels as routes whose coarse points never move; a crop finding its parent's
// caverns; the sampler's fillRow agreeing with at; speed. Then the file: written and read back the
// same, every damaged part refused or set to its default. The baselines move only on purpose: a
// change to them moves the caverns of every Underground map made after it.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SURFACE_SKIP, fingerprintOf, loadP0Surface } from "./helpers.mjs";

const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { Geology } = await import("../../src/studios/world/layers/Geology.js");
const { Noise } = await import("../../src/studios/world/layers/Noise.js");
const { REALM, REALM_DEFAULTS, Realm } = await import("../../src/studios/world/layers/Realm.js");
const { LayerJobs } = await import("../../src/studios/world/layers/LayerJobs.js");
const { SETTING_LIMITS, UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");

/** The module's P0JBVA, first band (0.5 to 2 km), seed "P0JBVA:underground:1": the B2a2 probe's figures. */
const BASELINE = Object.freeze({ network: "5d0e8a33", mask: "23f2713fea1c4f1c", caverns: 477, kinds: { cavern: 433, lake: 19, sea: 25 }, tunnels: { main: 476, side: 171 }, sites: 1216, breached: 391 });
const BAND = Object.freeze({ top: 0.5, bottom: 2 });

let made = null;
/** P0JBVA's digest and its first Underground map's network and mask, made once. */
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
    const maskStarted = performance.now();
    const mask = Realm.mask(network, frame);
    const maskMs = performance.now() - maskStarted;
    made = { mapData, record, digest, frame, seedText, seed, network, mask, buildMs, maskMs };
    return made;
}

const countBy = (list, key) => list.reduce((counts, item) => ({ ...counts, [item[key]]: (counts[item[key]] ?? 0) + 1 }), {});

test("the network is deterministic: P0JBVA's caverns and tunnels as their baseline, one network", { skip: SURFACE_SKIP }, () => {
    const { digest, frame, seed, network, mask, record, seedText } = p0Made();
    assert.equal(Realm.fingerprint(network), BASELINE.network);
    assert.equal(fingerprintOf(mask), BASELINE.mask);
    assert.equal(network.nodes.length, BASELINE.caverns);
    assert.deepEqual(countBy(network.nodes, "kind"), BASELINE.kinds);
    assert.deepEqual(countBy(network.tunnels, "class"), BASELINE.tunnels);
    assert.deepEqual(network.stats, { sites: BASELINE.sites, breached: BASELINE.breached });
    assert.equal(Realm.components(network), 1, "every cavern reaches every other");
    assert.equal(Realm.fingerprint(Realm.build({ digest, frame, band: BAND, seed })), BASELINE.network, "the same digest, the same network");
    // The worker's job gives exactly the same, made from the record or from the network
    const job = LayerJobs.network({ record, frame, band: BAND, seed: seedText });
    assert.equal(Realm.fingerprint(job.network), BASELINE.network);
    assert.deepEqual(job.mask, mask);
    assert.deepEqual(LayerJobs.network({ network, frame }).mask, mask);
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
    assert.ok(median(deep.nodes.filter((node) => node.kind === "cavern")) > median(network.nodes.filter((node) => node.kind === "cavern")), "larger deeper");
    for (const node of network.nodes) assert.ok(node.radiusKm >= REALM.MIN_RADIUS_KM && node.radiusKm <= REALM.MAX_RADIUS_KM);
});

test("flooding: an underground sea under the sea, a lake under a lake or the water table; tunnels always dry routes", { skip: SURFACE_SKIP }, () => {
    const { digest, network } = p0Made();
    for (const node of network.nodes) {
        const above = Digest.sample(digest, node.x, node.y);
        if (node.kind === "sea") assert.ok(above.sea, `${node.id} is under the sea`);
        if (node.kind === "lake") assert.ok(above.lakeNear || node.waterTable, `${node.id} is under a lake or the water table`);
        if (above.sea) assert.equal(node.kind, "sea");
    }
    assert.ok(network.nodes.some((node) => node.waterTable), "a dark lake fed by the water table inland");
    // A tunnel's record holds only its course's key: no flooding, no width
    for (const tunnel of network.tunnels) assert.deepEqual(Object.keys(tunnel).sort(), ["a", "b", "class", "id", "key", "lengthKm"]);
});

test("tunnels are routes: the main ways a spanning tree, side tunnels short, courses refined without moving their coarse points", { skip: SURFACE_SKIP }, () => {
    const { network } = p0Made();
    const main = network.tunnels.filter((tunnel) => tunnel.class === "main");
    assert.equal(main.length, network.nodes.length - 1, "a tree over one network");
    for (const tunnel of network.tunnels.filter((each) => each.class === "side")) assert.ok(tunnel.lengthKm < REALM.LOOP_REACH * network.spacingPx * network.kmPerPx + 0.1);
    const tunnel = main[0];
    const coarse = Realm.course(network, tunnel, 1);
    const fine = Realm.course(network, tunnel, 8);
    assert.ok(fine.length > coarse.length, "finer at a higher zoom");
    const key = ([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`;
    const fineKeys = new Set(fine.map(key));
    for (const point of coarse) assert.ok(fineKeys.has(key(point)), "the coarse points stay where they were");
    assert.deepEqual(coarse[0], [network.nodes[tunnel.a].x, network.nodes[tunnel.a].y]);
});

test("a regional crop finds its parent's caverns, and a network is built over a root world only", { skip: SURFACE_SKIP }, () => {
    const { digest, network, mask, frame } = p0Made();
    const crop = Frame.of({ mapWidth: 800, mapHeight: 600, world: { zoom: 4, originX: 600, originY: 400, rootW: 2000, rootH: 1600 }, params: {} });
    assert.throws(() => Realm.build({ digest, frame: crop, band: BAND, seed: 1 }), /root world/);
    const regional = Realm.mask(network, crop);
    let checked = 0;
    for (const [index, node] of network.nodes.entries()) {
        const at = Frame.fromRoot(crop, node.x, node.y);
        const px = Math.floor(at.x);
        const py = Math.floor(at.y);
        if (px < 0 || py < 0 || px >= crop.width || py >= crop.height || node.radiusKm < 2) continue;
        // A cavern's middle lies in it on both maps (its walls take finer detail on the crop)
        const parent = mask[Math.floor(node.y) * frame.width + Math.floor(node.x)];
        if (parent !== index) continue;
        assert.equal(regional[py * crop.width + px], index, `${node.id} in the crop`);
        checked++;
    }
    assert.ok(checked >= 5, `${checked} caverns checked in the crop`);
});

test("the sampler's fillRow gives at's answer for every cell, and the network is quick", { skip: SURFACE_SKIP }, () => {
    const { network, buildMs, maskMs, frame } = p0Made();
    const sampler = Realm.sampler(network, 1);
    const width = 1000;
    const cellsPerPixel = width / frame.rootW;
    for (let y = 3; y < frame.rootH; y += 97) {
        const ownership = new Uint8Array(width);
        sampler.fillRow({ ownership, offset: 0, width, worldY: y, u0: 0, cellsPerPixel });
        for (let x = 0; x < width; x++) assert.equal(ownership[x], sampler.at(x / cellsPerPixel, y), `row ${y}, cell ${x}`);
    }
    // The prototype's 17 ms network and 45 ms per million pixels for the mask, with room for a slow runner
    assert.ok(buildMs < 1000, `the network in ${buildMs.toFixed(0)} ms`);
    assert.ok(maskMs < 3000, `the mask in ${maskMs.toFixed(0)} ms`);
});

test("the file: written and read back the same, its network saved whole", { skip: SURFACE_SKIP }, () => {
    const { network } = p0Made();
    const file = { ...UndergroundFile.create({ number: 1, name: " the Deeps ", seed: "P0JBVA:underground:1", band: BAND }), network, madeFrom: "a".repeat(32), madeAt: "2026-12-02T09:00:00.000Z" };
    const written = UndergroundFile.write(file);
    assert.equal(written.name, "the Deeps");
    assert.deepEqual(UndergroundFile.read(JSON.parse(JSON.stringify(written))), written, "through JSON and back");
    assert.equal(Realm.fingerprint(UndergroundFile.read(written).network), BASELINE.network);
    assert.deepEqual(written.settings, { ...REALM_DEFAULTS });
    assert.deepEqual(written.edits, {});
});

test("a damaged file: its network dropped whole, a setting out of range its default, no number or band refused", { skip: SURFACE_SKIP }, () => {
    const { network } = p0Made();
    const good = { ...UndergroundFile.create({ number: 2, seed: "s", band: BAND }), network };
    const damaged = (change) => UndergroundFile.read({ ...structuredClone(good), ...change });
    assert.equal(damaged({ network: { ...network, nodes: [...network.nodes.slice(1), { ...network.nodes[0], kind: "lava" }] } }).network, null, "a cavern of no kind");
    assert.equal(damaged({ network: { ...network, tunnels: [{ ...network.tunnels[0], a: 99999 }] } }).network, null, "a tunnel to no cavern");
    assert.equal(damaged({ network: { ...network, nodes: [{ ...network.nodes[0], x: Number.NaN }, ...network.nodes.slice(1)] } }).network, null, "a cavern at no place");
    assert.equal(damaged({ network: { ...network, version: 99 } }).network, null, "a newer network");
    assert.equal(damaged({ network: "<script>" }).network, null);
    assert.deepEqual(damaged({ settings: { spacingKm: 1, sizeKm: "big", loops: 0.5 } }).settings, { spacingKm: REALM_DEFAULTS.spacingKm, sizeKm: REALM_DEFAULTS.sizeKm, loops: 0.5 });
    assert.equal(damaged({ name: "x".repeat(500) }).name.length, 60);
    assert.equal(damaged({ madeFrom: "not a hash" }).madeFrom, null);
    assert.equal(damaged({ number: 0 }), null);
    assert.equal(damaged({ number: 17 }), null);
    assert.equal(damaged({ band: { top: 1, bottom: 1.1 } }), null, "thinner than 0.2 km");
    assert.equal(damaged({ band: { top: 0.1, bottom: 2 } }), null, "above 0.2 km");
    assert.equal(damaged({ version: 2 }), null, "a newer file");
    assert.equal(UndergroundFile.read(null), null);
    assert.ok(SETTING_LIMITS.spacingKm.min < REALM_DEFAULTS.spacingKm && SETTING_LIMITS.spacingKm.max > REALM_DEFAULTS.spacingKm);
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
    const kept = UndergroundTransfer.checked([file(1, 0.5, 2), file(1, 3, 4), file(2, 1.5, 3), "nonsense", file(3, 2, 3.5)]);
    assert.deepEqual(kept.map((each) => each.number), [1, 3]);
    assert.deepEqual(UndergroundTransfer.checked(null), []);
});
