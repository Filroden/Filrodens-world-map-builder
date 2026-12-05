import { Digest } from "./Digest.js";
import { Geology } from "./Geology.js";
import { Noise } from "./Noise.js";
import { Caverns } from "./Caverns.js";
import { Realm } from "./Realm.js";
import { Water } from "./Water.js";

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
     * An Underground map's caverns made from the surface (Sub B2b1): the network over the root world
     * from a digest's record (Realm.build), its caverns as records with their heights in the band
     * (Caverns.fromNetwork, Water.fit; Sub B2b1b) and the
     * cavern under each pixel of the map's frame (Caverns.rasterise). The network itself is returned
     * less its caverns and tunnels: what the records were made with (its seed, scale and settings).
     * @param {object} input
     * @param {object} input.record - The digest's saved record.
     * @param {object} input.frame - The world's frame (see Frame.of).
     * @param {{top: number, bottom: number}} input.band
     * @param {string} input.seed - Its seed's text (see Noise.seedOf).
     * @param {object} input.settings - Cavern spacing, size, Loops and fracture.
     * @returns {{network: object, caverns: object[], mask: Int32Array}}
     */
    static network({ record, frame, band, seed, settings }) {
        const digest = Digest.unpack(record);
        if (!digest) throw new Error("the Underground map's digest can't be read");
        const { nodes, tunnels, ...network } = Realm.build({ digest, frame, band, seed: Noise.seedOf(seed ?? ""), settings });
        const caverns = Water.fit(Caverns.fromNetwork({ ...network, nodes }), network);
        return { network, caverns, mask: Caverns.rasterise(caverns, frame, { seed: network.seed, fracture: settings?.fracture }) };
    }

    /**
     * An Underground map's mask from its records (opening a saved map, its fracture changed, a
     * regional world's carried caverns): the cavern under each pixel of the frame.
     * @param {object} input
     * @param {object[]} input.caverns
     * @param {object} input.frame
     * @param {number} input.seed - Its caverns' seed (its network's).
     * @param {number} input.fracture
     * @returns {{mask: Int32Array}}
     */
    static caverns({ caverns, frame, seed, fracture }) {
        return { mask: Caverns.rasterise(caverns, frame, { seed, fracture }) };
    }
}
