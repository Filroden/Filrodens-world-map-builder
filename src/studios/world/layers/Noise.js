/**
 * Hashing and value noise keyed by position in the root world, for the maps made from the
 * surface (the Geology map's rock). Because a point is hashed where it lies in the root world, not
 * where it lies on the map, a regional world reads the same rock as its parent, in finer detail.
 *
 * Pure and deterministic: 32-bit integer arithmetic only, no Math.random, so the same input gives
 * the same output on the main thread, in a worker and under Node. Changing any constant or step
 * here changes every saved Geology map's rock the next time it is made, so they are fixed.
 */

/** The golden-ratio constant the hash starts from. */
const HASH_START = 0x9e3779b9;
/** The multipliers and the increment of the hash's mixing rounds. */
const MIX_A = 0x85ebca6b;
const MIX_B = 0xc2b2ae35;
const STEP = 0x7f4a7c15;
/** The multipliers of the final avalanche. */
const FINAL_A = 0x2c1b3c6d;
const FINAL_B = 0x297a2d39;
/** FNV-1a's offset basis and prime, for hashing a seed string. */
const FNV_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
/** 2^32: a 32-bit hash as a number in [0, 1). */
const TWO_TO_32 = 4294967296;
/** Each octave's seed is the last one's times this, plus the octave. */
const OCTAVE_SEED_STEP = 31;

/** One mixing round of the hash with one value. */
function mix(h, value) {
    let out = Math.imul(h ^ (value | 0), MIX_A);
    out ^= out >>> 13;
    out = Math.imul(out, MIX_B);
    out ^= out >>> 16;
    return (out + STEP) | 0;
}

/** The final avalanche, as an unsigned 32-bit integer. */
function finish(h) {
    let out = h ^ (h >>> 15);
    out = Math.imul(out, FINAL_A);
    out ^= out >>> 12;
    out = Math.imul(out, FINAL_B);
    out ^= out >>> 15;
    return out >>> 0;
}

/**
 * Shapes a fraction of a lattice cell with smoothstep, so noise has no creases at the lattice.
 * @param {number} t - 0 to 1.
 */
function smooth(t) {
    return t * t * (3 - 2 * t);
}

export class Noise {
    /**
     * A well-mixed 32-bit integer from any number of integers.
     * @param {...number} values
     * @returns {number}
     */
    static hashInts(...values) {
        let h = HASH_START;
        for (const value of values) h = mix(h, value);
        return finish(h);
    }

    /**
     * A number in [0, 1) from integers.
     * @param {...number} values
     * @returns {number}
     */
    static hash01(...values) {
        return Noise.hashInts(...values) / TWO_TO_32;
    }

    /**
     * A 32-bit seed from a string (a map's seed with a purpose after it, "P0JBVA:geology").
     * @param {string} text
     * @returns {number}
     */
    static seedOf(text) {
        let h = FNV_BASIS;
        for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), FNV_PRIME);
        return Noise.hashInts(h);
    }

    /**
     * Value noise in -1 to 1 at a root-world position: bilinear between hashed lattice points
     * `cell` apart, smoothstepped.
     * @param {number} x
     * @param {number} y
     * @param {number} cell - The lattice spacing, in root-world pixels.
     * @param {number} seed
     * @returns {number}
     */
    static value(x, y, cell, seed) {
        const gx = x / cell;
        const gy = y / cell;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const fx = smooth(gx - x0);
        const fy = smooth(gy - y0);
        const a = Noise.#hash3(x0, y0, seed) * 2 - 1;
        const b = Noise.#hash3(x0 + 1, y0, seed) * 2 - 1;
        const c = Noise.#hash3(x0, y0 + 1, seed) * 2 - 1;
        const d = Noise.#hash3(x0 + 1, y0 + 1, seed) * 2 - 1;
        const top = a + (b - a) * fx;
        return top + (c + (d - c) * fx - top) * fy;
    }

    /**
     * Fractal value noise, each octave half the size of the last. It is divided by the sum of the
     * whole infinite series (2), not by the octaves taken, so a regional map that takes more
     * octaves only adds detail: its coarse shape stays its parent's.
     * @param {number} x
     * @param {number} y
     * @param {number} cell - The first octave's lattice spacing, in root-world pixels.
     * @param {number} octaves
     * @param {number} seed
     * @returns {number}
     */
    static fbm(x, y, cell, octaves, seed) {
        let total = 0;
        let amplitude = 1;
        for (let octave = 0; octave < octaves; octave++) {
            // A shift gives the powers of 2 exactly, here where they are asked for millions of times
            total += amplitude * Noise.value(x, y, cell / (1 << octave), (seed * OCTAVE_SEED_STEP + octave) | 0);
            amplitude *= 0.5;
        }
        return total / 2;
    }

    /**
     * hash01 of three integers without building an argument array: the noise's hot path, with
     * exactly hashInts' arithmetic.
     */
    static #hash3(a, b, c) {
        return finish(mix(mix(mix(HASH_START, a), b), c)) / TWO_TO_32;
    }
}
