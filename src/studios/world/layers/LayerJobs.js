import { Digest } from "./Digest.js";
import { Geology } from "./Geology.js";
import { Noise } from "./Noise.js";
import { Realm } from "./Realm.js";

/**
 * The surface digest, the Geology map and an Underground map's network as jobs: plain data in, plain data out, so the generation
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
     * The Geology map made from a saved digest: the rock made from the surface and the rock shown
     * (the paint over it), the generated deposits (read from the rock shown), the plate boundaries
     * found, and the rock shares and deposits by kind.
     * @param {object} input
     * @param {object} input.record - The digest's saved record.
     * @param {object} input.frame - The world's frame (see Frame.of).
     * @param {number} input.seed - See Geology.seedOf.
     * @param {Uint8Array|null} [input.paint] - The painted rock (see RockStrokes.paint), or null.
     * @param {Uint8Array} [input.behaves] - From raster code to rock class (see GeologyTypes); the built-in classes when not given.
     * @returns {{generated: Uint8Array, raster: Uint8Array, deposits: object[], boundaries: object[]|null, summary: object}}
     */
    static geology({ record, frame, seed, paint = null, behaves = undefined }) {
        const digest = Digest.unpack(record);
        if (!digest) throw new Error("the Geology map's digest can't be read");
        const { generated, raster, deposits, boundaries } = Geology.make({ digest, frame, seed, paint, behaves });
        return { generated, raster, deposits, boundaries, summary: Geology.summary(raster, deposits) };
    }

    /**
     * An Underground map's network and its cavern mask (Sub B2a2). Given a digest's record, the
     * network is made from it over the root world (see Realm.build); given a network (a saved one,
     * or a regional world's carried from its parent), only its mask is made, at the map's frame.
     * @param {object} input
     * @param {object} [input.record] - The digest's saved record, to make the network from.
     * @param {object} [input.network] - A network made already.
     * @param {object} input.frame - The world's frame (see Frame.of).
     * @param {{top: number, bottom: number}} [input.band] - Its band (to make the network).
     * @param {string} [input.seed] - Its seed's text (see Noise.seedOf; to make the network).
     * @param {object} [input.settings] - Cavern spacing, size and Loops (to make the network).
     * @returns {{network: object, mask: Int32Array}}
     */
    static network({ record = null, network = null, frame, band, seed, settings }) {
        let made = network;
        if (!made) {
            const digest = Digest.unpack(record);
            if (!digest) throw new Error("the Underground map's digest can't be read");
            made = Realm.build({ digest, frame, band, seed: Noise.seedOf(seed ?? ""), settings });
        }
        return { network: made, mask: Realm.mask(made, frame) };
    }
}
