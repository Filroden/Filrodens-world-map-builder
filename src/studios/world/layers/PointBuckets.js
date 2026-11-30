/**
 * Points in square buckets, for finding the points near a position without testing every point
 * (the layers prototype's buckets, brought in with U-surface, which first reads them). The answers
 * are the same as a full scan's (every point within the reach is visited); only the order of
 * visiting differs, so callers that need an order impose their own.
 *
 * Pure: it runs in the generation worker beside the run.
 */
export class PointBuckets {
    /**
     * @param {ArrayLike<number>} xs
     * @param {ArrayLike<number>} ys
     * @param {number} size - Bucket size, in the points' units (about the usual reach).
     */
    constructor(xs, ys, size) {
        this.size = Math.max(size, 1e-9);
        this.xs = xs;
        this.ys = ys;
        this.cells = new Map();
        for (let k = 0; k < xs.length; k++) {
            const key = this.#key(Math.floor(xs[k] / this.size), Math.floor(ys[k] / this.size));
            let list = this.cells.get(key);
            if (!list) this.cells.set(key, (list = []));
            list.push(k);
        }
    }

    #key(i, j) {
        return `${i},${j}`;
    }

    /** Calls visit(k, distanceSquared) for every point within `reach` of (x, y), reach included. */
    near(x, y, reach, visit) {
        const i0 = Math.floor((x - reach) / this.size);
        const i1 = Math.floor((x + reach) / this.size);
        const j0 = Math.floor((y - reach) / this.size);
        const j1 = Math.floor((y + reach) / this.size);
        const limit = reach * reach;
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                const list = this.cells.get(this.#key(i, j));
                if (!list) continue;
                for (const k of list) {
                    const d = (this.xs[k] - x) ** 2 + (this.ys[k] - y) ** 2;
                    if (d <= limit) visit(k, d);
                }
            }
        }
    }

    /** Whether any point lies within `reach` of (x, y). */
    any(x, y, reach) {
        let found = false;
        this.near(x, y, reach, () => (found = true));
        return found;
    }
}
