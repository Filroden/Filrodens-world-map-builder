import { Digest } from "./Digest.js";
import { Geology } from "./Geology.js";

/**
 * The surface digest and the Geology map as jobs: plain data in, plain data out, so the generation
 * worker (GenerationWorker.js) and the main thread (when no worker can be used) run exactly the
 * same code and give the same answer.
 */
export class LayerJobs {
    /**
     * The digest of a surface as its saved record, and the record's hash.
     * @param {object} input
     * @param {object} input.surface - See Digest.build.
     * @param {number} input.datum - The world's datum.
     * @param {object[]} input.faults - The faults that make rock (see Geology.faultsOf).
     * @param {object|null} input.plates - The plate model (see Plates.modelOf), or null.
     * @returns {Promise<{record: object, hash: string}>}
     */
    static async digest({ surface, datum, faults, plates }) {
        const record = Digest.record(Digest.build(surface, datum), { faults, plates });
        return { record, hash: await Digest.hash(record) };
    }

    /**
     * The Geology map made from a saved digest: its raster, the generated deposits, the plate
     * boundaries found, and the rock shares and deposits by kind.
     * @param {object} input
     * @param {object} input.record - The digest's saved record.
     * @param {object} input.frame - The world's frame (see Frame.of).
     * @param {number} input.seed - See Geology.seedOf.
     * @param {Uint8Array|null} [input.paint]
     * @returns {{raster: Uint8Array, deposits: object[], boundaries: object[]|null, summary: object}}
     */
    static geology({ record, frame, seed, paint = null }) {
        const digest = Digest.unpack(record);
        if (!digest) throw new Error("the Geology map's digest can't be read");
        const { raster, deposits, boundaries } = Geology.make({ digest, frame, seed, paint });
        return { raster, deposits, boundaries, summary: Geology.summary(raster, deposits) };
    }
}
