// The layers' jobs in the background worker (the `digest`, `geology`, `network` and `caverns` tasks
// through GenerationWorkers.runOne), run in a Node worker thread through the browser-style Worker
// shim: the same results as on the main thread, on P0JBVA. Promoted from the layers prototype's Y5
// at v5's close; its models' fingerprints are engine.test.mjs's and underground.test.mjs's.
import "../support/web-worker-shim.mjs";
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { SURFACE_SKIP, loadP0Digest, loadP0Surface } from "./helpers.mjs";
import { Frame } from "../../src/studios/world/layers/Frame.js";
import { Geology } from "../../src/studios/world/layers/Geology.js";
import { LayerJobs } from "../../src/studios/world/layers/LayerJobs.js";
import { GenerationWorkers } from "../../src/studios/world/tools/GenerationWorkers.js";

after(() => GenerationWorkers.terminateJobs());

/** A job's result in the worker, failing if the main thread had to do it. */
const inWorker = (task, input) => GenerationWorkers.runOne(task, structuredClone(input), { alone: () => assert.fail(`${task} ran on the main thread`) });

test("every job of the layers gives the main thread's result in a worker: the digest, the Geology map, the caverns and their mask", { skip: SURFACE_SKIP }, async () => {
    const { mapData, surface } = loadP0Surface();
    const surfaceInput = { surface, datum: surface.seaLevel, faults: Geology.faultsOf(mapData.tectonicFaults), plates: null };
    assert.deepEqual(await inWorker("digest", surfaceInput), await LayerJobs.digest(surfaceInput));

    const { record } = await loadP0Digest();
    const frame = Frame.of(mapData);
    const geologyInput = { record, frame, seed: Geology.seedOf(mapData.seed) };
    assert.deepEqual(await inWorker("geology", geologyInput), LayerJobs.geology(geologyInput));

    const networkInput = { record, frame, band: { top: 0.5, bottom: 2 }, seed: "P0JBVA-1", settings: {} };
    const network = LayerJobs.network(networkInput);
    assert.ok(network.caverns.length > 0);
    assert.deepEqual(await inWorker("network", networkInput), network);

    const cavernsInput = { caverns: network.caverns, frame, seed: network.network.seed, fracture: undefined };
    assert.deepEqual(await inWorker("caverns", cavernsInput), LayerJobs.caverns(cavernsInput));
});
