import { strToU8 } from "../../../../vendor/fflate/fflate.js";
import { Blobs } from "../../../kernel/data/Blobs.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * The surface digest: the Surface map's derived fields sampled down and frozen, so a map made from
 * the surface (the Geology map) reads the ground above it without the Surface map being worked out
 * again, and stays exactly as it was made until the user asks for a refresh. A Surface map's
 * terrain is never saved (it is rebuilt from its seed, settings and strokes), so a digest is saved
 * state, not a cache: once the surface changes, the digest a map was made from can't be rebuilt.
 *
 * Each sample covers a square block of the surface's pixels (4 x 4, or larger on a very large map,
 * so a digest never holds more than MAX_SAMPLES samples) and keeps:
 * - **height** in whole metres from the world's datum, three ways: the block's mean (the ground),
 *   its highest point (what rises through a cloud height) and its lowest (where rock over a cavern
 *   is thinnest);
 * - **flags:** land (most of the block), sea and lake (any, and most), river (any), coast (land
 *   and sea both present). "Any" keeps thin features a block average would lose;
 * - **moisture** and **temperature** (the block's mean, 0 to 1 in 256 steps) and **slope** (the
 *   block's mean, in quarter degrees).
 *
 * Heights are measured from the world's **datum** (its sea level when its first digest was taken,
 * an absolute height), not the current sea level, so a later sea-level change doesn't move every
 * depth below ground. Water comes from the flags, never from comparing heights.
 *
 * The saved record also carries what the rock reads from the surface besides its rasters: the
 * faults that make rock and, on a current Advanced map, its plate model. They are frozen with the
 * rasters under one hash, so editing a fault on the Surface map marks the Geology map out of date
 * rather than changing it.
 *
 * The record is named by its content hash (Blobs.hash of its JSON), the same hash the blob it is
 * saved as is known by, so a digest that hasn't changed is never saved twice and the hash alone
 * tells whether the surface has moved on since a map was made.
 *
 * Pure apart from hashing (SubtleCrypto, in the browser, a worker or Node).
 */

export const DIGEST_VERSION = 1;
/** At most this many samples, so a digest stays small on the largest maps (8,000 px across). */
export const MAX_SAMPLES = 512 * 1024;
/** A block is at least this many pixels on a side. */
export const MIN_BLOCK = 4;
/** Slope is kept in steps of this many degrees (0 to 63.75). */
export const SLOPE_STEP_DEG = 0.25;
/** Moisture and temperature are kept in this many steps of 0 to 1 (less one). */
const UNIT_STEPS = 255;
/** Slope's largest step. */
const MAX_SLOPE_STEP = 255;
/** Heights are clamped to what 16 bits hold (about 32.7 km either way). */
const INT16_MIN = -32768;
const INT16_MAX = 32767;
const BYTE_MASK = 0xff;
const WORD_MASK = 0xffff;
const BITS_PER_BYTE = 8;
const DEGREES_PER_RADIAN = 180 / Math.PI;

export const FLAG = Object.freeze({ LAND: 1, SEA_ANY: 2, SEA_MOST: 4, LAKE_ANY: 8, LAKE_MOST: 16, RIVER: 32, COAST: 64 });

/**
 * The channels in the order they are saved, with their array types. Heights are 16-bit; the rest
 * one byte a sample.
 */
const CHANNELS = Object.freeze([
    ["meanM", Int16Array],
    ["peakM", Int16Array],
    ["lowM", Int16Array],
    ["flags", Uint8Array],
    ["moisture", Uint8Array],
    ["temperature", Uint8Array],
    ["slope", Uint8Array],
]);

export class Digest {
    /**
     * The block size for a map of this size.
     * @param {number} width
     * @param {number} height
     * @returns {number}
     */
    static blockFor(width, height) {
        let block = MIN_BLOCK;
        while (Math.ceil(width / block) * Math.ceil(height / block) > MAX_SAMPLES) block++;
        return block;
    }

    /**
     * The digest of a surface, its channels as typed arrays.
     * @param {object} surface
     * @param {number} surface.width
     * @param {number} surface.height
     * @param {number} surface.kmPerPx
     * @param {number} surface.seaLevel - The surface's sea level now (for the flags).
     * @param {number} surface.metresPerUnit
     * @param {Float32Array} surface.elevation - Elevation units, sea at seaLevel.
     * @param {Float32Array} surface.waterMask - Above 0 where a pixel is lake.
     * @param {Uint8Array} surface.riverMap - Above 0 where a river is drawn.
     * @param {Float32Array} surface.moisture - 0 to 1.
     * @param {Float32Array} surface.temperature - 0 to 1.
     * @param {number} datum - The world's datum, an absolute height in elevation units.
     * @returns {object}
     */
    static build(surface, datum) {
        if (!Number.isFinite(datum)) throw new Error("a digest needs the world's datum");
        const { width, height } = surface;
        const block = Digest.blockFor(width, height);
        const columns = Math.ceil(width / block);
        const rows = Math.ceil(height / block);
        const digest = { version: DIGEST_VERSION, datum, metresPerUnit: surface.metresPerUnit, width, height, block, columns, rows, kmPerPx: surface.kmPerPx };
        for (const [name, Type] of CHANNELS) digest[name] = new Type(columns * rows);

        const reader = { surface, datum, metresPerPx: surface.kmPerPx * 1000 };
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                const sums = Digest.#sumBlock(reader, column * block, row * block, block);
                Digest.#writeSample(digest, row * columns + column, sums);
            }
        }
        return digest;
    }

    /**
     * The digest read by root-world points: sample at each point's place on the map.
     * @param {object} digest - A digest with its channels as typed arrays.
     * @param {ReturnType<typeof Frame.of>} frame - The map's.
     * @returns {(x: number, y: number) => object}
     */
    static byRoot(digest, { originX, originY, zoom }) {
        return (x, y) => Digest.sample(digest, (x - originX) * zoom, (y - originY) * zoom);
    }

    /**
     * The surface at a map pixel position. Heights, moisture, temperature and slope are blended
     * between the four nearest samples (so a field read from them has no steps); the flags are the
     * sample's own.
     * @param {object} digest - A digest with its channels as typed arrays.
     * @param {number} x
     * @param {number} y
     * @returns {object}
     */
    static sample(digest, x, y) {
        const { block, columns, rows } = digest;
        const gx = Math.min(columns - 1, Math.max(0, x / block - 0.5));
        const gy = Math.min(rows - 1, Math.max(0, y / block - 0.5));
        const c0 = Math.floor(gx);
        const r0 = Math.floor(gy);
        const c1 = Math.min(columns - 1, c0 + 1);
        const r1 = Math.min(rows - 1, r0 + 1);
        const fx = gx - c0;
        const fy = gy - r0;
        const blend = (array) => {
            const top = array[r0 * columns + c0] * (1 - fx) + array[r0 * columns + c1] * fx;
            const bottom = array[r1 * columns + c0] * (1 - fx) + array[r1 * columns + c1] * fx;
            return top * (1 - fy) + bottom * fy;
        };
        const own = Math.min(rows - 1, Math.max(0, Math.floor(y / block))) * columns + Math.min(columns - 1, Math.max(0, Math.floor(x / block)));
        const flag = digest.flags[own];
        return {
            sample: own,
            heightM: blend(digest.meanM),
            peakM: blend(digest.peakM),
            lowM: blend(digest.lowM),
            land: !!(flag & FLAG.LAND),
            sea: !!(flag & FLAG.SEA_MOST),
            seaNear: !!(flag & FLAG.SEA_ANY),
            lake: !!(flag & FLAG.LAKE_MOST),
            lakeNear: !!(flag & FLAG.LAKE_ANY),
            river: !!(flag & FLAG.RIVER),
            coast: !!(flag & FLAG.COAST),
            moisture: blend(digest.moisture) / UNIT_STEPS,
            temperature: blend(digest.temperature) / UNIT_STEPS,
            slopeDeg: blend(digest.slope) * SLOPE_STEP_DEG,
        };
    }

    /**
     * The digest as it is saved: its numbers as they are, each channel delta coded along its rows
     * (each sample as its difference from the one to its left, wrapping round in the channel's own
     * width, so the coding is exact) with 16-bit channels split into a plane of low bytes then a
     * plane of high bytes, as base64. Neighbouring samples are alike, so the differences are small
     * and repeat, and gzip (Blobs) packs them to about 60% of the plain channels' size.
     * @param {object} digest - From build.
     * @param {object} [from] - What else the rock reads from the surface.
     * @param {object[]} [from.faults] - The faults that make rock (see Geology.faultsOf).
     * @param {object|null} [from.plates] - The plate model (see Plates.modelOf), or null.
     * @returns {object}
     */
    static record(digest, { faults = [], plates = null } = {}) {
        const { version, datum, metresPerUnit, width, height, block, columns, rows, kmPerPx } = digest;
        const channels = {};
        for (const [name, Type] of CHANNELS) channels[name] = Blobs.toBase64(Digest.#encode(digest[name], columns, Type === Int16Array));
        return { version, datum, metresPerUnit, width, height, block, columns, rows, kmPerPx, channels, faults, plates };
    }

    /**
     * A saved record back to a digest with typed arrays, or null when the record is not one this
     * version can read or is damaged (records come from saved worlds and imported files, so every
     * field is checked).
     * @param {*} record
     * @returns {object|null}
     */
    static unpack(record) {
        if (!Digest.#readable(record)) return null;
        const { columns, rows } = record;
        const digest = { ...record, faults: Array.isArray(record.faults) ? record.faults : [], plates: record.plates ?? null };
        delete digest.channels;
        for (const [name, Type] of CHANNELS) {
            const bytes = Blobs.fromBase64(record.channels?.[name] ?? "");
            const wide = Type === Int16Array;
            if (!bytes || bytes.length !== columns * rows * (wide ? 2 : 1)) return null;
            digest[name] = Digest.#decode(bytes, columns, rows, wide);
        }
        return digest;
    }

    /**
     * The hash a record is known by: Blobs' hash of its JSON, the same hash Blobs.pack gives it.
     * @param {object} record
     * @returns {Promise<string>}
     */
    static hash(record) {
        return Blobs.hash(strToU8(JSON.stringify(record)));
    }

    /** The sums over one block of pixels. */
    static #sumBlock({ surface, datum, metresPerPx }, x0, y0, block) {
        const { width, height } = surface;
        const x1 = Math.min(width, x0 + block);
        const y1 = Math.min(height, y0 + block);
        const sums = { pixels: 0, sum: 0, peak: -Infinity, low: Infinity, land: 0, sea: 0, lake: 0, river: 0, wet: 0, warm: 0, steep: 0 };
        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) Digest.#addPixel(sums, surface, datum, metresPerPx, x, y);
        }
        return sums;
    }

    /** Adds one pixel to a block's sums. */
    static #addPixel(sums, surface, datum, metresPerPx, x, y) {
        const pixel = y * surface.width + x;
        const m = (surface.elevation[pixel] - datum) * surface.metresPerUnit;
        sums.pixels++;
        sums.sum += m;
        if (m > sums.peak) sums.peak = m;
        if (m < sums.low) sums.low = m;
        if (surface.waterMask[pixel] > 0) sums.lake++;
        else if (surface.elevation[pixel] < surface.seaLevel) sums.sea++;
        else sums.land++;
        if (surface.riverMap[pixel] > 0) sums.river++;
        sums.wet += surface.moisture[pixel];
        sums.warm += surface.temperature[pixel];
        sums.steep += Digest.#slopeAt(surface, x, y, metresPerPx);
    }

    /** Writes one sample from its block's sums. */
    static #writeSample(digest, sample, { pixels, sum, peak, low, land, sea, lake, river, wet, warm, steep }) {
        digest.meanM[sample] = Digest.#toInt16(sum / pixels);
        digest.peakM[sample] = Digest.#toInt16(peak);
        digest.lowM[sample] = Digest.#toInt16(low);
        digest.flags[sample] = Digest.#flagsOf(pixels, land, sea, lake, river);
        digest.moisture[sample] = Math.round((wet / pixels) * UNIT_STEPS);
        digest.temperature[sample] = Math.round((warm / pixels) * UNIT_STEPS);
        digest.slope[sample] = Math.min(MAX_SLOPE_STEP, Math.round(steep / pixels / SLOPE_STEP_DEG));
    }

    /** A block's flags from its pixel counts. */
    static #flagsOf(pixels, land, sea, lake, river) {
        let flag = 0;
        if (land * 2 > pixels) flag |= FLAG.LAND;
        if (sea > 0) flag |= FLAG.SEA_ANY;
        if (sea * 2 > pixels) flag |= FLAG.SEA_MOST;
        if (lake > 0) flag |= FLAG.LAKE_ANY;
        if (lake * 2 > pixels) flag |= FLAG.LAKE_MOST;
        if (river > 0) flag |= FLAG.RIVER;
        if (land > 0 && sea > 0) flag |= FLAG.COAST;
        return flag;
    }

    /** Whole metres, within what 16 bits hold. */
    static #toInt16(value) {
        return Math.max(INT16_MIN, Math.min(INT16_MAX, Math.round(value)));
    }

    /** Slope in degrees at a pixel, from central differences (one-sided at the map's edge). */
    static #slopeAt(surface, x, y, metresPerPx) {
        const { width, height, elevation, metresPerUnit } = surface;
        const xl = Math.max(0, x - 1);
        const xr = Math.min(width - 1, x + 1);
        const yu = Math.max(0, y - 1);
        const yd = Math.min(height - 1, y + 1);
        const dx = ((elevation[y * width + xr] - elevation[y * width + xl]) * metresPerUnit) / ((xr - xl || 1) * metresPerPx);
        const dy = ((elevation[yd * width + x] - elevation[yu * width + x]) * metresPerUnit) / ((yd - yu || 1) * metresPerPx);
        return ExactMath.atan(ExactMath.hypot(dx, dy)) * DEGREES_PER_RADIAN;
    }

    /**
     * A channel delta coded along its rows, in bytes: one byte a sample, or for 16-bit channels
     * every sample's low byte, then every sample's high byte.
     */
    static #encode(values, columns, wide) {
        const count = values.length;
        const mask = wide ? WORD_MASK : BYTE_MASK;
        const bytes = new Uint8Array(wide ? count * 2 : count);
        for (let i = 0; i < count; i++) {
            const previous = i % columns === 0 ? 0 : values[i - 1];
            const delta = (values[i] - previous) & mask;
            bytes[i] = delta & BYTE_MASK;
            if (wide) bytes[count + i] = delta >>> BITS_PER_BYTE;
        }
        return bytes;
    }

    /** A channel back from its delta coded bytes (see #encode). */
    static #decode(bytes, columns, rows, wide) {
        const count = columns * rows;
        const values = wide ? new Int16Array(count) : new Uint8Array(count);
        const mask = wide ? WORD_MASK : BYTE_MASK;
        let previous = 0;
        for (let i = 0; i < count; i++) {
            if (i % columns === 0) previous = 0;
            const delta = wide ? bytes[i] | (bytes[count + i] << BITS_PER_BYTE) : bytes[i];
            const value = (previous + delta) & mask;
            // Int16Array wraps a 16-bit pattern to its signed value on assignment
            values[i] = value;
            previous = value;
        }
        return values;
    }

    /** Whether a saved record has this version and a size that is whole and within the cap. */
    static #readable(record) {
        if (!record || typeof record !== "object" || record.version !== DIGEST_VERSION) return false;
        const { width, height, block, columns, rows } = record;
        const whole = [width, height, block, columns, rows].every((n) => Number.isInteger(n) && n > 0);
        if (!whole || columns * rows > MAX_SAMPLES) return false;
        if (columns !== Math.ceil(width / block) || rows !== Math.ceil(height / block)) return false;
        return [record.datum, record.metresPerUnit, record.kmPerPx].every(Number.isFinite) && !!record.channels && typeof record.channels === "object";
    }
}
