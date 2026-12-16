/**
 * An Underground map's cavern mask kept small for Undo (B3c, FA1's 14.5): the frame-sized
 * Int32Array (a cavern's index per pixel, -1 for rock) as runs of one value, which an undo step
 * holds in place of the array. Measured on checkpoint 08 (a 2,000 × 1,600 frame): a Remake or
 * Refresh step held 12.7 MB, nearly all its mask, so the hundred steps History keeps could hold
 * over a gigabyte; as runs a mask is a few hundred kilobytes, mostly rock.
 *
 * A step also keeps a weak reference to the array it was packed from: while that array is still
 * the map's (a painted stroke changes the floor's paint, not the mask), Undo puts the same array
 * back, so what is worked out from the mask (the floor; see UndergroundMap.floor) is kept.
 */
export const MaskRuns = Object.freeze({
    /**
     * A mask as runs.
     * @param {Int32Array|null} mask
     * @returns {{length: number, runs: Int32Array, held: WeakRef|null}|null} Pairs of value and run length.
     */
    pack(mask) {
        if (!mask) return null;
        const runs = [];
        let value = mask[0];
        let length = 0;
        for (let i = 0; i < mask.length; i++) {
            if (mask[i] === value) {
                length++;
                continue;
            }
            runs.push(value, length);
            value = mask[i];
            length = 1;
        }
        if (length) runs.push(value, length);
        return { length: mask.length, runs: Int32Array.from(runs), held: typeof WeakRef === "function" ? new WeakRef(mask) : null };
    },

    /**
     * The mask a pack stands for: the array it was packed from while it is still held, else made
     * again from its runs.
     * @param {{length: number, runs: Int32Array, held: WeakRef|null}|null} packed
     * @returns {Int32Array|null}
     */
    unpack(packed) {
        if (!packed) return null;
        const held = packed.held?.deref();
        if (held) return held;
        const mask = new Int32Array(packed.length);
        let at = 0;
        for (let k = 0; k + 1 < packed.runs.length; k += 2) {
            mask.fill(packed.runs[k], at, at + packed.runs[k + 1]);
            at += packed.runs[k + 1];
        }
        return mask;
    },
});
