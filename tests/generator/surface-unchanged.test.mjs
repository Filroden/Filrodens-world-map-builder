// The Surface map's run in a world with no Underground map is today's, byte for byte (B3b,
// b3-plan.md §6, 7): the band's run (BandRun, BandGeneration) shares the generator's stages and
// Materialise, so this pins what a Surface map's run gives on P0JBVA, written onto its mesh, to the
// fingerprint recorded at 7e01be4 (before B3b): once with the default settings, and once with case
// B's people below and Mines on (U-surface), the parts of a Surface map's run B3b touched.
//
// A later change that means to change a Surface map's run comes with a generator revision
// (rules.md: older maps keep their rules), and records the new fingerprints here.
// FWMB_PRINT_HASHES=1 prints them.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { materialise } from "../../src/studios/world/generator/Materialise.js";
import { runGenerator } from "../../src/studios/world/generator/Pipeline.js";
import { Digest } from "../../src/studios/world/layers/Digest.js";
import { Frame } from "../../src/studios/world/layers/Frame.js";
import { Geology } from "../../src/studios/world/layers/Geology.js";
import { MeshSession } from "../../src/studios/world/mesh/MeshSession.js";
import { loadP0 } from "../mesh/helpers.mjs";
import { loadP0Surface } from "../layers/helpers.mjs";
import { GENERATOR_SKIP, MATERIALISE_NAMES, loadP0Generator, materialiseStyles } from "./helpers.mjs";

/** The fingerprints at 7e01be4, before the band's run. */
const RECORDED = Object.freeze({
    plain: "efc8dece96cf61e39f9d917ca9eb0fae36763b3495b3ecd01c41239e5cda1d0f",
    caseB: "b9299a95fb32ed0e3a93e17409a7d9fd4761b5f0476d03d0fb473ac833077168",
});

const HILLFOLK = Object.freeze({ id: "hillfolk", name: "Hillfolk", color: "#4f7942", nameBase: "English", openness: 0.5, density: 1, dwelling: "both", miningAffinity: 0.3, habitat: {} });
const STONEFOLK = Object.freeze({ id: "stonefolk", name: "Stonefolk", color: "#b0794b", nameBase: "Dwarven", openness: 0.5, density: 1, dwelling: "underground", miningAffinity: 0.8, habitat: { coast: -0.3, river: 0 } });

/** A run and what it writes onto P0JBVA's mesh, as one text: no timings, every typed array as a list. */
function textOf(result, made) {
    const { timings: _timings, ...rest } = result;
    return JSON.stringify({ rest, made: { pins: made.pins, routes: made.routes, set: made.set } }, (_key, value) => (ArrayBuffer.isView(value) ? Array.from(value) : value));
}

async function fingerprint(payload) {
    const result = await runGenerator(payload, { pause: () => Promise.resolve() });
    const { mesh, aggregates, mapData } = loadP0();
    const session = new MeshSession({ mesh, meshBlock: mapData.mesh, layerSets: [], owners: {}, aggregates });
    let next = 0;
    const made = materialise(session, result, { runId: "run", idFactory: () => `id${++next}`, layerSets: [], names: MATERIALISE_NAMES, watersPx: 24, ...materialiseStyles() });
    return createHash("sha256").update(textOf(result, made)).digest("hex");
}

test("a Surface map's run with no Underground map is today's, byte for byte (default settings, and case B with Mines)", { skip: GENERATOR_SKIP }, async (t) => {
    const { makePayload } = loadP0Generator();
    const plain = await fingerprint(makePayload({}));
    const { mapData, surface } = loadP0Surface();
    const digest = Digest.build(surface, surface.seaLevel);
    const seed = Geology.seedOf(mapData.seed);
    const geology = Geology.make({ digest: Digest.unpack(Digest.record(digest, { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null })), frame: Frame.of(mapData), seed });
    const payload = makePayload({ cultures: [HILLFOLK, STONEFOLK], underground: { settlements: true, mines: true } });
    payload.rock = Uint8Array.from(geology.raster);
    payload.deposits = geology.deposits.map(({ id, x, y, kind, richness }) => ({ id, x, y, kind, richness }));
    payload.geologySeed = seed;
    const caseB = await fingerprint(payload);
    if (process.env.FWMB_PRINT_HASHES) t.diagnostic(JSON.stringify({ plain, caseB }));
    assert.equal(plain, RECORDED.plain, "the default run");
    assert.equal(caseB, RECORDED.caseB, "case B's people below, with Mines");
});
