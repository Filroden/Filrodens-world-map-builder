import { GenerationWorkers } from "../tools/GenerationWorkers.js";
import { payloadTransfer } from "./GeneratorInput.js";
import { runGenerator } from "./Pipeline.js";
import { buildTravelGraph } from "../travel/TravelGraph.js";
import { runInfill } from "./Infill.js";
import { landCapacity } from "./LandCapacity.js";

/**
 * Runs the generator in the background worker (the `generate` task), or on the main thread where
 * workers are unavailable or the worker fails; both give the same result.
 *
 * The input is passed as a function that builds it, not as the input itself: its buffers are
 * transferred to the worker (not copied), which leaves them unusable here, so a fallback to the
 * main thread builds them again (or uses them as they are, when they were never sent).
 *
 * @param {function(): import("./GeneratorInput.js").GeneratorPayload} makePayload
 * @param {object} [options]
 * @param {function({stage: string, pct: number}): void} [options.onProgress]
 * @param {AbortSignal} [options.signal] - Aborting rejects at once with an AbortError.
 * @param {AbortSignal} [options.stopSignal] - Aborting ends the run after the age under way, with
 *     the ages finished (see Pipeline.runGenerator).
 * @returns {Promise<object>} The run's result (see Pipeline.runGenerator).
 */
export function generateInBackground(makePayload, { onProgress = null, signal = null, stopSignal = null } = {}) {
    const payload = makePayload();
    return GenerationWorkers.runOne("generate", payload, {
        onProgress,
        signal,
        stopSignal,
        transfer: payloadTransfer(payload),
        alone: ({ onProgress: report, isCancelled, isStopping }) => runGenerator(isDetached(payload) ? makePayload() : payload, { onProgress: report, isCancelled, isStopping }),
    });
}

/** True once the payload's buffers have been transferred away (a detached buffer has no bytes). */
function isDetached(payload) {
    return (payload.elevation ?? payload.modelOf).byteLength === 0;
}

/**
 * Builds the generator's travel network for the Travel tool (see TravelGraph) in the background
 * worker, or on the main thread as generateInBackground does.
 * @param {function(): import("./GeneratorInput.js").GeneratorPayload} makePayload
 * @returns {Promise<object>}
 */
export function travelGraphInBackground(makePayload) {
    const payload = makePayload();
    return GenerationWorkers.runOne("travelGraph", payload, {
        transfer: payloadTransfer(payload),
        alone: () => buildTravelGraph(isDetached(payload) ? makePayload() : payload),
    });
}

/**
 * The food the land feeds per model cell (see LandCapacity) in the background worker, or on the
 * main thread as generateInBackground does.
 * @param {function(): import("./GeneratorInput.js").GeneratorPayload} makePayload
 * @returns {Promise<{capacity: Float32Array, landArea: Float32Array, water: Uint8Array}>}
 */
export function capacityInBackground(makePayload) {
    const payload = makePayload();
    return GenerationWorkers.runOne("capacity", payload, {
        transfer: payloadTransfer(payload),
        alone: () => landCapacity(isDetached(payload) ? makePayload() : payload),
    });
}

/**
 * Regional in-fill (see Infill) in the background worker, or on the main thread as
 * generateInBackground does.
 * @param {function(): object} makeInput - Builds Infill.runInfill's input (its payload's buffers are transferred).
 * @param {{signal?: AbortSignal}} [options]
 * @returns {Promise<object>}
 */
export function infillInBackground(makeInput, { signal = null } = {}) {
    const input = makeInput();
    return GenerationWorkers.runOne("infill", input, {
        signal,
        transfer: [...payloadTransfer(input.payload), input.parentOf.buffer],
        alone: () => runInfill(isDetached(input.payload) ? makeInput() : input),
    });
}
